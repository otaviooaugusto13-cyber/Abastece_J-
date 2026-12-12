// Mapa de promotores online (visão da LOJA) — estilo "carrinhos" de app de transporte.
//   • DarkMap (dark-map.js: Leaflet sob demanda + tema escuro); círculo = raio de atendimento definido pelo admin.
//   • Os dados vêm de GET /loja/promotores-proximos (o SERVIDOR filtra por raio e devolve pins anônimos). Atualiza a cada 4 s com a aba visível
//     e SÓ enquanto o cartão está na tela. Quando o raio muda (raio.js), o círculo e os pins se ajustam na hora e a lista é refeita no servidor.
//   • Sem promotores no raio: mensagem clara (sem mapa vazio mudo). Sem localização da loja: botão para definir. Sem Leaflet/rede: só o contador.
//   • Todo texto entra por textContent: nada vindo do servidor vira HTML.
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { auth, consultar } from "./firebase.js";
import { RAIO, EVENTO_RAIO } from "./raio.js";
import { criarMapaGoogle } from "./google-map.js";
import { criarPinPromotor, atualizarStatusPin, PIN_W, PIN_H } from "./pin-promotor.js";
import { GOOGLE_MAPS_KEY as CHAVE_GOOGLE, MAPA_PROVEDOR } from "./config.js";
// Provedor: config.js (MAPA_PROVEDOR) ou, para diagnóstico, ?mapa=osm | ?mapa=google na URL. "google" usa a chave e, se o Google falhar ou recusar a chave,
// cai sozinho no OpenStreetMap (a tela nunca fica sem mapa). "osm" ignora a chave (sem faturamento do Google).
const PROVEDOR = (() => { try { const p = new URLSearchParams(location.search).get("mapa"); return p === "osm" || p === "google" ? p : MAPA_PROVEDOR; } catch (e) { return MAPA_PROVEDOR; } })();
const GOOGLE_MAPS_KEY = PROVEDOR === "google" ? CHAVE_GOOGLE : "";
const CENTRO_PADRAO = { lat: -22.4358, lng: -46.8231 };   // Itapira/SP (sede): só enquanto a loja não definiu a localização; nada é desenhado nesse ponto
// Motivos legíveis (antes só iam para o console do navegador, onde a loja nunca olha)
const MOTIVOS = { "sem-chave": "Chave do Google Maps ausente", bloqueado: "O Google Maps foi bloqueado (rede, bloqueador de anúncios ou CSP)", "tempo-esgotado": "O Google Maps demorou demais para responder", indisponivel: "O Google Maps não inicializou", auth: "O Google recusou a chave do mapa (confira restrição de domínio, API ativada e faturamento)" };

const A_CADA_MS = 4000;   // 15 consultas/min (o servidor aceita 40)
// O Leaflet, os blocos do mapa e o tema escuro agora vêm do DarkMap (dark-map.js).
const CARRO = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M7 3.5h10a2 2 0 0 1 2 2V18a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 18V5.5a2 2 0 0 1 2-2z" fill="#FFD13B" stroke="#1b1b1b" stroke-width="1.2"/><rect x="7" y="6" width="10" height="4" rx="1" fill="#1b1b1b" opacity=".75"/><rect x="7" y="14.5" width="10" height="3" rx="1" fill="#1b1b1b" opacity=".6"/></svg>';

const el = (tag, cls, texto) => { const e = document.createElement(tag); if (cls) e.className = cls; if (texto != null) e.textContent = texto; return e; };
const plural = (n) => (n === 1 ? "1 prestador online" : `${n} prestadores online`);

