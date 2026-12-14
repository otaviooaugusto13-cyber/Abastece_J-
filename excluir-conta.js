// Excluir minha conta (dentro do app) — LGPD art. 18 e exigência da Google Play. Usado pelo painel da loja e pelo do prestador:
// qualquer botão com [data-excluir-conta] abre o diálogo. Regras (o que bloqueia, o que apaga, o que fica anonimizado) são do SERVIDOR
// (server/lib/exclusao-conta.js); aqui só se mostra, se confirma e se reautentica.
import { reauthenticateWithPopup, reauthenticateWithCredential, EmailAuthProvider } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { auth, googleProvider, chamarFuncao, consultar, renovarToken, sairDaConta } from "./firebase.js";
import { esc } from "./core.js";

const FRASE = "EXCLUIR";
const provedores = () => (auth.currentUser?.providerData || []).map((p) => p.providerId);
const usaSenha = () => provedores().includes("password") && !provedores().includes("google.com");

/** Ação destrutiva: confirma a identidade de novo (senha ou Google) ANTES de pedir ao servidor. */
async function reautenticar(senha) {
    const u = auth.currentUser; if (!u) throw Object.assign(new Error("Sua sessão expirou. Entre de novo para continuar."), { code: "sem-sessao" });
    try {
        if (usaSenha()) await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, senha));
        else await reauthenticateWithPopup(u, googleProvider);
    } catch (e) { throw Object.assign(new Error(usaSenha() ? "Senha incorreta. Confira e tente de novo." : "Não foi possível confirmar sua identidade com o Google. Tente de novo."), { code: "reauth-falhou" }); }
    await renovarToken();
}

function dialogo() {
    const voltar = document.activeElement, ov = document.createElement("div");
    ov.className = "app-overlay centro active"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-labelledby", "ex-t");
    ov.innerHTML = `<form class="modal-box dlg-recuperar" novalidate><div class="modal-ico" aria-hidden="true">🗑️</div><h3 id="ex-t">Excluir minha conta</h3><div id="ex-corpo"><p class="muted small" style="margin-top:8px">Carregando…</p></div></form>`;
    const corpo = ov.querySelector("#ex-corpo"), form = ov.querySelector("form");
    const fim = () => { document.removeEventListener("keydown", tecla, true); ov.remove(); if (!document.querySelector(".app-overlay.active")) document.body.classList.remove("no-scroll"); try { voltar?.focus?.(); } catch (e) {} };
    const tecla = (e) => { if (e.key === "Escape") { e.stopPropagation(); fim(); } };
    document.addEventListener("keydown", tecla, true); document.body.appendChild(ov); document.body.classList.add("no-scroll");
    return { corpo, form, fim, ov };
}

