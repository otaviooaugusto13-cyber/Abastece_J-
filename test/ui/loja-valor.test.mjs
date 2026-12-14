import assert from "node:assert/strict"; import { abrirNavegador, tmp } from "./pw.mjs"; import { iniciar, prepararPagina } from "./harness.mjs";
let n = 0; const srv = await iniciar({ api: { "POST /criarPedido": async (b) => { n++; await new Promise((r) => setTimeout(r, 250)); return { id: "p" + n, valor: b.valorCentavos, taxaFixa: 0, total: b.valorCentavos }; } } }), b = await abrirNavegador(); let falhas = 0;
const t = async (nome, fn) => { try { await fn(); console.log("  ✓", nome); } catch (e) { falhas++; console.log("  ✗", nome, "\n     ", e.message.split("\n")[0]); } };
const ctx = await b.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const { pg, erros } = await prepararPagina(ctx, srv.url);
await pg.goto(srv.url + "/index.html"); await pg.waitForSelector("#screen-main.active", { timeout: 8000 });
await pg.evaluate(() => document.querySelector('[data-ir="pedir"], #btn-pedir, .dock-pedir, .dock-fab')?.click()); await pg.waitForTimeout(300);
if (!(await pg.isVisible("#p-valor"))) await pg.getByText("Pedir", { exact: true }).first().click();
await pg.waitForSelector("#p-valor", { state: "visible", timeout: 5000 });
const chamadasPedido = () => srv.chamadas.filter((c) => c.rota === "POST /criarPedido");
await t("campo de valor existe, vem com o padrão R$ 200 e abre teclado NUMÉRICO no celular", async () => {
  assert.equal(await pg.inputValue("#p-valor"), "200"); assert.equal(await pg.getAttribute("#p-valor", "inputmode"), "numeric");
  assert.ok(await pg.evaluate(() => parseFloat(getComputedStyle(document.getElementById("p-valor")).fontSize)) >= 16, "fonte < 16px faz o iOS dar zoom ao focar");
});
const amanha = new Date(Date.now() + 86400000 + 3600000 * -3).toISOString().slice(0, 10);
await pg.fill("#p-data", amanha); await pg.fill("#p-local", "Mercado Teste — Rua 1, Itapira"); await pg.fill("#p-entrada", "06:00"); await pg.fill("#p-saida", "12:00");
await t("turno 6h–12h: resumo mostra R$ 200,00 (padrão) e o valor é EDITÁVEL", async () => {
  await pg.waitForSelector("#split-card:not([hidden])"); assert.match(await pg.textContent("#sc-total"), /200,00/);
  await pg.fill("#p-valor", "250"); assert.match(await pg.textContent("#sc-valor"), /250,00/); assert.match(await pg.textContent("#sc-total"), /250,00/); assert.equal(await pg.textContent("#e-valor"), "");
  await pg.locator("#campo-valor").scrollIntoViewIfNeeded(); await pg.evaluate(() => window.scrollBy(0, 120)); await pg.screenshot({ path: tmp("ui-form-360.png") });
});
await t("atalho +R$ 50 soma ao valor; 'Valor padrão' volta ao mínimo; teto de R$ 1.000 respeitado", async () => {
  await pg.click('[data-valor-add="5000"]'); assert.equal(await pg.inputValue("#p-valor"), "300"); await pg.click("#valor-padrao"); assert.equal(await pg.inputValue("#p-valor"), "200");
  await pg.fill("#p-valor", "990"); await pg.click('[data-valor-add="5000"]'); assert.equal(await pg.inputValue("#p-valor"), "1000");
});
await t("valores inválidos (abaixo do piso, acima do teto, vazio, texto, negativo) mostram erro e escondem o resumo", async () => {
  for (const [v, re] of [["150", /mínimo/i], ["1001", /máximo/i], ["", /Informe/i]]) { await pg.fill("#p-valor", v); assert.match(await pg.textContent("#e-valor"), re, `valor ${v}`); assert.ok(await pg.isHidden("#split-card"), `resumo visível com ${v}`); }
  await pg.fill("#p-valor", "-5"); assert.equal(await pg.inputValue("#p-valor"), "5"); await pg.fill("#p-valor", "abc"); assert.equal(await pg.inputValue("#p-valor"), ""); await pg.fill("#p-valor", "<script>"); assert.equal(await pg.inputValue("#p-valor"), "");
});
await t("enviar com valor inválido NÃO chama o servidor", async () => {
  await pg.fill("#p-valor", "150"); await pg.click("#btn-enviar"); await pg.waitForTimeout(300); assert.equal(chamadasPedido().length, 0);
});
await t("enviar R$ 250: manda valorCentavos=25000 e chaveEnvio; duplo toque rápido gera UMA chamada", async () => {
  await pg.fill("#p-valor", "250"); const chip = pg.locator("#p-foco-chips .chip, .chips-setor .chip, [data-setor]").first(); if (await chip.count()) await chip.click().catch(() => {});
  await pg.evaluate(() => { const b = document.getElementById("btn-enviar"); b.click(); b.click(); b.click(); }); await pg.waitForTimeout(900);
  const c = chamadasPedido(); assert.equal(c.length, 1, "chamadas: " + c.length); assert.equal(c[0].body.valorCentavos, 25000); assert.match(c[0].body.chaveEnvio, /^[A-Za-z0-9_-]{16,64}$/);
  for (const k of ["valor", "total", "comissao", "promotor", "split"]) assert.ok(!(k in c[0].body), "cliente não deve mandar " + k);
});
await t("sem overflow horizontal no formulário em 360px e em 320px", async () => {
  for (const w of [360, 320]) { await pg.setViewportSize({ width: w, height: 700 }); await pg.waitForTimeout(150); const o = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, fora: [...document.querySelectorAll("#screen-main *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && getComputedStyle(e).position !== "fixed" && !e.closest("[hidden]"); }).slice(0, 4).map((e) => e.tagName + "#" + e.id + "." + String(e.className).slice(0, 30)) })); assert.ok(o.sw <= o.cw + 1, `${w}px: scrollWidth ${o.sw} > ${o.cw}`); assert.deepEqual(o.fora, [], `${w}px elementos fora da tela`); }
});
await pg.setViewportSize({ width: 360, height: 740 });
console.log("erros:", erros.filter((e) => !/Failed to load resource/.test(e)).slice(0, 5));
await b.close(); await srv.fechar(); process.exit(falhas ? 1 : 0);
