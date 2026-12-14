// Paridade navegador (config.js/core.js) × servidor (server/split.js, server/lib/config.js) e regras de negócio puras.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import * as cfg from "../config.js";
import * as core from "../core.js";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const srv = require("../server/split.js"), SC = require("../server/lib/config.js");

assert.deepEqual(cfg.EMPRESA, SC.EMPRESA, "EMPRESA diverge entre config.js e server/lib/config.js (emitente do comprovante)");
// Fonte única: empresa.json. O espelho do navegador (empresa-dados.js) é gerado; fora de sincronia = erro com a instrução de correção.
assert.deepEqual(cfg.EMPRESA, JSON.parse(fs.readFileSync(new URL("../empresa.json", import.meta.url), "utf8")), "config.js não reflete empresa.json");
execFileSync(process.execPath, [fileURLToPath(new URL("../scripts/sincronizar-empresa.js", import.meta.url)), "--check"], { stdio: "pipe" });
assert.ok(!JSON.stringify(cfg.EMPRESA).match(/00\.000\.000|\d{3}\.\d{3}\.\d{3}-\d{2}/), "nenhum CNPJ de exemplo nem CPF completo nos dados públicos");
assert.equal(cfg.EMPRESA.responsavel, "Otávio Augusto Moreira Tellini", "grafia do sobrenome");
assert.equal(cfg.EMAIL_PRIVACIDADE, SC.EMAIL_PRIVACIDADE, "e-mail do encarregado LGPD: uma única constante");
assert.equal(SC.RETENCAO_FINANCEIRA_ANOS, cfg.EMPRESA.retencaoFinanceiraAnos, "prazo de retenção: uma única fonte (empresa.json)"); assert.ok(Number.isInteger(SC.RETENCAO_FINANCEIRA_ANOS) && SC.RETENCAO_FINANCEIRA_ANOS >= 1);

// 1) constantes idênticas entre navegador e servidor
assert.deepEqual(cfg.MP_TAXAS_BPS, srv.MP_TAXAS_BPS, "MP_TAXAS_BPS diverge"); assert.equal(cfg.TURNOS_SEM_TAXA, srv.TURNOS_SEM_TAXA); assert.equal(cfg.MP_FALLBACK_BPS, srv.MP_FALLBACK_BPS);
assert.equal(cfg.LIBERACAO_DIAS, 2, "LIBERACAO_DIAS do front diverge do padrão do servidor (render.yaml)"); assert.deepEqual(cfg.MULTAS_CENTAVOS, SC.MULTAS_CENTAVOS || cfg.MULTAS_CENTAVOS);
for (const k of ["VALOR_DIARIA_CENTAVOS", "COMISSAO_PLATAFORMA_CENTAVOS", "REPASSE_PROFISSIONAL_CENTAVOS", "TAXA_FIXA_CENTAVOS", "HORAS_MIN_TURNO", "HORAS_MAX_TURNO", "MAX_VEZES_SEMANA_LOJA"])
  assert.equal(cfg[k], srv[k], `${k} diverge (config.js x server/split.js)`);
assert.deepEqual([cfg.MENOR_JANELA_INICIO, cfg.MENOR_JANELA_FIM, cfg.MENOR_SETORES_VEDADOS], [SC.MENOR.JANELA_INICIO, SC.MENOR.JANELA_FIM, SC.MENOR.SETORES_VEDADOS]);
assert.equal(cfg.IDADE_MINIMA, SC.IDADE_MINIMA); assert.equal(cfg.IDADE_MAIORIDADE, SC.IDADE_MAIORIDADE);
assert.deepEqual(core.SETORES.map((s) => s.v), SC.SETORES, "SETORES diverge entre core.js e server/lib/config.js");
assert.deepEqual(core.CATEGORIAS, SC.CATEGORIAS, "CATEGORIAS diverge entre core.js e server/lib/config.js");
assert.deepEqual(core.SETOR_CATEGORIA, SC.SETOR_CATEGORIA, "SETOR_CATEGORIA diverge entre core.js e server/lib/config.js");
for (const s of SC.SETORES) assert.ok(SC.CATEGORIAS[SC.SETOR_CATEGORIA[s]], `setor sem categoria de habilitação: ${s}`);
for (const s of SC.MENOR.SETORES_VEDADOS) assert.ok(SC.SETORES.includes(s), `setor vedado inexistente: ${s}`);

