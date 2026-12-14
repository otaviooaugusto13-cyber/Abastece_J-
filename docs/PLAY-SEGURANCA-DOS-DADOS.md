# Play Console — “Segurança dos dados” e permissões (Abastece Já)

Guia para preencher o formulário **Conteúdo do app → Segurança dos dados** de forma coerente com o que o código realmente faz.
Cada linha diz onde está a evidência no projeto. **Itens marcados CONFIRMAR dependem de algo que o repositório não mostra** (o projeto Android/TWA, decisões suas ou revisão jurídica). O formulário é preenchido por você na Play Console; a Política de Privacidade (`/privacidade.html`) já está alinhada a esta tabela.

URLs a informar: política de privacidade `…/privacidade.html` · exclusão de conta e dados `…/excluir-conta.html` (mesmo domínio do site).

## 1. Dados coletados

| Categoria do Google | Coletado? | Quais dados / para quê | Compartilhado com terceiros? | Evidência |
|---|---|---|---|---|
| Localização aproximada e precisa | Sim | Check-in/check-out (confirma presença a até 100 m da loja), ofertas “perto de mim”, pin anônimo do prestador no mapa das lojas (com o app aberto), local da loja. Finalidade: funcionalidade do app e prevenção de fraude. | Pins anônimos com posição aproximada ficam visíveis às lojas próximas; não há venda nem publicidade. | `promotor-online.js`, `geo.js`, `server/rotas/execucao.js` |
| Informações pessoais: nome, e-mail, telefone, ID do usuário, data de nascimento, outros (CPF/CNPJ) | Sim | Conta, cadastro, verificação de idade (16+), emissão de comprovante. CPF, nascimento, telefone e Pix ficam cifrados (AES-256-GCM). | Loja e prestador veem só o necessário (CPF aparece mascarado). | `server/lib/cripto.js`, `server/rotas/conta.js`, `privacidade.html` §4 |
| Informações financeiras: histórico de compras/pagamentos, outras (chave Pix / conta de recebimento) | Sim | Pagamento em custódia, repasse, estorno, comprovante. **Número do cartão não é guardado** (só bandeira, final e validade); o tratamento é do Mercado Pago. | Mercado Pago (processador de pagamento, age em nosso nome). | `server/rotas/pagamentos.js`, `CUSTODIA-ESCROW.md` |
| Fotos | Sim | Foto da gôndola no check-out (prova do serviço) e fotos do RG/CNH (cifradas). | Marca/indústria vinculada ao pedido pode ver a foto do check-out daquele serviço. | `camera.js`, `server/lib/documento.js` |
| Arquivos e documentos | Sim (opcional) | Currículo em PDF no Mural de Vagas, só com opt-in. | Empresas das vagas em que a pessoa se candidata. | `server/lib/vagas.js`, `server/lib/curriculo.js` |
| Mensagens | Sim | Chat/chamados de suporte. | Não. | `server/lib/suporte.js` |
| Atividade no app / conteúdo gerado | Sim | Avaliações, progresso do treinamento, trilha de auditoria (segurança). | Não. | `server/lib/reputacao.js`, `auditoria` |
| Informações e desempenho do app | Sim | Registros de erro e chamados automáticos para correção de falhas. | Não. **CONFIRMAR** se o Sentry (bloco 5) for ligado: passa a ser “diagnóstico” enviado a um prestador de serviço. | `erros-globais.js` |
| Identificadores de dispositivo ou outros | Sim | Token de notificação (FCM), só se a pessoa ativar. | Google (Firebase Cloud Messaging). | `push.js` |
| Contatos, calendário, saúde, áudio, histórico de navegação | **Não** | — | — | — |

## 2. Práticas de segurança (respostas sugeridas)

- **Dados criptografados em trânsito:** Sim (HTTPS; HSTS e CSP em `server/lib/seguranca.js`).
- **Pedido de exclusão de dados:** Sim — dentro do app (aba Conta → “Excluir minha conta”) e pela página pública `excluir-conta.html`. Registros financeiros ficam **anonimizados** pelo prazo definido em `empresa.json` (`retencaoFinanceiraAnos`, hoje 5 anos — CONFIRMAR com contador/advogado) e depois são eliminados.
- **Revisão de segurança independente:** Não (ainda). Não marque “Sim” sem relatório de terceiro.
- **Política de Famílias / público infantil:** o app **não** é para crianças; o cadastro de prestador aceita **16 e 17 anos com responsável**. CONFIRMAR em “Público-alvo e conteúdo” que as faixas escolhidas incluem esse público e que isso é coerente com os Termos (revisão jurídica).

## 3. Compartilhamento: como classificar

O Google não considera “compartilhamento” a transferência a **prestadores de serviço que tratam dados em nosso nome** (Firebase/Google, Render, Mercado Pago como processador). Já a exibição de dados a **outro usuário** do app (loja ↔ prestador, marca vinculada ao pedido) é funcionalidade do serviço descrita na política. CONFIRMAR com seu jurídico como declarar o Mercado Pago (processador) e a exibição à marca.

## 4. Permissões do Android

O projeto Android/TWA **não está neste repositório** (só o `assetlinks.json` e o site). Como o app abre o site em Trusted Web Activity, localização, câmera e notificações são pedidas pelo Chrome no momento do uso. **CONFIRMAR** no `AndroidManifest.xml`/`twa-manifest.json` gerado que só estas permissões estão declaradas e que não há permissões extras (contatos, SMS, segundo plano etc.):

| Permissão | Para quê | Quando |
|---|---|---|
| Localização (precisa/aproximada) | check-in/out, ofertas por proximidade, mapa | só com o app aberto (o envio periódico ocorre enquanto o app está visível) |
| Câmera | foto da gôndola, foto do documento | ao tocar em tirar foto |
| Notificações | pedidos, pagamentos, repasses | só se a pessoa ativar |

Se o Manifest tiver **localização em segundo plano**, o Google exige declaração e vídeo de demonstração — o código atual **não** usa isso.

## 5. Antes de enviar o formulário

1. Conferir cada linha acima contra o que está em produção (nada de dado marcado “Não” que o app coleta).
2. Colar as duas URLs (privacidade e exclusão de conta).
3. Se mudar algo que coleta dados (Sentry, analytics, novo campo), voltar aqui e atualizar o formulário e a política.
