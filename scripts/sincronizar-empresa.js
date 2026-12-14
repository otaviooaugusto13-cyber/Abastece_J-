// Gera empresa-dados.js (espelho para o navegador) a partir de empresa.json, a ÚNICA fonte dos dados públicos da empresa.
//   Uso:  node scripts/sincronizar-empresa.js          → reescreve empresa-dados.js
//         node scripts/sincronizar-empresa.js --check  → só confere (sai com erro se estiver fora de sincronia; o npm test usa isto)
// O documento completo (CPF ou CNPJ) NÃO fica aqui: vai na variável de ambiente EMPRESA_DOCUMENTO do servidor (ver server/lib/empresa.js).
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dados = JSON.parse(fs.readFileSync(path.join(raiz, "empresa.json"), "utf8"));
const alvo = path.join(raiz, "empresa-dados.js");
const conteudo = `// GERADO por scripts/sincronizar-empresa.js a partir de empresa.json. NÃO EDITE À MÃO: altere empresa.json e rode o script.
// Só dados públicos (o CPF/CNPJ completo fica no servidor, na variável EMPRESA_DOCUMENTO).
export const EMPRESA_DADOS = ${JSON.stringify(dados, null, 2)};
`;
if (process.argv.includes("--check")) {
  const atual = fs.existsSync(alvo) ? fs.readFileSync(alvo, "utf8") : "";
  if (atual !== conteudo) { console.error("empresa-dados.js está fora de sincronia com empresa.json. Rode: node scripts/sincronizar-empresa.js"); process.exit(1); }
  console.log("empresa-dados.js em sincronia com empresa.json");
} else { fs.writeFileSync(alvo, conteudo); console.log("empresa-dados.js atualizado"); }
