// ============================================================
// REGRAS FINANCEIRAS DO SERVIDOR — é ela que vale de verdade.
// Deve ser idêntica a config.js/core.js (test/split.test.js confere).
//
// Modelo "diária" v2 (por turno, valores em CENTAVOS inteiros). ORDEM OBRIGATÓRIA DO CÁLCULO:
//   1) Loja paga                = R$ 200,00  (bruto, igual para todos os níveis e meios de pagamento)
//   2) Taxa do Mercado Pago     = bruto × taxa do meio (Pix 0,99% · cartão à vista 4,98% · meio ainda indefinido: 5%)
//   3) Líquido MP               = bruto − taxa MP
//   4) Comissão da plataforma   = líquido MP × % do nível (2 primeiros turnos 0% · Bronze 25% · Prata 20% · Ouro 15% · Platina 10%)
//   5) Líquido do promotor      = líquido MP − comissão   (arredondado para o centavo mais próximo; a sobra fica na comissão)
//   Invariante: promotor + comissão + taxa MP + taxa fixa = total pago pela loja (nada some, nada sobra).
//
// O % do Bronze vem das taxas (comissaoCentavos ÷ diariaCentavos = 25% no padrão) e os demais níveis escalam
// proporcionalmente (Prata = 20/25 etc.); assim o admin continua podendo ajustar a comissão sem mexer no código.
// Estes números também aparecem na landing, no simulador, na oferta do promotor e nos Termos (core.js + config.js espelham este arquivo; `npm test` confere).
//
// DINÂMICO: os valores abaixo são apenas o PADRÃO (semente inicial e referência dos testes).
// Em produção quem manda é o documento `configuracoes/taxas` no Firestore, editado pelo admin
// (PUT /admin/taxas) e lido via lib/taxas.js. Todas as funções recebem `cfg` e, sem ele, usam o PADRÃO.
// ============================================================
const PADRAO = Object.freeze({
  diariaCentavos: 20000,      // loja paga
  comissaoCentavos: 5000,     // retida pela plataforma
  repasseCentavos: 15000,     // vai para a carteira do profissional
  taxaFixaCentavos: 0,        // não há taxa adicional para a loja neste modelo
  horasMin: 4,                // diária: turno mínimo
  horasMax: 7,                // limite estrito por turno (turnos de 4 a 7 horas)
  maxSemana: 3,               // máx. de turnos do mesmo promotor na mesma loja por semana
  versao: 0
});
const VALOR_DIARIA_CENTAVOS = PADRAO.diariaCentavos;
const COMISSAO_PLATAFORMA_CENTAVOS = PADRAO.comissaoCentavos;
const REPASSE_PROFISSIONAL_CENTAVOS = PADRAO.repasseCentavos;
const TAXA_FIXA_CENTAVOS = PADRAO.taxaFixaCentavos;
const HORAS_MIN_TURNO = PADRAO.horasMin;
const HORAS_MAX_TURNO = PADRAO.horasMax;
const MAX_VEZES_SEMANA_LOJA = PADRAO.maxSemana;
const STATUS_QUE_CONTAM = ["aceita", "paga", "concluida"];

if (PADRAO.comissaoCentavos + PADRAO.repasseCentavos !== PADRAO.diariaCentavos) {
  throw new Error("Configuração financeira inconsistente: comissão + repasse deve ser igual à diária.");
}
const PCT_REPASSE = (REPASSE_PROFISSIONAL_CENTAVOS * 100) / VALOR_DIARIA_CENTAVOS; // 75
const PCT_COMISSAO = 100 - PCT_REPASSE;                                             // 25

// ---------- validação das taxas editadas pelo admin ----------
const LIMITES = Object.freeze({
  diariaCentavos: [1000, 500000],   // R$ 10,00 a R$ 5.000,00
  taxaFixaCentavos: [0, 50000],     // R$ 0,00 a R$ 500,00
  horas: [0.5, 12],
  maxSemana: [1, 7]
});
const brlTxt = (c) => `R$ ${(c / 100).toFixed(2).replace(".", ",")}`;

