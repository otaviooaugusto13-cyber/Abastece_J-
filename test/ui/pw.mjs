// Playwright é devDependency do projeto (npm ci instala). O navegador é separado:
//   npx playwright install chromium            (Windows/macOS)
//   npx playwright install --with-deps chromium (Linux/CI)
let m;
try {
  m = await import("playwright");
} catch (e) {
  if (e?.code !== "ERR_MODULE_NOT_FOUND" && e?.code !== "MODULE_NOT_FOUND") throw e;
  console.error("\n✗ Playwright não está instalado. Rode, na raiz do projeto:\n    npm ci\n    npx playwright install chromium\n  (no Linux/CI: npx playwright install --with-deps chromium)\n");
  process.exit(1);
}
export const chromium = m.chromium;

/** Abre o Chromium; se o navegador não foi baixado, explica o que fazer em vez de mostrar um erro técnico. */
export async function abrirNavegador(opcoes = {}) {
  try { return await chromium.launch(opcoes); } catch (e) {
    if (/Executable doesn't exist|browserType\.launch|playwright install/i.test(String(e?.message))) {
      console.error("\n✗ O Playwright está instalado, mas falta o navegador. Rode:\n    npx playwright install chromium\n  (no Linux/CI: npx playwright install --with-deps chromium)\n");
      process.exit(1);
    }
    throw e;
  }
}

import os from "node:os"; import path from "node:path";
/** Caminho de arquivo temporário que funciona em Windows, macOS e Linux (no lugar de "/tmp/..."). */
export const tmp = (nome) => path.join(os.tmpdir(), nome);
