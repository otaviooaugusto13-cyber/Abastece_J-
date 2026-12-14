// Funções puras (sem DOM, sem Firebase): dinheiro, validação, formatação.
// Testadas em node: `node test/split.test.js`
import { NIVEIS, GEO_RAIO_METROS, CANCELAMENTO_TARDIO_HORAS, MULTAS_CENTAVOS, LIBERACAO_DIAS, TURNOS_SEM_TAXA, MP_TAXAS_BPS, CNPJ_EMPRESA, REGIAO_ATENDIMENTO, TREINAMENTO_TEMPO_MEDIO, EMAIL_PRIVACIDADE, WHATSAPP_SUPORTE, VALOR_DIARIA_CENTAVOS, OFERTA_TETO_MULTIPLO, OFERTA_PASSO_CENTAVOS, DIARIA_MAX_CENTAVOS, COMISSAO_PLATAFORMA_CENTAVOS, REPASSE_PROFISSIONAL_CENTAVOS, TAXA_FIXA_CENTAVOS, HORAS_MIN_TURNO, HORAS_MAX_TURNO, MAX_VEZES_SEMANA_LOJA, IDADE_MINIMA, IDADE_MAIORIDADE } from "./config.js";

// ---------- Taxas vigentes (DINÂMICAS) ----------
// Começam no padrão de config.js (o app abre mesmo offline) e são substituídas pelo que o servidor devolve em
// GET /config/taxas (ver taxas.js). Objeto único e mutável: todo módulo que importa TAXAS enxerga a mudança.
export const TAXAS = {
    diariaCentavos: VALOR_DIARIA_CENTAVOS, comissaoCentavos: COMISSAO_PLATAFORMA_CENTAVOS, repasseCentavos: REPASSE_PROFISSIONAL_CENTAVOS,
    taxaFixaCentavos: TAXA_FIXA_CENTAVOS, horasMin: HORAS_MIN_TURNO, horasMax: HORAS_MAX_TURNO, maxSemana: MAX_VEZES_SEMANA_LOJA, versao: 0,
    ofertaMinCentavos: VALOR_DIARIA_CENTAVOS, ofertaMaxCentavos: Math.min(DIARIA_MAX_CENTAVOS, VALOR_DIARIA_CENTAVOS * OFERTA_TETO_MULTIPLO), ofertaPassoCentavos: OFERTA_PASSO_CENTAVOS
};
/** Aplica taxas vindas do servidor. Ignora (e devolve false) qualquer coisa incoerente — melhor manter o valor anterior do que exibir lixo. */
export function aplicarTaxas(t) {
    const k = ["diariaCentavos", "comissaoCentavos", "repasseCentavos", "taxaFixaCentavos", "horasMin", "horasMax", "maxSemana"];
    if (!t || !k.every((x) => Number.isFinite(t[x]) && t[x] >= 0)) return false;
    if (t.comissaoCentavos + t.repasseCentavos !== t.diariaCentavos || t.horasMin > t.horasMax) return false;
    // faixa da oferta: usa a do servidor se vier coerente; senão deriva do padrão (nunca deixa a loja sem piso/teto)
    const passo = Number.isInteger(t.ofertaPassoCentavos) && t.ofertaPassoCentavos > 0 ? t.ofertaPassoCentavos : OFERTA_PASSO_CENTAVOS;
    const min = Number.isInteger(t.ofertaMinCentavos) && t.ofertaMinCentavos > 0 ? t.ofertaMinCentavos : t.diariaCentavos;
    const max = Number.isInteger(t.ofertaMaxCentavos) && t.ofertaMaxCentavos >= min ? t.ofertaMaxCentavos : Math.min(DIARIA_MAX_CENTAVOS, t.diariaCentavos * OFERTA_TETO_MULTIPLO);
    Object.assign(TAXAS, Object.fromEntries(k.map((x) => [x, t[x]])), { versao: Number(t.versao) || 0, ofertaMinCentavos: min, ofertaMaxCentavos: max, ofertaPassoCentavos: passo });
    return true;
}

// ---------- Dinheiro (sempre em CENTAVOS inteiros) ----------
export const reaisParaCentavos = (v) => {
    if (typeof v === "string") v = v.replace(/\./g, "").replace(",", ".");
    const n = Math.round(Number(v) * 100);
    return Number.isFinite(n) ? n : 0;
};

