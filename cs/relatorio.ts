/**
 * CS & B2B — EXPORTADOR EXECUTIVO: relatório para reunião com o cliente em HTML (imprime como PDF) ou CSV.
 * Audiência "cliente" nunca inclui churn, alertas internos, nomes de promotores nem valores de repasse/comissão
 * (o servidor só carrega o que a LOJA paga). Audiência "interno" acrescenta churn e contas.
 */
import type { PainelCS, ContaChave, LinhaFaturamento, LinhaMarca } from "./tipos";

export interface DadosRelatorio { painel: PainelCS; contas: ContaChave[]; faturamento: LinhaFaturamento[]; marcas: LinhaMarca[]; audiencia: "cliente" | "interno" }
export const brl = (c: number): string => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const pc = (v: number | null | undefined): string => (v === null || v === undefined ? "—" : `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`);
const num = (v: number | null | undefined, d = 1): string => (v === null || v === undefined ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: d }));
const dataBR = (iso: string): string => iso.split("-").reverse().join("/");
const esc = (s: unknown): string => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
export const titulo = (d: DadosRelatorio): string => `Resultados Abastece Já — ${d.painel.escopo.rede}`;
export const nomeArquivo = (d: DadosRelatorio, ext: string): string => `abastece-ja-${d.painel.escopo.redeId || "geral"}-${d.painel.periodo.ate}.${ext}`.replace(/[^\w.-]/g, "_");

// ───────────────────────── CSV (";" + BOM: abre direto no Excel pt-BR; defesa contra formula injection) ─────────────────────────
const cel = (v: unknown): string => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function gerarCSV(d: DadosRelatorio): string {
  const p = d.painel, L: unknown[][] = [[titulo(d)], [`Período`, `${dataBR(p.periodo.desde)} a ${dataBR(p.periodo.ate)}`], [], ["INDICADORES"],
    ["Fill rate (%)", p.kpis.fillRate], ["Fill rate no prazo (%)", p.kpis.fillRateNoPrazo], ["CSAT médio (1-5)", p.kpis.csat], ["NPS", p.kpis.nps], ["Pontualidade (%)", p.kpis.pontualidade],
    ["Custo médio por serviço (R$)", p.kpis.custoPorServicoCentavos === null ? "" : p.kpis.custoPorServicoCentavos / 100], ["Rupturas evitadas (estimativa)", p.kpis.rupturasEvitadas], [], ["SETORES", "Missões", "Concluídas", "Fill rate %", "CSAT", "Pontualidade %", "Horas"],
    ...p.setores.map((s) => [s.setor, s.missoes, s.concluidas, s.fillRate, s.csat, s.pontualidade, s.horas]), [], ["FILL RATE POR DIA", "Encerradas", "Concluídas", "Fill rate %"],
    ...p.fillRate.serie.map((s) => [s.dia, s.encerradas, s.concluidas, s.fillRate]), [], ["CUSTO POR SERVIÇO", "Serviços", "Horas", "Gasto R$", "Custo por serviço R$", "Custo por hora R$"],
    ...p.roi.meses.map((m) => [m.mes + (m.parcial ? " (parcial)" : ""), m.turnos, m.horas, m.gastoCentavos / 100, m.custoPorServicoCentavos === null ? "" : m.custoPorServicoCentavos / 100, m.custoPorHoraCentavos === null ? "" : m.custoPorHoraCentavos / 100])];
  if (d.audiencia === "interno") L.push([], ["CONTAS", "Lojas", "Missões", "Fill rate %", "CSAT", "NPS", "Lojas em churn", "Gasto R$"], ...d.contas.map((c) => [c.nome, c.lojas, c.missoes, c.fillRate, c.csat, c.nps, c.lojasEmChurn, c.gastoCentavos / 100]),
    [], ["CHURN", "Rede", "Dias sem missão", "Nível"], ...p.churn.itens.map((i) => [i.nome, i.redeNome, i.diasSemMissao, i.nivel]));
  return "\uFEFF" + L.map((l) => l.map(cel).join(";")).join("\r\n");
}

