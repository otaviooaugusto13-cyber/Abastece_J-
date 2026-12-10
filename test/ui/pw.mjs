// Playwright é opcional (só para `npm run test:ui`): npm i -D playwright && npx playwright install chromium
let m; try { m = await import("playwright"); } catch { m = await import("/opt/npm-tools/node_modules/playwright/index.mjs"); }
export const chromium = m.chromium;