export const minutosEntre = (entrada, saida) => {
    const ok = (h) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(h || ""));
    if (!ok(entrada) || !ok(saida)) return 0;
    const [h1, m1] = entrada.split(":").map(Number), [h2, m2] = saida.split(":").map(Number);
    return Math.max(0, h2 * 60 + m2 - (h1 * 60 + m1));
};
export const nivelPorId = (id) => NIVEIS.find((n) => n.id === id) || NIVEIS[0];
export const nivelPorConcluidos = (n) => { const c = Math.max(0, Math.floor(Number(n) || 0)); return [...NIVEIS].reverse().find((x) => c >= x.minConcluidos); };
/** Comissão da plataforma para um nível: o Bronze é a comissão vigente (TAXAS, editável pelo admin); os demais níveis escalam proporcionalmente. */
export const comissaoDoNivel = (id) => Math.round((TAXAS.comissaoCentavos * nivelPorId(id).comissaoPct) / NIVEIS[0].comissaoPct);
/** Meio de pagamento a partir do `payment_type_id` do Mercado Pago (ou do rótulo interno). Outro valor → "indefinido" (fallback conservador de 5%). */
export const meioDePagamento = (m) => { const x = String(m || "").toLowerCase(); return x === "pix" || x === "bank_transfer" ? "pix" : x === "cartao" || x === "credit_card" ? "cartao" : "indefinido"; };
export const ROTULO_MEIO = { pix: "Pix", cartao: "Cartão de crédito à vista", indefinido: "Meio ainda não definido (estimativa conservadora)" };
/** Comissão da plataforma em pontos-base (2500 = 25%) sobre o líquido do Mercado Pago. `semTaxa` = um dos 2 primeiros turnos (0%). */
export const bpsComissao = (id, semTaxa = false, cfg = TAXAS) => semTaxa ? 0 : Math.round((cfg.comissaoCentavos * 10000 * nivelPorId(id).comissaoPct) / (cfg.diariaCentavos * NIVEIS[0].comissaoPct));
/** Faixa de valor que a loja pode oferecer: { min (= diária padrão), max, passo }. ESPELHO de limitesOferta() do servidor, que revalida. */
export const limitesOferta = () => ({ min: TAXAS.ofertaMinCentavos, max: TAXAS.ofertaMaxCentavos, passo: TAXAS.ofertaPassoCentavos });
/** "" se o valor (centavos inteiros) está dentro da faixa e no passo; senão a mensagem. Espelho de validarOferta() do servidor. */
export function validarOferta(v) {
    const { min, max, passo } = limitesOferta(), m = (c) => brl(c);
    if (!Number.isSafeInteger(v)) return "Informe o valor da diária em reais.";
    if (v < min) return `O valor mínimo da diária é ${m(min)}. Você pode oferecer esse valor ou mais.`;
    if (v > max) return `O valor máximo por diária é ${m(max)}. Para valores maiores, fale com o suporte.`;
    if (v % passo !== 0) return "Use valores em reais inteiros (ex.: R$ 250,00).";
    return "";
}
/** Taxas com a diária trocada pelo valor oferecido; a comissão do Bronze escala proporcionalmente. ESPELHO de cfgComValor() do servidor. */
function cfgComValor(valorCentavos) {
    const cfg = { diariaCentavos: TAXAS.diariaCentavos, comissaoCentavos: TAXAS.comissaoCentavos, taxaFixaCentavos: TAXAS.taxaFixaCentavos, versao: TAXAS.versao };
    if (!Number.isSafeInteger(valorCentavos) || valorCentavos <= 0 || valorCentavos === cfg.diariaCentavos) return cfg;
    return { ...cfg, diariaCentavos: valorCentavos, comissaoCentavos: Math.round((cfg.comissaoCentavos * valorCentavos) / cfg.diariaCentavos) };
}
/**
 * Divisão da diária (modelo v2) — ESPELHO de server/split.js; o servidor repete este cálculo e o navegador só exibe.
 * Ordem: 1) taxa do Mercado Pago sobre o bruto → 2) comissão da plataforma sobre o que restou → 3) líquido do promotor (+ bônus de urgência, 100% dele).
 * opts: { meio: "pix" | "cartao" | "indefinido", semTaxa: boolean }.
 */