// ---------- OFERTA DA LOJA (valor da diária acima do padrão) ----------
// O padrão (cfg.diariaCentavos, editável pelo admin) é o PISO: a loja pode oferecer mais para atrair promotor, nunca menos.
// Teto = TETO_MULTIPLO × padrão (limitado ao máximo que o admin pode configurar) e passo de R$ 1,00. Comissão, taxa do Mercado Pago e
// repasse escalam proporcionalmente: o % de cada nível não muda, só a base. Espelhado em config.js (OFERTA_*); `npm test` confere.
const OFERTA = Object.freeze({ tetoMultiplo: 5, passoCentavos: 100 });
/** { min, max, passo } da oferta permitida para as taxas vigentes. */
function limitesOferta(cfg = PADRAO) {
  return { min: cfg.diariaCentavos, max: Math.min(LIMITES.diariaCentavos[1], cfg.diariaCentavos * OFERTA.tetoMultiplo), passo: OFERTA.passoCentavos };
}
/**
 * Valida o valor oferecido pela loja. Aceita SÓ número inteiro de centavos (nada de string/NaN/Infinity/negativo/fração).
 * `undefined`/`null` = a loja não mexeu: vale o padrão. Retorna { erro: "", valorCentavos } ou { erro: "mensagem" }.
 */
function validarOferta(v, cfg = PADRAO) {
  const { min, max, passo } = limitesOferta(cfg);
  if (v === undefined || v === null) return { erro: "", valorCentavos: min };
  if (typeof v !== "number" || !Number.isSafeInteger(v)) return { erro: "Valor inválido: informe o valor da diária em reais.", valorCentavos: 0 };
  if (v < min) return { erro: `O valor mínimo da diária é ${brlTxt(min)}. Você pode oferecer esse valor ou mais.`, valorCentavos: 0 };
  if (v > max) return { erro: `O valor máximo por diária é ${brlTxt(max)}. Para valores maiores, fale com o suporte.`, valorCentavos: 0 };
  if (v % passo !== 0) return { erro: "Use valores em reais inteiros (ex.: R$ 250,00).", valorCentavos: 0 };
  return { erro: "", valorCentavos: v };
}
/** Taxas com a diária trocada pelo valor oferecido; a comissão do Bronze escala na mesma proporção (comissão + repasse continua = diária). */
function cfgComValor(cfg, valorCentavos) {
  if (!Number.isSafeInteger(valorCentavos) || valorCentavos <= 0 || valorCentavos === cfg.diariaCentavos) return cfg;
  const comissaoCentavos = Math.round((cfg.comissaoCentavos * valorCentavos) / cfg.diariaCentavos);
  return { ...cfg, diariaCentavos: valorCentavos, comissaoCentavos, repasseCentavos: valorCentavos - comissaoCentavos };
}
const inteiro = (v) => typeof v === "number" && Number.isSafeInteger(v);
const meiaHora = (v) => typeof v === "number" && Number.isFinite(v) && Number.isInteger(v * 2);

/**
 * Valida e normaliza as taxas. Retorna { erro: "", cfg } ou { erro: "mensagem" }.
 * Só aceita NÚMEROS (nada de string), centavos inteiros, e exige comissão + repasse === diária.
 * Campos desconhecidos são ignorados (o cliente não injeta nada no documento).
 */
