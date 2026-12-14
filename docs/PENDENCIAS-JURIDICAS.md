# Pendências: advogado, contador, validações e decisões do dono

Este arquivo reúne tudo que **não deve ser tratado como resolvido** só porque o código foi alterado. Conforme decisão do dono, o aviso de "revisão pendente de advogado" **não** vai dentro dos textos públicos: fica aqui.

Atualizado na Fase 1 (lote seguro), 14/12/2026.

## A. Depende de ADVOGADO
1. **Termos de Uso** (`core.js`, modal; versão "2026-12-12"): autonomia do prestador, custódia, cancelamento com estorno, "taxa administrativa de cancelamento tardio" e "perda de prioridade", suspensão ou bloqueio com contestação.
2. **Política de Privacidade** (`privacidade.html`): bases legais de cada finalidade; prazo de guarda de **5 anos** para registros financeiros anonimizados; tratamento do resultado do teste de perfil (Eneagrama), que hoje é opcional e sem efeito na ordem das oportunidades.
3. **Trecho de pagamento em `core.js`** (alterado na revisão de custódia) e o **FAQ**.
4. **Texto de cancelamento e de taxas** (estorno total, estorno parcial retendo taxa de deslocamento e taxa operacional).
5. **Intermediação de emprego pelo currículo**: o recurso "Meu currículo" (opcional, desligado por padrão, com aceite próprio) só deve ser divulgado depois de confirmação jurídica.
6. **Risco de vínculo**: confirmar que nenhuma tela impõe horário, intervalo ou jornada ao prestador, e que a descrição do serviço (escopo, janela de atendimento da loja, critério de aprovação) está adequada.
7. **Banimento / contestação**: texto final e procedimento (protocolo, prazos, quem decide).
8. **Marcador anti-recadastro** (hash do CPF de conta bloqueada): base legal, prazo de guarda, texto da Política e efeito da rotação da chave (item 1.6, ainda não implementado).
9. **Menores de 18 anos**: o cadastro de 16 e 17 anos continua ativo até o dono mandar o resultado de `scripts/consultar-menores.js`. A decisão de passar para 18+ está tomada; a remoção das regras de menor está **bloqueada** até lá.

## B. Depende de CONTADOR
1. Comprovantes emitidos em nome de **pessoa física** (Otávio Augusto Moreira Tellini): o texto diz que o comprovante **não substitui nota fiscal**. Confirmar o enquadramento da atividade, a necessidade de CNPJ/MEI, notas fiscais e tributação.
2. Natureza do dinheiro em custódia e do repasse (quem recebe, em nome de quem, retenções).
3. Retenção de **5 anos** de registros financeiros.

## C. Valores PADRÃO a validar pelo dono (foram escolhidos pela IA anterior, não por regra do negócio)
- Taxa de deslocamento no cancelamento tardio: **R$ 20**.
- Taxa operacional: **10%**.
- Bloqueio temporário de prioridade: **24 h**.
(Editáveis só pelo Root: `GET/PUT /root/cancelamento`.)

## D. Validações TÉCNICAS externas
1. **Lista de bancos (ISPB)** em `server/lib/recebimento.js`: foi escrita de memória e **precisa ser conferida** com a lista oficial do Banco Central.
2. **API de Payouts do Mercado Pago**: implementada, **desligada** (`MP_PAYOUT_ATIVO`), assinatura da requisição não confirmada. Operação por fila manual.
3. **Saldo do Mercado Pago para repasse de pagamentos com cartão**: disponibilidade do saldo não confirmada.
4. **Exclusão de conta**: testada só com Firebase simulado. Testar com conta real antes de divulgar o botão.
5. **Teste ponta a ponta do pagamento** no ambiente de teste do Mercado Pago (pagar, check-in, check-out, aprovar, repasse manual, estorno total e parcial, webhook duplicado): depende das credenciais de teste.

## E. Pendências do DONO (não presumir respostas)
1. Resultado de `node scripts/consultar-menores.js` no Render: **não rodado**. Não se sabe se a aba Shell existe no plano atual.
2. Se a variável `ROOT_EMAILS` existe no Render: **não verificado**. Até confirmar, o e-mail Root permanece no código.
3. Plano do Render: não decidido (instância paga de US$ 7/mês ou plano free). Ver `docs/RENDER-CUSTO-E-HOMOLOGACAO.md`.
4. Credenciais de teste do Mercado Pago e e-mails de demonstração do revisor do Google: a criar.
5. `twa-manifest.json` do app Android: a localizar, para conferir permissões e público-alvo na Play Console.
6. **Origem do teste de Eneagrama** (hoje "PRATICAMENTE"): **não informada**. Precisa constar na Política e, se for de terceiros, pode exigir licença/autorização. Nada foi presumido.
7. Variável `EMPRESA_DOCUMENTO` no Render (CPF só pelo painel): a criar. Sem ela, a emissão de comprovante é bloqueada (409).
8. Chave do Google Maps: restringir (referrer + só Maps JavaScript API) e depois tornar o repositório privado.
9. Os 5 alertas de "Security and quality" do GitHub: tipo ainda não conferido.
10. Senha de teste em `test/ti.test.cjs`: confirmar que não é uma senha em uso real.
11. **ADMIN_BOOTSTRAP_EMAIL** do log do Render (e-mail inicial de ADM ainda não existe no Firebase Auth). Nada foi alterado.

## F. Achados da Fase 1 (lote seguro) a tratar nas próximas fases
1. `privacidade.html`, seção 3, ainda descreve o modelo antigo: "dividir o valor, creditar a carteira, permitir saques" e menciona "vínculo da conta do promotor por autorização OAuth" (removido). Precisa alinhar à custódia e ao repasse manual, junto com o advogado.
2. A **geração automática de bio e palavras-chave** (`gerarBio`, `gerarPalavrasChave` em `perfil-inteligente.js`) ainda usa traços do Eneagrama. O ranking de oportunidades **não** usa mais, mas a decisão "teste opcional, sem efeito algum" pode exigir também retirar os traços do texto gerado. **Decisão do dono pendente.**
3. Relatório de CS: a comparação com "contratados fixos" (custo CLT padrão de R$ 3.600/mês, 44 h/sem, 80% produtivo) foi **removida** e substituída por custo por serviço com dados reais. Os parâmetros antigos ficam ignorados se existirem salvos no Firestore (`cs_config/parametros`).
4. Já existe botão "Contestar com o suporte" para conta bloqueada (chat de suporte liberado). Falta a **tela de contestação com protocolo** (item 1.5, adiado).
5. Aplicação do glossário nas telas (item 1.1): pendente (ver `GLOSSARIO.md`).
6. **Prazo de repasse** (decisão tomada: 3 dias úteis após a aprovação, editável pelo Root, em constante própria `REPASSE_PRAZO_DIAS_UTEIS`): a constante **ainda não existe** no código e as telas não informam o prazo. Implementar mexe em regra financeira e fica para uma fase com aprovação do dono.
