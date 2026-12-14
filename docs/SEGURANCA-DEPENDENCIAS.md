# Dependências: estado do `npm audit` (Fase 0)

Medido em 14/12/2026 com `npm audit --omit=dev` dentro de `server/` (a pasta que vai ao Render).

| | Antes | Depois da Fase 0 |
|---|---|---|
| `server/` (produção) | 13 (1 crítica, 2 altas, 10 moderadas) | **10 (0 críticas, 2 altas, 8 moderadas)** na Fase 0; **8 (0 críticas, 0 altas, 8 moderadas)** depois da remoção do `pptxgenjs` (Fase 1) |
| Raiz (`npm audit` completo) | 17 (2 críticas, 2 altas) | não alterada: o Render não instala a raiz |

## O que foi corrigido
`npm audit fix` (sem mudança de versão maior; `server/package.json` ficou igual, só o `package-lock.json` mudou):
`websocket-driver` (**crítica**), `fast-xml-parser`, `node-forge`, `gaxios`.

## O que sobra em `server/` e por que não foi atualizado

| Pacote | Gravidade | Origem | Atinge o app? | Caminho |
|---|---|---|---|---|
| `uuid` (<11.1.1), `gaxios`, `google-gax`, `retry-request`, `teeny-request`, `@google-cloud/firestore`, `@google-cloud/storage`, `firebase-admin` | moderada (8) | cadeia do `firebase-admin` 12 | **Baixa.** O aviso é "falta checagem de limite de buffer em uuid v3/v5/v6 quando o chamador passa um buffer". As bibliotecas do Google usam `uuid` v4 sem buffer. | Só some com `firebase-admin` **14** (versão maior). Atualizar exige testar login, Firestore, Storage e claims em **homologação**. Entra na Fase 4 junto com a homologação. |

## `pptxgenjs`: removido (Fase 1)
- A exportação em PowerPoint do painel de CS foi **removida** a pedido do dono (nunca usada). O módulo CS e o `/painel-cs` continuam; o relatório executivo segue em HTML (imprime como PDF) e CSV.
- `pptxgenjs` saiu de `package.json` e `server/package.json` (e dos dois `package-lock.json`). Com ele saíram `image-size` e as 2 vulnerabilidades **altas** que ele trazia.
- O formato `pptx` agora responde 400 em `GET /cs/exportar`. O padrão passou a ser HTML.
- O relatório deixou de comparar com "contratados fixos" e passou a mostrar **custo por serviço** (gasto ÷ serviços concluídos), com valores reais.

## Raiz
A raiz só roda testes e scripts. Suas vulnerabilidades extras vêm de pacotes de desenvolvimento e não vão para produção. O `package-lock.json` da raiz estava fora de sincronia (faltavam `pptxgenjs`, hoje removido, e `typescript`), o que fazia o `npm ci` do CI falhar; foi regenerado.

## Como repetir
```
cd server && npm audit --omit=dev
```
No CI o passo "Auditoria de dependências do servidor" continua informativo (`continue-on-error`). Passa a bloquear quando restar só o que está documentado acima.