// 2) regras oficiais v2: diária R$ 200; 1º taxa do Mercado Pago sobre o bruto, 2º comissão da plataforma sobre o que sobrou
assert.deepEqual([cfg.VALOR_DIARIA_CENTAVOS, cfg.COMISSAO_PLATAFORMA_CENTAVOS, cfg.REPASSE_PROFISSIONAL_CENTAVOS], [20000, 5000, 15000]);
const d = core.calcularDiaria(); assert.deepEqual(d, srv.calcularDiaria());
assert.equal(d.promotor + d.app + d.taxaMp, d.total); assert.equal(d.pct, 25); assert.equal(d.meio, "indefinido");
const liq = (n, meio, semTaxa = false) => srv.calcularDiaria(srv.PADRAO, n, 0, { meio, semTaxa }).promotor;
const esperado = { pix: { bronze: 14852, prata: 15842, ouro: 16832, platina: 17822 }, indefinido: { bronze: 14250, prata: 15200, ouro: 16150, platina: 17100 } };
for (const meio of Object.keys(esperado)) for (const n of Object.keys(esperado[meio])) { assert.equal(liq(n, meio), esperado[meio][n], `${meio}/${n}`); assert.equal(core.calcularDiaria(n, 0, { meio }).promotor, esperado[meio][n]); }
assert.equal(liq("bronze", "pix"), srv.calcularDiaria(srv.PADRAO, "bronze", 0, { meio: "bronze_pix_invalido" }).promotor + 602, "meio desconhecido = fallback 5%");
assert.equal(srv.calcularDiaria(srv.PADRAO, "bronze", 0, { meio: "pix" }).taxaMp, 198);          // 0,99% de R$ 200 = R$ 1,98
assert.equal(srv.calcularDiaria(srv.PADRAO, "bronze", 0, { meio: "credit_card" }).taxaMp, 996);  // cartão à vista 4,98% = R$ 9,96
assert.equal(srv.meioDePagamento("bank_transfer"), "pix"); assert.equal(srv.meioDePagamento("account_money"), "indefinido");
// 2 primeiros turnos: comissão 0%; invariante em todas as combinações (nada some, nada sobra)
assert.equal(liq("bronze", "pix", true), 19802); assert.equal(srv.calcularDiaria(srv.PADRAO, "ouro", 0, { meio: "pix", semTaxa: true }).comissao, 0);
for (const meio of ["pix", "cartao", "indefinido"]) for (const n of ["bronze", "prata", "ouro", "platina"]) for (const semTaxa of [false, true]) for (const b of [0, 3000]) {
  const x = srv.calcularDiaria(srv.PADRAO, n, b, { meio, semTaxa }); assert.equal(x.promotor + x.app + x.taxaMp, x.total, `${meio}/${n}/${semTaxa}/${b}`); assert.deepEqual(core.calcularDiaria(n, b, { meio, semTaxa }), x);
}
assert.equal(srv.PADRAO.horasMax, 7); assert.equal(cfg.HORAS_MAX_TURNO, 7);

// 3) qualquer duração permitida dá o mesmo preço, igual no navegador e no servidor
for (let m = 1; m <= 600; m++) { assert.deepEqual(core.calcularTurno(m), srv.calcularTurno(m)); assert.equal(core.validarTurno("08:00", `${String(8 + Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`.replace(/^(2[4-9]|[3-9]\d)/, "23")), srv.validarTurno("08:00", `${String(8 + Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`.replace(/^(2[4-9]|[3-9]\d)/, "23"))); }
assert.equal(core.calcularTurno(240).total, 20000);

// 3b) oferta da loja: espelho navegador × servidor (piso = padrão, teto, passo, validação e divisão proporcional)
assert.equal(cfg.OFERTA_TETO_MULTIPLO, srv.OFERTA.tetoMultiplo); assert.equal(cfg.OFERTA_PASSO_CENTAVOS, srv.OFERTA.passoCentavos); assert.equal(cfg.DIARIA_MAX_CENTAVOS, srv.LIMITES.diariaCentavos[1]);
assert.deepEqual(core.limitesOferta(), srv.limitesOferta()); assert.deepEqual(srv.limitesOferta(), { min: 20000, max: 100000, passo: 100 });
for (const v of [undefined, null, 0, -1, 19900, 20000, 25000, 25050, 100000, 100100, 25000.5, "25000", NaN, Infinity]) {
  const s1 = srv.validarOferta(v).erro === "", c1 = core.validarOferta(v) === ""; if (v !== undefined && v !== null) assert.equal(c1, s1, `validarOferta diverge para ${String(v)}`); }
