// SOMENTE LEITURA. Lista prestadores com menos de 18 anos (e quem se cadastrou como menor), para decidir o tratamento ANTES de remover
// o cadastro de 16 e 17 anos. Não grava nada, não apaga nada, não envia aviso. Não imprime nome, CPF, telefone, e-mail nem data de nascimento:
// só o identificador interno (uid), a idade, o status e a data do cadastro.
//
// Rode no Shell do Render (lá já existem FIREBASE_SERVICE_ACCOUNT e as chaves DATA_ENCRYPTION_KEYS / DATA_ENCRYPTION_KEY_ID):
//     node scripts/consultar-menores.js            # tabela legível
//     node scripts/consultar-menores.js --json     # o mesmo em JSON
// Resultado:
//   • "menores agora": idade atual < 18 (calculada da data de nascimento cifrada).
//   • "cadastrados como menor": têm autorização de responsável gravada (nasceram como 16/17); podem já ter completado 18 anos.
//   • "sem nascimento legível": cadastro incompleto ou falha ao decifrar (confira as chaves do ambiente).
import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module"; import { fileURLToPath, pathToFileURL } from "node:url";
const require = createRequire(import.meta.url);
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const IDADE_MAIORIDADE = 18;

/** Lógica pura e testável: recebe o Firestore (só .collection().get()/.doc().get()), o Cripto e o validador. Nunca escreve. */
export async function consultarMenores({ db, Cripto, V, hojeIso }) {
  const hoje = hojeIso || V.hojeSP?.() || new Date().toISOString().slice(0, 10);
  const privados = await db.collection("profissionais_privado").get();
  const out = { total: 0, menoresAgora: [], cadastradosComoMenor: [], semNascimento: [] };
  for (const d of privados.docs) {
    const x = d.data() || {}, uid = d.id; out.total++;
    const pub = (await db.collection("profissionais").doc(uid).get()), p = pub.exists ? pub.data() : null;
    const base = { uid, status: p?.status ?? (pub.exists ? "?" : "sem-perfil-publico"), cadastroEm: p?.criadoEm?.toDate?.().toISOString?.().slice(0, 10) ?? null };
    let nasc = null;
    if (x.nascimentoEnc) { try { nasc = Cripto.decifrar(x.nascimentoEnc, `profissionais_privado/nascimento/${uid}`); } catch { nasc = null; } }
    if (!nasc || !V.dataIsoValida(nasc)) { out.semNascimento.push({ ...base, nota: x.nascimentoEnc ? "nao-decifrou" : "sem-nascimento" }); continue; }
    const idade = V.calcularIdade(nasc, hoje);
    if (idade < IDADE_MAIORIDADE) out.menoresAgora.push({ ...base, idade, autorizacaoResponsavel: !!x.autorizacaoResponsavelEm });
    else if (x.autorizacaoResponsavelEm) out.cadastradosComoMenor.push({ ...base, idade, autorizacaoResponsavel: true });
  }
  return out;
}

function imprimir(r) {
  const tab = (t, l) => { console.log(`\n${t}: ${l.length}`); for (const i of l) console.log("  " + Object.entries(i).map(([k, v]) => `${k}=${v}`).join("  ")); };
  console.log(`Perfis privados lidos: ${r.total}`);
  tab("Menores de 18 agora", r.menoresAgora); tab("Cadastrados como menor (hoje já maiores de 18)", r.cadastradosComoMenor); tab("Sem nascimento legível", r.semNascimento);
  console.log("\nNada foi alterado. Decida o tratamento (aviso, encerramento com contato) antes de qualquer remoção.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { default: admin } = await import("firebase-admin");
  let bruto = process.env.FIREBASE_SERVICE_ACCOUNT || (fs.existsSync(path.join(RAIZ, "serviceAccountKey.json")) ? fs.readFileSync(path.join(RAIZ, "serviceAccountKey.json"), "utf8") : "");
  if (!bruto) { console.error("Credencial ausente: defina FIREBASE_SERVICE_ACCOUNT ou coloque serviceAccountKey.json na raiz."); process.exit(1); }
  bruto = bruto.replace(/^﻿/, "").trim(); if (!bruto.startsWith("{")) bruto = Buffer.from(bruto, "base64").toString("utf8");
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(bruto)) });
  const Cripto = require("../server/lib/cripto"), V = require("../server/lib/validacao");
  const r = await consultarMenores({ db: admin.firestore(), Cripto, V });
  if (process.argv.includes("--json")) console.log(JSON.stringify(r, null, 2)); else imprimir(r);
  process.exit(0);
}