export function montarMapaPromotores(raiz, { aoDefinirLocal } = {}) {
    if (!raiz) return { parar() {} };
    raiz.textContent = "";
    const topo = el("div", "mp-topo"), tit = el("div", "mp-tit"), conta = el("strong", "mp-conta", "Procurando prestadores…"), sub = el("span", "muted small mp-sub");
    conta.setAttribute("aria-live", "polite"); tit.append(el("span", "mp-ico", "📍"), conta);
    const diag = el("span", "small mp-diag"); diag.hidden = true; diag.setAttribute("role", "status");   // motivo de o mapa estar no modo reserva/indisponível
    topo.append(tit, sub, diag);
    const avisarMapa = (t) => { diag.textContent = t || ""; diag.hidden = !t; };
    const area = el("div", "mp-area"), mapaEl = el("div", "mp-mapa"), vazio = el("div", "mp-vazio"); mapaEl.setAttribute("role", "region"); mapaEl.setAttribute("aria-label", "Mapa dos prestadores online por perto");
    const vazioTxt = el("p", "small"), vazioBtn = el("button", "btn btn-primary btn-sm", "Definir localização da loja"); vazioBtn.type = "button"; vazioBtn.hidden = true;
    vazioBtn.addEventListener("click", () => aoDefinirLocal?.()); vazio.append(vazioTxt, vazioBtn); vazio.hidden = true; area.append(mapaEl, vazio);
    raiz.append(topo, area, el("p", "muted small mp-credito", "Posições aproximadas (cerca de 100 m), por privacidade. Só aparecem a foto de perfil e as iniciais, nunca o nome. Mapa © " + (GOOGLE_MAPS_KEY ? "Google" : "OpenStreetMap") + "."));

    let mp = null, usarGoogle = !!GOOGLE_MAPS_KEY, criando = null, ultima = null, timer = null, noAr = false, emVoo = false, falhaMapa = false, mapaSemLoja = false;   // mp = adaptador do mapa (Google ou OpenStreetMap)

    function texto(r) {
        const km = r.raioKm;
        sub.textContent = `Raio de atendimento: ${km} km`;
        if (r.semLocalizacao) { conta.textContent = "Defina onde fica a sua loja"; vazioTxt.textContent = "Para ver os prestadores por perto, informe a localização da sua loja (é a mesma usada no check-in)."; vazioBtn.hidden = !aoDefinirLocal; vazio.hidden = false; return; }
        vazioBtn.hidden = true;
        if (r.total === 0) { conta.textContent = `Nenhum prestador online em até ${km} km agora`; vazioTxt.textContent = "Seu pedido continua valendo: ele fica aberto e os prestadores habilitados são avisados assim que entrarem online."; vazio.hidden = false; }
        else { conta.textContent = `${plural(r.total)} em até ${km} km`; vazio.hidden = true; }
    }
    /** Espaço do mapa coberto pelo cartão do topo e pelo aviso de baixo, medido na tela. null = mapa fora da tela. */
    function margens() {
        const m = mapaEl.getBoundingClientRect(); if (!m.width || !m.height) return null;
        const aviso = vazio.hidden ? null : vazio.getBoundingClientRect();
        let top = Math.round(Math.max(0, topo.getBoundingClientRect().bottom - m.top)) + 12;
        let bottom = aviso?.height ? Math.round(Math.max(0, m.bottom - aviso.top)) + 12 : 32;
        const sobra = Math.max(0, m.height - 140);   // tela muito baixa (celular deitado): reduz as margens para o raio continuar visível
        if (top + bottom > sobra) { const f = sobra / (top + bottom); top = Math.floor(top * f); bottom = Math.floor(bottom * f); }
        return { top, right: 20, bottom, left: 20 };
    }
    /** Cada mapa nasce num nó novo: assim nada do anterior (ex.: aviso de erro do Google) sobra dentro do próximo. */
    function novoQuadro() { const q = el("div", "mp-quadro"); mapaEl.replaceChildren(q); return q; }
    /** Mapa OpenStreetMap (Leaflet via dark-map.js): reserva quando não há chave do Google ou quando o Google falha. */
    async function adaptadorLeaflet(loja, semLoja = false) {
        const { DarkMap } = await import("./dark-map.js");   // sob demanda: se o arquivo não existir, só o mapa de reserva falha (falhaMapa) — o login e o painel não dependem dele
        const quadro = novoQuadro();
        document.querySelectorAll(".mapa-credito, .sm-rodape").forEach((e) => { e.textContent = e.textContent.replace("© Google", "© OpenStreetMap"); });   // se o Google caiu, o crédito volta a ser o certo
        const dm = await DarkMap.create(quadro, { center: [loja.lat, loja.lng], zoom: 12, zoomControl: false, scrollWheelZoom: false, locateButton: false, attributionPosition: "bottomright", aoFalharTiles: () => avisarMapa("Os blocos do mapa não carregaram (internet fraca ou bloqueio de conteúdo). Os prestadores continuam sendo contados acima.") });
        const L = dm.L, mapa = dm.map, pins = new Map(); let kmDesenhado = null, enquadrado = "";
        mapa.options.zoomSnap = 0.25;
        if (!semLoja) L.marker([loja.lat, loja.lng], { icon: L.divIcon({ className: "mp-loja", html: "<span>🏪</span>", iconSize: [34, 34], iconAnchor: [17, 17] }), keyboard: false, interactive: false, zIndexOffset: 500 }).addTo(mapa);
        const circulo = semLoja ? null : L.circle([loja.lat, loja.lng], { radius: RAIO.raioKm * 1000, color: "#FFD13B", weight: 2, fillColor: "#FFD13B", fillOpacity: 0.08 }).addTo(mapa);
        const enquadrar = (forcar) => {
            const m = margens(); if (!circulo || kmDesenhado === null || !m) return;
            const chaveLayout = JSON.stringify([m, mapaEl.offsetWidth, mapaEl.offsetHeight]);
            if (!forcar && chaveLayout === enquadrado) return;
            enquadrado = chaveLayout;
            mapa.invalidateSize({ animate: false });   // o Leaflet guarda o tamanho antigo do quadro; mede de novo antes de calcular o zoom
            // Limites calculados só pela geografia: circle.getBounds() depende do zoom em que o círculo foi desenhado por último.
            mapa.fitBounds(L.latLng(loja.lat, loja.lng).toBounds(kmDesenhado * 2000), { paddingTopLeft: [m.left, m.top], paddingBottomRight: [m.right, m.bottom], animate: false });
        };
        return {
            raio(km) {
                if (!circulo || kmDesenhado === km) return;
                circulo.setRadius(km * 1000); kmDesenhado = km;
                enquadrar(true);
            },
            pins(lista) {
                const vivos = new Set();
                for (const p of lista) {
                    vivos.add(p.pin); const pos = [p.lat, p.lng]; let m = pins.get(p.pin);
                    const titulo = `Prestador a ${String(p.distKm).replace(".", ",")} km`;
                    if (!m) {
                        const no = criarPinPromotor({ foto: p.foto, iniciais: p.iniciais, recente: p.recente, titulo });
                        m = L.marker(pos, { icon: L.divIcon({ className: "mp-pin-gota", html: no, iconSize: [PIN_W, PIN_H], iconAnchor: [PIN_W / 2, PIN_H] }), keyboard: false, title: titulo }).addTo(mapa); pins.set(p.pin, m);
                    } else {
                        m.setLatLng(pos);                                    // o CSS anima o deslocamento (transition em transform)
                        atualizarStatusPin(m.getElement()?.querySelector(".pp-pin"), p.recente);
                    }
                }
                for (const [id, m] of pins) if (!vivos.has(id)) { m.remove(); pins.delete(id); }
            },
            invalidar() { mapa.invalidateSize(); enquadrar(false); },
            destruir() { dm.destroy?.(); mapaEl.textContent = ""; }
        };
    }
    /** O Google recusou a chave (ou caiu) depois de criado: troca para o OpenStreetMap e redesenha, dizendo o motivo na tela. */
    async function voltarParaReserva() {
        usarGoogle = false; mp?.destruir?.(); mp = null; criando = null; avisarMapa(""); console.warn(`[mapa] ${MOTIVOS.auth}. Mostrando o mapa alternativo.`);   // recado técnico: não vai para a tela da loja
        if (ultima) await desenhar(ultima);
    }
    async function garantirMapa(loja, semLoja = false) {
        if (mp && mapaSemLoja && !semLoja) { mp.destruir?.(); mp = null; criando = null; }   // a loja acabou de definir o local: recria o mapa já com pin e raio
        if (mp || falhaMapa) return !!mp;
        criando ||= (async () => {
            if (usarGoogle) {
                try { mp = await criarMapaGoogle(novoQuadro(), { margens, chave: GOOGLE_MAPS_KEY, centro: loja, carroSvg: CARRO, aoFalhar: voltarParaReserva, semLoja }); mapaSemLoja = semLoja; avisarMapa(""); document.querySelectorAll(".mapa-credito, .sm-rodape").forEach((e) => { e.textContent = e.textContent.replace("OpenStreetMap", "Google"); }); return; }
                catch (e) { const m = MOTIVOS[e?.message] || "O Google Maps não carregou"; console.warn(`[mapa] ${m}. Usando o mapa de reserva:`, e?.message || e); usarGoogle = false; }   // sem rede/CSP/chave: cai para o OpenStreetMap
            }
            try { mp = await adaptadorLeaflet(loja, semLoja); mapaSemLoja = semLoja; }
            catch (e) { console.error("[mapa] o mapa de reserva também falhou:", e?.message || e); falhaMapa = true; mapaEl.hidden = true; area.classList.add("mp-sem-mapa"); avisarMapa(`Mapa indisponível agora (${MOTIVOS[e?.message] || "falha ao carregar o mapa"}). A contagem de prestadores continua valendo.`); }
        })();
        await criando; criando = null;
        if (mp) setTimeout(() => mp?.invalidar(), 150);
        return !!mp;
    }
    const ajustarRaio = (km) => mp?.raio(km);
    const desenharPins = (lista) => mp?.pins(lista);

    async function desenhar(r) {
        ultima = r; texto(r);
        if (r.semLocalizacao || !r.loja) { await garantirMapa(CENTRO_PADRAO, true); return; }   // sem local da loja: mostra o mapa para navegar (antes a tela ficava sem mapa nenhum) e o botão "Definir localização"
        if (await garantirMapa(r.loja)) { ajustarRaio(r.raioKm); desenharPins(r.pins || []); }
    }
    /** Efeito imediato quando o admin muda o raio: ajusta o círculo e esconde quem ficou de fora, antes mesmo da resposta do servidor. */
    function aoMudarRaio() {
        if (!ultima || ultima.semLocalizacao) return atualizar();
        const km = RAIO.raioKm, dentro = (ultima.pins || []).filter((p) => p.distKm <= km);
        desenhar({ ...ultima, raioKm: km, pins: dentro, total: dentro.length < (ultima.pins || []).length ? dentro.length : ultima.total });
        atualizar();
    }
    async function atualizar() {
        if (emVoo || document.hidden || !noAr || !auth.currentUser) return; emVoo = true;
        try { await desenhar(await consultar("loja/promotores-proximos")); }
        catch (e) { if (e.status === 403) return parar(); if (!ultima) { conta.textContent = "Não foi possível carregar o mapa agora"; sub.textContent = ""; } }
        finally { emVoo = false; }
    }
    function ligar() { if (timer) return; atualizar(); timer = setInterval(atualizar, A_CADA_MS); }
    function parar() { clearInterval(timer); timer = null; }
    const obs = typeof IntersectionObserver === "function" ? new IntersectionObserver((es) => { noAr = es.some((x) => x.isIntersecting); if (noAr && auth.currentUser) { ligar(); setTimeout(() => mp?.invalidar(), 100); } else parar(); }) : null;
    if (obs) obs.observe(raiz); else noAr = true;
    // Cartões mudam de altura (aviso aparece/some, texto quebra, rotação da tela): reenquadra o raio.
    if (typeof ResizeObserver === "function") { const ro = new ResizeObserver(() => mp?.invalidar()); for (const alvo of [mapaEl, topo, vazio]) ro.observe(alvo); }
    window.addEventListener(EVENTO_RAIO, aoMudarRaio);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) atualizar(); });
    onAuthStateChanged(auth, (u) => { if (!u) { parar(); } else if (noAr) ligar(); });
    return { parar, atualizar };
}