function validarTaxas(b) {
  if (!b || typeof b !== "object" || Array.isArray(b)) return { erro: "Corpo inválido." };
  const { diariaCentavos: d, comissaoCentavos: c, repasseCentavos: r, taxaFixaCentavos: t, horasMin: hmin, horasMax: hmax, maxSemana: ms } = b;
  for (const [nome, v] of [["diária", d], ["comissão", c], ["repasse", r], ["taxa fixa", t]]) if (!inteiro(v) || v < 0) return { erro: `Valor inválido em "${nome}" (use centavos inteiros, sem negativos).` };
  const [dMin, dMax] = LIMITES.diariaCentavos, [tMin, tMax] = LIMITES.taxaFixaCentavos;
  if (d < dMin || d > dMax) return { erro: `A diária deve ficar entre ${brlTxt(dMin)} e ${brlTxt(dMax)}.` };
  if (t < tMin || t > tMax) return { erro: `A taxa fixa deve ficar entre ${brlTxt(tMin)} e ${brlTxt(tMax)}.` };
  if (r <= 0) return { erro: "O repasse ao profissional precisa ser maior que zero." };
  if (c + r !== d) return { erro: `Comissão (${brlTxt(c)}) + repasse (${brlTxt(r)}) precisa ser igual à diária (${brlTxt(d)}); ${c + r > d ? "sobram" : "faltam"} ${brlTxt(Math.abs(d - c - r))}.` };
  const [hLo, hHi] = LIMITES.horas;
  if (!meiaHora(hmin) || !meiaHora(hmax)) return { erro: "A duração do turno deve ser em horas inteiras ou meias horas (ex.: 4 ou 4,5)." };
  if (hmin < hLo || hmax > hHi) return { erro: `A duração do turno deve ficar entre ${hLo} h e ${hHi} h.` };
  if (hmin > hmax) return { erro: "A duração mínima do turno não pode ser maior que a máxima." };
  const [sLo, sHi] = LIMITES.maxSemana;
  if (!inteiro(ms) || ms < sLo || ms > sHi) return { erro: `O máximo de turnos por semana por loja deve ser um inteiro de ${sLo} a ${sHi}.` };
  return { erro: "", cfg: { diariaCentavos: d, comissaoCentavos: c, repasseCentavos: r, taxaFixaCentavos: t, horasMin: hmin, horasMax: hmax, maxSemana: ms } };
}

const minutosEntre = (entrada, saida) => {
  const ok = (h) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(h || ""));
  if (!ok(entrada) || !ok(saida)) return 0;
  const [h1, m1] = entrada.split(":").map(Number), [h2, m2] = saida.split(":").map(Number);
  return Math.max(0, h2 * 60 + m2 - (h1 * 60 + m1));
};

// ---------- Níveis de confiabilidade (gamificação) ----------
// Regra pedida: Bronze (início) 25% · Prata (30 chamados) 20% · Ouro (+60) 15% · Platina (+100) 10%.
// Interpretação adotada: os números são ACRESCENTADOS a cada degrau (30 → 90 → 190 acumulados).
// Se o negócio quiser limiares absolutos (30/60/100), basta trocar CHAMADOS_PARA_SUBIR por [30, 30, 40].
const CHAMADOS_PARA_SUBIR = [30, 60, 100];
const NIVEIS_BASE = [
  { id: "bronze", nome: "Bronze", comissaoPct: 25 },
  { id: "prata", nome: "Prata", comissaoPct: 20 },
  { id: "ouro", nome: "Ouro", comissaoPct: 15 },
  { id: "platina", nome: "Platina", comissaoPct: 10 }
];
const NIVEIS = NIVEIS_BASE.map((n, i) => ({ ...n, minConcluidos: CHAMADOS_PARA_SUBIR.slice(0, i).reduce((a, b) => a + b, 0) }));
const nivelPorId = (id) => NIVEIS.find((n) => n.id === id) || NIVEIS[0];
const indiceNivel = (id) => Math.max(0, NIVEIS.findIndex((n) => n.id === id));
/** Maior nível cujo mínimo de chamados concluídos já foi atingido. */
const nivelPorConcluidos = (n) => { const c = Math.max(0, Math.floor(Number(n) || 0)); return [...NIVEIS].reverse().find((x) => c >= x.minConcluidos); };
// ---------- Taxas do Mercado Pago e turnos promocionais (FONTE ÚNICA; core.js/config.js espelham) ----------
// Em pontos-base (1 bps = 0,01%): Pix 0,99% = 99 · cartão de crédito à vista 4,98% = 498 · fallback conservador (meio ainda indefinido) 5% = 500.
const TURNOS_SEM_TAXA = 2;                                    // os 2 primeiros turnos do promotor têm comissão 0% (taxa zero promocional)
const MP_TAXAS_BPS = Object.freeze({ pix: 99, cartao: 498, cartao_14d: 448, cartao_30d: 399, indefinido: 500 });   // 14d/30d: só referência
const MP_FALLBACK_BPS = MP_TAXAS_BPS.indefinido;
/** Meio de pagamento a partir do `payment_type_id` do Mercado Pago (ou do rótulo interno). Qualquer outro valor → "indefinido" (fallback de 5%). */
function meioDePagamento(m) {
  const x = String(m || "").toLowerCase();
  if (x === "pix" || x === "bank_transfer") return "pix";
  if (x === "cartao" || x === "credit_card") return "cartao";
  return "indefinido";
}

