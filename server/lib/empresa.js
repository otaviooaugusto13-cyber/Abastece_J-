// Dados do emitente dos comprovantes: FONTE ÚNICA = ../../empresa.json (dados públicos) + variável de ambiente EMPRESA_DOCUMENTO
// (CPF ou CNPJ completo; nunca vai para o Git nem para o navegador). Sem documento válido, NADA é emitido.
// O navegador recebe o espelho gerado empresa-dados.js (scripts/sincronizar-empresa.js; o npm test confere).
const dados = require("../../empresa.json");
// ATENÇÃO: erros.js e validacao.js são carregados só na hora do uso (lazy). validacao.js lê config.js, e config.js lê ESTE arquivo ao ser avaliado:
// importar validacao aqui no topo cria um require circular e deixa config.js "vazio" para ela (idade mínima, limites etc. viram undefined).
const V = () => require("./validacao");

const digitos = (s) => String(s || "").replace(/\D/g, "");
const fmtCnpj = (d) => d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
const CNPJ_EXEMPLO = "00000000000100";        // CNPJ de exemplo que já vazou para o código uma vez: nunca é aceito

/** Dados públicos (sem documento): servem para textos e páginas. */
const publicos = () => ({ ...dados });

/** { tipo, rotulo, digitos } do documento configurado, ou null se ausente/inválido para o tipo da empresa. */
function documento(env = process.env) {
  const d = digitos(env.EMPRESA_DOCUMENTO);
  if (dados.tipo === "pessoa_fisica") return d.length === 11 && V().cpfValido(d) ? { rotulo: "CPF", digitos: d } : null;
  return d.length === 14 && d !== CNPJ_EXEMPLO && V().cnpjValido(d) ? { rotulo: "CNPJ", digitos: d } : null;
}

/** Emitente pronto para o comprovante. CPF sai mascarado (***.000.000-**); CNPJ sai completo (é público). Sem dados reais → 409. */
function emitente(env = process.env) {
  const doc = documento(env);
  if (!doc || !String(dados.razaoSocial || "").trim()) throw new (require("./erros").Falha)(409, "Os dados do emitente ainda não foram configurados. Fale com o suporte.", "emitente-nao-configurado");
  return {
    tipo: dados.tipo, razaoSocial: dados.razaoSocial, documentoRotulo: doc.rotulo,
    documento: doc.rotulo === "CPF" ? V().mascararCPF(doc.digitos) : fmtCnpj(doc.digitos), cidade: dados.cidade, email: dados.email
  };
}

module.exports = { publicos, documento, emitente, EMAIL_PRIVACIDADE: dados.emailPrivacidade };
