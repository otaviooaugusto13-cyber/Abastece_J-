// O script de consulta de menores é SOMENTE LEITURA e não vaza dados pessoais. Usa o Cripto e o validador reais e um Firestore falso que
// falha se alguém tentar escrever.
import assert from "node:assert/strict"; import { createRequire } from "node:module";
process.env.DATA_ENCRYPTION_KEYS = "1:" + Buffer.alloc(32, 7).toString("base64"); process.env.DATA_ENCRYPTION_KEY_ID = "1"; process.env.BLIND_INDEX_KEY = Buffer.alloc(32, 9).toString("base64");
const require = createRequire(import.meta.url);
const Cripto = require("../server/lib/cripto"), V = require("../server/lib/validacao");
const { consultarMenores } = await import("../scripts/consultar-menores.js");

const enc = (uid, nasc) => Cripto.cifrar(nasc, `profissionais_privado/nascimento/${uid}`);
const priv = { // hoje = 2026-12-14
  menor17: { nascimentoEnc: enc("menor17", "2008-12-15"), autorizacaoResponsavelEm: {}, cpfEnc: "x", nome: "Fulano Secreto" },   // 17 anos (faz 18 amanhã)
  fez18: { nascimentoEnc: enc("fez18", "2008-12-14"), autorizacaoResponsavelEm: {} },                                            // 18 hoje: era menor no cadastro
  adulto: { nascimentoEnc: enc("adulto", "1985-03-02") },
  semData: {}, quebrado: { nascimentoEnc: "v1.lixo" },
};
let escritas = 0;
const docRef = (col, id) => ({ get: async () => ({ exists: col === "profissionais" ? id !== "semPerfil" : true, data: () => (col === "profissionais" ? { status: "ativo", nome: "Nome Publico", criadoEm: { toDate: () => new Date("2026-11-01T12:00:00Z") } } : priv[id]) }), set() { escritas++; }, update() { escritas++; }, delete() { escritas++; } });
const db = { collection: (col) => ({ doc: (id) => docRef(col, id), get: async () => ({ docs: Object.keys(priv).map((id) => ({ id, data: () => priv[id] })) }) }) };

const r = await consultarMenores({ db, Cripto, V, hojeIso: "2026-12-14" });
assert.equal(r.total, 5);
assert.deepEqual(r.menoresAgora.map((x) => [x.uid, x.idade]), [["menor17", 17]]);
assert.deepEqual(r.cadastradosComoMenor.map((x) => [x.uid, x.idade]), [["fez18", 18]]);
assert.deepEqual(r.semNascimento.map((x) => [x.uid, x.nota]).sort(), [["quebrado", "nao-decifrou"], ["semData", "sem-nascimento"]]);
console.log("  ✓ separa menores de 18 agora, cadastrados como menor que já fizeram 18, e cadastros sem nascimento legível");
assert.equal(escritas, 0); console.log("  ✓ somente leitura: nenhuma escrita no Firestore");
const texto = JSON.stringify(r); for (const proibido of ["Fulano Secreto", "Nome Publico", "2008-12-15", "cpfEnc", "2008-12-14"]) assert.ok(!texto.includes(proibido), proibido);
console.log("  ✓ a saída não contém nome, CPF nem data de nascimento");
