// Inicialização única do Firebase (antes cada página repetia a config).
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getFirestore, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { initializeAuth, getAuth, setPersistence, browserLocalPersistence, indexedDBLocalPersistence, browserSessionPersistence, browserPopupRedirectResolver, GoogleAuthProvider, connectAuthEmulator, signInWithCustomToken, signInWithRedirect, signInWithPopup, getRedirectResult, signOut, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, updateProfile } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { FIREBASE_CONFIG, FUNCTIONS_BASE, USAR_EMULADOR } from "./config.js";

// Inconsistências de NEGÓCIO (valor divergente, nota inconsistente…) abrem chamado mesmo sendo 4xx: o roteador do servidor as manda para ADM/Suporte. Espelhado em erros-nucleo.js.
const CODIGOS_COM_CHAMADO = ["valor-divergente", "pagamento-invalido", "nota-inconsistente", "estorno-invalido", "loja-sem-localizacao", "dado-travado"];

// ---------- SESSÃO POR PAINEL ----------
// O Firebase guarda a sessão no navegador sob a chave `firebase:authUser:<apiKey>:<nome do app>`. Antes, todos os painéis usavam o app padrão
// ("[DEFAULT]"), ou seja, UMA sessão só por navegador: entrar no painel do Admin trocava o usuário do painel de TI (e vice-versa), o painel de TI
// recebia "sem permissão" e se deslogava. Agora o painel de TI e o do Admin têm app (e sessão) próprios; loja e promotor continuam
// compartilhando o app padrão de propósito (uma conta pode ter os dois perfis e o /sessao do servidor troca o ativo).
const PORTAIS_ISOLADOS = ["ti", "admin"];
/** Qual painel é esta página? Lê <meta name="abastece-portal">; sem ela, deduz pela URL (/painel-ti, ti.html, /painel-admin, admin.html). */
export function portalDaPagina() {
    try {
        const m = document.querySelector('meta[name="abastece-portal"]')?.content?.trim();
        if (m) return m;
        const p = location.pathname.toLowerCase();
        if (/(^|\/)(painel-ti|ti\.html)\/?$/.test(p)) return "ti";
        if (/(^|\/)(painel-admin|admin\.html)\/?$/.test(p)) return "admin";
    } catch (e) { /* sem DOM (testes): painel padrão */ }
    return "default";
}
export const PORTAL = portalDaPagina();
export const NOME_APP = PORTAIS_ISOLADOS.includes(PORTAL) ? PORTAL : undefined;   // undefined = app padrão

export const app = NOME_APP ? initializeApp(FIREBASE_CONFIG, NOME_APP) : initializeApp(FIREBASE_CONFIG);
// SESSÃO PERSISTENTE: o login fica salvo no aparelho (localStorage; se indisponível, IndexedDB; por último a sessão da aba) e é restaurado
// ao reabrir o app. É declarado na criação do Auth — sem corrida com o primeiro login. Sessões antigas (IndexedDB) são migradas sozinhas.
function criarAuth() {
    try { return initializeAuth(app, { persistence: [browserLocalPersistence, indexedDBLocalPersistence, browserSessionPersistence], popupRedirectResolver: browserPopupRedirectResolver }); }
    catch (e) { const a = getAuth(app); setPersistence(a, browserLocalPersistence).catch(() => {}); return a; }   // já inicializado em outro lugar: pede a persistência local explicitamente
}
export const auth = criarAuth();
export const db = getFirestore(app);
if (USAR_EMULADOR) { connectAuthEmulator(auth, "http://localhost:9099", { disableWarnings: true }); connectFirestoreEmulator(db, "localhost", 8080); }
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

/** Espera o Firebase terminar de RESTAURAR a sessão salva. Antes, auth.currentUser era null logo após abrir a página e a 1ª chamada falhava. */
export function aguardarAuth() {
    if (typeof auth.authStateReady === "function") return auth.authStateReady();
    return new Promise((res) => { const off = onAuthStateChanged(auth, () => { off(); res(); }); });
}
async function tokenAtual(forcar = false) {
    await aguardarAuth();
    if (!auth.currentUser) throw Object.assign(new Error("Sua sessão terminou. Entre novamente."), { code: "sem-sessao", status: 401 });
    return auth.currentUser.getIdToken(forcar);
}
/** Mensagem legível quando o servidor não manda `erro` no corpo (antes virava só "falha"). */
const MSG_STATUS = { 400: "Pedido inválido.", 401: "Sua sessão terminou. Entre novamente.", 403: "Você não tem permissão para esta ação.", 404: "Recurso não encontrado.", 429: "Muitas tentativas. Aguarde um instante.", 500: "Erro interno do servidor. Tente de novo." };
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const TEMPO_MAX_MS = 45_000;

