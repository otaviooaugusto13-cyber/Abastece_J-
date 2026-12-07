// ============================================================
// ABASTECE JÁ — login por E-MAIL e SENHA nas telas "Sou loja" e "Sou promotor" (mesmo padrão do painel de TI: e-mail, senha, Entrar, "ou", Google)
//   entrar → signInWithEmailAndPassword
//   criar  → createUserWithEmailAndPassword + e-mail de confirmação (o servidor só aceita e-mail verificado; ver acesso.js › telaVerificarEmail)
// Compartilha com o botão do Google o seletor Entrar × Criar e o aceite dos Termos (#check-termos).
// ============================================================
import { $, abrir } from "./ui.js";
import { entrarComEmail, criarContaComEmail, recuperarSenha } from "./firebase.js";
import { gravarModo, gravarTermos } from "./entrada.js";

const EMAIL_OK = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

export const msgEmail = (e, criando = false) => {
    const c = String(e?.code || "");
    if (/invalid-credential|wrong-password|user-not-found|invalid-login-credentials/.test(c)) return "E-mail ou senha incorretos. Se você se cadastrou com o Google, use o botão “Entrar com Google”.";
    if (/email-already-in-use/.test(c)) return "Este e-mail já tem cadastro. Use “Entrar na minha conta”, “Esqueci minha senha” ou entre com o Google.";
    if (/weak-password/.test(c)) return "Senha fraca. Use pelo menos 8 caracteres, misturando letras e números.";
    if (/invalid-email/.test(c)) return "E-mail inválido.";
    if (/too-many-requests/.test(c)) return "Muitas tentativas. Aguarde alguns minutos.";
    if (/network-request-failed/.test(c)) return "Sem conexão com a internet.";
    if (/user-disabled/.test(c)) return "Esta conta foi desativada. Fale com o suporte.";
    if (/operation-not-allowed/.test(c)) return "O login por e-mail e senha não está ativado no Firebase (Authentication › Método de login › E-mail/senha).";
    if (/unauthorized-domain/.test(c)) return "Este endereço não está autorizado no Firebase (Authentication › Configurações › Domínios autorizados).";
    return criando ? "Não foi possível criar a conta agora. Tente de novo." : "Não foi possível entrar agora. Tente de novo.";
};

/** modoAtual: () => "entrar" | "criar" (do seletor de modo da página). */
export function ligarLoginEmail({ modoAtual, validarExtras = null }) {
    const form = $("form-email"); if (!form) return;
    let aguardandoTermos = false;
    const erro = (t = "") => { $("em-erro").textContent = t; $("em-ok").hidden = true; };
    const ok = (t) => { $("em-erro").textContent = ""; $("em-ok").textContent = t; $("em-ok").hidden = false; };
    const ocupar = (v) => { $("btn-email").disabled = v; $("btn-esqueci").disabled = v; $("btn-email-txt").textContent = v ? "Aguarde…" : rotulo(); };
    const rotulo = () => (modoAtual() === "criar" ? "Criar conta com e-mail" : "Entrar com e-mail");
    function aplicar() {
        const criando = modoAtual() === "criar";
        $("em-nome-wrap").hidden = !criando; $("em-senha2-wrap").hidden = !criando; $("btn-esqueci").hidden = criando;
        $("em-senha").autocomplete = criando ? "new-password" : "current-password";
        $("btn-email-txt").textContent = rotulo(); erro();
    }
    document.addEventListener("abastece:modo", aplicar); aplicar();

    $("em-ver").addEventListener("click", () => {
        const ver = $("em-senha").type === "password";
        for (const id of ["em-senha", "em-senha2"]) $(id).type = ver ? "text" : "password";
        $("em-ver").textContent = ver ? "Ocultar" : "Mostrar"; $("em-ver").setAttribute("aria-pressed", String(ver));
    });

    form.addEventListener("submit", async (ev) => {
        ev.preventDefault(); erro();
        const criando = modoAtual() === "criar", email = $("em-email").value.trim(), senha = $("em-senha").value, nome = $("em-nome").value.trim();
        if (!EMAIL_OK.test(email)) return erro("Digite um e-mail válido.");
        if (!senha) return erro("Digite a senha.");
        if (criando) {
            if (nome.length < 3) return erro("Digite seu nome completo.");
            if (senha.length < 8) return erro("A senha precisa ter pelo menos 8 caracteres.");
            if (senha !== $("em-senha2").value) return erro("As senhas não conferem.");
            if (validarExtras && !validarExtras()) return;                                       // campos extras do cadastro (loja: razão social + CNPJ)
            if (!$("check-termos").checked) { aguardandoTermos = true; abrir("sheet-termos"); return; }   // mesmo aceite dos Termos do botão do Google
        }
        ocupar(true); gravarModo(modoAtual()); gravarTermos(criando);
        try { await (criando ? criarContaComEmail({ email, senha, nome }) : entrarComEmail(email, senha)); $("em-senha").value = ""; $("em-senha2").value = ""; }   // a sessão chega pelo onAuthStateChanged da página
        catch (e) { console.warn(e.code || e); erro(msgEmail(e, criando)); }
        finally { ocupar(false); }
    });
    $("btn-aceitar-termos")?.addEventListener("click", () => { if (!aguardandoTermos) return; aguardandoTermos = false; $("check-termos").checked = true; setTimeout(() => form.requestSubmit(), 0); });

    // "Esqueci minha senha": abre uma janela própria (e-mail + enviar) em vez de só mostrar um erro quando o campo está vazio.
    $("btn-esqueci").addEventListener("click", () => { erro(); abrirRecuperacao($("em-email").value.trim()); });
}

