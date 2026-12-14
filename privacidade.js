// Preenche os dados da empresa na Política de Privacidade (antes era um <script type="module"> inline, bloqueado pelo CSP do servidor).
import { EMPRESA, CNPJ_EMPRESA, EMAIL_PRIVACIDADE, WHATSAPP_SUPORTE, marcadorPendente } from "./config.js";
const $ = (id) => document.getElementById(id);
for (const el of [$("p-cnpj"), $("f-cnpj")]) { if (!el) continue; el.textContent = CNPJ_EMPRESA; if (marcadorPendente(CNPJ_EMPRESA)) el.classList.add("pendente"); }
$("p-razao").textContent = EMPRESA.razaoSocial; $("p-cidade").textContent = EMPRESA.cidade;
const mail = `mailto:${EMAIL_PRIVACIDADE}?subject=${encodeURIComponent("Privacidade — pedido de titular (LGPD)")}`;
$("p-email").textContent = EMAIL_PRIVACIDADE; $("p-email").href = mail;
document.querySelectorAll(".p-email-link").forEach((a) => { a.href = mail; a.textContent = EMAIL_PRIVACIDADE; });
document.querySelectorAll(".p-zap-link").forEach((a) => { a.href = `https://wa.me/${WHATSAPP_SUPORTE}`; });
document.querySelectorAll(".p-retencao").forEach((el) => { el.textContent = EMPRESA.retencaoFinanceiraAnos; });