export function calcularDiaria(nivel = "bronze", bonusCentavos = 0, opts = {}) {
    // opts.valorCentavos: valor OFERECIDO pela loja neste pedido (padrão = diária vigente). A comissão escala com ele (cfgComValor).
    const cfg = cfgComValor(opts.valorCentavos), { diariaCentavos: valor, taxaFixaCentavos: taxaFixa, comissaoCentavos: comissaoBase } = cfg;
    const bonus = Number.isInteger(bonusCentavos) && bonusCentavos > 0 ? bonusCentavos : 0, n = nivelPorId(nivel);
    const meio = meioDePagamento(opts.meio), semTaxa = opts.semTaxa === true, mpBps = MP_TAXAS_BPS[meio];
    const taxaMp = Math.round((valor * mpBps) / 10000), liquidoMp = valor - taxaMp, cBps = bpsComissao(n.id, semTaxa, cfg);
    const liquidoPromotor = Math.floor((liquidoMp * (10000 - cBps) * 2 + 10000) / 20000), comissao = liquidoMp - liquidoPromotor;
    return { valor, promotor: liquidoPromotor + bonus, comissao, royalty: comissao, taxaFixa, taxaMp, taxaMpBps: mpBps, meio, app: comissao + taxaFixa, total: valor + taxaFixa + bonus,
        pct: cBps / 100, bonus, nivel: n.id, semTaxa, liquidoMp, comissaoBase, modelo: "diaria-v2", versaoTaxas: TAXAS.versao };
}
/** Compatível com o código antigo: o preço é a diária fixa, independente da duração. */
export function calcularTurno(minutos, valorCentavos) {
    const m = Math.round(minutos);
    if (!Number.isInteger(m) || m <= 0) throw new Error("duração inválida");
    const d = calcularDiaria("bronze", 0, { valorCentavos });
    return { ...d, minutos: m, horas: m / 60, liquidoPromotor: d.promotor };
}
/** Texto de percentual em pt-BR a partir de pontos-base: 99 → "0,99%", 500 → "5%". */
export const pctBps = (bps) => `${String(bps / 100).replace(".", ",")}%`;
/** "" se o horário é válido; senão a mensagem de erro. */
export function validarTurno(entrada, saida) {
    const m = minutosEntre(entrada, saida);
    if (m <= 0) return "A saída precisa ser depois da entrada.";
    if (m < TAXAS.horasMin * 60) return `O turno precisa ter no mínimo ${TAXAS.horasMin} horas.`;
    if (m > TAXAS.horasMax * 60) return `O turno pode ter no máximo ${TAXAS.horasMax} horas.`;
    return "";
}

// ---------- Semana (segunda a domingo) e frequência por loja ----------
export const STATUS_QUE_CONTAM = ["aceita", "paga", "concluida"];
const paraUTC = (iso) => { const [a, m, d] = String(iso).split("-").map(Number); return new Date(Date.UTC(a, m - 1, d)); };
const deUTC = (dt) => dt.toISOString().slice(0, 10);
export function limitesSemana(iso) {
    const dt = paraUTC(iso), dow = (dt.getUTCDay() + 6) % 7;
    const ini = new Date(dt); ini.setUTCDate(dt.getUTCDate() - dow);
    const fim = new Date(ini); fim.setUTCDate(ini.getUTCDate() + 6);
    return { inicio: deUTC(ini), fim: deUTC(fim) };
}
export function vezesNaSemana(historico, lojaUid, dataIso, ignorarId = "") {
    const { inicio, fim } = limitesSemana(dataIso);
    return historico.filter((t) => t.id !== ignorarId && t.uid === lojaUid && STATUS_QUE_CONTAM.includes(t.status) && t.data >= inicio && t.data <= fim).length;
}

