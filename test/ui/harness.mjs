// Harness de UI: serve o site estático real + uma API mínima simulada e troca o Firebase/CDNs por stubs locais.
// Serve para exercitar telas REAIS em viewport de celular (Chromium/Playwright) sem rede. Não substitui teste com Firebase de verdade.
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".ico": "image/x-icon" };

/** módulos gstatic → stub ES com os mesmos nomes exportados (extraídos dos imports do projeto) */
function nomesImportados(url) {
  const nomes = new Set();
  for (const f of fs.readdirSync(RAIZ).filter((x) => x.endsWith(".js"))) {
    const t = fs.readFileSync(path.join(RAIZ, f), "utf8");
    for (const m of t.matchAll(/import\s*\{([^}]*)\}\s*from\s*"([^"]+)"/g)) if (m[2] === url) m[1].split(",").map((x) => x.trim().split(/\s+as\s+/)[0]).filter(Boolean).forEach((n) => nomes.add(n));
  }
  return [...nomes];
}
const snapVazio = `{ docs: [], empty: true, size: 0, exists: () => false, data: () => undefined, forEach() {}, id: "x" }`;
export function stubFirebase(url) {
  const n = nomesImportados(url);
  const corpo = {
    app: `export const initializeApp = () => ({});`,
    auth: `const u = { uid: "lojaA", email: "loja@teste.com", emailVerified: true, displayName: "Mercado Teste", providerData: [{ providerId: "google.com" }], getIdToken: async () => "tok", reload: async () => {} };
const auth = { currentUser: u, authStateReady: async () => {}, signOut: async () => {} };
export const initializeAuth = () => auth, getAuth = () => auth, connectAuthEmulator = () => {}; export const onAuthStateChanged = (a, cb) => { setTimeout(() => cb(u), 30); return () => {}; };
export const getRedirectResult = async () => null, setPersistence = async () => {}, signOut = async () => {}, signInWithPopup = async () => ({ user: u }), signInWithRedirect = async () => {}, signInWithEmailAndPassword = async () => ({ user: u }), signInWithCustomToken = async () => ({ user: u }), reauthenticateWithPopup = async () => {}, reauthenticateWithCredential = async () => {};
export const browserLocalPersistence = {}, indexedDBLocalPersistence = {}, browserSessionPersistence = {}, browserPopupRedirectResolver = {};
export function GoogleAuthProvider() {} GoogleAuthProvider.prototype.setCustomParameters = function () {}; GoogleAuthProvider.prototype.addScope = function () {}; export function EmailAuthProvider() {} EmailAuthProvider.credential = () => ({});`,
    firestore: `const vazio = ${snapVazio};
const DOCS = (globalThis.__DOCS_EXTRA = globalThis.__DOCS_EXTRA || {}, { ...globalThis.__DOCS_EXTRA, "contratantes/lojaA": { uid: "lojaA", razaoSocial: "Mercado Teste", documento: "11222333000181", localizacao: { lat: -22.4358, lng: -46.8231, cidade: "Itapira", uf: "SP" } }, "cartoes/lojaA": { uid: "lojaA", status: "ativo", bandeira: "visa", ultimos4: "3704", mes: 12, ano: 2030 } });
const snapDe = (p) => { const d = DOCS[p]; return d ? { exists: () => true, data: () => d, id: p.split("/")[1], docs: [], empty: false } : vazio; };
export const getFirestore = () => ({}), connectFirestoreEmulator = () => {}, collection = (d, c) => ({ __p: c }), doc = (d, c, i) => ({ __p: c + "/" + i }), query = (c) => c, where = () => ({}), orderBy = () => ({}), limit = () => ({}), serverTimestamp = () => ({}),
 getDoc = async (r) => snapDe(r.__p), setDoc = async () => {}, addDoc = async () => ({ id: "x" }), getCountFromServer = async () => ({ data: () => ({ count: 0 }) }), onSnapshot = (r, cb) => { setTimeout(() => cb(snapDe(r.__p || "")), 20); return () => {}; };`
  }[url.includes("app") ? "app" : url.includes("auth") ? "auth" : "firestore"];
  const ja = new Set([...corpo.matchAll(/export (?:const|function) ([A-Za-z]+)|, ([A-Za-z]+) =/g)].map((m) => m[1] || m[2]));
  return corpo + "\n" + n.filter((x) => !ja.has(x) && !new RegExp(`\\b${x}\\b\\s*=`).test(corpo) && !new RegExp(`function ${x}\\b`).test(corpo)).map((x) => `export const ${x} = async () => ({});`).join("\n");
}

