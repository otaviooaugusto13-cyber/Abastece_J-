// Transparência financeira do PROMOTOR: quadro "quanto você recebe" (mostrado ANTES do botão de aceitar) e aviso do vínculo com o Mercado Pago.
// Só exibição: os números vêm de core.js (espelho exato de server/split.js). Quem calcula e credita de verdade é o servidor.
import { calcularDiaria, brl, esc, pctBps, fmtDataHora } from "./core.js";
import { LIBERACAO_DIAS, MP_OAUTH_VALIDADE_MESES, MP_TAXAS_BPS, NIVEIS } from "./config.js";

const pctTxt = (n) => `${String(Math.round(n * 100) / 100).replace(".", ",")}%`;
const nome = (id) => NIVEIS.find((n) => n.id === id)?.nome || "Bronze";

/**
 * HTML do detalhamento de uma oferta. `o` = { nivelId, semTaxa, bonusCentavos, liberacaoDias, restantesSemTaxa }.
 * A loja escolhe Pix ou cartão só no pagamento, então mostramos os DOIS cenários e destacamos o piso (estimativa conservadora de 5%).
 */
export function detalheFinanceiro({ nivelId = "bronze", semTaxa = false, bonusCentavos = 0, liberacaoDias = LIBERACAO_DIAS, restantesSemTaxa = 0, valorCentavos } = {}) {
    const pix = calcularDiaria(nivelId, bonusCentavos, { meio: "pix", semTaxa, valorCentavos }), cartao = calcularDiaria(nivelId, bonusCentavos, { meio: "cartao", semTaxa, valorCentavos }), piso = calcularDiaria(nivelId, bonusCentavos, { meio: "indefinido", semTaxa, valorCentavos });
    const rotPlat = semTaxa ? `Taxa da plataforma (Abastece Já) · 0% — turno promocional` : `Taxa da plataforma (Abastece Já) · ${pctTxt(pix.pct)} (${esc(nome(nivelId))})`;
    const l = (rot, a, b, cls = "") => `<tr class="${cls}"><th scope="row">${rot}</th><td>${a}</td><td>${b}</td></tr>`;
    return `<div class="card flat mb fin-oferta" id="fin-oferta">
        <h4 class="highlight mb">Quanto você recebe</h4>
        <p class="fin-destaque"><span>Valor líquido a receber</span><strong>a partir de ${brl(piso.promotor)}</strong><small>${brl(cartao.promotor)} no cartão · ${brl(pix.promotor)} no Pix</small></p>
        <table class="fin-tab">
            <thead><tr><th scope="col"></th><th scope="col">Pix</th><th scope="col">Cartão à vista</th></tr></thead>
            <tbody>
                ${l("Valor bruto da diária", brl(pix.valor), brl(cartao.valor))}
                ${l(`Taxa do Mercado Pago <small>(${pctBps(MP_TAXAS_BPS.pix)} no Pix · ${pctBps(MP_TAXAS_BPS.cartao)} no cartão)</small>`, `− ${brl(pix.taxaMp)}`, `− ${brl(cartao.taxaMp)}`, "neg")}
                ${l(`${rotPlat} <small>sobre o que sobra após o Mercado Pago</small>`, `− ${brl(pix.comissao)}`, `− ${brl(cartao.comissao)}`, "neg")}
                ${pix.bonus ? l("Bônus de urgência (100% seu)", `+ ${brl(pix.bonus)}`, `+ ${brl(cartao.bonus)}`) : ""}
                ${l("Valor líquido a receber", brl(pix.promotor), brl(cartao.promotor), "total")}
            </tbody>
        </table>
        ${semTaxa ? `<p class="small muted mt">🎉 Este é um dos seus ${restantesSemTaxa > 0 ? `${restantesSemTaxa} turnos` : "primeiros turnos"} com taxa zero da plataforma.</p>` : ""}
        <p class="small muted mt"><strong>Prazo de repasse:</strong> depois do check-out validado (QR Code + foto da gôndola) e do pagamento da loja, o líquido é creditado automaticamente na sua carteira e fica disponível para saque por Pix após ${liberacaoDias} dia(s) de carência. A loja escolhe Pix ou cartão no pagamento; a estimativa de 5% cobre o pior caso.</p>
    </div>`;
}

/**
 * Aviso do vínculo OAuth com o Mercado Pago. `vinculo` = { status: "ativo" | "expirado" | "revogado", expiraEm: Timestamp | ISO | ms } ou nada (nunca vinculou).
 * O token vale ${MP_OAUTH_VALIDADE_MESES} meses: avisa 30 dias antes e mostra "vencido" depois. Devolve { html, nivel: "ok" | "aviso" | "erro" }.
 */
export function avisoMercadoPago(vinculo, agora = Date.now()) {
    const ms = (v) => (v?.toMillis ? v.toMillis() : v?.seconds ? v.seconds * 1000 : v ? Date.parse(v) || Number(v) || 0 : 0);
    const exp = ms(vinculo?.expiraEm), dias = exp ? Math.ceil((exp - agora) / 86_400_000) : null;
    const btn = (t) => `<button type="button" class="btn btn-ghost btn-sm mt" data-mp-vincular>${t}</button>`;
    const base = `Para receber a divisão (split) <strong>automaticamente na sua conta</strong>, é preciso vincular sua conta do Mercado Pago por autorização (OAuth). O vínculo vale ${MP_OAUTH_VALIDADE_MESES} meses e precisa ser renovado.`;
    if (!vinculo || !vinculo.status || vinculo.status === "revogado") return { nivel: "aviso", html: `<div class="banner mb"><span class="ico">🔗</span><div><strong>Vincule sua conta do Mercado Pago</strong><br><span class="muted small">${base} Enquanto isso, seus ganhos ficam na carteira da plataforma e são sacados por Pix.</span><br>${btn("Vincular Mercado Pago")}</div></div>` };
    if (vinculo.status === "expirado" || (exp && dias <= 0)) return { nivel: "erro", html: `<div class="banner red mb"><span class="ico">⚠️</span><div><strong>Vínculo com o Mercado Pago vencido</strong><br><span class="muted small">A autorização expirou${exp ? ` em ${fmtDataHora(exp)}` : ""}. Renove para voltar a receber o split automático; até lá o valor fica na carteira e é sacado por Pix.</span><br>${btn("Renovar vínculo")}</div></div>` };
    if (exp && dias <= 30) return { nivel: "aviso", html: `<div class="banner mb"><span class="ico">⏳</span><div><strong>Seu vínculo com o Mercado Pago vence em ${dias} dia(s)</strong><br><span class="muted small">Renove antes de ${fmtDataHora(exp)} para não interromper o split automático.</span><br>${btn("Renovar agora")}</div></div>` };
    return { nivel: "ok", html: `<div class="banner mb"><span class="ico">✅</span><div><strong>Mercado Pago vinculado</strong><br><span class="muted small">Split automático ativo${exp ? ` · autorização válida até ${fmtDataHora(exp)}` : ""}. Avisamos 30 dias antes do vencimento (validade de ${MP_OAUTH_VALIDADE_MESES} meses).</span></div></div>` };
}
