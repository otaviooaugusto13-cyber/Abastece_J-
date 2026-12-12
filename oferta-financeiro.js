// Transparência financeira do PRESTADOR: quadro "Quanto você recebe".
// Só exibição: os números vêm de core.js (espelho exato de server/split.js) e, depois do pagamento da loja, do próprio servidor (valor líquido exato).
//
// ANTES do pagamento (pagamentoStatus "pending"): só ESTIMATIVA, alinhada ao pior cenário (cartão) — o destaque e a tabela usam o MESMO número, sem diferença de centavos.
//   A tabela mostra valor bruto, dedução estimada do meio de pagamento, taxa de intermediação e líquido estimado; o detalhamento interno da plataforma (percentual por nível etc.)
//   fica para o comprovante do serviço confirmado.
// DEPOIS do pagamento ("paid"): identifica o meio que a loja usou (pix | credit_card), esconde a coluna do outro, tira o "a partir de" e mostra o líquido EXATO.
import { calcularDiaria, brl, esc, pctBps } from "./core.js";
import { LIBERACAO_DIAS, MP_TAXAS_BPS } from "./config.js";

const ROTULO_METODO = { pix: "Pix", credit_card: "Cartão de crédito à vista" };
const PRAZO = `Depois do check-out validado (QR Code + foto da gôndola) e da <strong>aprovação do serviço pelo gerente do estabelecimento</strong>, o repasse líquido é enviado à chave Pix ou conta bancária que você cadastrou.`;

/** "pix" | "cartao" para o cálculo; null se o meio usado não é um dos dois (a tela cai no cenário conservador). */
const meioCalculo = (m) => (m === "pix" ? "pix" : m === "credit_card" ? "cartao" : null);

/**
 * HTML do quadro. `o` = { nivelId, semTaxa, bonusCentavos, restantesSemTaxa, valorCentavos, pagamentoStatus, pagamentoMetodo, valorPromotorCentavos, taxaMpCentavos, comissaoCentavos }.
 */
export function detalheFinanceiro({ nivelId = "bronze", semTaxa = false, bonusCentavos = 0, restantesSemTaxa = 0, valorCentavos, pagamentoStatus = "pending", pagamentoMetodo = null, valorPromotorCentavos = null, taxaMpCentavos = null, comissaoCentavos = null } = {}) {
    const pago = pagamentoStatus === "paid", meio = pago ? meioCalculo(pagamentoMetodo) : null;
    const linha = (rot, v, cls = "") => `<tr class="${cls}"><th scope="row">${rot}</th><td>${v}</td></tr>`;
    const promo = semTaxa ? `<p class="small muted mt">🎉 Este é um dos seus ${restantesSemTaxa > 0 ? `${restantesSemTaxa} turnos` : "primeiros turnos"} com taxa de intermediação zero.</p>` : "";

    if (pago) {
        // Valor EXATO: o servidor gravou o líquido e as taxas reais do pagamento confirmado. Sem "a partir de", sem coluna do meio não usado.
        const calc = calcularDiaria(nivelId, bonusCentavos, { meio: meio || "indefinido", semTaxa, valorCentavos });
        const liquido = Number.isInteger(valorPromotorCentavos) ? valorPromotorCentavos : calc.promotor;
        const taxaMp = Number.isInteger(taxaMpCentavos) ? taxaMpCentavos : calc.taxaMp, comissao = Number.isInteger(comissaoCentavos) ? comissaoCentavos : calc.comissao;
        const rotMeio = ROTULO_METODO[pagamentoMetodo] || "Mercado Pago";
        return `<div class="card flat mb fin-oferta" id="fin-oferta" data-pagamento="paid" data-metodo="${esc(pagamentoMetodo || "")}">
        <h4 class="highlight mb">Quanto você recebe</h4>
        <p class="fin-destaque"><span>Repasse líquido</span><strong>${brl(liquido)}</strong><small>Pagamento do estabelecimento confirmado · ${esc(rotMeio)}</small></p>
        <table class="fin-tab">
            <thead><tr><th scope="col"></th><th scope="col">${esc(rotMeio)}</th></tr></thead>
            <tbody>
                ${linha("Valor bruto da oportunidade", brl(calc.valor))}
                ${linha("Taxa do meio de pagamento", `− ${brl(taxaMp)}`, "neg")}
                ${linha("Taxa de intermediação da plataforma", `− ${brl(comissao)}`, "neg")}
                ${calc.bonus ? linha("Bônus de urgência", `+ ${brl(calc.bonus)}`) : ""}
                ${linha("Repasse líquido", brl(liquido), "total")}
            </tbody>
        </table>${promo}
        <p class="small muted mt"><strong>Como o repasse acontece:</strong> o valor já está em custódia na plataforma. ${PRAZO}</p>
    </div>`;
    }

    // Antes do pagamento: estimativa pelo pior cenário (cartão). Destaque e tabela usam o mesmo objeto → mesmos centavos.
    const e = calcularDiaria(nivelId, bonusCentavos, { meio: "cartao", semTaxa, valorCentavos });
    return `<div class="card flat mb fin-oferta" id="fin-oferta" data-pagamento="pending">
        <h4 class="highlight mb">Quanto você recebe</h4>
        <p class="fin-destaque"><span>Valor estimado</span><strong>até ${brl(e.promotor)}</strong><small>Sujeito às taxas do meio de pagamento escolhido pelo estabelecimento contratante</small></p>
        <table class="fin-tab">
            <thead><tr><th scope="col"></th><th scope="col">Estimativa</th></tr></thead>
            <tbody>
                ${linha("Valor bruto da oportunidade", brl(e.valor))}
                ${linha(`Taxa do meio de pagamento <small>(estimada em até ${pctBps(MP_TAXAS_BPS.cartao)}; no Pix é menor)</small>`, `− ${brl(e.taxaMp)}`, "neg")}
                ${linha("Taxa de intermediação da plataforma", `− ${brl(e.comissao)}`, "neg")}
                ${e.bonus ? linha("Bônus de urgência", `+ ${brl(e.bonus)}`) : ""}
                ${linha("Valor líquido estimado (até)", brl(e.promotor), "total")}
            </tbody>
        </table>${promo}
        <p class="small muted mt">Esta é uma estimativa pelo cenário de maior taxa. Quando o estabelecimento pagar, mostramos aqui o <strong>repasse líquido exato</strong>, conforme o meio usado (Pix ou cartão). ${PRAZO}</p>
    </div>`;
}

/** Linha curta para cartões de agenda/carteira. Estimativa só com "até"; repasse exato só com pagamento confirmado. */
export function textoRecebimento(t, estimativaCentavos) {
    if (t?.pagamentoStatus === "paid" && Number.isInteger(t.valorPromotorCentavos)) return `Repasse líquido de ${brl(t.valorPromotorCentavos)}`;
    return `Receba até ${brl(estimativaCentavos)} (sujeito às taxas do meio de pagamento)`;
}
