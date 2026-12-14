// Garante que os textos públicos não voltem a descrever o fluxo antigo de pagamento (a loja paga DEPOIS; divisão automática; nota "na hora").
// Fluxo vigente (CUSTODIA-ESCROW.md): a loja paga quando o prestador aceita, o valor fica em custódia até a aprovação, só então há repasse.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import assert from "node:assert/strict";
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ARQUIVOS = ["index.html", "landing.html", "promotor.html", "core.js", "script.js", "script-personal.js", "pagar.html", "pagar.js"];
const PROIBIDAS = [
  [/só paga depois/i, "a loja paga na aceitação, não depois do serviço"],
  [/paga(mento)? (é feito )?depois/i, "pagamento não é posterior ao serviço"],
  [/dividido automaticamente/i, "não há divisão automática: há custódia e repasse após aprovação"],
  [/divisão automática/i, "não há divisão automática"],
  [/pagamento por pix com nota autom/i, "o comprovante não substitui nota fiscal; o pagamento fica em custódia"],
  [/cai na carteira .* na hora/i, "o repasse não é instantâneo (fila manual)"],
  [/Você recebe\b/, "nunca prometa valor líquido fixo: use 'até R$ X, sujeito às taxas do meio de pagamento'"],
];
let falhas = [];
for (const arq of ARQUIVOS) {
  const f = path.join(RAIZ, arq); if (!fs.existsSync(f)) continue;
  fs.readFileSync(f, "utf8").split("\n").forEach((linha, i) => { for (const [re, porque] of PROIBIDAS) if (re.test(linha)) falhas.push(`${arq}:${i + 1} → ${porque}`); });
}
assert.deepEqual(falhas, [], "Textos de pagamento desatualizados:\n" + falhas.join("\n"));
console.log("  ✓ textos públicos coerentes com a custódia (nada de 'paga depois', 'divisão automática' ou líquido prometido)");
const idx = fs.readFileSync(path.join(RAIZ, "index.html"), "utf8");
assert.match(idx, /custódia/i); assert.match(fs.readFileSync(path.join(RAIZ, "landing.html"), "utf8"), /custódia/i);
console.log("  ✓ index e landing explicam a custódia");