export const API_PADRAO = {
  "POST /sessao": () => ({ estado: "ok", role: "loja", perfis: ["loja"] }),
  "GET /reputacao": () => ({ vidas: 3, infracoes: [], banido: false, nivel: { id: "bronze" }, pontos: 0 }),
  "GET /config/taxas": () => ({ diariaCentavos: 20000, comissaoCentavos: 5000, repasseCentavos: 15000, taxaFixaCentavos: 0, horasMin: 4, horasMax: 7, maxSemana: 3, versao: 1, ofertaMinCentavos: 20000, ofertaMaxCentavos: 100000, ofertaPassoCentavos: 100 }),
  "GET /config/pagamentos": () => ({ exigeCartao: true, publicKey: "APP_USR-00000000-0000-0000-0000-000000000000" }),
  "GET /config/operacao": () => ({ modulos: {} }),
  "GET /marcas": () => [],
  "GET /loja/promotores-proximos": () => ({ semLocalizacao: true, raioKm: 5, versaoRaio: 1, total: 0, pins: [] }),
};
export async function iniciar({ api = {}, porta = 0 } = {}) {
  const chamadas = [], rotas = { ...API_PADRAO, ...api };
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, "http://x"); let corpo = ""; for await (const c of req) corpo += c;
    const chave = `${req.method} ${u.pathname}`, h = rotas[chave];
    if (h || u.pathname.startsWith("/_api/")) { const body = corpo ? JSON.parse(corpo) : {}; chamadas.push({ rota: chave, body, query: Object.fromEntries(u.searchParams) }); const r = h ? await h(body, u) : {}; const status = r?.__status || 200; res.writeHead(status, { "content-type": "application/json" }); return res.end(JSON.stringify(r?.__corpo ?? r)); }
    if (/^\/(sessao|reputacao|config|loja|pedidos?|cartao|criarPedido|promotor|nota|marcas|suporte|teste|admin|ti|root|cs|vagas|carteira|notificacoes|push)\b/.test(u.pathname) && !fs.existsSync(path.join(RAIZ, u.pathname))) { chamadas.push({ rota: chave, body: corpo ? JSON.parse(corpo) : {}, naoMapeada: true }); res.writeHead(200, { "content-type": "application/json" }); return res.end("{}"); }
    let f = path.join(RAIZ, u.pathname === "/" ? "index.html" : decodeURIComponent(u.pathname));
    if (!f.startsWith(RAIZ) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end("nf"); }
    res.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => srv.listen(porta, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${srv.address().port}`, chamadas, rotas, fechar: () => new Promise((r) => srv.close(r)) };
}
export async function prepararPagina(ctx, url) {
  const pg = await ctx.newPage(), erros = [];
  pg.on("pageerror", (e) => erros.push("pageerror: " + e.message)); pg.on("console", (m) => { if (m.type() === "error") erros.push("console: " + m.text()); });
  await pg.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());   // sem rede externa (CDN do Leaflet, Google, fontes, SDK do MP): exercita os caminhos de falha
  await pg.route(/gstatic\.com\/firebasejs\/.*/, (r) => r.fulfill({ contentType: "text/javascript", body: stubFirebase(r.request().url()) }));   // (a rota registrada por ÚLTIMO vence)
  return { pg, erros };
}
