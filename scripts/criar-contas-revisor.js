// Cria (ou atualiza) as DUAS contas de demonstração para o revisor da Google Play: uma de loja e uma de prestador.
// Rode no Shell do Render (lá já existem FIREBASE_SERVICE_ACCOUNT e as chaves de cifragem DATA_ENCRYPTION_KEYS / BLIND_INDEX_KEY):
//     node scripts/criar-contas-revisor.js loja-revisor@SEU-DOMINIO prestador-revisor@SEU-DOMINIO
//     node scripts/criar-contas-revisor.js <e-mail-loja> <e-mail-prestador> --redefinir-senha   # gera senhas novas
//     node scripts/criar-contas-revisor.js <e-mail-loja> <e-mail-prestador> --desativar        # depois da aprovação: desliga o acesso
// Os e-mails NÃO precisam ter caixa de entrada: o e-mail já nasce verificado. As senhas são geradas aqui, mostradas UMA vez e nunca gravadas.
// As contas são marcadas com contaRevisor:true: o servidor as impede de criar, aceitar ou pagar serviço real (ver bloquearContaRevisor em
// server/rotas/pedidos.js) e todos os dados são fictícios. NUNCA ligue MODO_TESTE em produção para isso.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import admin from "firebase-admin";

const require = createRequire(import.meta.url);
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const Cripto = require("../server/lib/cripto");
const V = require("../server/lib/validacao");

const args = process.argv.slice(2), flags = args.filter((a) => a.startsWith("--")), [emailLoja, emailPrest] = args.filter((a) => !a.startsWith("--"));
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e || "");
if (!emailOk(emailLoja) || !emailOk(emailPrest) || emailLoja === emailPrest) { console.error("Uso: node scripts/criar-contas-revisor.js <e-mail-loja> <e-mail-prestador> [--redefinir-senha | --desativar]"); process.exit(1); }
if ((process.env.AMBIENTE === "producao" || process.env.NODE_ENV === "production") && ["1", "true", "sim"].includes(String(process.env.MODO_TESTE || "").toLowerCase())) { console.error("MODO_TESTE ligado em produção: desligue antes."); process.exit(1); }

let bruto = process.env.FIREBASE_SERVICE_ACCOUNT || (fs.existsSync(path.join(RAIZ, "serviceAccountKey.json")) ? fs.readFileSync(path.join(RAIZ, "serviceAccountKey.json"), "utf8") : "");
if (!bruto) { console.error("Credencial ausente: defina FIREBASE_SERVICE_ACCOUNT ou coloque serviceAccountKey.json na raiz."); process.exit(1); }
bruto = bruto.replace(/^\uFEFF/, "").trim(); if (!bruto.startsWith("{")) bruto = Buffer.from(bruto, "base64").toString("utf8");
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(bruto)) });
const db = admin.firestore(), { FieldValue } = admin.firestore;

