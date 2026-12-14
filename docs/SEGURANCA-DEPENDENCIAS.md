# Dependências: estado do `npm audit` (Fase 0)

Medido em 14/12/2026 com `npm audit --omit=dev` dentro de `server/` (a pasta que vai ao Render).

| | Antes | Depois da Fase 0 |
|---|---|---|
| `server/` (produção) | 13 (1 crítica, 2 altas, 10 moderadas) | **10 (0 críticas, 2 altas, 8 moderadas)** |
| Raiz (`npm audit` completo) | 17 (2 críticas, 2 altas) | não alterada: o Render não instala a raiz |

## O que foi corrigido
`npm audit fix` (sem mudança de versão maior; `server/package.json` ficou igual, só o `package-lock.json` mudou):
`websocket-driver` (**crítica**), `fast-xml-parser`, `node-forge`, `gaxios`.

## O que sobra em `server/` e por que não foi atualizado

| Pacote | Gravidade | Origem | Atinge o app? | Caminho |
|---|---|---|---|---|
| `uuid` (<11.1.1), `gaxios`, `google-gax`, `retry-request`, `teeny-request`, `@google-cloud/firestore`, `@google-cloud/storage`, `firebase-admin` | moderada (8) | cadeia do `firebase-admin` 12 | **Baixa.** O aviso é "falta checagem de limite de buffer em uuid v3/v5/v6 quando o chamador passa um buffer". As bibliotecas do Google usam `uuid` v4 sem buffer. | Só some com `firebase-admin` **14** (versão maior). Atualizar exige testar login, Firestore, Storage e claims em **homologação**. Entra na Fase 4 junto com a homologação. |
| `pptxgenjs` e `image-size` | alta (2) | relatório PPT do painel de CS | **Não alcançável hoje.** O aviso é de negação de serviço ao ler imagens JXL/HEIF malformadas; `image-size` só roda quando se adiciona imagem ao slide, e `server/lib/cs/relatorio.js` não chama `addImage`. | Mantido (ver abaixo). Revisar se o relatório passar a incluir imagens. |

## `pptxgenjs`: mantido
- **Evidência de uso no código:** `GET /cs/relatorio?formato=pptx` (`server/lib/cs/rotas.js`, `gerarPPTX`) e o painel de CS (`cs/web/abas.tsx`) oferecem "PowerPoint (.pptx)" como formato **padrão** da exportação. Há teste (`test/cs.test.cjs`).
- **O que eu não consigo ver:** se alguém usa de fato em produção. Não tenho acesso ao seu Render nem à trilha de auditoria.
- **Decisão (regra "na dúvida, mantém e documenta"):** dependência mantida e vulnerabilidade documentada aqui. Se você confirmar que ninguém exporta PPT, a remoção é: apagar `pptxgenjs` de `package.json` e `server/package.json`, e a função `gerarPPTX`/opção "pptx" no CS.
- **Texto do relatório:** a linguagem "contratados fixos / jornada" do relatório é tratada na Fase 1 (glossário).

## Raiz
A raiz só roda testes e scripts. Suas vulnerabilidades extras vêm de pacotes de desenvolvimento e não vão para produção. O `package-lock.json` da raiz estava fora de sincronia (faltavam `pptxgenjs` e `typescript`), o que fazia o `npm ci` do CI falhar; foi regenerado.

## Como repetir
```
cd server && npm audit --omit=dev
```
No CI o passo "Auditoria de dependências do servidor" continua informativo (`continue-on-error`). Passa a bloquear quando restar só o que está documentado acima.