/**
 * Comissão da plataforma, em centavos, para um nível. O Bronze é a comissão vigente das taxas (editável pelo admin);
 * os demais níveis escalam proporcionalmente (Prata = 20/25 da comissão do Bronze etc.). Com o padrão (R$ 200 / R$ 50),
 * dá exatamente R$ 50 · 40 · 30 · 20.
 */
const comissaoDoNivel = (id, cfg = PADRAO) => Math.round((cfg.comissaoCentavos * nivelPorId(id).comissaoPct) / NIVEIS[0].comissaoPct);
if (comissaoDoNivel("bronze") !== COMISSAO_PLATAFORMA_CENTAVOS) throw new Error("Configuração inconsistente: a comissão do Bronze deve ser igual à comissão padrão.");

/** Comissão da plataforma em pontos-base (2500 = 25%) para um nível, sobre o líquido do Mercado Pago. `semTaxa` = turno promocional (0%). */
const bpsComissao = (id, cfg = PADRAO, semTaxa = false) => semTaxa ? 0 : Math.round((cfg.comissaoCentavos * 10000 * nivelPorId(id).comissaoPct) / (cfg.diariaCentavos * NIVEIS[0].comissaoPct));

/**
 * Divisão da diária (modelo v2). Sempre inteiros; promotor + comissão + taxa MP + taxa fixa === total.
 * `cfg` = taxas vigentes (padrão se omitido). `nivel` define o % da comissão. `bonusCentavos`: bônus de urgência (chamado relâmpago) pago
 * pela loja e repassado INTEGRALMENTE ao profissional (a comissão e a taxa MP incidem só sobre a diária).
 * `opts.meio`: "pix" | "cartao" | "indefinido" (ou o payment_type_id do MP) · `opts.semTaxa`: um dos 2 primeiros turnos (comissão 0%).
 */
function calcularDiaria(cfg = PADRAO, nivel = "bronze", bonusCentavos = 0, opts = {}) {
  const { diariaCentavos: valor, comissaoCentavos: comissaoBase, repasseCentavos: repasseBase, taxaFixaCentavos: taxaFixa } = cfg;
  if (comissaoBase + repasseBase !== valor) throw new Error("Configuração financeira inconsistente: comissão + repasse deve ser igual à diária.");
  const bonus = Number.isInteger(bonusCentavos) && bonusCentavos > 0 ? bonusCentavos : 0;
  const n = nivelPorId(nivel), meio = meioDePagamento(opts.meio), semTaxa = opts.semTaxa === true;
  const mpBps = MP_TAXAS_BPS[meio], taxaMp = Math.round((valor * mpBps) / 10000);          // 1) taxa do Mercado Pago sobre o bruto
  const liquidoMp = valor - taxaMp;                                                           // 2) líquido após o MP
  const cBps = bpsComissao(n.id, cfg, semTaxa);
  const liquidoPromotor = Math.floor((liquidoMp * (10000 - cBps) * 2 + 10000) / 20000);       // 3) líquido do promotor (arredonda meio centavo para cima)
  const comissao = liquidoMp - liquidoPromotor;                                               //    comissão da plataforma = o que sobra do líquido MP
  return {
    valor,
    promotor: liquidoPromotor + bonus,
    comissao,
    royalty: comissao,                 // alias de compatibilidade
    taxaFixa,
    taxaMp,
    taxaMpBps: mpBps,
    meio,
    app: comissao + taxaFixa,          // receita da plataforma (NÃO inclui a taxa do Mercado Pago, que fica com o MP)
    total: valor + taxaFixa + bonus,
    pct: cBps / 100,                   // % da comissão sobre o líquido do MP (25, 20, 15, 10 ou 0)
    bonus,
    nivel: n.id,
    semTaxa,
    liquidoMp,
    comissaoBase,                      // comissão nominal do Bronze nas taxas vigentes (permite reconstruir as taxas congeladas a partir do split)
    modelo: "diaria-v2",
    versaoTaxas: cfg.versao || 0       // qual versão das taxas gerou este split (rastreabilidade)
  };
}

