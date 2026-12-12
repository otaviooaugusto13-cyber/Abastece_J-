// Regras de CANCELAMENTO com estorno (custódia). Valores editáveis pelo Root (configuracoes/cancelamento) — os padrões vêm de lib/config.js.
//   Cancelamento pelo PRESTADOR             → estorno TOTAL à loja + perda temporária de prioridade do prestador (bloqueio de novas oportunidades).
//   Cancelamento tardio / ausência da LOJA  → estorno PARCIAL: fica retida a taxa de deslocamento (repassada ao prestador) + taxa operacional (plataforma).
//   Cancelamento da loja com antecedência   → estorno total.
const { Falha } = require("./erros");

const LIMITES = Object.freeze({ deslocamentoCentavos: [0, 50_000], operacionalBps: [0, 5_000], bloqueioHoras: [0, 720] });

function criarCancelamento({ db, FieldValue, C }) {
  const ref = db.collection("configuracoes").doc("cancelamento");
  const padrao = () => ({ deslocamentoCentavos: C.CANCELAMENTO.DESLOCAMENTO_CENTAVOS, operacionalBps: C.CANCELAMENTO.OPERACIONAL_BPS, bloqueioHoras: C.CANCELAMENTO.BLOQUEIO_PRESTADOR_HORAS });
  const inteiro = (v) => typeof v === "number" && Number.isSafeInteger(v);

  async function obter() {
    const d = (await ref.get()).data() || {}, p = padrao();
    return { deslocamentoCentavos: inteiro(d.deslocamentoCentavos) ? d.deslocamentoCentavos : p.deslocamentoCentavos, operacionalBps: inteiro(d.operacionalBps) ? d.operacionalBps : p.operacionalBps,
      bloqueioHoras: inteiro(d.bloqueioHoras) ? d.bloqueioHoras : p.bloqueioHoras, versao: d.versao || 0, atualizadoEm: d.atualizadoEm?.toDate?.().toISOString?.() || null, atualizadoPor: d.atualizadoPor || "" };
  }
  function validar(b) {
    if (!b || typeof b !== "object") return { erro: "Corpo inválido." };
    for (const [k, [lo, hi]] of Object.entries(LIMITES)) if (!inteiro(b[k]) || b[k] < lo || b[k] > hi) return { erro: `Valor inválido em "${k}": use inteiros de ${lo} a ${hi}.` };
    return { erro: "", cfg: { deslocamentoCentavos: b.deslocamentoCentavos, operacionalBps: b.operacionalBps, bloqueioHoras: b.bloqueioHoras } };
  }
  async function salvar(cfg, { ator, versaoEsperada }) {
    return db.runTransaction(async (tx) => {
      const atual = (await tx.get(ref)).data() || {}, v = atual.versao || 0;
      if (versaoEsperada !== undefined && versaoEsperada !== v) throw new Falha(409, "As regras de cancelamento mudaram desde que você abriu a tela. Recarregue.", "cancelamento-desatualizado");
      tx.set(ref, { ...cfg, versao: v + 1, atualizadoEm: FieldValue.serverTimestamp(), atualizadoPor: ator });
      return { antes: atual, depois: { ...cfg, versao: v + 1 } };
    });
  }
  /**
   * Retenção do estorno parcial (centavos inteiros). Taxa de deslocamento: nunca passa do líquido do prestador. Taxa operacional: % do valor pago.
   * A soma é limitada a (total − R$ 1,00): sempre sobra algo a devolver. Devolve { promotorCentavos, plataformaCentavos, totalRetidoCentavos, devolverCentavos }.
   */
  function calcular(split, cfg) {
    const total = split.total, desloc = Math.min(cfg.deslocamentoCentavos, split.promotor), oper = Math.round((total * cfg.operacionalBps) / 10_000);
    let retido = Math.min(desloc + oper, Math.max(0, total - 100));
    const promotor = Math.min(desloc, retido), plataforma = retido - promotor;
    return { promotorCentavos: promotor, plataformaCentavos: plataforma, totalRetidoCentavos: retido, devolverCentavos: total - retido };
  }
  return { obter, validar, salvar, calcular, padrao };
}
module.exports = { criarCancelamento, LIMITES };
