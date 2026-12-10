// Quais caminhos do projeto o site pode servir ao público. LISTA DE PERMISSÃO (antes era lista de bloqueio: qualquer pasta nova, e até
// server.js/cripto.js soltos na raiz, ficava baixável por qualquer pessoa em /backend/..., /mnt/..., /server.js).
//   • arquivos da RAIZ com extensão de site (html, css, js, imagens, fonte) + /manifest.json
//   • subpastas públicas: assets/, icons/ e cs-app/ (build do painel de CS)
// Tudo o mais (código do servidor, testes, docs, pastas de patch, dotfiles) responde 404.
const DIRS_PUBLICOS = new Set(["assets", "icons", "cs-app"]);
const SO_NA_RAIZ_PRIVADOS = new Set(["/server.js", "/cripto.js"]);          // restos do servidor na raiz: nunca públicos, mesmo sendo .js
const EXT_SITE = /\.(html|css|js|png|svg|ico|webp|woff2)$/i;
const DIRS_PRIVADOS = /^\/(server|functions|test|scripts|node_modules|docs|cs|backend|flutter|mnt|painel-root|painel-suporte|painel-ti-react)(\/|$)/i;

/** true se `p` (caminho já decodificado, começando em "/") pode ser servido. */
function caminhoPublico(p) {
  if (typeof p !== "string" || !p.startsWith("/")) return false;
  if (p === "/") return true;
  if (!/^\/([\w.-]+\/)*[\w.-]*$/.test(p) || p.includes("..") || /(^|\/)\./.test(p)) return false;   // só [A-Za-z0-9_.-], sem "..", sem dotfile
  if (DIRS_PRIVADOS.test(p) || SO_NA_RAIZ_PRIVADOS.has(p.toLowerCase())) return false;
  const partes = p.split("/").filter(Boolean);
  if (partes.length > 1 && !DIRS_PUBLICOS.has(partes[0].toLowerCase())) return false;                  // subpasta fora da lista de permissão
  return p === "/manifest.json" || EXT_SITE.test(p);
}
module.exports = { caminhoPublico, DIRS_PUBLICOS };