const senhaNova = () => Array.from(crypto.randomBytes(18), (b) => "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 57]).join("");
const TERMOS_VERSAO = "2026-12-12";       // mesmo valor de server/rotas/conta.js

async function conta(email, nome, claims, { redefinir }) {
  let u = null, senha = null;
  try { u = await admin.auth().getUserByEmail(email); } catch (e) { if (e.code !== "auth/user-not-found") throw e; }
  if (!u) { senha = senhaNova(); u = await admin.auth().createUser({ email, emailVerified: true, password: senha, displayName: nome, disabled: false }); }
  else { const mud = { emailVerified: true, displayName: nome, disabled: false }; if (redefinir) { senha = senhaNova(); mud.password = senha; } u = await admin.auth().updateUser(u.uid, mud); }
  await admin.auth().setCustomUserClaims(u.uid, claims);
  await admin.auth().revokeRefreshTokens(u.uid);
  return { uid: u.uid, senha };
}

if (flags.includes("--desativar")) {
  for (const e of [emailLoja, emailPrest]) { const u = await admin.auth().getUserByEmail(e); await admin.auth().updateUser(u.uid, { disabled: true }); await admin.auth().revokeRefreshTokens(u.uid); console.log("desativada:", e); }
  process.exit(0);
}

const redefinir = flags.includes("--redefinir-senha");
const loja = await conta(emailLoja, "Conta de teste Google Play (loja)", { role: "loja", perfis: ["loja"] }, { redefinir });
await db.collection("contratantes").doc(loja.uid).set({
  uid: loja.uid, email: emailLoja, nome: "Conta de teste Google Play", razaoSocial: "Conta de teste Google Play (loja)", documento: "11222333000181",
  endereco: "Endereço fictício de demonstração", ramo: "Demonstração", contaRevisor: true, termosEm: FieldValue.serverTimestamp(), termosVersao: TERMOS_VERSAO, criadoEm: FieldValue.serverTimestamp()
}, { merge: true });
await db.collection("usuarios").doc(loja.uid).set({ uid: loja.uid, role: "loja", contaRevisor: true, criadoEm: FieldValue.serverTimestamp() }, { merge: true });

const prest = await conta(emailPrest, "Conta de teste Google Play (prestador)", { role: "promotor", perfis: ["promotor"], treinado: true }, { redefinir });
const enc = (campo, v) => Cripto.cifrar(v, `profissionais_privado/${campo}/${prest.uid}`);
const CPF_FICTICIO = "11144477735";        // CPF de exemplo válido (dígitos verificadores corretos), sem titular real conhecido
if (!V.cpfValido(CPF_FICTICIO)) throw new Error("CPF fictício inválido");
await db.collection("profissionais").doc(prest.uid).set({
  uid: prest.uid, nome: "Conta de teste Google Play", email: emailPrest, status: "ativo", treinamentoOk: true, contaRevisor: true, especialidade: "Demonstração", cidade: "Demonstração",
  refCode: "revisor", habilitacoes: { mercearia: { em: FieldValue.serverTimestamp(), tentativas: 1, elite: false } }, criadoEm: FieldValue.serverTimestamp()
}, { merge: true });
await db.collection("profissionais_privado").doc(prest.uid).set({
  uid: prest.uid, cpfEnc: enc("cpf", CPF_FICTICIO), cpfIdx: Cripto.indiceCego(CPF_FICTICIO), nascimentoEnc: enc("nascimento", "1990-01-15"), telefoneEnc: enc("telefone", "00000000000")
}, { merge: true });
await db.collection("usuarios").doc(prest.uid).set({ uid: prest.uid, role: "promotor", contaRevisor: true, criadoEm: FieldValue.serverTimestamp() }, { merge: true });
for (const m of (await db.collection("treinamento_modulos").where("ativo", "==", true).get()).docs)
  await db.collection("treinamento_progresso").doc(`${prest.uid}_${m.id}`).set({ uid: prest.uid, moduloId: m.id, validoSeg: m.data().duracaoSeg || 0, concluido: true }, { merge: true });
await db.collection("auditoria").doc().set({ em: FieldValue.serverTimestamp(), uid: "SCRIPT", papel: "script", acao: "revisor.contas", alvo: `${loja.uid},${prest.uid}`, ip: "local", ua: "scripts/criar-contas-revisor.js", detalhes: { redefinir } });

console.log("\nContas de demonstração prontas (as senhas aparecem só agora; copie para a Play Console > Conteúdo do app > Acesso ao app):\n");
for (const [rot, em, c] of [["LOJA", emailLoja, loja], ["PRESTADOR", emailPrest, prest]]) console.log(`${rot}\n  e-mail: ${em}\n  senha:  ${c.senha || "(conta já existia: use --redefinir-senha para gerar uma nova)"}\n`);
console.log("Depois da aprovação do app, desligue o acesso: node scripts/criar-contas-revisor.js <e-mail-loja> <e-mail-prestador> --desativar");
