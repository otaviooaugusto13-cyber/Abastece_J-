// ============================================================
// ABASTECE JÁ — Mapa Google (Maps JavaScript API) para o mapa de promotores da loja.
// • Só é usado quando config.js tem GOOGLE_MAPS_KEY. Sem chave (ou se o Google falhar/recusar a chave), mapa-promotores.js volta sozinho
//   para o mapa OpenStreetMap (dark-map.js): o mapa nunca fica em branco por causa disso.
// • Visual escuro fixo (igual ao do app), sem controles nativos, pins de carro girando conforme o rumo, círculo do raio de atendimento.
// • A chave do navegador é pública por natureza: RESTRINJA no Google Cloud (Credenciais › Restrições de aplicativo › Sites) ao domínio do
//   app e limite a API a "Maps JavaScript API". Defina um orçamento/alerta de uso no faturamento.
// • Dependências do navegador entram por parâmetro (doc/janela) para os testes rodarem sem navegador.
// ============================================================
import { criarPinPromotor, atualizarStatusPin, iconeGota, PIN_W, PIN_H } from "./pin-promotor.js";
export const ESTILO_ESCURO = [
    { elementType: "geometry", stylers: [{ color: "#1d1d1d" }] },
    { elementType: "labels.text.fill", stylers: [{ color: "#8a8a8a" }] },
    { elementType: "labels.text.stroke", stylers: [{ color: "#1a1a1a" }] },
    { featureType: "administrative", elementType: "geometry", stylers: [{ color: "#3a3a3a" }] },
    { featureType: "poi", stylers: [{ visibility: "off" }] },
    { featureType: "transit", stylers: [{ visibility: "off" }] },
    { featureType: "landscape", elementType: "geometry", stylers: [{ color: "#181818" }] },
    { featureType: "road", elementType: "geometry", stylers: [{ color: "#2c2c2c" }] },
    { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#1a1a1a" }] },
    { featureType: "road", elementType: "labels.text.fill", stylers: [{ color: "#9a9a9a" }] },
    { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#3c3c3c" }] },
    { featureType: "water", elementType: "geometry", stylers: [{ color: "#0f1720" }] },
    { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: "#4a5a6a" }] }
];
const CALLBACK = "__abasteceGoogleMapsPronto", DOURADO = "#FFD13B", TEMPO_MAX_MS = 12000;
const ouvintesAuth = new Set();