/**
 * Chama a API do servidor (token no cabeçalho Authorization; nunca em URL). `metodo` padrão: POST (ou GET se corpo === null).
 * Resiliência (era a causa de "pede login toda hora"): token velho (401 sessao-invalida) → renova UMA vez e repete;
 * rede/502/503/504 em chamadas idempotentes (GET e /sessao) → repete até 6x com espera crescente (o plano gratuito do Render "acorda" em até ~50 s).
 */
export async function chamarFuncao(nome, corpo = {}, metodo) {
    if (!FUNCTIONS_BASE) throw Object.assign(new Error("backend-nao-configurado"), { code: "backend-nao-configurado" });
    const m = metodo || (corpo === null ? "GET" : "POST"), idempotente = m === "GET" || nome === "sessao";
    let renovou = false;
    for (let tentativa = 0; ; tentativa++) {
        let r;
        try {
            const idToken = await tokenAtual(renovou);
            // Limite de tempo: sem ele, uma conexão pendurada deixava o botão em "Enviando…" para sempre. 45 s cobre o "despertar" do Render gratuito.
            const ctl = new AbortController(), limite = setTimeout(() => ctl.abort(), TEMPO_MAX_MS);
            try {
                r = await fetch(`${FUNCTIONS_BASE}/${nome}`, {
                    method: m, headers: { ...(m === "GET" ? {} : { "Content-Type": "application/json" }), Authorization: `Bearer ${idToken}` }, signal: ctl.signal,
                    ...(m === "GET" ? {} : { body: JSON.stringify(corpo || {}) })
                });
            } finally { clearTimeout(limite); }
        } catch (e) {
            if (e.code === "sem-sessao" || String(e.code || "").startsWith("auth/")) throw e;
            if (idempotente && tentativa < 6) { await dormir(2500 * Math.min(tentativa + 1, 4)); continue; }
            if (e?.name === "AbortError") throw Object.assign(new Error("O servidor demorou demais para responder. Confira a internet e tente de novo."), { code: "timeout" });   // POST: não repete sozinho (evita duplicar); a chave de envio do pedido torna o reenvio manual seguro
            throw Object.assign(new Error("Sem conexão com o servidor. Confira a internet e tente de novo."), { code: "rede" });
        }
        if (r.status === 401 && !renovou && (await r.clone().json().catch(() => ({}))).codigo === "sessao-invalida") { renovou = true; continue; }
        if ([502, 503, 504].includes(r.status) && idempotente && tentativa < 6) { await dormir(2500 * Math.min(tentativa + 1, 4)); continue; }
        const j = await r.json().catch(() => ({}));
        if (!r.ok) {
            const falha = Object.assign(new Error(j.erro || MSG_STATUS[r.status] || `Erro no servidor (${r.status}).`), { code: j.codigo || r.status, status: r.status, detalhe: j.detalhe });
            // Erro 500 = defeito NOSSO (não validação/permissão): avisa o capturador global (erros-globais.js), que abre o chamado automático.
            // Não dispara para a própria rota do chamado, para não criar um laço se justamente ela estiver com problema.
            if ((r.status === 500 || CODIGOS_COM_CHAMADO.includes(j.codigo)) && !/^chamados\/automatico/.test(nome)) { try { window.dispatchEvent(new CustomEvent("abastece:erro-api", { detail: { rota: `${m} ${nome}`, status: r.status, codigo: j.codigo, mensagem: falha.message } })); } catch (e) { /* sem window */ } }
            throw falha;
        }
        return j;
    }
}
/** Acorda o servidor (Render gratuito dorme) enquanto a pessoa ainda está na tela de login. Falha em silêncio. */
export const aquecerServidor = () => { try { if (FUNCTIONS_BASE) fetch(`${FUNCTIONS_BASE}/saude`, { cache: "no-store" }).catch(() => {}); } catch (e) {} };
export const consultar = (nome) => chamarFuncao(nome, null, "GET");