// ---------- O que cada lado pode VER (privacidade de valores) ----------
/** Loja: valor cobrado pelo serviço + taxa de serviço fixa. Nunca repasse, royalty ou margem. */
export const visaoLoja = (s) => ({ valor: s.valor, taxaFixa: s.taxaFixa, total: s.total, ...(s.bonus ? { bonus: s.bonus } : {}) });
/** Promotor: apenas o líquido que ele recebe. Nunca o total pago pela loja. */
export const visaoPromotor = (s) => ({ liquido: s.promotor });
/** Líquido do promotor de um pedido (pedidos antigos, sem o campo novo, caem no cálculo). */
export const valorPromotor = (p) => {
    return Number.isInteger(p.valorPromotorCentavos) ? p.valorPromotorCentavos : calcularDiaria("bronze", 0, { valorCentavos: p.valorCentavos }).promotor;
};

// ---------- Idade (espelho do servidor; o servidor decide) ----------
export const dataIsoValida = (iso) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return false; const d = new Date(iso + "T00:00:00Z"); return !isNaN(d) && d.toISOString().slice(0, 10) === iso; };
export function calcularIdade(nascIso, refIso = hojeLocal()) {
    const [a, m, d] = nascIso.split("-").map(Number), [ra, rm, rd] = refIso.split("-").map(Number);
    return ra - a - (rm < m || (rm === m && rd < d) ? 1 : 0);
}
/** "" se ok; senão a mensagem. `menor` indica 16–17 anos (pede dados do responsável). */
export function validarNascimento(iso) {
    if (!dataIsoValida(iso)) return { erro: "Informe uma data de nascimento válida.", menor: false };
    if (iso > hojeLocal()) return { erro: "A data de nascimento não pode estar no futuro.", menor: false };
    const idade = calcularIdade(iso);
    if (idade < IDADE_MINIMA) return { erro: `É preciso ter pelo menos ${IDADE_MINIMA} anos para se cadastrar.`, menor: false, idade };
    if (idade > 100) return { erro: "Data de nascimento inválida.", menor: false };
    return { erro: "", menor: idade < IDADE_MAIORIDADE, idade };
}
/** Limites do campo <input type=date>: do mais velho possível ao que completa 16 hoje. */
export function limitesNascimento() {
    const [a, m, d] = hojeLocal().split("-").map(Number), f = (anos) => new Date(Date.UTC(a - anos, m - 1, d)).toISOString().slice(0, 10);
    return { min: f(100), max: f(IDADE_MINIMA) };
}

