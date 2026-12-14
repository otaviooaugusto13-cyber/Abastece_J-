# Lista de limpeza do repositório (PARA APROVAÇÃO — nada foi removido)

Verificado em 13/12/2026 a partir do zip `Abastece_J--main__8_.zip`. **Nenhum `git rm` foi executado.** Aprove a lista (ou risque itens) e rode os comandos da seção 3.

## 1. Como foi verificado
- O Render usa `rootDir: server` e `npm start` → `server/server.js`. O `buildCommand` só toca em `server/` e `cs/web/` (`../cs/web`).
- Copiei o projeto **sem** os itens abaixo e rodei `npm test` e `npm run test:ui`: tudo passou (mesmos testes de antes + os novos do Bloco 1A).
- `server/lib/estatico.js` já impede que esses arquivos sejam baixados pelo site (há teste para isso), mas eles continuam no Git e confundem quem lê o projeto.

## 2. Itens propostos

| Item | Motivo | Evidência | Risco de remover |
|---|---|---|---|
| `server.js` (raiz) | Cópia antiga do servidor: 179 linhas contra 204 do `server/server.js`, **não sobe sozinha** (`Cannot find module './split'`). O `package.json` da raiz aponta `start` para `server/server.js`. | `node server.js` falha; nenhuma referência de código além de comentários | Nenhum |
| `backend/` (pasta inteira: `backend/server/…`, `backend/pagar.js`, `backend/render.yaml`) | Versões antigas de `pedidos.js`, `pagamentos.js`, `server.js`, `pagar.js` e `render.yaml` (174 e 138 linhas diferentes dos vigentes). Quem edita aqui por engano não muda produção. | Só aparece em `estatico.js`/testes como caminho **proibido** de servir | Nenhum |
| `mnt/` (pasta; `mnt/user-data/outputs/abastece-ux-patch/…`) | Sobra de entrega anterior de patch, com `documento.js` antigo. | Sem referência em código | Nenhum |
| `f72d52fc-fb45-4f0f-a3f9-a6444c6240eb.jpg` (152 KB) | Imagem solta, sem referência em HTML/JS/JSON/YAML. | `grep` sem resultado | Baixo: se for arte original sua, guarde em outro lugar antes |
| `alteracoes-em-arquivos-existentes.patch` (44 KB) | Patch antigo já aplicado; citado só no `RELATORIO-UAT.md` e como arquivo que **não** pode ser servido. | Nenhuma referência de código | Nenhum |
| `RELATORIO-*.md` (10 arquivos), `ATUALIZACAO*.md`, `CORRECOES.md`, `MUDANCAS*.md` | Histórico de entregas antigas na raiz. **Sugestão: mover para `docs/historico/`** (não apagar a história). | Documentos, sem efeito em código | Nenhum |

Não incluí na lista: `GoogleDarkMap.jsx` e `RootAdminPanel.jsx` (documentados em `MAPA-GOOGLE.md` e `ROOT-ADMIN.md`; decida se ainda servem de referência), nem nada em `cs/`, `flutter/`, `docs/`.

## 3. Comandos (só depois de aprovar)

```
git rm -r backend mnt server.js f72d52fc-fb45-4f0f-a3f9-a6444c6240eb.jpg alteracoes-em-arquivos-existentes.patch
mkdir -p docs/historico
git mv RELATORIO-*.md ATUALIZACAO.md ATUALIZACAO-VAGAS.md CORRECOES.md MUDANCAS.md MUDANCAS-LOGIN-COMPROVANTE.md MUDANCAS-SESSOES-LOGIN-ASSETS.md docs/historico/
npm test && git commit -m "Limpeza: remove cópias antigas e move relatórios" && git push origin main
```

Se algum `git mv` reclamar de arquivo inexistente, apague o nome da linha e rode de novo.
