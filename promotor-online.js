// ONLINE AUTOMÁTICO (promotor): ao abrir o app, a pessoa já aparece para as lojas próximas — sem interruptor.
// Envia a posição a cada ~10 s enquanto o app está ABERTO e visível. O servidor mostra o promotor (pin anônimo, posição aproximada) no mapa das
// lojas dentro do raio definido pelo admin e o tira do mapa 45 s depois do último sinal (app fechado, sem rede, bateria).
// O cartão no Início diz a verdade sobre a situação: só mostra "Você está no mapa" depois que o SERVIDOR confirma; senão, diz o motivo
// (cadastro não liberado, localização bloqueada, GPS sem sinal ou impreciso, sem conexão). Nada de "online fantasma".
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { auth, chamarFuncao } from "./firebase.js";
import { distanciaM, rumoRad } from "./geo.js";

const ENVIO_MS = 10_000, REPETIR_NAO_HABILITADO_MS = 60_000;
const OPCOES = { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 };
const OPCOES_RESERVA = { enableHighAccuracy: false, maximumAge: 60_000, timeout: 20000 };   // sem satélite (dentro da loja): aceita Wi-Fi/antena

const SITUACOES = {
    buscando: ["warn", "Buscando sua localização…", "Você só aparece para as lojas depois que o GPS responder."],
    online: ["", "Você está no mapa", "As lojas próximas conseguem ver você. Mantenha o app aberto e a tela ligada."],
    negado: ["off", "Você não aparece: localização bloqueada", "Libere a localização para este site nas configurações do navegador e toque em Tentar de novo."],
    semGps: ["off", "Você não aparece: GPS sem sinal", "Ligue a localização do celular. Perto de uma janela o sinal costuma melhorar."],
    impreciso: ["warn", "Você não aparece: GPS impreciso", "Ative a localização precisa do celular e aguarde alguns segundos."],
    bloqueado: ["off", "Você ainda não aparece para as lojas", "Seu cadastro precisa estar aprovado e o treinamento concluído."],
    erro: ["warn", "Sem confirmação do servidor", "Tentando de novo. Confira sua internet."]
};