// ---------- Formatação ----------
export const brl = (centavos) => ((Number(centavos) || 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const fmtData = (iso) => (iso ? iso.split("-").reverse().join("/") : "");
export const fmtDataHora = (ts) => {
    const d = ts?.toDate ? ts.toDate() : ts?.seconds ? new Date(ts.seconds * 1000) : ts ? new Date(ts) : null;
    return d && !isNaN(d) ? d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "";
};
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const soDigitos = (s) => String(s ?? "").replace(/\D/g, "");
export const hojeLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const horasEntre = (entrada, saida) => {
    if (!entrada || !saida) return 0;
    const [h1, m1] = entrada.split(":").map(Number), [h2, m2] = saida.split(":").map(Number);
    return Math.max(0, (h2 * 60 + m2 - (h1 * 60 + m1)) / 60);
};

// ---------- Máscaras ----------
export const mascaraCPF = (v) => soDigitos(v).slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
export const mascaraCNPJ = (v) => soDigitos(v).slice(0, 14).replace(/(\d{2})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1/$2").replace(/(\d{4})(\d{1,2})$/, "$1-$2");
export const mascaraDoc = (v) => (soDigitos(v).length <= 11 ? mascaraCPF(v) : mascaraCNPJ(v));
export const mascaraTelefone = (v) => {
    const d = soDigitos(v).slice(0, 11);
    if (d.length <= 2) return d ? `(${d}` : "";
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};

// ---------- Validação de documentos ----------
export function cpfValido(cpf) {
    cpf = soDigitos(cpf);
    if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
    for (let t = 9; t < 11; t++) {
        let soma = 0;
        for (let i = 0; i < t; i++) soma += parseInt(cpf[i]) * (t + 1 - i);
        if (((soma * 10) % 11) % 10 !== parseInt(cpf[t])) return false;
    }
    return true;
}
export function cnpjValido(cnpj) {
    cnpj = soDigitos(cnpj);
    if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
    const calc = (base) => {
        let soma = 0, peso = base.length - 7;
        for (let i = 0; i < base.length; i++) { soma += parseInt(base[i]) * peso--; if (peso < 2) peso = 9; }
        const r = soma % 11;
        return r < 2 ? 0 : 11 - r;
    };
    return calc(cnpj.slice(0, 12)) === parseInt(cnpj[12]) && calc(cnpj.slice(0, 13)) === parseInt(cnpj[13]);
}
export const docValido = (d) => (soDigitos(d).length === 11 ? cpfValido(d) : cnpjValido(d));

// ---------- Pedido ----------
export const ROTULO_STATUS = {
    aberta: "Aguardando promotor",
    aceita: "Aceito · pagar após o serviço",
    paga: "Pago",
    concluida: "Concluído",
    cancelada: "Cancelado"
};
/** Pedido pago = tem nota. Mantém compatível com pedidos antigos que usavam só "concluida". */
export const estaPago = (p) => p.status === "paga" || p.status === "concluida";
/** Valor do pedido em centavos (pedidos antigos guardavam reais em `valor`). */
export const valorCentavos = (p) => (p.valorCentavos ? p.valorCentavos : reaisParaCentavos(p.valor));

// ---------- Setores de reposição (usado por loja e promotor) ----------
export const SETORES = [
    { v: "Mercearia", ico: "🛒", label: "Mercearia" },
    { v: "Hortifruti / FLV", ico: "🍎", label: "Hortifruti" },
    { v: "Frios & Laticínios", ico: "🧀", label: "Frios e laticínios" },
    { v: "Padaria", ico: "🥖", label: "Padaria" },
    { v: "Depósito", ico: "📦", label: "Depósito" },
    { v: "Degustação", ico: "🍽️", label: "Degustação" },
    { v: "Bebidas", ico: "🍾", label: "Bebidas" },
    { v: "Auditoria / Inventário", ico: "🔍", label: "Inventário" },
    { v: "Montagem de ilhas", ico: "🧱", label: "Ilhas e displays" }
];

// ---------- Habilitação por categoria (espelho de server/lib/config.js; test/split.test.js confere) ----------
// O servidor é quem decide (aceitarTurno). Aqui só serve para a interface mostrar cadeado/selo sem ir à rede.
export const CATEGORIAS = {
    mercearia: { titulo: "Mercearia", ico: "🛒" }, frios: { titulo: "Frios", ico: "🧀" }, padaria: { titulo: "Padaria", ico: "🥖" },
    flv: { titulo: "FLV", ico: "🍎" }, deposito: { titulo: "Depósito", ico: "📦" }, degustacao: { titulo: "Degustação", ico: "🍽️" }
};
export const SETOR_CATEGORIA = {
    "Mercearia": "mercearia", "Hortifruti / FLV": "flv", "Frios & Laticínios": "frios", "Padaria": "padaria", "Depósito": "deposito", "Degustação": "degustacao",
    "Bebidas": "mercearia", "Montagem de ilhas": "mercearia", "Auditoria / Inventário": "deposito"
};
export const categoriaDoSetor = (foco) => SETOR_CATEGORIA[foco] || null;

// ---------- Textos ----------
// Fonte única dos Termos de Uso: landing, cadastro da loja, cadastro do promotor e diálogos mostram ESTE texto, montado com os valores vigentes (TAXAS/config.js).
// A numeração é gerada aqui (1., 2., 3. …): para incluir ou tirar uma cláusula basta mexer na lista, sem renumerar à mão.
const pct1 = (n) => String(Math.round(n * 10) / 10).replace(".", ",");
const marcador = (v) => (String(v || "").includes("{{") ? `<mark>${esc(v)}</mark>` : esc(v));
export const regiaoAtendimentoTxt = () => REGIAO_ATENDIMENTO.map((c) => String(c)).join(", ");
const linkPrivacidade = '<a href="privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a>';

/** Tabela de exemplo: líquido do promotor por nível para a diária vigente, em Pix e no cartão à vista (estimativa de 5%). */
function exemploLiquido() {
    const linha = (meio) => NIVEIS.map((n) => `${n.nome} ${brl(calcularDiaria(n.id, 0, { meio }).promotor)}`).join(" · ");
    return `Exemplo com a diária de ${brl(TAXAS.diariaCentavos)}: no <strong>Pix</strong> (taxa MP ${brl(calcularDiaria("bronze", 0, { meio: "pix" }).taxaMp)}) o líquido é ${linha("pix")}; no <strong>cartão</strong>, enquanto o meio não está definido, estimamos 5% (${brl(calcularDiaria("bronze", 0, { meio: "indefinido" }).taxaMp)}): ${linha("indefinido")}. Nos 2 primeiros turnos (comissão 0%) o líquido é ${brl(calcularDiaria("bronze", 0, { meio: "pix", semTaxa: true }).promotor)} no Pix.`;
}
function clausulaRemuneracao() {
    const diaria = brl(TAXAS.diariaCentavos);
    const niveis = NIVEIS.map((n) => `${n.nome} ${pct1(calcularDiaria(n.id).pct)}% (${n.minConcluidos ? `a partir de ${n.minConcluidos} chamados concluídos` : "nível inicial"})`).join("; ");
    return `<strong>Remuneração e comissão.</strong> A diária padrão é de ${diaria} por turno. O valor pago pela loja é sempre o mesmo, qualquer que seja o nível do profissional ou o meio de pagamento; as taxas saem do valor repassado, nesta ordem: <strong>(1)</strong> desconta-se do valor bruto a taxa do Mercado Pago (Pix ${pctBps(MP_TAXAS_BPS.pix)}; cartão de crédito à vista ${pctBps(MP_TAXAS_BPS.cartao)}; enquanto o meio de pagamento ainda não está definido usamos a estimativa conservadora de ${pctBps(MP_TAXAS_BPS.indefinido)}); <strong>(2)</strong> sobre o valor que restou aplica-se a comissão da plataforma. A comissão é <strong>0% nos ${TURNOS_SEM_TAXA} primeiros turnos</strong> do profissional (taxa zero promocional) e depois <strong>progressiva</strong>, conforme o nível no momento do aceite: ${niveis}. Ficando 2 meses sem concluir chamados, o nível é rebaixado. ${exemploLiquido()} O valor exato aparece na oferta antes do aceite.`;
}
const horasTxt = (h) => String(h).replace(".", ",");
const clausulaLimites = () => `<strong>Limites de turno.</strong> Cada turno tem de ${horasTxt(TAXAS.horasMin)} a ${horasTxt(TAXAS.horasMax)} horas, e o mesmo promotor pode trabalhar no máximo ${TAXAS.maxSemana} vezes por semana (segunda a domingo) na mesma loja.`;
const clausulaRegiao = () => `<strong>Região de atendimento.</strong> No lançamento a operação está ativa em: ${marcador(regiaoAtendimentoTxt())}. Pedidos e ofertas só valem dentro do raio de atendimento da plataforma; novas cidades e regiões serão anunciadas na plataforma e na página inicial conforme a expansão.`;
const AUTO_APROVACAO_H = 72;
const clausulaRecebimento = () => `<strong>Pagamento em custódia e repasse ao prestador.</strong> (1) Quando o prestador aceita a oportunidade, o estabelecimento contratante paga o valor integral pelo Mercado Pago (Pix ou cartão de crédito à vista) e o valor fica em custódia na conta da plataforma, que atua apenas como intermediadora tecnológica; (2) o prestador, autônomo, faz o check-in no local (geolocalização e QR Code) e, ao terminar, o check-out com a foto da gôndola; (3) o serviço fica aguardando a aprovação do gerente do estabelecimento (a aprovação é automática após ${AUTO_APROVACAO_H} horas se não houver contestação); (4) aprovado o serviço, o repasse líquido (valor pago, menos a taxa do meio de pagamento escolhido pelo contratante e a taxa de intermediação) é enviado à chave Pix ou conta bancária cadastrada pelo prestador, que deve estar no mesmo CPF do cadastro. O valor exato do repasse só é confirmado depois do pagamento; antes disso a plataforma exibe apenas uma estimativa (“receba até”). O repasse pode ser estornado em caso de reembolso ou contestação do pagamento.`;
const clausulaPrivacidade = () => `<strong>Privacidade (LGPD).</strong> Tratamos dados cadastrais, CNPJ/CPF, localização no check-in, fotos do check-out e dados de pagamento apenas para operar a plataforma, pagar e cumprir obrigações legais. Detalhes e como exercer seus direitos na ${linkPrivacidade}.`;
const multa = (k) => brl(MULTAS_CENTAVOS[k]);

export function textoTermos(perfil) {
    const cl = perfil === "promotor" ? [
        "<strong>Autonomia.</strong> A Abastece Já é uma plataforma de intermediação tecnológica. Você é prestador autônomo e plenamente independente: escolhe quais oportunidades disponíveis aceita, quando e como executá-las, sem jornada obrigatória, subordinação, exclusividade ou vínculo empregatício com a plataforma ou com os estabelecimentos contratantes. O repasse é por serviço executado e aprovado.",
        clausulaRemuneracao(),
        clausulaLimites(),
        clausulaRecebimento(),
        clausulaRegiao(),
        `<strong>Idade.</strong> O cadastro é permitido a partir dos ${IDADE_MINIMA} anos. De ${IDADE_MINIMA} a ${IDADE_MAIORIDADE - 1} anos é obrigatória a autorização de um responsável legal, e há restrições de horário (apenas diurno) e de setores.`,
        `<strong>Treinamento obrigatório.</strong> Para aceitar turnos é preciso concluir os vídeos de capacitação do projeto PRATICAMENTE e a habilitação de cada categoria em que você quer atuar (vídeo assistido no tempo real, seguido de questionário com 100% de acerto). Tempo médio estimado: ${marcador(TREINAMENTO_TEMPO_MEDIO)}.`,
        "<strong>Aprovação.</strong> Seu cadastro passa por análise antes de liberar as ofertas.",
        `<strong>Política de cancelamento, desistência e faltas (no-show).</strong> Aceitou, compareça. Desistir com ${CANCELAMENTO_TARDIO_HORAS} h ou mais de antecedência não tem custo: o turno volta à fila. Cancelar ou desistir de um serviço já pago gera o estorno integral ao estabelecimento e a perda temporária de prioridade na plataforma (bloqueio temporário de novas oportunidades, definido pela plataforma). Cancelamentos tardios (menos de ${CANCELAMENTO_TARDIO_HORAS} h do início) e ausências sem check-in no prazo podem gerar taxa administrativa de cancelamento tardio e redução de prioridade, conforme esta política. Reincidências podem levar à suspensão do acesso à plataforma, sempre com possibilidade de contestação junto ao suporte.`,
        `<strong>Presença e foto.</strong> O check-in só é aceito a até ${GEO_RAIO_METROS} m da loja, pelo GPS do aparelho, e o check-out exige foto da gôndola reabastecida, guardada para auditoria da loja e da marca atendida. O pagamento só é liberado depois do serviço executado.`,
        "<strong>Obrigações fiscais.</strong> Seus ganhos podem ter obrigações tributárias. A nota emitida pela plataforma é um comprovante da loja e não substitui NFS-e.",
        clausulaPrivacidade()
    ] : [
        "<strong>O serviço.</strong> A Abastece Já é uma plataforma de intermediação tecnológica: conecta o seu estabelecimento a prestadores autônomos, que não têm vínculo empregatício com a plataforma nem com o estabelecimento contratante.",
        clausulaRemuneracao(),
        clausulaLimites(),
        clausulaRegiao(),
        "<strong>Cadastro da loja.</strong> O cadastro exige o nome fantasia ou razão social e o CNPJ da loja (14 dígitos válidos); a nota de serviço é emitida em nome desses dados.",
        "<strong>Cartão de crédito.</strong> Para solicitar ou pagar um serviço é obrigatório manter um cartão de crédito válido cadastrado.",
        "<strong>Pagamento.</strong> O pagamento é feito por Pix ou cartão, pelo Mercado Pago, quando o prestador aceita a oportunidade. O valor fica em custódia e só é repassado ao prestador depois do check-out (QR Code e foto da gôndola) e da aprovação do serviço pelo estabelecimento, ou da aprovação automática no prazo informado no aplicativo.",
        `<strong>Política de cancelamento.</strong> Você pode cancelar sem custo enquanto o pedido está aberto e, depois que um promotor aceitou, com ${CANCELAMENTO_TARDIO_HORAS} h ou mais de antecedência do início. Cancelar com menos de ${CANCELAMENTO_TARDIO_HORAS} h do início de um turno já aceito, ou não receber o promotor no horário (falta da loja), gera estorno parcial: do valor pago ficam retidos a taxa de deslocamento do prestador (repassada a ele) e a taxa operacional da plataforma, e o restante é devolvido ao meio de pagamento usado. Depois do check-in do prestador o pedido não pode mais ser cancelado. Quando é o prestador que desiste ou falta, o estabelecimento recebe o estorno integral e o prestador perde temporariamente a prioridade.`,
        "<strong>Auditoria.</strong> A foto do check-out fica disponível para a loja avaliar e, se houver marca/indústria vinculada ao pedido, também para ela, junto com o histórico de presença por GPS.",
        "<strong>Nota.</strong> A cada pagamento a plataforma emite uma nota de serviço em nome da sua empresa. Ela é um comprovante e não substitui NFS-e.",
        clausulaPrivacidade()
    ];
    return cl.map((t, i) => (t.startsWith("<strong>") ? t.replace("<strong>", `<strong>${i + 1}. `) : `<strong>${i + 1}.</strong> ${t}`)).join("<br><br>");
}

/** Perguntas frequentes da landing (mesma fonte dos Termos): [pergunta, resposta em HTML]. */
export function faqLanding() {
    const dia = brl(TAXAS.diariaCentavos);
    return [
        ["Em quais cidades vocês atendem?", `No lançamento: ${marcador(regiaoAtendimentoTxt())}. Estamos em expansão — novas cidades serão anunciadas aqui na página.`],
        ["Quanto custa e quanto é a duração do turno?", `A diária é de ${dia} por turno de ${TAXAS.horasMin} a ${TAXAS.horasMax} horas, sem mensalidade. Você paga quando um prestador aceita a oportunidade, por Pix ou cartão; o valor fica em custódia até a aprovação do serviço.`],
        ["O que acontece se a loja cancelar o turno?", `Sem custo se o pedido ainda está aberto ou com ${CANCELAMENTO_TARDIO_HORAS} h ou mais de antecedência. Com menos de ${CANCELAMENTO_TARDIO_HORAS} h do início, o pagamento é estornado de forma parcial: ficam retidas a taxa de deslocamento do prestador e a taxa operacional da plataforma. O mesmo vale se o prestador comparecer e o serviço não for realizado por ausência do estabelecimento.`],
        ["E se o promotor faltar?", `O pagamento é estornado integralmente ao estabelecimento e o prestador perde temporariamente a prioridade para novas oportunidades. O turno volta à fila.`],
        ["Quanto tempo leva o treinamento do promotor?", `Tempo médio estimado: ${marcador(TREINAMENTO_TEMPO_MEDIO)}. Cada categoria exige vídeo assistido e questionário com 100% de acerto antes de liberar os turnos.`],
        ["Como e quando o prestador recebe?", `Check-in no local → serviço → check-out com QR Code e foto da gôndola → aprovação pelo estabelecimento → repasse. O pagamento da loja fica em custódia até a aprovação; depois, o repasse é analisado e enviado ao prestador no prazo informado pela plataforma, com valor sujeito às taxas do meio de pagamento.`],
        ["Quais taxas o promotor paga?", `Primeiro o Mercado Pago desconta a taxa (Pix ${pctBps(MP_TAXAS_BPS.pix)}, cartão à vista ${pctBps(MP_TAXAS_BPS.cartao)}); depois a plataforma aplica a comissão sobre o que restou: 0% nos ${TURNOS_SEM_TAXA} primeiros turnos, depois ${NIVEIS.map((n) => `${n.nome} ${pct1(calcularDiaria(n.id).pct)}%`).join(", ")}. Use o simulador acima.`]
    ];
}
export const cnpjEmpresaTxt = () => CNPJ_EMPRESA;
export const contatoPrivacidade = () => EMAIL_PRIVACIDADE;
export { WHATSAPP_SUPORTE };
