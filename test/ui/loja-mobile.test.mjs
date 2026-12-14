import assert from "node:assert/strict"; import { abrirNavegador, tmp } from "./pw.mjs"; import { iniciar, prepararPagina } from "./harness.mjs";
const srv = await iniciar(), b = await abrirNavegador(); let falhas = 0;
const t = async (nome, fn) => { try { await fn(); console.log("  ✓", nome); } catch (e) { falhas++; console.log("  ✗", nome, "\n     ", e.message.split("\n")[0]); } };
const ctx = await b.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const { pg, erros } = await prepararPagina(ctx, srv.url);
await pg.goto(srv.url + "/index.html"); await pg.waitForSelector("#screen-main.active", { timeout: 8000 }).catch(() => {});
await pg.screenshot({ path: tmp("ui-home-360.png") });
console.log("erros de console até aqui:", erros.slice(0, 6));
await t("a loja entra no painel (stubs de Firebase + /sessao)", async () => { assert.ok(await pg.locator("#screen-main.active").count()); });
await t("home sem localização: o mapa AINDA é tentado e, sem rede, mostra o motivo (não fica mudo)", async () => { await pg.waitForSelector(".mp-diag:not([hidden])", { timeout: 20000 }); const tx = await pg.textContent(".mp-diag"); assert.match(tx, /Google|Mapa indisponível|bloque|alternativo/i, tx); });
await t("sem mapa: o botão 'Definir localização da loja' fica visível (não atrás do cabeçalho) e dentro da tela", async () => {
  const bt = pg.locator(".mp-vazio .btn"); await bt.waitFor({ state: "visible", timeout: 5000 }); const r = await bt.boundingBox();
  assert.ok(r.y > 150, "botão sob o cabeçalho: y=" + r.y); assert.ok(r.x >= 0 && r.x + r.width <= 360, "estoura a largura"); assert.ok(r.height >= 32, "alvo de toque pequeno: " + r.height);
  const dock = await pg.locator(".dock, #dock, nav").first().boundingBox().catch(() => null); if (dock) assert.ok(r.y + r.height <= dock.y + 2, "botão atrás do dock");
});
await b.close(); await srv.fechar(); process.exit(falhas ? 1 : 0);