for (const v of [20000, 25000, 33300, 100000]) for (const n of ["bronze", "ouro"]) for (const meio of ["pix", "cartao", "indefinido"]) {
  const a = core.calcularTurno(300, v), b = srv.calcularTurno(300, srv.cfgComValor(srv.PADRAO, v)); assert.deepEqual(a, b);
  assert.deepEqual(core.calcularDiaria(n, 0, { meio, valorCentavos: v }), srv.calcularDiaria(srv.cfgComValor(srv.PADRAO, v), n, 0, { meio })); }
assert.equal(core.calcularTurno(300, 25000).total, 25000);
// 4) limites de turno (4–7 h)
assert.equal(core.validarTurno("08:00", "12:00"), ""); assert.equal(core.validarTurno("08:00", "15:00"), "");
assert.match(core.validarTurno("08:00", "11:59"), /mínimo/); assert.match(core.validarTurno("08:00", "15:01"), /máximo/); assert.match(core.validarTurno("12:00", "08:00"), /depois da entrada/);
assert.equal(core.minutosEntre("08:00", "24:00"), 0); assert.equal(srv.minutosEntre("08:00", "x"), 0);

// 5) semana segunda–domingo e máximo de 3 por semana/loja
assert.deepEqual(core.limitesSemana("2026-10-21"), { inicio: "2026-10-19", fim: "2026-10-25" });
assert.deepEqual(srv.limitesSemana("2026-01-01"), core.limitesSemana("2026-01-01"));
const hist = [{ id: "a", uid: "L", data: "2026-10-19", status: "paga" }, { id: "b", uid: "L", data: "2026-10-21", status: "aceita" }, { id: "c", uid: "L", data: "2026-10-25", status: "concluida" }, { id: "d", uid: "L", data: "2026-10-22", status: "cancelada" }, { id: "e", uid: "M", data: "2026-10-22", status: "aceita" }];
assert.equal(core.vezesNaSemana(hist, "L", "2026-10-23"), 3); assert.equal(srv.vezesNaSemana(hist, "L", "2026-10-23"), 3);

// 6) idade: 16 é o mínimo; 16–17 é "menor"; 18 não é; datas impossíveis rejeitadas
const f = (anos, dd = 0) => { const [a, m, dia] = core.hojeLocal().split("-").map(Number); return new Date(Date.UTC(a - anos, m - 1, dia - dd)).toISOString().slice(0, 10); };
assert.match(core.validarNascimento(f(15)).erro, /16 anos/); assert.match(core.validarNascimento(f(16, -1)).erro, /16 anos/);
assert.deepEqual([core.validarNascimento(f(16)).erro, core.validarNascimento(f(16)).menor], ["", true]);
assert.equal(core.validarNascimento(f(17, 1)).menor, true); assert.equal(core.validarNascimento(f(18)).menor, false);
assert.ok(core.validarNascimento("2010-02-31").erro); assert.ok(core.validarNascimento("").erro); assert.ok(core.validarNascimento("2999-01-01").erro);
assert.equal(core.limitesNascimento().max, f(16));

// 7) privacidade: o que cada lado enxerga
assert.deepEqual(Object.keys(core.visaoLoja(d)).sort(), ["taxaFixa", "total", "valor"]); assert.deepEqual(Object.keys(core.visaoPromotor(d)), ["liquido"]);
assert.equal(core.valorPromotor({}), core.calcularDiaria().promotor); assert.equal(core.valorPromotor({ valorPromotorCentavos: 15000 }), 15000);

