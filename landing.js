// Landing: simulador, exemplo de turno, FAQ, Termos e rodapé.
// TODOS os valores vêm de core.js/config.js (a mesma fonte do app, do servidor e dos Termos) e, quando o servidor responde, das taxas vigentes (GET /config/taxas).
import { calcularDiaria, brl, TAXAS, textoTermos, faqLanding, pctBps, ROTULO_MEIO } from "./core.js";
import { iniciarTaxas } from "./taxas.js";
import { NIVEIS, CNPJ_EMPRESA, REGIAO_ATENDIMENTO, MP_TAXAS_BPS, TURNOS_SEM_TAXA, marcadorPendente } from "./config.js";

const $ = (id) => document.getElementById(id);
const nb = (t) => String(t).replace(/\s/g, " ");
const pctTxt = (n) => `${String(n).replace(".", ",")}%`;

// ---------- Simulador ----------
const OPCOES_NIVEL = () => [
    { v: "promo", rot: `Primeiros ${TURNOS_SEM_TAXA} turnos · 0%` },
    ...NIVEIS.map((n) => ({ v: n.id, rot: `${n.nome} · ${pctTxt(calcularDiaria(n.id).pct)}` }))
];
const OPCOES_MEIO = [
    { v: "pix", rot: `Pix · ${pctBps(MP_TAXAS_BPS.pix)}` },
    { v: "cartao", rot: `Cartão de crédito à vista · ${pctBps(MP_TAXAS_BPS.cartao)}` },
    { v: "indefinido", rot: `Ainda não definido · estimativa ${pctBps(MP_TAXAS_BPS.indefinido)}` }
];
function montarSeletores() {
    const guardado = { n: $("calc-nivel").value || "bronze", m: $("calc-meio").value || "pix" };
    $("calc-nivel").innerHTML = OPCOES_NIVEL().map((o) => `<option value="${o.v}">${o.rot}</option>`).join("");
    $("calc-meio").innerHTML = OPCOES_MEIO.map((o) => `<option value="${o.v}">${o.rot}</option>`).join("");
    $("calc-nivel").value = guardado.n; $("calc-meio").value = guardado.m;
}
export function simular(horas, nivelSel, meio) {
    const ok = Number.isFinite(horas) && horas >= TAXAS.horasMin && horas <= TAXAS.horasMax;
    if (!ok) return { ok };
    const promo = nivelSel === "promo";
    return { ok, d: calcularDiaria(promo ? "bronze" : nivelSel, 0, { meio, semTaxa: promo }) };
}
function calcular() {
    const h = parseFloat(String($("calc-valor").value).replace(",", "."));
    $("calc-valor").min = TAXAS.horasMin; $("calc-valor").max = TAXAS.horasMax;
    const r = simular(h, $("calc-nivel").value, $("calc-meio").value);
    $("calc-erro").textContent = `Informe uma duração entre ${TAXAS.horasMin} e ${TAXAS.horasMax} horas.`;
    $("calc-erro").hidden = r.ok;
    $("calc-valor").setAttribute("aria-invalid", r.ok ? "false" : "true");
    $("calc-out").classList.toggle("invalido", !r.ok);
    if (!r.ok) { for (const id of ["calc-total", "calc-mp", "calc-liqmp", "calc-com", "calc-liquido"]) $(id).textContent = "—"; return; }   // fora do intervalo: nada é mostrado como válido
    const d = r.d;
    $("calc-total").textContent = nb(brl(d.total));
    $("calc-mp-rot").textContent = `Taxa do Mercado Pago (${pctBps(d.taxaMpBps)} · ${ROTULO_MEIO[d.meio].split(" (")[0]})`;
    $("calc-mp").textContent = nb(`− ${brl(d.taxaMp)}`);
    $("calc-liqmp").textContent = nb(brl(d.liquidoMp));
    $("calc-com-rot").textContent = `Comissão da plataforma (${pctTxt(d.pct)}${d.semTaxa ? " · taxa zero promocional" : ""})`;
    $("calc-com").textContent = nb(`− ${brl(d.comissao)}`);
    $("calc-liquido").textContent = nb(brl(d.promotor));
}

// ---------- Exemplo ilustrativo de turno (card do topo) ----------
function exemplo() {
    const d = calcularDiaria("bronze", 0, { meio: "pix" });
    document.querySelector('[data-ex="bruto"]').textContent = nb(brl(d.total));
    document.querySelector('[data-ex="liquido"]').textContent = nb(brl(d.promotor));
    $("ex-nota").textContent = `Estimativa para promotor Bronze (comissão ${pctTxt(d.pct)}), pagamento por Pix (taxa MP ${pctBps(d.taxaMpBps)}). Exemplo ilustrativo: loja e pedido fictícios.`;
}

// ---------- FAQ ----------
function faq() {
    $("faq-lista").innerHTML = faqLanding().map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join("");
}

// ---------- Rodapé ----------
function rodape() {
    const pend = marcadorPendente(CNPJ_EMPRESA);
    $("foot-cnpj-v").textContent = CNPJ_EMPRESA; if (pend) $("foot-cnpj-v").classList.add("pendente");
    const reg = REGIAO_ATENDIMENTO.join(", ");
    $("foot-reg").innerHTML = ""; $("foot-reg").append("Região de atendimento: ");
    const sp = document.createElement("span"); sp.textContent = reg; if (marcadorPendente(reg)) sp.className = "pendente"; $("foot-reg").append(sp, " · em expansão");
}

// ---------- Termos (modal) ----------
let perfilTermos = "loja", voltarFoco = null;
function pintarTermos() {
    $("termos-corpo").innerHTML = textoTermos(perfilTermos);
    document.querySelectorAll("#modal-termos [data-perfil]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.perfil === perfilTermos)));
}
function abrirTermos(e) { e?.preventDefault(); voltarFoco = document.activeElement; pintarTermos(); $("modal-termos").hidden = false; document.body.style.overflow = "hidden"; $("modal-termos").querySelector("[data-fechar]").focus(); }
function fecharTermos() { $("modal-termos").hidden = true; document.body.style.overflow = ""; voltarFoco?.focus?.(); }
document.addEventListener("click", (e) => { const t = e.target.closest("[data-termos]"); if (t) abrirTermos(e); });
$("modal-termos").addEventListener("click", (e) => { if (e.target === e.currentTarget || e.target.closest("[data-fechar]")) fecharTermos(); const b = e.target.closest("[data-perfil]"); if (b) { perfilTermos = b.dataset.perfil; pintarTermos(); } });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("modal-termos").hidden) fecharTermos(); });

// ---------- Início ----------
function tudo() { montarSeletores(); calcular(); exemplo(); faq(); rodape(); if (!$("modal-termos").hidden) pintarTermos(); }
for (const id of ["calc-valor", "calc-nivel", "calc-meio"]) $(id).addEventListener("input", calcular);
montarSeletores(); $("calc-nivel").value = "bronze"; $("calc-meio").value = "pix";
iniciarTaxas(tudo);   // roda já com o padrão/cache e de novo se o servidor trouxer taxas diferentes
