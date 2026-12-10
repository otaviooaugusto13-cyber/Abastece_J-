// ============================================================
// CONFIGURAÇÃO ÚNICA DO ABASTECE JÁ
// Tudo que você pode querer ajustar sem mexer no resto do código.
// ============================================================

// ---- Regras de negócio (VALORES PADRÃO) ---------------------
// Estes números são só o PADRÃO: semente inicial e plano B offline do app. Quem manda de verdade é o painel admin
// (Configurações → Taxas da plataforma), que grava em configuracoes/taxas no Firestore; o app busca em GET /config/taxas
// (taxas.js) e o servidor lê do banco (server/lib/taxas.js). Mudar valores NÃO exige editar código nem reiniciar.
// Padrão atual (centavos): loja paga R$ 200,00. Cálculo (modelo v2, ver server/split.js): 1º desconta a taxa do Mercado Pago sobre o bruto
// (Pix 0,99% · cartão à vista 4,98% · 5% enquanto o meio não é conhecido) e 2º aplica a comissão da plataforma sobre o que restou
// (2 primeiros turnos 0% · Bronze 25% · Prata 20% · Ouro 15% · Platina 10%). comissaoCentavos/repasseCentavos abaixo são só a base nominal do Bronze (25% de R$ 200).
// `npm test` confere que este padrão é idêntico ao de server/split.js.
export const VALOR_DIARIA_CENTAVOS = 20000;
export const COMISSAO_PLATAFORMA_CENTAVOS = 5000;
export const REPASSE_PROFISSIONAL_CENTAVOS = 15000;
export const TAXA_FIXA_CENTAVOS = 0;                 // sem taxa extra para a loja
export const HORAS_MIN_TURNO = 1;                    // suposição de negócio: ajuste aqui e em server/split.js
export const HORAS_MAX_TURNO = 7;                    // limite estrito por turno (turnos de 1 a 7 horas)
export const MAX_VEZES_SEMANA_LOJA = 3;              // máx. de turnos do mesmo promotor na mesma loja por semana
// Oferta da loja: a diária padrão acima é o PISO; a loja pode oferecer mais (teto = múltiplo do padrão, passo de R$ 1,00). Espelho de OFERTA em server/split.js;
// o servidor devolve a faixa exata em GET /config/taxas e revalida tudo em POST /criarPedido (`npm test` confere o espelho).
export const OFERTA_TETO_MULTIPLO = 5;
export const OFERTA_PASSO_CENTAVOS = 100;
export const DIARIA_MAX_CENTAVOS = 500000;           // maior diária que o admin pode configurar (espelho de LIMITES.diariaCentavos[1])

// ---- Taxas do Mercado Pago e turnos promocionais (espelho de server/split.js; `npm test` falha se divergirem) ----
// Em pontos-base (1 = 0,01%): Pix 0,99% · cartão de crédito à vista 4,98% · fallback conservador de 5% quando o meio ainda não está definido.
export const TURNOS_SEM_TAXA = 2;                    // os 2 primeiros turnos do promotor: comissão 0% (taxa zero promocional)
export const MP_TAXAS_BPS = Object.freeze({ pix: 99, cartao: 498, cartao_14d: 448, cartao_30d: 399, indefinido: 500 });   // 14d/30d: só referência
export const MP_FALLBACK_BPS = MP_TAXAS_BPS.indefinido;

// ---- Níveis de confiabilidade (espelho de server/split.js; `npm test` falha se divergirem) ----
// Bronze (início) 25% · Prata (30 chamados) 20% · Ouro (+60) 15% · Platina (+100) 10% de comissão da plataforma.
export const CHAMADOS_PARA_SUBIR = [30, 60, 100];
const NIVEIS_BASE = [
    { id: "bronze", nome: "Bronze", comissaoPct: 25 },
    { id: "prata", nome: "Prata", comissaoPct: 20 },
    { id: "ouro", nome: "Ouro", comissaoPct: 15 },
    { id: "platina", nome: "Platina", comissaoPct: 10 }
];
export const NIVEIS = NIVEIS_BASE.map((n, i) => ({ ...n, minConcluidos: CHAMADOS_PARA_SUBIR.slice(0, i).reduce((a, b) => a + b, 0) }));

// ---- Geofencing / reputação / ruptura (o servidor decide; aqui só para exibir) ----
export const GEO_RAIO_METROS = 100;
export const CANCELAMENTO_TARDIO_HORAS = 12;                // espelho de server/lib/config.js
export const MULTAS_CENTAVOS = Object.freeze({ desistencia_tardia: 3000, falta_promotor: 5000, cancelamento_tardio_loja: 4000, falta_loja: 5000 });   // espelho de server/lib/config.js
export const LIBERACAO_DIAS = 2;                            // carência até o saldo ficar sacável (espelho de server/lib/config.js; o servidor lê LIBERACAO_DIAS do ambiente)
export const MP_OAUTH_VALIDADE_MESES = 6;                   // validade do token OAuth do Mercado Pago do promotor (depois disso é preciso vincular de novo)
export const VIDAS_MAX = 3;
export const BONUS_RUPTURA_CENTAVOS = [2000, 3000, 5000];   // espelho de server/lib/config.js → RUPTURA.BONUS_OPCOES_CENTAVOS
export const FCM_VAPID_KEY = "";                            // Firebase Console → Configurações → Cloud Messaging → Certificados push da Web. Vazio = sem push com o app fechado.