// 8) Termos: informam diária, comissão, repasse, idade e treinamento — e só eles discriminam isso
for (const perfil of ["loja", "promotor"]) { const t = core.textoTermos(perfil); assert.ok(t.includes("R$") && /200,00/.test(t) && /148,52/.test(t) && /142,50/.test(t) && /0,99%/.test(t) && /4,98%/.test(t) && /4 a 7 horas|4 a 7/.test(t), perfil); }
// Termos: numeração sequencial limpa (1., 2., 3.…), sem "6-A" e sem cláusula sem número
for (const perfil of ["loja", "promotor"]) { const t = core.textoTermos(perfil), nums = [...t.matchAll(/<strong>(\d+)\.\s/g)].map((m) => Number(m[1])); assert.ok(nums.length >= 10, perfil); nums.forEach((n, i) => assert.equal(n, i + 1, `numeração quebrada em ${perfil}`)); assert.ok(!/\d-[A-Z]\./.test(t), "6-A"); assert.equal(t.split("<br><br>").length, nums.length, "cláusula sem número"); for (const k of [/Região de atendimento/, /cancelamento/i, /Como e quando o promotor recebe|Pagamento em custódia e repasse|Pagamento\./, /Privacidade/]) assert.match(t, k, perfil); }
assert.match(core.textoTermos("promotor"), /PRATICAMENTE/); assert.match(core.textoTermos("promotor"), /16 anos/);
assert.equal(core.esc("<img onerror=alert(1)>"), "&lt;img onerror=alert(1)&gt;");

// 9) taxas DINÂMICAS: com os mesmos valores, navegador (core.js) e servidor (split.js) calculam exatamente igual
{
  const nova = { diariaCentavos: 31000, comissaoCentavos: 6200, repasseCentavos: 24800, taxaFixaCentavos: 350, horasMin: 3, horasMax: 8.5, maxSemana: 5, versao: 4 };
  const { erro, cfg: ok } = srv.validarTaxas(nova); assert.equal(erro, "");
  assert.equal(core.aplicarTaxas({ ...ok, versao: 4 }), true);
  assert.deepEqual(core.calcularDiaria(), srv.calcularDiaria({ ...ok, versao: 4 }));
  for (const m of [60, 180, 240, 510, 511]) assert.deepEqual(core.calcularTurno(m), srv.calcularTurno(m, { ...ok, versao: 4 }));
  // taxas dinâmicas + níveis: a comissão do Bronze é a vigente e os demais níveis escalam (navegador e servidor idênticos); o split congelado se reconstrói
  for (const n of ["bronze", "prata", "ouro", "platina"]) for (const b of [0, 3000]) { const sv = srv.calcularDiaria({ ...ok, versao: 4 }, n, b); assert.deepEqual(core.calcularDiaria(n, b), sv, `dinâmico ${n}/${b}`); assert.deepEqual(srv.calcularDiaria(srv.cfgDoSplit(sv), n, b), sv, `congelado ${n}/${b}`); assert.equal(sv.promotor + sv.app + sv.taxaMp, sv.total); }
  // comissão do Bronze = 20% da diária nova (6200/31000) sobre o líquido do MP; Platina escala 10/25 disso
  assert.equal(srv.calcularDiaria({ ...ok, versao: 4 }, "bronze").pct, 20); assert.equal(srv.calcularDiaria({ ...ok, versao: 4 }, "platina").pct, 8);
  for (const [e, sd] of [["08:00", "10:59"], ["08:00", "11:00"], ["08:00", "16:30"], ["08:00", "16:31"]]) assert.equal(core.validarTurno(e, sd), srv.validarTurno(e, sd, ok), `${e}-${sd}`);
  assert.equal(core.valorPromotor({}), core.calcularDiaria().promotor); assert.match(core.textoTermos("loja"), /310,00/); assert.match(core.textoTermos("loja"), /de 3 a 8,5 horas|3 a 8,5/);
  assert.equal(core.calcularDiaria().total, 31350); assert.equal(core.calcularDiaria().promotor + core.calcularDiaria().app + core.calcularDiaria().taxaMp, 31350);
  // lixo vindo da rede nunca contamina a tela: mantém o último valor bom
  assert.equal(core.aplicarTaxas({ ...nova, repasseCentavos: 1 }), false); assert.equal(core.aplicarTaxas(null), false); assert.equal(core.aplicarTaxas({ ...nova, diariaCentavos: NaN }), false);
  assert.equal(core.TAXAS.repasseCentavos, 24800);
  // volta ao padrão para não afetar nada depois
  core.aplicarTaxas({ diariaCentavos: 20000, comissaoCentavos: 5000, repasseCentavos: 15000, taxaFixaCentavos: 0, horasMin: 4, horasMax: 7, maxSemana: 3, versao: 0 });
  assert.deepEqual(core.calcularDiaria(), srv.calcularDiaria());
  // o servidor jamais aceita split inconsistente
  assert.throws(() => srv.calcularDiaria({ ...ok, repasseCentavos: 1 }), /inconsistente/);
}
console.log("✓ paridade navegador×servidor, diária 200/50/150, idade 16+ e termos");

