# Conta Root e variáveis de bootstrap

## Como funciona hoje (código lido na Fase 0; nada foi alterado)
| Variável / constante | Para que serve | Onde |
|---|---|---|
| `ROOT_EMAILS_PADRAO` (no código) | E-mail Root fixo da plataforma. O servidor o reconhece pelo token verificado do Google (`email` + `email_verified`). | `server/lib/seguranca.js:101` |
| `ROOT_EMAILS` (variável do Render) | Acrescenta outros e-mails Root, separados por vírgula. | `seguranca.js` (`emailsRoot`) e `render.yaml` |
| `ADMIN_BOOTSTRAP_EMAIL` | Concede o papel de ADM a uma conta que já existe e tem e-mail verificado. Remover depois de entrar. | `server/lib/bootstrap-admin.js` |
| `ROOT_BOOTSTRAP_EMAIL` | **Legado.** Promove a Root um ADM existente. Funciona e tem teste, mas **não está no `render.yaml`**. | `server/lib/root.js:54` |
| `TI_BOOTSTRAP_EMAIL/NOME/SENHA` | Cria o primeiro gestor de TI. A senha é de uso único: remover depois de entrar. | `server/lib/ti/` |

O e-mail Root padrão também está escrito nos scripts `server/definir-admin.js` e `scripts/definir-admin.js` (como padrão da linha de comando) e em `CUSTODIA-ESCROW.md`.

## Inconsistência encontrada
Os comentários do código citam `ROOT_BOOTSTRAP_EMAIL`, o `render.yaml` cita `ROOT_EMAILS` e `ADMIN_BOOTSTRAP_EMAIL`. Não há erro de funcionamento: são três mecanismos diferentes (Root fixo, Root extra, bootstrap legado). O que faltava era esta explicação.

## Decisão sua (mantida): o e-mail padrão continua no código
O sistema **nunca** fica sem Root. A migração do e-mail para variável só acontece depois de você confirmar que a variável existe no Render. Passos propostos, quando você confirmar:
1. No Render, definir `ROOT_EMAILS` com o e-mail Root atual (e conferir que o valor salvou).
2. Publicar o código novo, que lê `ROOT_EMAILS` e só então deixa de usar o padrão fixo; se `ROOT_EMAILS` estiver vazio em produção, o servidor **continua usando o padrão e avisa no log**.
3. Entrar no painel Root e testar uma ação que exige Root.
4. Só depois remover o padrão do código (e dos dois `definir-admin.js`).
5. Aviso: **o e-mail Root é uma conta Google**. Ative verificação em duas etapas nela; quem controla essa conta controla as taxas e as regras de cancelamento.