/**
 * Reconstrói as taxas (cfg) que geraram um split já gravado — o pedido guarda o split "congelado" e, no aceite, a comissão
 * passa a depender do nível; este atalho devolve a base (Bronze) para recalcular sem reler as taxas vigentes. null se o split for inválido.
 */
function cfgDoSplit(sp) {
  if (!sp || ![sp.valor, sp.taxaFixa].every(Number.isInteger)) return null;
  const base = Number.isInteger(sp.comissaoBase) ? sp.comissaoBase : Math.round((sp.comissao * NIVEIS[0].comissaoPct) / nivelPorId(sp.nivel).comissaoPct);
  if (!Number.isInteger(base) || base < 0 || base >= sp.valor) return null;
  return { diariaCentavos: sp.valor, comissaoCentavos: base, repasseCentavos: sp.valor - base, taxaFixaCentavos: sp.taxaFixa, versao: sp.versaoTaxas || 0 };
}

/** Compatível com o código antigo: o valor não depende mais da duração (diária fixa). */
function calcularTurno(minutos, cfg = PADRAO) {
  const m = Math.round(minutos);
  if (!Number.isInteger(m) || m <= 0) throw new Error("duração inválida");
  const d = calcularDiaria(cfg);
  return { ...d, minutos: m, horas: m / 60, liquidoPromotor: d.promotor };
}

/** "" se o horário é válido; senão a mensagem de erro. */
function validarTurno(entrada, saida, cfg = PADRAO) {
  const m = minutosEntre(entrada, saida);
  if (m <= 0) return "A saída precisa ser depois da entrada.";
  if (m < cfg.horasMin * 60) return `O turno precisa ter no mínimo ${cfg.horasMin} horas.`;
  if (m > cfg.horasMax * 60) return `O turno pode ter no máximo ${cfg.horasMax} horas.`;
  return "";
}

// ---------- semana (segunda a domingo) ----------
const paraUTC = (iso) => { const [a, m, d] = String(iso).split("-").map(Number); return new Date(Date.UTC(a, m - 1, d)); };
const deUTC = (dt) => dt.toISOString().slice(0, 10);
function limitesSemana(iso) {
  const dt = paraUTC(iso), dow = (dt.getUTCDay() + 6) % 7; // 0 = segunda
  const ini = new Date(dt); ini.setUTCDate(dt.getUTCDate() - dow);
  const fim = new Date(ini); fim.setUTCDate(ini.getUTCDate() + 6);
  return { inicio: deUTC(ini), fim: deUTC(fim) };
}
/** Quantos turnos desse promotor já existem na mesma loja, na semana da data informada. */
function vezesNaSemana(historico, lojaUid, dataIso, ignorarId = "") {
  const { inicio, fim } = limitesSemana(dataIso);
  return historico.filter((t) => t.id !== ignorarId && t.uid === lojaUid && STATUS_QUE_CONTAM.includes(t.status) && t.data >= inicio && t.data <= fim).length;
}

module.exports = {
  PADRAO, LIMITES, OFERTA, limitesOferta, validarOferta, cfgComValor, validarTaxas,
  CHAMADOS_PARA_SUBIR, NIVEIS, nivelPorId, indiceNivel, nivelPorConcluidos, comissaoDoNivel, bpsComissao, cfgDoSplit,
  TURNOS_SEM_TAXA, MP_TAXAS_BPS, MP_FALLBACK_BPS, meioDePagamento,
  VALOR_DIARIA_CENTAVOS, COMISSAO_PLATAFORMA_CENTAVOS, REPASSE_PROFISSIONAL_CENTAVOS, TAXA_FIXA_CENTAVOS,
  HORAS_MIN_TURNO, HORAS_MAX_TURNO, MAX_VEZES_SEMANA_LOJA, STATUS_QUE_CONTAM, PCT_REPASSE, PCT_COMISSAO,
  minutosEntre, calcularDiaria, calcularTurno, validarTurno, limitesSemana, vezesNaSemana
};
