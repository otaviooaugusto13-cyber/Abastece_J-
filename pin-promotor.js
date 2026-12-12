// Pin "gota" (ponta para baixo) do promotor no mapa: foto real do perfil (a do login Google) ou, se faltar/quebrar, as iniciais.
// A borda mostra o status: verde = online agora (posição recente), âmbar = online, sinal um pouco atrasado.
// Tudo é montado por DOM/textContent: nada vindo do servidor vira HTML. A foto só é aceita se for https de domínio Google.
export const PIN_W = 40, PIN_H = 50;
export const fotoSegura = (u) => { try { const x = new URL(String(u || "")); return x.protocol === "https:" && /(^|\.)(googleusercontent\.com|ggpht\.com)$/.test(x.hostname) ? x.href : ""; } catch { return ""; } };
export const corStatus = (recente) => (recente === false ? "#F5A524" : "#3DDC97");
/** SVG da gota só com iniciais (reserva do marcador clássico do Google e fallback sem OverlayView), como data: URL. */
export function iconeGota(iniciais, recente = true) {
    const cor = corStatus(recente), t = String(iniciais || "?").replace(/[^\p{L}\p{N}]/gu, "").slice(0, 2).toUpperCase() || "?";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 50" width="${PIN_W}" height="${PIN_H}"><path d="M20 49C20 49 3 30 3 19a17 17 0 0 1 34 0c0 11-17 30-17 30z" fill="#1d1d1d" stroke="${cor}" stroke-width="3"/><text x="20" y="25" text-anchor="middle" font-family="Arial,sans-serif" font-size="13" font-weight="700" fill="#fff">${t}</text></svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}
/** Elemento DOM do pin. A ponta (parte de baixo, centro) é a posição real: use âncora (PIN_W/2, PIN_H). */
export function criarPinPromotor({ foto, iniciais, recente = true, titulo = "" } = {}, doc = globalThis.document) {
    const raiz = doc.createElement("div"); raiz.className = "pp-pin"; raiz.style.setProperty("--pp-cor", corStatus(recente));
    if (titulo) raiz.title = titulo;
    const gota = doc.createElement("div"); gota.className = "pp-gota"; raiz.appendChild(gota);
    const miolo = doc.createElement("div"); miolo.className = "pp-miolo"; gota.appendChild(miolo);
    const ini = doc.createElement("span"); ini.className = "pp-ini"; ini.textContent = String(iniciais || "?").slice(0, 2).toUpperCase(); miolo.appendChild(ini);
    const url = fotoSegura(foto);
    if (url) {
        const img = doc.createElement("img"); img.className = "pp-foto"; img.alt = ""; img.referrerPolicy = "no-referrer"; img.decoding = "async"; img.loading = "lazy";
        img.onerror = () => img.remove();     // foto quebrada/expirada → ficam as iniciais
        img.src = url; miolo.appendChild(img);
    }
    return raiz;
}
/** Atualiza o status de um pin já desenhado (a borda muda sem recriar a imagem). */
export const atualizarStatusPin = (el, recente) => el?.style?.setProperty("--pp-cor", corStatus(recente));