// ---- Compliance de idade (o servidor valida de novo) --------
export const IDADE_MINIMA = 16;                      // cadastro permitido a partir dos 16 anos
export const IDADE_MAIORIDADE = 18;                  // 16–17: exige autorização do responsável legal
export const MENOR_JANELA_INICIO = "05:00";          // menores de 18: só turnos diurnos (espelho de server/lib/config.js)
export const MENOR_JANELA_FIM = "22:00";
export const MENOR_SETORES_VEDADOS = ["Frios & Laticínios", "Padaria", "Depósito", "Bebidas", "Montagem de ilhas"];

// ---- Ofertas por localização -------------------------------
export const RAIO_KM_OFERTAS = 20;                   // "Perto de mim": só vagas até 20 km da posição do promotor
export const LOCAL_MAX_IDADE_MS = 120_000;           // posição em cache aceita por até 2 min (economiza bateria)
export const LOCAL_MOVIMENTO_MIN_KM = 0.2;           // só recalcula o ranking se o promotor andou mais que 200 m

// ---- Eneagrama (teste do PRATICAMENTE) ----------------------
// Se o teste estiver hospedado (ex.: GitHub Pages), informe a URL https para ele abrir DENTRO do app (modal com iframe).
// O servidor precisa liberar a origem: defina ENEAGRAMA_TESTE_ORIGEM no Render com a mesma origem. Vazio = só seleção manual/código.
export const ENEAGRAMA_TESTE_URL = "";
export const ENEAGRAMA_TESTE_ORIGEM = (() => { try { return ENEAGRAMA_TESTE_URL ? new URL(ENEAGRAMA_TESTE_URL).origin : ""; } catch (e) { return ""; } })();

// ---- Empresa emissora da nota ------------------------------
// Aparece no cabeçalho da Nota de Serviço. Preencha com os dados reais.
export const EMPRESA = {
    razaoSocial: "ABASTECE JÁ INTERMEDIAÇÃO DE SERVIÇOS LTDA",
    cnpj: "00.000.000/0001-00",
    cidade: "Itapira / SP",
    email: "otaviooaugusto13@gmail.com"
};

// ---- DADOS A PREENCHER ANTES DO LANÇAMENTO --------------------
// Aparecem na landing (rodapé, FAQ), na Política de Privacidade e nos Termos. Enquanto o valor começar com "{{", o texto mostra o marcador para ninguém esquecer.
// ---- Empresa emissora da nota ------------------------------
// Aparece no cabeçalho da Nota de Serviço. Preencha com os dados reais.
export const EMPRESA = {
    razaoSocial: "ABASTECE JÁ - OTÁVIO AUGUSTO MOREIRA TELINI",
    cnpj: "Pessoa Física (Responsável Legal)",
    cidade: "Itapira / SP",
    email: "otaviooaugusto13@gmail.com"
};

// ---- DADOS A PREENCHER ANTES DO LANÇAMENTO --------------------
// Aparecem na landing (rodapé, FAQ), na Política de Privacidade e nos Termos. Enquanto o valor começar com "{{", o texto mostra o marcador para ninguém esquecer.
export const CNPJ_EMPRESA = "Responsável: Otávio Augusto Moreira Telini (Pessoa Física)";
export const REGIAO_ATENDIMENTO = ["Itapira/SP", "Mogi Guaçu/SP", "Mogi Mirim/SP"];
export const TREINAMENTO_TEMPO_MEDIO = "cerca de 30 minutos por categoria";
export const EMAIL_PRIVACIDADE = EMPRESA.email;                                  // canal do encarregado (DPO) / pedidos de titulares da LGPD
export const marcadorPendente = (v) => String(v || "").includes("{{");
// ---- Contato / suporte -------------------------------------
export const WHATSAPP_SUPORTE = "551995350637"; // só dígitos, com 55 + DDD
export const NOME_SUPORTE = "Suporte TI";        // nome que o usuário vê nas mensagens da equipe

