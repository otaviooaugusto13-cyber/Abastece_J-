// ============================================================
// ABASTECE JÁ — Mapa de reserva (Leaflet + tiles OpenStreetMap, escurecidos por CSS).
// Usado por mapa-promotores.js quando não há GOOGLE_MAPS_KEY ou quando o Google recusa a chave.
// O Leaflet carrega sob demanda do cdnjs (já liberado no CSP de server/lib/seguranca.js).
// API usada pelo app: DarkMap.create(el, opts) -> { L, map, destroy() }
// ============================================================
const LEAFLET_VERSAO = "1.9.4";
const BASE = `https://cdnjs.cloudflare.com/ajax/libs/leaflet/${LEAFLET_VERSAO}/`;
// A CARTO passou a exigir chave (2026): usa os blocos padrão do OpenStreetMap, sem chave (uso leve; ver operations.osmfoundation.org/policies/tiles).
const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TEMPO_MAX_MS = 12000;

let carregando = null;

function carregarLeaflet() {
    if (window.L?.map) return Promise.resolve(window.L);
    if (carregando) return carregando;
    carregando = new Promise((res, rej) => {
        const falhar = (m) => { carregando = null; rej(new Error(m)); };
        const timer = setTimeout(() => falhar("tempo-esgotado"), TEMPO_MAX_MS);
        // O CSS do Leaflet precisa estar PRONTO antes de criar o mapa (ele mede o contêiner e posiciona os painéis): antes o mapa nascia sem estilo e
        // ficava cinza/desalinhado até alguém redimensionar a tela. Se o CSS falhar ou demorar, segue assim mesmo (o app não trava por causa dele).
        const cssPronto = new Promise((ok) => {
            let css = document.querySelector("link[data-leaflet]");
            if (css?.sheet) return ok();
            if (!css) { css = document.createElement("link"); css.rel = "stylesheet"; css.href = BASE + "leaflet.min.css"; css.dataset.leaflet = "1"; document.head.appendChild(css); }
            css.addEventListener("load", ok, { once: true }); css.addEventListener("error", ok, { once: true }); setTimeout(ok, 4000);
        });
        const s = document.createElement("script");
        s.src = BASE + "leaflet.min.js"; s.async = true;
        s.onload = async () => { await cssPronto; clearTimeout(timer); window.L?.map ? res(window.L) : falhar("indisponivel"); };
        s.onerror = () => { clearTimeout(timer); falhar("bloqueado"); };
        document.head.appendChild(s);
    });
    return carregando;
}

export const DarkMap = {
    async create(el, { center = [-23.55, -46.63], zoom = 12, zoomControl = true, scrollWheelZoom = false, attributionPosition = "bottomright", aoFalharTiles } = {}) {
        const L = await carregarLeaflet();
        el.style.background = "#1e1e24";
        const map = L.map(el, { center, zoom, zoomControl, scrollWheelZoom, attributionControl: false });
        L.control.attribution({ position: attributionPosition, prefix: false }).addTo(map);
        const tiles = L.tileLayer(TILES, {
            maxZoom: 19, className: "mp-tiles-escuro",
            attribution: "© OpenStreetMap"
        }).addTo(map);
        // Blocos que não chegam (rede móvel ruim, bloqueador de conteúdo, CSP): avisa a tela em vez de deixar um quadro cinza mudo.
        let carregou = 0, erros = 0, avisou = false;
        tiles.on("tileload", () => { carregou++; });
        tiles.on("tileerror", () => { erros++; if (!avisou && !carregou && erros >= 4) { avisou = true; try { aoFalharTiles?.(); } catch (e) { /* aviso é opcional */ } } });
        return { L, map, destroy() { try { map.remove(); } catch (e) { /* já removido */ } } };
    }
};
