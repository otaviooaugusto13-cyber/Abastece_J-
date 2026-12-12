# Custódia (escrow) e repasse — Abastece Já

**Fluxo:** pedido (`pagamentoStatus: pending`) → prestador aceita → loja paga o valor integral no Checkout Pro (Pix ou cartão à vista) → `paid` + método detectado (`pix`/`credit_card`) → check-in liberado → check-out com foto → `statusServico: awaiting_manager_approval` → gerente clica "Aprovar serviço" (`POST /aprovarServico`; automático após `AUTO_APROVACAO_HORAS`, padrão 72 h) → custódia liberada e repasse enviado (MP Payouts se `MP_PAYOUT_ATIVO=1`, senão fila manual no ADM → Financeiro → Saques).

**Estado:** `status` continua `aceita` durante pagamento/execução (compatibilidade com o restante do app); vira `paga` na aprovação. O estado "aguardando aprovação" fica em `statusServico`.

**Cancelamento (`POST /v1/payments/{id}/refunds`):** prestador cancela serviço pago → estorno 100% + perda de prioridade (padrão 24 h). Loja cancela tardio / ausente → estorno parcial retendo taxa de deslocamento (vai ao prestador) + taxa operacional (plataforma). Valores editáveis só pelo Root (ADM → Configurações → Regras de cancelamento; `GET/PUT /root/cancelamento`).

**Dados de recebimento:** `PUT /perfil/promotor/recebimento` (Pix ou conta de qualquer banco; CPF do titular = CPF do cadastro; recusa número de cartão). Troca de dados bloqueia saque por 24 h.

**Avaliações:** `POST /avaliarServico` → `pending_moderation`; ADM → Avaliações aprova/oculta; média pública só das aprovadas.

**Root:** `praticamentelideranca@gmail.com` (e-mail verificado) é Root no servidor; extras via `ROOT_EMAILS`.

**Variáveis novas:** `MP_PAYOUT_ATIVO`, `MP_PAYOUT_SIGNATURE_KEY`, `AUTO_APROVACAO_HORAS`, `ROOT_EMAILS`, `CANCEL_*` (padrões).
