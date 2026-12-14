# Render: custo sem hibernação e homologação (levantamento, nada contratado)

Fontes (consultadas em 13/12/2026, cópia salva das páginas): [Preços do Render](https://render.com/pricing.md) e [Plano gratuito](https://render.com/docs/free). Valores em **dólar**, sem impostos, IOF nem câmbio. Confirme na página antes de decidir; preços mudam.

## Situação atual
- `render.yaml`: serviço web `abastece-j` em `plan: free`; duas rotinas agendadas (`abastece-manutencao`, a cada hora; `abastece-cs`, a cada 15 min).
- No plano gratuito o Render **hiberna o serviço após 15 minutos sem tráfego**, e a volta leva **cerca de 1 minuto** (a página do Render diz isso). Efeito: primeiro acesso lento, e webhooks do Mercado Pago ou chamadas das rotinas que chegam com o serviço dormindo podem atrasar ou falhar por tempo esgotado.
- O gratuito tem 750 horas por mês por workspace.

## Opções de produção (serviço web)

| Instância | Preço | CPU / RAM |
|---|---|---|
| Free | US$ 0 | 512 MB (hiberna) |
| Menor paga (`0.5c-512mb`) | **US$ 7 / mês** | menos de 1 CPU, 512 MB |
| `1c-2g` | US$ 25 / mês | 1 CPU, 2 GB |

A página de preços não diz se as instâncias pagas hibernam; a página do plano gratuito descreve a hibernação só para o Free. **Confirmo isso no suporte ou na primeira instância paga antes de você assumir o custo.**

Workspace: Hobby US$ 0 + instâncias; Pro US$ 25/mês + instâncias (Pro serve a equipe e a pré-visualização completa; não é necessário para tirar a hibernação).

## Rotinas agendadas
Cobradas **por minuto de execução** (a menor, US$ 0,00016/min). A página não mostra mínimo mensal; o gasto real aparece no seu painel. Como cada chamada é um `curl` de poucos segundos, espero um valor pequeno, mas **não calculei** porque não sei a duração real.

## Homologação (ambiente de teste)
Precisa de: um **segundo serviço web** no Render, um **projeto Firebase separado** (Firestore e Auth vazios) e as **credenciais de teste do Mercado Pago**. Cenários de custo no Render (sem o Firebase):

| Cenário | Custo extra no Render |
|---|---|
| Homologação no plano Free (hiberna; aceitável para testes) | US$ 0 |
| Homologação na instância paga de US$ 7 | US$ 7 / mês |

Custo do projeto Firebase de homologação: **não pesquisei**; depende do uso e das cotas gratuitas do seu plano do Firebase.

## Resumo para decidir
- Tirar a hibernação da produção: a partir de **US$ 7/mês**.
- Produção paga + homologação gratuita: **US$ 7/mês** no Render.
- Produção paga + homologação paga: **US$ 14/mês** no Render.

Nenhuma mudança foi feita no `render.yaml`.
