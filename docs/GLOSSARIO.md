# Glossário oficial do Abastece Já

Objetivo: usar sempre as mesmas palavras nas telas, e-mails, notificações, relatórios e Termos, com linguagem de **intermediação tecnológica entre estabelecimentos e prestadores autônomos**.

> **Situação (Fase 1.1):** este glossário está publicado. A **aplicação nas telas ainda não foi feita** (não estava no lote aprovado): hoje "promotor" e "turno" ainda aparecem muito nas telas. A troca será feita em um zip próprio, com revisão de cada tela.

## Regra de ouro
Só os **textos que a pessoa lê** mudam. **Rotas, nomes de arquivo, nomes de campos e valores internos permanecem** para não quebrar o app publicado (TWA) nem os dados existentes: `promotor.html`, `script-personal.js`, `/promotor/...`, `role: "promotor"`, `turnos`, etc.

## Termos para usar nas telas

| Use | No lugar de | Observação |
|---|---|---|
| **prestador** / prestador autônomo | promotor, funcionário, colaborador, repositor contratado | O prestador organiza o próprio trabalho. |
| **estabelecimento** / estabelecimento contratante (ou "loja", em telas da própria loja) | patrão, empregador, empresa contratante de mão de obra | A loja contrata um **serviço**, não uma pessoa. |
| **oportunidade de serviço** / **serviço** | turno, vaga (nas telas de serviço), plantão, escala | Descreve o serviço: escopo, categorias, duração estimada, local e acesso, materiais, segurança do local, critério de aprovação. |
| **janela de atendimento** da loja | horário de trabalho, jornada, expediente do prestador | É o período em que a **loja** atende. Não é horário imposto ao prestador. |
| **duração estimada** | carga horária, jornada | Estimativa do serviço. |
| **aceitar o serviço** | aceitar o turno, pegar o turno | |
| **iniciar** / **finalizar o serviço** (check-in / check-out) | bater ponto, entrada e saída do funcionário | Check-in e check-out são registros do serviço, com foto. |
| **repasse por serviço** | salário, pagamento, remuneração, diária | O prestador recebe um **repasse** por serviço concluído e aprovado. |
| **até R$ X, sujeito às taxas do meio de pagamento escolhido pelo contratante** | "você recebe R$ X", valor líquido fixo | Nunca prometer valor líquido fixo. |
| **taxa administrativa de cancelamento tardio** | multa | |
| **perda temporária de prioridade** | advertência, punição | |
| **suspensão ou bloqueio da conta, com direito de contestação** | banimento permanente, "conta bloqueada permanentemente" | Decisão já tomada (igual no servidor e nos Termos). |
| **contestação** (com protocolo) | recurso, apelação | |
| **nível** | cargo, promoção | Os níveis (Bronze a Platina) definem a comissão progressiva; não são cargos. |
| **oportunidade de emprego** (só no recurso opcional "Meu currículo") | vaga, candidatura (nas telas de serviço) | Contratação de emprego é direta entre a pessoa e a empresa, **fora da plataforma**. |

## Termos proibidos nas telas de serviço
funcionário, salário, patrão, jornada obrigatória, demissão, benefícios, vaga de emprego, candidatura (para serviço), horário de almoço ou intervalo imposto ao prestador, "contratados fixos", "custo por contratado".

## Vocabulário do pagamento (custódia)

| Termo | Significado para a pessoa |
|---|---|
| **Pagamento em custódia** | A loja paga o valor integral quando o prestador aceita. O dinheiro fica guardado até o serviço ser aprovado. |
| **Aguardando aprovação do gerente** | O prestador finalizou o serviço com foto; a loja confere. |
| **Aprovar serviço** | O gerente confirma. Se não responder em 72 h (configurável), a aprovação é automática. |
| **Repasse em análise** | Serviço aprovado; o repasse entrou na fila de conferência. |
| **Repasse enviado** | O valor foi enviado. Prazo decidido pelo dono: **3 dias úteis após a aprovação**, editável pelo Root. *Ainda não implementado:* a constante `REPASSE_PRAZO_DIAS_UTEIS` não existe no código e as telas ainda não informam esse prazo. |
| **Estorno** | Devolução ao contratante em cancelamento, total ou parcial, conforme as regras de cancelamento. |

Evitar nas telas: "em carência" e "disponível para saque" (modelo antigo de carteira), "divisão automática", "paga depois".

## O que NÃO muda (nomes internos)
- Status do pedido: `aberta`, `aceita`, `paga`, `concluida`, `cancelada`, `estornada`. O campo `status` continua `aceita` durante pagamento e execução; o estado novo fica em `statusServico` (`awaiting_manager_approval`, depois `approved`).
- Coleções, campos e rotas em português ou inglês já existentes.
- Arquivos como `promotor.html`, `script-personal.js`, `loja-vagas.js`, `vagas.js`.

## Como aplicar (plano da Fase 1.1)
1. Trocar textos visíveis em `index.html`, `promotor.html`, `landing.html`, `admin.html`, `script.js`, `script-personal.js`, `core.js` (Termos, FAQ), `loja-vagas.js`, e-mails e notificações do servidor.
2. Revisar os Termos em `core.js` com este glossário (e levar ao advogado: ver `PENDENCIAS-JURIDICAS.md`).
3. Teste automático que falha se palavra proibida voltar às telas de serviço (modelo: `test/textos-pagamento.test.js`).