export function montarOnline() {
    let watch = null, timer = null, retomar = null, fix = null, anterior = null, ligado = false, emVoo = false;   // emVoo: com rede ruim os envios de 10 s não se empilham
    let cartao = null, atualSit = "", ultimoOk = 0, rodada = 0;

    function mostrar(sit, detalhe) {
        const inicio = document.getElementById("tab-inicio"); if (!inicio) return;
        if (!cartao) {
            cartao = document.createElement("div"); cartao.className = "geo-card mb"; cartao.setAttribute("role", "status"); cartao.id = "status-online";
            const topo = inicio.querySelector(".page-head"); if (topo) topo.after(cartao); else inicio.prepend(cartao);
        }
        const [cor, titulo, texto] = SITUACOES[sit], chave = sit + (detalhe || "");
        if (chave === atualSit) return;
        atualSit = chave;
        const linha = document.createElement("div"), ponto = document.createElement("span"), meio = document.createElement("div"), t = document.createElement("strong"), s = document.createElement("span");
        linha.className = "linha"; ponto.className = `geo-pulso ${cor}`.trim(); meio.className = "grow"; s.className = "muted";
        t.textContent = titulo; s.textContent = detalhe || texto; meio.append(t, document.createElement("br"), s); linha.append(ponto, meio);
        if (sit !== "online" && sit !== "buscando") {
            const b = document.createElement("button"); b.type = "button"; b.className = "btn btn-ghost btn-sm"; b.textContent = "Tentar de novo";
            b.addEventListener("click", () => { parar(false); iniciar(); }); linha.append(b);
        }
        cartao.replaceChildren(linha);
    }

    async function enviar() {
        if (!ligado || !fix || document.hidden || !auth.currentUser || emVoo) return;
        emVoo = true;
        const minha = rodada;
        try {
            const r = await chamarFuncao("promotor/online", { online: true, lat: fix.lat, lng: fix.lng, rumo: fix.rumo, precisao: fix.precisao });
            if (minha !== rodada) return;
            if (r?.motivo === "gps-impreciso") { if (Date.now() - ultimoOk > 45_000) mostrar("impreciso"); }
            else { if (r?.gravado) ultimoOk = Date.now(); if (ultimoOk) mostrar("online"); }
        } catch (e) {
            if (minha !== rodada) return;
            if (e.code === "promotor-nao-habilitado" || e.status === 403) {   // ainda não liberado: mostra o motivo e tenta de novo depois
                parar(false); mostrar("bloqueado", e.message); retomar = setTimeout(iniciar, REPETIR_NAO_HABILITADO_MS);
            } else if (Date.now() - ultimoOk > 45_000) mostrar("erro");       // passados 45 s o servidor já tirou o promotor do mapa
        } finally { emVoo = false; }
    }
    function receber(p) {
        const atual = { lat: p.coords.latitude, lng: p.coords.longitude, precisao: Math.round(p.coords.accuracy) };
        let rumo = Number.isFinite(p.coords.heading) ? p.coords.heading : null;                                  // sem bússola: calcula pelo deslocamento
        if (rumo === null && anterior && distanciaM(anterior, atual) > 15) rumo = ((rumoRad(anterior, atual) * 180) / Math.PI + 360) % 360;
        if (!anterior || distanciaM(anterior, atual) > 15) anterior = atual;
        const primeiro = !fix; fix = { ...atual, rumo: rumo === null ? (fix?.rumo ?? null) : rumo };
        if (primeiro) enviar();                                                                                  // aparece já no primeiro sinal de GPS
    }
    function falhou(e) {
        if (!ligado) return;
        if (e.code === 1) { parar(false); mostrar("negado"); return; }        // 1 = permissão negada
        if (fix) return;                                                      // já há posição: continua enviando a última
        const minha = rodada;
        navigator.geolocation.getCurrentPosition((p) => { if (minha === rodada) receber(p); }, (e2) => { if (minha === rodada && !fix) mostrar(e2.code === 1 ? "negado" : "semGps"); }, OPCOES_RESERVA);
    }
    function iniciar() {
        if (ligado || !auth.currentUser) return;
        if (!("geolocation" in navigator)) { mostrar("semGps"); return; }
        clearTimeout(retomar); retomar = null; ligado = true; rodada++;
        if (!atualSit.startsWith("bloqueado")) mostrar("buscando");
        const minha = rodada;
        try {
            navigator.geolocation.getCurrentPosition((p) => { if (minha === rodada) receber(p); }, (e) => { if (minha === rodada) falhou(e); }, OPCOES);   // posição imediata
            watch = navigator.geolocation.watchPosition((p) => { if (minha === rodada) receber(p); }, (e) => { if (minha === rodada && e.code === 1) falhou(e); }, OPCOES);
        } catch (e) { ligado = false; mostrar("semGps"); return; }
        timer = setInterval(enviar, ENVIO_MS);
    }
    function parar(avisarServidor = true) {
        if (watch !== null) { try { navigator.geolocation.clearWatch(watch); } catch (e) { /* ignora */ } } watch = null;
        clearInterval(timer); timer = null; clearTimeout(retomar); retomar = null; ligado = false; fix = null; anterior = null; ultimoOk = 0; rodada++;
        if (avisarServidor && auth.currentUser) chamarFuncao("promotor/online", { online: false }).catch(() => {});      // se falhar, o servidor tira o promotor sozinho em 45 s
    }
    document.addEventListener("visibilitychange", () => { if (document.hidden) return; if (!ligado && auth.currentUser) iniciar(); else enviar(); });
    onAuthStateChanged(auth, (u) => { if (!u) parar(false); else iniciar(); });
}