// 9) Camada de níveis/jogo: servidor e navegador idênticos
assert.deepEqual(cfg.NIVEIS.map((n) => [n.id, n.comissaoPct, n.minConcluidos]), srv.NIVEIS.map((n) => [n.id, n.comissaoPct, n.minConcluidos]), "NIVEIS diverge");
assert.deepEqual(cfg.CHAMADOS_PARA_SUBIR, srv.CHAMADOS_PARA_SUBIR);
for (const [n, id] of [[0, "bronze"], [29, "bronze"], [30, "prata"], [89, "prata"], [90, "ouro"], [189, "ouro"], [190, "platina"]]) { assert.equal(srv.nivelPorConcluidos(n).id, id); assert.equal(core.nivelPorConcluidos(n).id, id); }
for (const n of ["bronze", "prata", "ouro", "platina"]) for (const b of [0, 3000]) assert.deepEqual(core.calcularDiaria(n, b), srv.calcularDiaria(srv.PADRAO, n, b), `calcularDiaria ${n}/${b}`);
assert.equal(cfg.GEO_RAIO_METROS, SC.GEO.RAIO_METROS); assert.equal(cfg.VIDAS_MAX, SC.VIDAS_MAX); assert.equal(cfg.CANCELAMENTO_TARDIO_HORAS, SC.CANCELAMENTO_TARDIO_HORAS);
assert.deepEqual(cfg.BONUS_RUPTURA_CENTAVOS, SC.RUPTURA.BONUS_OPCOES_CENTAVOS);
// Os Termos reescritos falam em perda de prioridade/suspensão (não mais em "advertência").
for (const perfil of ["loja", "promotor"]) { const t = core.textoTermos(perfil); assert.match(t, /Platina 10%/); assert.match(t, /prioridade/); assert.match(t, /100 m|foto/); }


// 7) NENHUMA rota da API pode escapar da regra de "sem cache" (servidor) nem do bypass do service worker (GET).
//    Já aconteceu: respostas do painel de TI (auditoria, perfis) iam parar no Cache Storage do navegador.
{
    const fs = await import("node:fs"), path = await import("node:path");
    const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const sw = fs.readFileSync(path.join(raiz, "sw.js"), "utf8"), sv = fs.readFileSync(path.join(raiz, "server/server.js"), "utf8");
    const lista = (m, nome) => { assert.ok(m, `regex ${nome} não encontrada`); return new RegExp("^/(" + m[1].replace(/\\\//g, "/") + ")"); };
    const rSW = lista(sw.match(/\^\\\/\(([^)]*)\)\/\.test\(u\.pathname\)/), "do service worker"), rSV = lista(sv.match(/app\.use\(\/\^\\\/\(([^)]*)\)\/, Seg\.semCache\)/), "semCache do servidor");
    const sem = [];
    for (const f of [...fs.readdirSync(path.join(raiz, "server/rotas")).map((n) => "server/rotas/" + n), "server/server.js"]) {
        for (const m of fs.readFileSync(path.join(raiz, f), "utf8").matchAll(/app\.(get|post|put|delete)\(\s*["']([^"']+)["']/g)) {
            const p = m[2].replace(/:\w+/g, "x");
            if (p === "/") continue;   // página inicial (landing), não é API
            if (!rSV.test(p)) sem.push(`servidor: ${m[1].toUpperCase()} ${m[2]}`);
            if (m[1] === "get" && !rSW.test(p)) sem.push(`service worker: GET ${m[2]}`);
        }
    }
    assert.deepEqual(sem, [], "rotas fora das regras de no-cache: " + sem.join(" · "));
}
