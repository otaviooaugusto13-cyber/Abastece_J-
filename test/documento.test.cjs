// Validação de CPF/CNPJ (cadastro da loja e titular do cartão): dígitos verificadores, repetidos, tamanhos, lixo e payloads hostis.
const assert = require("node:assert/strict");
const V = require("../server/lib/validacao");
const casos = [];
const t = (nome, fn) => casos.push([nome, fn]);

t("CPF: válidos (com e sem máscara) passam; dígito errado, repetidos e tamanho errado falham", () => {
  for (const c of ["52998224725", "529.982.247-25"]) assert.ok(V.cpfValido(c), c);
  for (const c of ["52998224724", "11111111111", "00000000000", "1234567890", "529982247255", "", "abc"]) assert.ok(!V.cpfValido(c), c);
});
t("CNPJ: válidos passam; dígito errado, repetidos e tamanho errado falham", () => {
  for (const c of ["11222333000181", "11.222.333/0001-81"]) assert.ok(V.cnpjValido(c), c);
  for (const c of ["11222333000182", "00000000000000", "1122233300018", "112223330001811", ""]) assert.ok(!V.cnpjValido(c), c);
});
t("documento(): devolve só dígitos para CPF ou CNPJ válidos e recusa o resto com código estável", () => {
  assert.equal(V.documento("11.222.333/0001-81"), "11222333000181"); assert.equal(V.documento("529.982.247-25"), "52998224725");
  for (const x of ["12345678901", "123", "<script>alert(1)</script>", "11222333000181; DROP TABLE", "' OR 1=1 --", "９９９９９９９９９９９", null, undefined, 123, {}, []]) {
    assert.throws(() => V.documento(x), (e) => e.status === 400, `deveria recusar ${JSON.stringify(x)}`);
  }
});
t("cpf(): mensagem clara e código cpf-invalido", () => {
  assert.throws(() => V.cpf("52998224724"), (e) => e.codigo === "cpf-invalido" && /CPF inválido/.test(e.message));
});

let ok = 0;
for (const [nome, fn] of casos) { try { fn(); ok++; console.log("  ✓", nome); } catch (e) { console.log("  ✗", nome, "\n     ", e.message.split("\n")[0]); } }
console.log(`\n${ok}/${casos.length} testes de documento passaram`);
process.exit(ok === casos.length ? 0 : 1);