// ───────────────────────── HTML (autossuficiente; imprimir = PDF) ─────────────────────────
function svgBarras(itens: { r: string; v: number | null }[], max: number, cor: string): string {
  const w = 640, h = 24, gap = 8, alt = itens.length * (h + gap);
  return `<svg viewBox="0 0 ${w} ${alt}" width="100%" role="img">${itens.map((it, i) => { const y = i * (h + gap), larg = it.v === null ? 0 : Math.max(2, (Math.min(it.v, max) / max) * 380);
    return `<text x="0" y="${y + 16}" font-size="12" fill="#334">${esc(it.r)}</text><rect x="170" y="${y}" width="${larg}" height="${h}" rx="4" fill="${cor}"/><text x="${176 + larg}" y="${y + 16}" font-size="12" fill="#112">${esc(pc(it.v))}</text>`; }).join("")}</svg>`;
}
const tabela = (cab: string[], linhas: (string | number)[][]): string => `<table><thead><tr>${cab.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
export function gerarHTML(d: DadosRelatorio): string {
  const p = d.painel, k = p.kpis, kpi = (r: string, v: string, sub = "") => `<div class="k"><b>${esc(v)}</b><span>${esc(r)}</span><i>${esc(sub)}</i></div>`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo(d))}</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>
:root{--ouro:#d4af37;--azul:#4169e1;--noite:#0a1020}*{box-sizing:border-box}body{font:14px/1.5 system-ui,Segoe UI,Arial,sans-serif;margin:0;color:#14203a;background:#f4f6fb}
header{background:var(--noite);color:#fff;padding:32px 40px}header h1{margin:0 0 4px;font-size:26px;color:var(--ouro)}header p{margin:0;opacity:.8}main{max-width:980px;margin:0 auto;padding:24px}
section{background:#fff;border-radius:14px;padding:20px 24px;margin:0 0 18px;box-shadow:0 1px 4px #0002;break-inside:avoid}h2{margin:0 0 12px;font-size:17px;color:var(--noite);border-left:4px solid var(--ouro);padding-left:10px}
.g{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}.k{border:1px solid #dfe5f3;border-radius:12px;padding:12px;display:flex;flex-direction:column}.k b{font-size:24px;color:var(--azul)}.k span{font-weight:600}.k i{font-size:12px;color:#5b6784;font-style:normal}
table{width:100%;border-collapse:collapse}th,td{padding:6px 8px;text-align:left;border-bottom:1px solid #e6eaf5;font-size:13px}th{background:#eef2fb}small{color:#5b6784}
@media print{body{background:#fff}section{box-shadow:none;border:1px solid #ddd}header{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body>
<header><h1>${esc(titulo(d))}</h1><p>Período: ${dataBR(p.periodo.desde)} a ${dataBR(p.periodo.ate)} · gerado em ${new Date(p.geradoEm).toLocaleDateString("pt-BR")}</p></header><main>
<section><h2>Resumo executivo</h2><div class="g">${kpi("Taxa de preenchimento", pc(k.fillRate), `meta ${pc(p.fillRate.metaPct)}`)}${kpi("Preenchimento no prazo", pc(k.fillRateNoPrazo))}${kpi("Satisfação (CSAT)", k.csat === null ? "—" : `${num(k.csat, 2)} ★`, `${p.csat.total} avaliações`)}${kpi("NPS", k.nps === null ? "—" : String(k.nps), `${p.nps.respostas} respostas`)}${kpi("Pontualidade", pc(k.pontualidade), `tolerância ${p.pontualidade.tolMin} min`)}${kpi("Custo médio por serviço", k.custoPorServicoCentavos === null ? "—" : brl(k.custoPorServicoCentavos), "serviços concluídos no período")}</div></section>
<section><h2>Atendimento das missões</h2><p>${p.fillRate.encerradas} missões encerradas · <b>${p.fillRate.concluidas}</b> concluídas · ${p.fillRate.semPromotor} sem promotor · ${p.fillRate.faltaPromotor} aceitas e não executadas.</p>${svgBarras(p.fillRate.serie.slice(-14).map((s) => ({ r: dataBR(s.dia), v: s.fillRate })), 100, "#4169e1")}</section>
<section><h2>Desempenho por setor</h2>${tabela(["Setor", "Missões", "Fill rate", "CSAT", "Pontualidade"], p.setores.map((s) => [s.setor, s.missoes, pc(s.fillRate), num(s.csat, 2), pc(s.pontualidade)]))}</section>
<section><h2>Custo por serviço</h2>${tabela(["Mês", "Serviços concluídos", "Horas", "Gasto", "Custo por serviço", "Custo por hora"], p.roi.meses.map((m) => [m.mes + (m.parcial ? " (parcial)" : ""), m.turnos, num(m.horas, 1), brl(m.gastoCentavos), m.custoPorServicoCentavos === null ? "—" : brl(m.custoPorServicoCentavos), m.custoPorHoraCentavos === null ? "—" : brl(m.custoPorHoraCentavos)]))}
<small>Valores reais dos serviços concluídos (gasto da loja ÷ quantidade de serviços e ÷ horas). Meses sem serviço concluído aparecem com traço. Não compara com contratação fixa.</small></section>
<section><h2>Reposição e ruptura evitada</h2><p><b>${p.ruptura.evitadasTotal}</b> rupturas evitadas (${p.ruptura.evitadasConfirmadas} confirmadas por chamado relâmpago + ${p.ruptura.evitadasEstimadas} estimadas) · ${num(p.ruptura.horas)} h de reposição · ~${p.ruptura.itensRepostosEst.toLocaleString("pt-BR")} itens repostos (estimativa).</p></section>
${d.audiencia === "interno" ? `<section><h2>Contas-chave</h2>${tabela(["Conta", "Lojas", "Fill rate", "CSAT", "NPS", "Em churn"], d.contas.map((c) => [c.nome, c.lojas, pc(c.fillRate), num(c.csat, 2), c.nps === null ? "—" : c.nps, c.lojasEmChurn]))}</section>` : d.contas[0] ? `<section><h2>Lojas da rede</h2>${tabela(["Loja", "Missões", "Fill rate", "CSAT", "Pontualidade"], d.contas[0].porLoja.map((l) => [l.nome, l.missoes, pc(l.fillRate), num(l.csat, 2), pc(l.pontualidade)]))}</section>` : ""}
</main></body></html>`;
}
