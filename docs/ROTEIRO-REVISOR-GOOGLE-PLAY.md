# Roteiro de acesso para o revisor da Google Play

Objetivo: dar ao revisor um acesso **funcional, sem dados reais e sem risco de cobrança**. Cole o texto da seção 3 em **Play Console → Conteúdo do app → Acesso ao app**.

## 1. Criar as contas (você, uma vez)

No **Shell do Render** (onde já existem as credenciais e as chaves de cifragem):

```
node scripts/criar-contas-revisor.js loja-revisor@SEU-DOMINIO prestador-revisor@SEU-DOMINIO
```

- Os e-mails **não precisam existir** como caixa de entrada (nascem verificados). Use um domínio seu para não parecer conta real de terceiros.
- O script mostra as senhas **uma única vez**: copie para a Play Console. Para gerar senhas novas: `--redefinir-senha`.
- Conferir depois: entrar com cada conta pelo app e olhar as telas descritas abaixo.
- **Depois da aprovação**, desligue o acesso: `node scripts/criar-contas-revisor.js <e-mail-loja> <e-mail-prestador> --desativar`.

O que protege o dinheiro e os dados reais:
- as contas são marcadas `contaRevisor` e o **servidor impede** criar pedido, pedir chamado relâmpago e aceitar turno (resposta “conta de demonstração”);
- todos os dados são fictícios (CNPJ e CPF de exemplo, nome “Conta de teste Google Play”);
- `MODO_TESTE` **continua desligado** em produção.

## 2. O que o revisor consegue (e não consegue) ver

| Conta | Consegue | Não consegue |
|---|---|---|
| Loja de demonstração | Entrar, navegar por todas as abas, ver menu da conta, Política de Privacidade, “Excluir minha conta”, tela de cartão (não cadastre cartão real) | Criar pedido, pagar, receber candidatos reais |
| Prestador de demonstração | Entrar, ver Início, Agenda, Carteira (vazia), Cursos, Meus dados, “Excluir minha conta”; permissões de localização/câmera/notificações quando usadas | Aceitar turno, sacar (não há saldo) |

Isso é honesto com o revisor: o fluxo de pagamento real **não** roda nas contas de demonstração. Se o Google exigir ver o fluxo completo, a alternativa é um ambiente de homologação com credenciais de teste do Mercado Pago (decisão sua; hoje não existe).

## 3. Texto para colar na Play Console (acesso ao app)

> O Abastece Já é uma plataforma de intermediação tecnológica que conecta estabelecimentos contratantes a prestadores autônomos de reposição de produtos. Há dois perfis; use as contas de demonstração abaixo (dados fictícios; elas não criam, aceitam nem pagam serviços reais).
>
> **Loja** — e-mail: `<e-mail-loja>` · senha: `<senha-loja>`
> **Prestador** — e-mail: `<e-mail-prestador>` · senha: `<senha-prestador>`
>
> Como entrar: abra o app, escolha “Entrar”, informe e-mail e senha, aceite os Termos. Para o prestador, a tela inicial pode pedir permissão de localização (necessária para check-in e ofertas por proximidade) e, depois, de notificações. As telas de menu mostram Política de Privacidade e “Excluir minha conta”.

## 4. Pendências suas

- Definir o domínio dos e-mails de demonstração.
- Rodar o script e guardar as senhas fora do Git.
- Desativar as contas quando a revisão terminar (e reativar se o Google pedir nova revisão).