// ---- Firebase (chave pública por natureza; segurança vem das regras) ----
const AUTH_DOMAIN_FIREBASE = "abastece-ja-240d5.firebaseapp.com";
// Domínio de autenticação do login Google.
//  • PADRÃO (false): <projeto>.firebaseapp.com. Já vem autorizado no Firebase e o endereço de retorno do Google OAuth (…/__/auth/handler) é criado
//    pelo próprio Firebase, então o login por popup funciona sem configurar nada no Google Cloud. (O app abre o popup primeiro; redirect é só plano B.)
//  • true: usa o host do site + o proxy /__/auth/* do servidor (server/lib/auth-proxy.js). Só ligue se (1) cadastrou
//    https://SEU-HOST/__/auth/handler em Google Cloud › Credenciais › cliente OAuth Web › URIs de redirecionamento e (2) incluiu SEU-HOST em
//    Firebase › Authentication › Configurações › Domínios autorizados. Se o host do Render mudar e isso não for refeito, TODOS os botões do Google quebram.
export const USAR_PROXY_AUTH = false;
const _hostApp = USAR_PROXY_AUTH && typeof location !== "undefined" && /^([\w-]+\.)*onrender\.com$/.test(location.hostname) ? location.host : null;
export const FIREBASE_CONFIG = {
    apiKey: "AIzaSyA0Z1SEkqrtXuAjtFntv1WRvkKIuY1zilY",
    authDomain: _hostApp || AUTH_DOMAIN_FIREBASE,   // ver USAR_PROXY_AUTH acima
    projectId: "abastece-ja-240d5",
    storageBucket: "abastece-ja-240d5.firebasestorage.app",
    messagingSenderId: "1061248119348",
    appId: "1:1061248119348:web:90d82ea266683086a39061",
    measurementId: "G-8XFZ5ZGK4L"
};

// ---- Servidor de pagamentos (Render) ------------------------
// O servidor (server/server.js) também serve o site. Se o app está aberto em *.onrender.com
// ou em localhost, a API é a MESMA origem — assim nunca dá "Not Found" por URL digitada errada.
// Em qualquer outro domínio (GitHub Pages etc.), usa a URL fixa abaixo: confira no painel do
// Render o endereço EXATO do serviço (render.yaml cria "abastece-j", sem o "a" no final).
const URL_RENDER = "https://abastece-ja.onrender.com";
// Qualquer *.onrender.com serve o site E a API (é o mesmo Web Service): antes só "abastece-ja.onrender.com" era reconhecido, e quem abria
// o app pelo endereço real do serviço (ex.: "abastece-j", como no render.yaml) caía numa API de outro host (CORS/404 e sessão "perdida").
const mesmaOrigem = typeof location !== "undefined" && /^(([\w-]+\.)*onrender\.com|localhost|127\.0\.0\.1)$/.test(location.hostname);
export const FUNCTIONS_BASE = mesmaOrigem ? location.origin : URL_RENDER;

// ---- Cadastro de cartão (produção) ---------------------------
// Chave PÚBLICA da aplicação no Mercado Pago (Credenciais de produção → Public Key). Pode ficar no código.
// Sem ela, só o cartão de teste (modo sandbox) funciona. No servidor também é preciso MP_ACCESS_TOKEN.
export const MP_PUBLIC_KEY = "APP_USR-830b59ba-703e-40f0-bc87-c77176353a65";

// Deixa disponível globalmente caso o app procure direto na janela do navegador
if (typeof window !== 'undefined') {
  window.MP_PUBLIC_KEY = MP_PUBLIC_KEY;
}
// ---- Mapa do Google (Maps JavaScript API) ----
// Cole aqui a chave do navegador (Google Cloud › APIs e serviços › Credenciais › Criar chave de API; ative "Maps JavaScript API").
// É pública por natureza: RESTRINJA ao domínio do app (Restrições de aplicativo › Sites, ex.: https://seu-app.onrender.com/*) e limite à Maps JavaScript API.
// O Google exige conta de faturamento, mas dá uso gratuito mensal (confira o limite atual em mapsplatform.google.com/pricing); crie um alerta de orçamento.
// Vazia ("") = continua o mapa OpenStreetMap. Se o Google recusar a chave ou falhar, o app volta sozinho para o OpenStreetMap.
export const GOOGLE_MAPS_KEY = "AIzaSyDG2aReivoDbcLokpzeeopNxZJo_XQf4w8";

// Qual mapa usar: "google" (Maps JavaScript API; exige GOOGLE_MAPS_KEY com faturamento ativo e a chave liberada para o domínio do app) ou "osm" (Leaflet + CARTO escuro, sem chave e sem cobrança).
// Com "google", se o Google falhar ou recusar a chave o app volta SOZINHO para o OpenStreetMap e mostra o motivo na tela. Para testar sem editar código: ?mapa=osm ou ?mapa=google na URL.
export const MAPA_PROVEDOR = "google";

// ---- Emuladores locais do Firebase (só para testes; ver DEPLOY-RENDER.md) ----
// Abra o app com ?emulador=1 em localhost para usar Auth/Firestore locais.
export const USAR_EMULADOR = typeof location !== "undefined" && location.hostname === "localhost" && new URLSearchParams(location.search).has("emulador");

// ---- Rotas dos painéis ---------------------------------------
// URLs públicas: /painel-loja e /painel-promotor (o servidor Render e o Firebase Hosting as mapeiam para index.html / promotor.html).
// Hospedou o front SEM servidor/rewrites (GitHub Pages etc.)? Troque para false: usa os arquivos .html diretamente.
export const ROTAS_LIMPAS = true;
export const ROTAS = ROTAS_LIMPAS
    ? { loja: "/painel-loja", promotor: "/painel-promotor", admin: "/admin.html", ti: "/painel-ti" }
    : { loja: "index.html", promotor: "promotor.html", admin: "admin.html", ti: "ti.html" };