/** Carrega o script do Google uma única vez. Rejeita se a rede/CSP bloquear ou se passar de 12 s. */
export function carregarGoogleMaps(chave, { doc = globalThis.document, janela = globalThis.window } = {}) {
    if (janela?.__abasteceChaveRecusada) return Promise.reject(new Error("auth"));   // chave já recusada nesta página: não recria um mapa que só mostraria o erro do Google
    if (janela?.google?.maps?.Map) return Promise.resolve(janela.google);
    if (!chave) return Promise.reject(new Error("sem-chave"));
    if (janela.__abasteceCarregando) return janela.__abasteceCarregando;
    janela.gm_authFailure = () => { janela.__abasteceChaveRecusada = true; for (const f of [...ouvintesAuth]) f(); };   // o Google chama isto quando a chave é inválida/restrita
    janela.__abasteceCarregando = new Promise((res, rej) => {
        const falhar = (m) => { janela.__abasteceCarregando = null; delete janela[CALLBACK]; rej(new Error(m)); };
        const timer = setTimeout(() => falhar("tempo-esgotado"), TEMPO_MAX_MS);
        janela[CALLBACK] = () => { clearTimeout(timer); delete janela[CALLBACK]; janela.google?.maps?.Map ? res(janela.google) : falhar("indisponivel"); };
        const s = doc.createElement("script");
        s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(chave)}&callback=${CALLBACK}&loading=async&v=weekly&language=pt-BR&region=BR`;
        s.async = true; s.onerror = () => { clearTimeout(timer); falhar("bloqueado"); };
        doc.head.appendChild(s);
    });
    return janela.__abasteceCarregando;
}

/** SVG do carro girado pelo rumo (graus), como imagem de marcador. `carroSvg` é o <svg> usado no mapa Leaflet. */
export function iconeCarro(carroSvg, rumo = 0) {
    const interno = String(carroSvg).replace(/^\s*<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="30" height="30"><g transform="rotate(${Number(rumo) || 0} 12 12)">${interno}</g></svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

// Aviso de erro que o próprio Google desenha dentro do mapa (chave, faturamento, cota). Nem todos disparam gm_authFailure.
const ERRO_NA_TELA = /não carregou o Google Maps|carregar o Google Maps corretamente|(didn't|can't) load Google Maps/i;
function vigiarErro(el, aoErrar) {
    if (typeof MutationObserver !== "function" || typeof Node !== "function" || !(el instanceof Node)) return null;
    const obs = new MutationObserver(() => { if (el.querySelector(".gm-err-container") || ERRO_NA_TELA.test(el.textContent)) { obs.disconnect(); aoErrar(); } });
    obs.observe(el, { childList: true, subtree: true });
    return obs;
}

/**
 * Cria o mapa e devolve o adaptador usado por mapa-promotores.js:
 *   raio(km) · pins(lista) · invalidar() · destruir()
 * `margens()` devolve o espaço coberto pelos cartões flutuantes ({top,right,bottom,left}) ou null se o mapa não está visível.
 * @param {HTMLElement} el  @param {{chave:string, centro:{lat:number,lng:number}, carroSvg:string, aoFalhar?:()=>void}} o
 */
export async function criarMapaGoogle(el, { chave, centro, carroSvg, aoFalhar, doc, janela, semLoja = false, margens }) {
    const google = await carregarGoogleMaps(chave, { doc, janela }), gm = google.maps;
    const pos = { lat: centro.lat, lng: centro.lng }, pins = new Map(); let kmAtual = null, morto = false;
    const mapa = new gm.Map(el, {
        center: pos, zoom: 12, styles: ESTILO_ESCURO, backgroundColor: "#121212",
        disableDefaultUI: true, zoomControl: false, mapTypeControl: false, streetViewControl: false, fullscreenControl: false, clickableIcons: false,
        gestureHandling: "greedy", keyboardShortcuts: false,
        isFractionalZoomEnabled: true   // o raio preenche a área livre; com zoom inteiro sobrava até metade da tela
    });
    // semLoja: a loja ainda não definiu a localização → mapa só para navegar (sem pin da loja nem círculo de raio no centro "chutado")
    const lojaMarker = semLoja ? null : new gm.Marker({
        map: mapa, position: pos, clickable: false, zIndex: 500, label: { text: "🏪", fontSize: "17px" },
        icon: { path: gm.SymbolPath.CIRCLE, scale: 16, fillColor: "#1A1A1A", fillOpacity: 1, strokeColor: DOURADO, strokeWeight: 2 }
    });
    const circulo = semLoja ? null : new gm.Circle({ map: mapa, center: pos, radius: 1000, strokeColor: DOURADO, strokeWeight: 2, strokeOpacity: 1, fillColor: DOURADO, fillOpacity: 0.08, clickable: false });
    const falhou = () => { if (!morto) { morto = true; aoFalhar?.(); } };
    ouvintesAuth.add(falhou);
    const vigia = vigiarErro(el, falhou);
    let enquadrado = "";
    // Só reenquadra quando o raio ou o layout mudam: a atualização a cada 6 s não desfaz o arrasto/zoom do usuário.
    const enquadrar = (forcar) => {
        if (!circulo || kmAtual === null) return;
        const m = margens ? margens() : { top: 24, right: 24, bottom: 24, left: 24 };
        if (!m) return;
        const chaveLayout = JSON.stringify([m, el.offsetWidth, el.offsetHeight]);
        if (!forcar && chaveLayout === enquadrado) return;
        const b = circulo.getBounds?.(); if (!b) return;
        enquadrado = chaveLayout; mapa.fitBounds(b, m);
    };
    // Pin gota com a foto do perfil: HTML sobre o mapa (OverlayView). Sem OverlayView (ou nos testes) cai no marcador clássico com a gota em SVG (iniciais).
    const titulo = (p) => `Prestador a ${String(p.distKm).replace(".", ",")} km`;
    const icone = (p) => ({ url: iconeGota(p.iniciais, p.recente !== false), scaledSize: new gm.Size(PIN_W, PIN_H), anchor: new gm.Point(PIN_W / 2, PIN_H) });
    const temOverlay = typeof gm.OverlayView === "function";
    function pinHtml(p) {
        const o = new gm.OverlayView(), no = criarPinPromotor({ foto: p.foto, iniciais: p.iniciais, recente: p.recente, titulo: titulo(p) }, doc || globalThis.document);
        no.style.position = "absolute"; no.style.transform = `translate(-50%,-100%)`;
        const est = { o, no, pos: new gm.LatLng(p.lat, p.lng), setPosition(l) { this.pos = new gm.LatLng(l.lat, l.lng); this.o.draw?.(); }, setMap(m) { this.o.setMap(m); }, setIcon() {} };
        o.onAdd = function () { this.getPanes().overlayMouseTarget.appendChild(no); };
        o.draw = function () { const pr = this.getProjection?.(), pt = pr?.fromLatLngToDivPixel(est.pos); if (pt) { no.style.left = pt.x + "px"; no.style.top = pt.y + "px"; } };
        o.onRemove = function () { no.remove(); };
        o.setMap(mapa); return est;
    }

    return {
        raio(km) {
            if (!circulo || kmAtual === km) return; kmAtual = km; circulo.setRadius(km * 1000);
            enquadrar(true);
        },
        pins(lista) {
            const vivos = new Set();
            for (const p of lista) {
                vivos.add(p.pin); const posP = { lat: p.lat, lng: p.lng }, rec = p.recente !== false, m = pins.get(p.pin);
                if (!m) pins.set(p.pin, { rec, marcador: temOverlay ? pinHtml(p) : new gm.Marker({ map: mapa, position: posP, icon: icone(p), title: titulo(p), optimized: false }) });
                else { m.marcador.setPosition(posP); if (m.rec !== rec) { m.rec = rec; if (m.marcador.no) atualizarStatusPin(m.marcador.no, rec); else m.marcador.setIcon(icone(p)); } }
            }
            for (const [id, m] of pins) if (!vivos.has(id)) { m.marcador.setMap(null); pins.delete(id); }
        },
        invalidar() { gm.event?.trigger?.(mapa, "resize"); enquadrar(false); },
        destruir() { morto = true; vigia?.disconnect(); ouvintesAuth.delete(falhou); for (const m of pins.values()) m.marcador.setMap(null); pins.clear(); circulo?.setMap(null); lojaMarker?.setMap(null); el.textContent = ""; }
    };
}
