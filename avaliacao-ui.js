// Avaliação mútua (loja ⇄ prestador): 1–5 estrelas + comentário. Autossuficiente (cria o próprio modal, usa as variáveis de tema).
// A avaliação nasce "em moderação" no servidor: só aparece publicamente (e entra na média) depois que o ADM aprova.
import { chamarFuncao } from "./firebase.js";
import { esc } from "./core.js";
import { ok, erro } from "./ui.js";

const CSS = `.av-ov{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.6);display:flex;align-items:flex-end;justify-content:center}
.av-box{width:100%;max-width:440px;background:var(--surface,#1b1b1f);color:var(--text,#f2f2f2);border-radius:20px 20px 0 0;padding:20px 18px 24px;box-shadow:0 -8px 32px rgba(0,0,0,.5)}
.av-box h3{margin:0 0 4px;font-size:18px}.av-box p{margin:0 0 14px;color:var(--muted,#9a9aa5);font-size:13px}
.av-st{display:flex;gap:6px;justify-content:center;margin-bottom:14px}.av-st button{background:none;border:0;font-size:38px;line-height:1;color:var(--border,#3a3a44);cursor:pointer;padding:2px}
.av-st button.on{color:#f5c542}.av-box textarea{width:100%;min-height:78px;border-radius:12px;border:1px solid var(--border,#3a3a44);background:var(--bg,#111);color:inherit;padding:10px;font:inherit;resize:vertical;box-sizing:border-box}
.av-ac{display:flex;gap:10px;margin-top:14px}.av-ac button{flex:1;padding:12px;border-radius:12px;border:0;font:inherit;font-weight:600;cursor:pointer}
.av-env{background:var(--green,#3ddc97);color:#06210f}.av-pul{background:var(--surface-2,#2a2a31);color:inherit}.av-ac button:disabled{opacity:.55}`;

/**
 * @param {{pedidoId:string, titulo?:string, sobre?:string, aoEnviar?:Function}} o  sobre = nome de quem é avaliado.
 * O servidor decide o papel (loja/prestador) pelo token; aqui só se envia { solicitacaoId, estrelas, comentario }.
 */
export function abrirAvaliacaoServico({ pedidoId, titulo = "Avalie o serviço", sobre = "", aoEnviar } = {}) {
    if (!document.getElementById("av-css")) { const s = document.createElement("style"); s.id = "av-css"; s.textContent = CSS; document.head.appendChild(s); }
    let nota = 0;
    const ov = document.createElement("div"); ov.className = "av-ov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true");
    ov.innerHTML = `<div class="av-box"><h3>${esc(titulo)}</h3><p>${sobre ? `Como foi o serviço com <strong>${esc(sobre)}</strong>? ` : ""}Sua avaliação passa por moderação antes de ser publicada.</p>
      <div class="av-st" role="radiogroup" aria-label="Nota de 1 a 5">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-n="${n}" role="radio" aria-checked="false" aria-label="${n} estrela${n > 1 ? "s" : ""}">★</button>`).join("")}</div>
      <textarea maxlength="300" placeholder="Comentário (opcional) — seja respeitoso e fale apenas do serviço."></textarea>
      <div class="av-ac"><button type="button" class="av-pul">Agora não</button><button type="button" class="av-env">Enviar</button></div></div>`;
    document.body.appendChild(ov);
    const pintar = () => ov.querySelectorAll("[data-n]").forEach((b) => { const on = Number(b.dataset.n) <= nota; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(Number(b.dataset.n) === nota)); });
    const fechar = () => ov.remove();
    ov.addEventListener("click", async (e) => {
        if (e.target === ov || e.target.closest(".av-pul")) return fechar();
        const st = e.target.closest("[data-n]"); if (st) { nota = Number(st.dataset.n); return pintar(); }
        if (!e.target.closest(".av-env")) return;
        if (!nota) return erro("Escolha de 1 a 5 estrelas.");
        const b = ov.querySelector(".av-env"); b.disabled = true;
        try { await chamarFuncao("avaliarServico", { solicitacaoId: pedidoId, estrelas: nota, comentario: ov.querySelector("textarea").value.trim() }); ok("Obrigado! Sua avaliação foi enviada para moderação."); fechar(); aoEnviar?.(nota); }
        catch (err) { erro(err.message || "Não foi possível enviar a avaliação."); b.disabled = false; }
    });
}
