// Páginas públicas de privacidade/exclusão de conta (exigência da Google Play) e arquivos que elas precisam. Sem rede, sem navegador.
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const lerA = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const Est = require("../server/lib/estatico");

const pag = lerA("excluir-conta.html");
assert.match(pag, /Abastece Já/); assert.match(pag, /Excluir minha conta/); assert.match(pag, /excluir-conta-pagina\.js/);
assert.match(pag, /EXCLUIR/); assert.match(pag, /anonimizad/i); assert.match(pag, /15 dias/);
assert.ok(!/<script(?![^>]*src=)[^>]*>/.test(pag), "sem script inline (o CSP bloqueia)");
assert.ok(!pag.includes("abastece.ja"), "nenhum domínio inventado");
for (const termo of [/funcion[áa]rio/i, /sal[áa]rio/i, /patr[ãa]o/i]) assert.ok(!termo.test(pag), "linguagem jurídica segura");

const priv = lerA("privacidade.html");
assert.match(priv, /excluir-conta\.html/); assert.match(priv, /Permissões do aparelho/); assert.match(priv, /RG ou CNH/);
assert.ok(!priv.includes("/pwa.js"), "script inexistente removido");
assert.ok(!/Ltda|LTDA/.test(priv), "sem razão social de exemplo");

// o servidor entrega as páginas e NÃO entrega empresa.json (só o espelho público)
for (const ok of ["/excluir-conta.html", "/excluir-conta-pagina.js", "/excluir-conta.js", "/empresa-dados.js", "/privacidade.html"]) assert.equal(Est.caminhoPublico(ok), true, ok);
assert.equal(Est.caminhoPublico("/empresa.json"), false, "empresa.json (dados do servidor) não é público");

// cache offline: tudo que a página de exclusão e o config.js importam está no service worker
const sw = lerA("sw.js");
for (const f of ["empresa-dados.js", "excluir-conta.js", "excluir-conta.html", "excluir-conta-pagina.js", "privacidade.html"]) assert.ok(sw.includes(`"${f}"`), `sw.js precisa pré-carregar ${f}`);
// o front nunca carrega o CPF completo nem o CNPJ de exemplo
for (const f of ["config.js", "empresa-dados.js", "excluir-conta.html", "privacidade.html", "landing.html"]) assert.ok(!/00\.000\.000\/0001-00|\d{3}\.\d{3}\.\d{3}-\d{2}/.test(lerA(f)), `${f}: sem CNPJ de exemplo nem CPF completo`);
console.log("✓ páginas públicas de privacidade e exclusão de conta");
