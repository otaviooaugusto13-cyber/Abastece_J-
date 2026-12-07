// Cadastro da LOJA: Nome fantasia / Razão social + CNPJ (obrigatórios). O servidor valida de novo (POST /cadastro/loja).
// Os dados ficam só na sessão do navegador (sessionStorage) durante o login (e-mail ou Google) e são enviados no cadastro; depois somem.
import { $ } from "./ui.js";
import { mascaraCNPJ, cnpjValido, soDigitos } from "./core.js";

const CHAVE = "abastece_loja_dados";
const ler = () => { try { return JSON.parse(sessionStorage.getItem(CHAVE) || "null"); } catch (e) { return null; } };
export const dadosLojaSalvos = () => { const d = ler(); return d && d.razaoSocial && d.cnpj ? d : null; };
export const gravarDadosLoja = (d) => { try { sessionStorage.setItem(CHAVE, JSON.stringify(d)); } catch (e) { /* modo privado: o app pede de novo */ } };
export const limparDadosLoja = () => { try { sessionStorage.removeItem(CHAVE); } catch (e) {} };

/** { erro, razaoSocial, cnpj } — CNPJ com 14 dígitos e dígitos verificadores válidos. */
export function validarDadosLoja(razao, cnpjTxt) {
    const razaoSocial = String(razao || "").replace(/\s+/g, " ").trim(), cnpj = soDigitos(cnpjTxt);
    if (razaoSocial.length < 3) return { erro: "Informe o nome fantasia ou a razão social da loja.", campo: "razao" };
    if (cnpj.length !== 14) return { erro: "O CNPJ precisa ter 14 dígitos.", campo: "cnpj" };
    if (!cnpjValido(cnpj)) return { erro: "CNPJ inválido. Confira os dígitos.", campo: "cnpj" };
    return { erro: "", razaoSocial, cnpj };
}

/** Liga a máscara do CNPJ nos campos do formulário de criar conta (#em-razao, #em-cnpj). Sem esses campos (página do promotor), não faz nada. */
export function ligarCamposLoja() {
    const c = $("em-cnpj"); if (!c) return;
    c.addEventListener("input", () => { c.value = mascaraCNPJ(c.value); });
    const d = ler(); if (d) { $("em-razao").value = d.razaoSocial; c.value = mascaraCNPJ(d.cnpj); }
}
/** Valida o que está digitado no formulário; mostra o erro em #em-loja-erro e guarda os dados na sessão. Devolve true se pode seguir. */
export function exigirCamposLoja() {
    if (!$("em-cnpj")) return true;
    const r = validarDadosLoja($("em-razao").value, $("em-cnpj").value);
    $("em-loja-erro").textContent = r.erro;
    for (const [id, quebra] of [["em-razao", r.campo === "razao"], ["em-cnpj", r.campo === "cnpj"]]) $(id).classList.toggle("invalido", quebra);
    if (r.erro) { $(r.campo === "razao" ? "em-razao" : "em-cnpj").focus(); return false; }
    gravarDadosLoja({ razaoSocial: r.razaoSocial, cnpj: r.cnpj }); return true;
}

/**
 * Conta sem os dados da loja (ex.: entrou com o Google em "Entrar" e escolheu criar a conta na hora): pergunta agora.
 * Resolve com { razaoSocial, cnpj } ou null se a pessoa cancelar.
 */
export function pedirDadosLoja() {
    const salvos = dadosLojaSalvos(); if (salvos) return Promise.resolve(salvos);
    return new Promise((resolve) => {
        const ov = document.createElement("div"), voltar = document.activeElement;
        ov.className = "app-overlay centro active"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-labelledby", "dl-t");
        ov.innerHTML = `<form class="modal-box dlg-recuperar" novalidate><div class="modal-ico" aria-hidden="true">🏪</div><h3 id="dl-t">Dados da sua loja</h3>
            <p class="muted small" style="margin-top:8px">Para criar a conta precisamos do nome da loja e do CNPJ. A nota de serviço sai em nome deles.</p>
            <div class="field"><label for="dl-razao">Nome fantasia / Razão social</label><input id="dl-razao" type="text" maxlength="160" autocomplete="organization"></div>
            <div class="field"><label for="dl-cnpj">CNPJ</label><input id="dl-cnpj" type="text" inputmode="numeric" maxlength="18" placeholder="00.000.000/0000-00" autocomplete="off"></div>
            <p class="msg-erro" id="dl-erro" role="alert"></p>
            <div class="modal-acoes"><button type="submit" class="btn btn-primary">Continuar</button><button type="button" class="btn btn-ghost" data-cancelar>Cancelar</button></div></form>`;
        const fim = (v) => { document.removeEventListener("keydown", tecla, true); ov.remove(); if (!document.querySelector(".app-overlay.active")) document.body.classList.remove("no-scroll"); try { voltar?.focus?.(); } catch (e) {} resolve(v); };
        const tecla = (e) => { if (e.key === "Escape") { e.stopPropagation(); fim(null); } };
        ov.querySelector("#dl-cnpj").addEventListener("input", (e) => { e.target.value = mascaraCNPJ(e.target.value); });
        ov.querySelector("[data-cancelar]").addEventListener("click", () => fim(null));
        ov.querySelector("form").addEventListener("submit", (e) => {
            e.preventDefault();
            const r = validarDadosLoja(ov.querySelector("#dl-razao").value, ov.querySelector("#dl-cnpj").value);
            if (r.erro) { ov.querySelector("#dl-erro").textContent = r.erro; return; }
            const d = { razaoSocial: r.razaoSocial, cnpj: r.cnpj }; gravarDadosLoja(d); fim(d);
        });
        document.addEventListener("keydown", tecla, true); document.body.appendChild(ov); document.body.classList.add("no-scroll"); ov.querySelector("#dl-razao").focus();
    });
}