/** Janela de recuperação de senha (loja e promotor): pede o e-mail e dispara o link de redefinição do Firebase. A resposta é sempre a mesma (não revela se o e-mail existe). */
function abrirRecuperacao(emailInicial = "") {
    const voltar = document.activeElement, ov = document.createElement("div");
    ov.className = "app-overlay centro active"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-labelledby", "rec-t");
    ov.innerHTML = `<form class="modal-box dlg-recuperar" novalidate><div class="modal-ico" aria-hidden="true">🔑</div><h3 id="rec-t">Recuperar senha</h3>
        <p class="muted small" id="rec-sub" style="margin-top:8px">Digite o e-mail do seu cadastro. Enviaremos um link para você criar uma nova senha.</p>
        <div class="field" id="rec-campo"><label for="rec-email">E-mail</label><input id="rec-email" type="email" inputmode="email" autocomplete="username" maxlength="120" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="voce@email.com"></div>
        <p class="msg-erro" id="rec-erro" role="alert"></p><p class="msg-ok" id="rec-ok" role="status" hidden></p>
        <div class="modal-acoes"><button type="submit" class="btn btn-primary" id="rec-enviar">Enviar link</button><button type="button" class="btn btn-ghost" id="rec-fechar">Cancelar</button></div></form>`;
    const q = (id) => ov.querySelector(`#${id}`);
    const fim = () => { document.removeEventListener("keydown", tecla, true); ov.remove(); if (!document.querySelector(".app-overlay.active")) document.body.classList.remove("no-scroll"); try { voltar?.focus?.(); } catch (e) {} };
    const tecla = (e) => { if (e.key === "Escape") { e.stopPropagation(); fim(); } };
    q("rec-email").value = EMAIL_OK.test(emailInicial) ? emailInicial : "";
    q("rec-fechar").addEventListener("click", fim);
    ov.addEventListener("click", (e) => { if (e.target === ov) fim(); });
    q("rec-email").addEventListener("input", () => { q("rec-erro").textContent = ""; });
    ov.querySelector("form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        if (q("rec-enviar").dataset.enviado) return fim();
        const email = q("rec-email").value.trim();
        if (!EMAIL_OK.test(email)) { q("rec-erro").textContent = "Digite um e-mail válido."; q("rec-email").focus(); return; }
        q("rec-enviar").disabled = true; q("rec-enviar").textContent = "Enviando…"; q("rec-erro").textContent = "";
        try {
            await recuperarSenha(email);
            q("rec-campo").hidden = true; q("rec-sub").hidden = true; q("rec-ok").hidden = false;
            q("rec-ok").textContent = `Pronto! Se existir uma conta com ${email}, enviamos um link para criar uma nova senha. Olhe também a caixa de spam. Quem entra só com o Google não tem senha: use “Entrar com Google”.`;
            q("rec-enviar").dataset.enviado = "1"; q("rec-enviar").textContent = "Fechar"; q("rec-fechar").hidden = true;
        } catch (e) { console.warn(e.code || e); q("rec-erro").textContent = msgEmail(e); q("rec-enviar").textContent = "Enviar link"; }
        finally { q("rec-enviar").disabled = false; q("rec-enviar").focus(); }
    });
    document.addEventListener("keydown", tecla, true); document.body.appendChild(ov); document.body.classList.add("no-scroll"); q("rec-email").focus();
}