/** Baixa um CSV protegido (exige login): faz GET com o token e salva o arquivo. */
export async function baixarCSVProtegido(caminho, nomeArquivo) {
    const idToken = await tokenAtual();
    const r = await fetch(`${FUNCTIONS_BASE}/${caminho}`, { headers: { Authorization: `Bearer ${idToken}` } });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw Object.assign(new Error(j.erro || MSG_STATUS[r.status] || `Erro no servidor (${r.status}).`), { code: j.codigo || r.status }); }
    const a = document.createElement("a"); a.href = URL.createObjectURL(await r.blob()); a.download = nomeArquivo; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/**
 * Abre um PDF protegido (currículo): GET com o token, vira Blob e abre em outra aba. A aba é aberta JÁ no clique (antes do await):
 * o iOS bloqueia pop-up aberto depois de uma chamada assíncrona. Sem pop-up, baixa o arquivo. Chame direto do clique.
 */
export async function abrirPDFProtegido(caminho) {
    const aba = window.open("", "_blank");
    try {
        const idToken = await tokenAtual();
        const r = await fetch(`${FUNCTIONS_BASE}/${caminho}`, { headers: { Authorization: `Bearer ${idToken}` } });
        if (!r.ok) { const j = await r.json().catch(() => ({})); throw Object.assign(new Error(j.erro || MSG_STATUS[r.status] || `Erro no servidor (${r.status}).`), { code: j.codigo || r.status, status: r.status }); }
        const url = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: "application/pdf" }));
        if (aba) aba.location.href = url; else { const a = document.createElement("a"); a.href = url; a.download = "curriculo.pdf"; a.click(); }
        setTimeout(() => URL.revokeObjectURL(url), 120000);
    } catch (e) { try { aba?.close(); } catch (e2) { /* aba já fechada */ } throw e; }
}

/** Depois de cadastro, treinamento ou mudança de papel o servidor atualiza as claims: pede um token novo. */
export const renovarToken = () => auth.currentUser?.getIdToken(true);
/** Papel atual (loja | promotor | admin) lido do token assinado. */
export async function papelAtual() { try { return (await auth.currentUser.getIdTokenResult()).claims.role || null; } catch (e) { return null; } }