function telaInfo(d, info) {
    const { corpo, fim } = d, anos = Number(info.retencaoAnos) || 5;
    const oQue = `<p class="small" style="margin-top:8px"><strong>Esta ação é definitiva e não pode ser desfeita.</strong></p>
        <p class="small" style="margin-top:8px"><strong>O que é apagado:</strong> dados de cadastro e contato, documentos enviados, cartão e dados de recebimento (Pix ou conta), localização, avaliações, mensagens de suporte e notificações.</p>
        <p class="small" style="margin-top:8px"><strong>O que fica guardado, sem identificar você:</strong> registros de serviços, pagamentos, notas e repasses ficam por ${anos} anos, sem nome, documento, endereço ou localização, por obrigação legal e para defesa de direitos. Depois desse prazo, são eliminados.</p>`;
    if (!info.podeExcluir) {
        corpo.innerHTML = `${oQue}<div class="banner mb" role="alert" style="margin-top:12px"><span class="ico" aria-hidden="true">⏳</span><div class="small"><strong>Ainda não dá para excluir.</strong><ul style="margin:6px 0 0 18px">${info.motivos.map((m) => `<li>${esc(m.texto)}</li>`).join("")}</ul></div></div>
            <div class="modal-acoes"><button type="button" class="btn btn-primary" data-fechar-ex>Entendi</button></div>`;
        corpo.querySelector("[data-fechar-ex]").addEventListener("click", fim); return;
    }
    corpo.innerHTML = `${oQue}
        ${usaSenha() ? `<div class="field" style="margin-top:12px"><label for="ex-senha">Sua senha</label><input id="ex-senha" type="password" autocomplete="current-password" maxlength="128"></div>` : `<p class="muted small" style="margin-top:8px">Vamos pedir para você confirmar com a conta Google.</p>`}
        <div class="field" style="margin-top:12px"><label for="ex-frase">Para confirmar, digite ${FRASE}</label><input id="ex-frase" type="text" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="12"></div>
        <p class="msg-erro" id="ex-erro" role="alert"></p>
        <div class="modal-acoes"><button type="submit" class="btn btn-danger" id="ex-ok">Excluir minha conta</button><button type="button" class="btn btn-ghost" data-cancelar>Cancelar</button></div>`;
    corpo.querySelector("[data-cancelar]").addEventListener("click", fim);
    const erro = (m) => { corpo.querySelector("#ex-erro").textContent = m || ""; };
    d.form.addEventListener("submit", async (e) => {
        e.preventDefault(); erro("");
        const frase = corpo.querySelector("#ex-frase").value.trim().toUpperCase(), senha = corpo.querySelector("#ex-senha")?.value || "", ok = corpo.querySelector("#ex-ok");
        if (frase !== FRASE) return erro(`Digite ${FRASE} para confirmar.`);
        if (usaSenha() && !senha) return erro("Digite sua senha.");
        ok.disabled = true; ok.textContent = "Excluindo…";
        try {
            await reautenticar(senha);
            const r = await chamarFuncao("conta/excluir", { confirmacao: frase });
            telaFinal(d, r.retencaoAnos || anos);
        } catch (err) {
            ok.disabled = false; ok.textContent = "Excluir minha conta";
            erro(err.code === "exclusao-bloqueada" ? err.message : err.code === "reauth-falhou" || err.code === "sem-sessao" ? err.message : err.message || "Não foi possível excluir agora. Tente de novo em instantes.");
        }
    });
    corpo.querySelector(usaSenha() ? "#ex-senha" : "#ex-frase").focus();
}

function telaFinal(d, anos) {
    d.ov.setAttribute("aria-labelledby", "ex-t");
    d.corpo.innerHTML = `<p class="small" style="margin-top:8px"><strong>Conta excluída.</strong> Seus dados foram apagados ou anonimizados. Os registros financeiros anonimizados ficam por ${anos} anos e depois são eliminados.</p>
        <p class="muted small" style="margin-top:8px">Se quiser voltar, é só criar uma conta nova.</p>
        <div class="modal-acoes"><button type="button" class="btn btn-primary" id="ex-fim">Fechar</button></div>`;
    const sair = async () => { try { await sairDaConta(); } catch (e) {} location.replace("/"); };
    d.corpo.querySelector("#ex-fim").addEventListener("click", sair); d.corpo.querySelector("#ex-fim").focus();
}

async function abrir() {
    const d = dialogo();
    try { telaInfo(d, await consultar("conta/exclusao")); }
    catch (e) {
        d.corpo.innerHTML = `<p class="msg-erro" role="alert" style="margin-top:8px">${esc(e.message || "Não foi possível carregar agora. Tente de novo em instantes.")}</p><div class="modal-acoes"><button type="button" class="btn btn-ghost" data-fechar-ex>Fechar</button></div>`;
        d.corpo.querySelector("[data-fechar-ex]").addEventListener("click", d.fim);
    }
}

document.addEventListener("click", (e) => { const b = e.target.closest?.("[data-excluir-conta]"); if (b) { e.preventDefault(); abrir(); } });
