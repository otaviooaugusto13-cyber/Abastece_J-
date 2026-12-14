// Preenche os dados da empresa na página pública de exclusão de conta (script externo: o CSP do servidor bloqueia script inline).
import { EMPRESA, CNPJ_EMPRESA, EMAIL_PRIVACIDADE, WHATSAPP_SUPORTE } from "./config.js";
const $ = (id) => document.getElementById(id);
$("x-responsavel").textContent = EMPRESA.responsavel || EMPRESA.razaoSocial;
$("x-anos").textContent = EMPRESA.retencaoFinanceiraAnos;
$("f-cnpj").textContent = CNPJ_EMPRESA;
const mail = `mailto:${EMAIL_PRIVACIDADE}?subject=${encodeURIComponent("Excluir minha conta")}`;
document.querySelectorAll(".p-email-link").forEach((a) => { a.href = mail; a.textContent = EMAIL_PRIVACIDADE; });
document.querySelectorAll(".p-zap-link").forEach((a) => { a.href = `https://wa.me/${WHATSAPP_SUPORTE}`; });
