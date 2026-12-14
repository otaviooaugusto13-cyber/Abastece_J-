import assert from "node:assert/strict"; import { abrirNavegador, tmp } from "./pw.mjs"; import { iniciar, prepararPagina } from "./harness.mjs";
const srv = await iniciar(), b = await abrirNavegador(); let falhas = 0;
const t = async (nome, fn) => { try { await fn(); console.log("  ✓", nome); } catch (e) { falhas++; console.log("  ✗", nome, "\n     ", e.message.split("\n")[0]); } };
const ctx = await b.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
const { pg } = await prepararPagina(ctx, srv.url);
await pg.addInitScript(() => { window.__DOCS_EXTRA = {
  "solicitacoes/ped1": { uid: "lojaA", loja: "Mercado Teste", data: "2026-12-09", horario: "06:00 – 12:00", foco: "Mercearia", status: "aceita", valorCentavos: 25000, promotorNome: "Ana" },
  "solicitacoes_financeiro/ped1": { uid: "lojaA", valor: 25000, taxaFixa: 0, total: 25000 } }; });
await pg.goto(srv.url + "/pagar.html?id=ped1"); await pg.waitForSelector("#estado-pedido:not([hidden])", { timeout: 8000 });
await pg.screenshot({ path: tmp("ui-pagar.png") });
await t("pagar.html mostra o 'Total a pagar' (antes ficava vazio por um comentário engolir a linha)", async () => { assert.match(await pg.textContent("#p-total"), /250,00/); });
await t("valor do serviço = valor OFERECIDO (R$ 250), não o padrão", async () => { assert.match(await pg.textContent("#p-valor"), /250,00/); });
await t("com cartão ativo o botão de pagar está habilitado; sem overflow horizontal", async () => {
  assert.equal(await pg.isDisabled("#btn-pagar"), false); const o = await pg.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]); assert.ok(o[0] <= o[1] + 1, o.join(">"));
});
await b.close(); await srv.fechar(); process.exit(falhas ? 1 : 0);
