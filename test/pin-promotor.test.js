import assert from "node:assert/strict";
import { fotoSegura, iconeGota, corStatus } from "../pin-promotor.js";
import { detalheFinanceiro } from "../oferta-financeiro.js";
let n = 0; const t = (d, f) => { f(); n++; console.log("  ✓ " + d); };
t("foto: só https de domínio Google", () => { assert.equal(fotoSegura("https://lh3.googleusercontent.com/a/x=s96"), "https://lh3.googleusercontent.com/a/x=s96"); assert.equal(fotoSegura("http://lh3.googleusercontent.com/a"), ""); assert.equal(fotoSegura("https://evil.com/a.png"), ""); assert.equal(fotoSegura("javascript:alert(1)"), ""); });
t("gota: iniciais em SVG, sem injeção; borda verde online / âmbar atrasado", () => { const u = decodeURIComponent(iconeGota("<b>", true)); assert.ok(!u.includes("<b>")); assert.equal(corStatus(true), "#3DDC97"); assert.equal(corStatus(false), "#F5A524"); });
t("financeiro pendente: 'até', sem 'a partir de', sem margem da plataforma", () => { const h = detalheFinanceiro({ nivelId: "bronze", valorCentavos: 20000, pagamentoStatus: "pending" }); assert.match(h, /até/i); assert.ok(!/a partir de/i.test(h)); assert.ok(!/comiss/i.test(h)); });
t("financeiro pago: só a coluna do meio usado e valor exato do servidor", () => { const h = detalheFinanceiro({ nivelId: "bronze", valorCentavos: 20000, pagamentoStatus: "paid", pagamentoMetodo: "pix", valorPromotorCentavos: 14852, taxaMpCentavos: 198, comissaoCentavos: 4950 }); assert.match(h, /148,52/); assert.ok(!/a partir de/i.test(h)); });
console.log(`\n${n} testes do pin e do financeiro passaram`);