// ---------- Modo de teste (sandbox): só aparece se o servidor estiver com MODO_TESTE=1 ----------
export async function testeAtivo() {
    try { const r = await fetch(`${FUNCTIONS_BASE}/teste/status`); return r.ok && (await r.json()).ativo === true; } catch (e) { return false; }
}
/** Entra com uma conta fictícia ("loja" ou "promotor"), sem Google e sem Mercado Pago. */
export async function loginDeTeste(perfil) {
    const r = await fetch(`${FUNCTIONS_BASE}/teste/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ perfil }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.erro || "falha"), { code: j.codigo || r.status });
    return signInWithCustomToken(auth, j.customToken);
}
/** true se a sessão atual é uma conta de teste (claim emitido pelo servidor). */
export async function contaDeTeste() {
    try { return (await auth.currentUser.getIdTokenResult()).claims.teste === true; } catch (e) { return false; }
}

// ---------- Login / logout (um único caminho para todos os portais) ----------
/**
 * Entra com o Google. Estratégia em duas camadas (a anterior só usava redirect e quebrava em qualquer ajuste de domínio/OAuth):
 *   1) POPUP — não depende de armazenamento entre sites (o que o Chrome/Safari bloqueiam no redirect) e funciona com o domínio de
 *      autenticação padrão do Firebase (<projeto>.firebaseapp.com), que já vem autorizado no Google Cloud sem configuração manual.
 *      Resolve com a credencial.
 *   2) REDIRECT — plano B só quando o popup é impossível (bloqueado, navegador embutido, armazenamento indisponível).
 *      A página navega até o Google e volta; quem conclui é `concluirLoginGoogle()` (getRedirectResult) no carregamento. Resolve null.
 * Lança com o erro original (auth/popup-closed-by-user = a pessoa desistiu; os chamadores tratam em silêncio).
 * IMPORTANTE: chame direto do clique (o popup precisa nascer no gesto do usuário; nada de await antes).
 */
export async function entrarComGoogle() {
    try { return await signInWithPopup(auth, googleProvider); }
    catch (e) {
        const c = String(e?.code || "");
        if (/popup-closed-by-user|cancelled-popup-request/.test(c)) throw e;
        if (/popup-blocked|operation-not-supported|web-storage-unsupported|internal-error/.test(c)) { await signInWithRedirect(auth, googleProvider); return null; }
        throw e;
    }
}
/** Conclui o login iniciado por redirect. Nunca lança: devolve { cred } (ou { cred: null } se não houve redirect) ou { erro } com o erro original. */
export async function concluirLoginGoogle() {
    try { return { cred: await getRedirectResult(auth) }; }
    catch (erro) { console.error("getRedirectResult:", erro); return { cred: null, erro }; }
}
/** O usuário fechou a janela do Google ou clicou duas vezes: não é erro para mostrar. */
export const loginCancelado = (e) => /popup-closed-by-user|cancelled-popup-request|no-auth-event|cancelled/.test(String(e?.code || ""));

// ---------- Login por E-MAIL e SENHA (loja e promotor; o painel de TI/Admin tem o próprio formulário) ----------
/** Entra com e-mail e senha. Lança com o erro original do Firebase (use `msgEmail` em login-email.js para traduzir). */
export const entrarComEmail = (email, senha) => signInWithEmailAndPassword(auth, String(email || "").trim(), String(senha || ""));
/**
 * Cria a conta e já dispara o e-mail de confirmação. O servidor só aceita contas com e-mail VERIFICADO (server/lib/seguranca.js → autenticar),
 * então a conta fica numa tela de "confirme seu e-mail" até a pessoa clicar no link.
 */
export async function criarContaComEmail({ email, senha, nome }) {
    const cred = await createUserWithEmailAndPassword(auth, String(email || "").trim(), String(senha || ""));
    const n = String(nome || "").trim().slice(0, 100);
    if (n) { try { await updateProfile(cred.user, { displayName: n }); } catch (e) { console.warn("updateProfile:", e); } }
    try { await enviarVerificacaoEmail(cred.user); } catch (e) { console.warn("sendEmailVerification:", e); }   // a tela de verificação oferece "Reenviar"
    return cred;
}
/** Com `url`, o link do e-mail leva de volta ao painel; se o domínio não estiver autorizado no Firebase, reenvia sem ela. */
async function comRetorno(enviar) {
    const url = `${location.origin}${location.pathname}`;
    try { return await enviar({ url, handleCodeInApp: false }); }
    catch (e) { if (/continue-uri/.test(String(e?.code || ""))) return enviar(undefined); throw e; }
}
export const enviarVerificacaoEmail = (user = auth.currentUser) => comRetorno((cfg) => (cfg ? sendEmailVerification(user, cfg) : sendEmailVerification(user)));
export const recuperarSenha = (email) => comRetorno((cfg) => (cfg ? sendPasswordResetEmail(auth, String(email || "").trim(), cfg) : sendPasswordResetEmail(auth, String(email || "").trim())));
/** Conta de e-mail/senha que ainda não confirmou o e-mail (contas Google e de teste já vêm verificadas). */
export const precisaVerificarEmail = (u) => !!u && u.emailVerified !== true && (u.providerData || []).some((p) => p.providerId === "password");
/** Relê o usuário no Firebase; se já confirmou, renova o token (a claim email_verified só entra no token novo). Devolve true/false. */
export async function conferirEmailVerificado() {
    const u = auth.currentUser; if (!u) return false;
    await u.reload();
    if (!auth.currentUser?.emailVerified) return false;
    await renovarToken(); return true;
}
/** Encerra a sessão e limpa os marcadores do fluxo de entrada (modo e anti-loop), para recomeçar do zero. */
export async function sairDaConta() {
    try { sessionStorage.removeItem("abastece_redir"); sessionStorage.removeItem("abastece_termos"); } catch (e) {}
    await signOut(auth);
}

/** Baixa um arquivo protegido (foto) e devolve uma URL local (blob:). Quem chama deve revogar com URL.revokeObjectURL. */
export async function baixarBlobProtegido(caminho) {
    const idToken = await auth.currentUser.getIdToken();
    const r = await fetch(`${FUNCTIONS_BASE}/${caminho}`, { headers: { Authorization: `Bearer ${idToken}` } });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw Object.assign(new Error(j.erro || "falha"), { code: j.codigo || r.status }); }
    return URL.createObjectURL(await r.blob());
}
