// Dados de recebimento do PRESTADOR: chave Pix (CPF, celular, e-mail ou aleatória) OU conta bancária de qualquer instituição.
// Regras de segurança:
//   • o CPF do titular da conta de destino tem de ser o CPF cadastrado no app (conta de terceiros não recebe repasse);
//   • nunca aceita número de cartão (13–19 dígitos que passam no Luhn) em campo de agência/conta — o aviso na tela existe porque isso acontece;
//   • tudo é cifrado em profissionais_privado.pixEnc (mesmo contexto da chave Pix antiga: o saque e o ADM continuam lendo o mesmo campo).
// Forma gravada: Pix → { forma:"pix", tipo, chave } · Conta → { forma:"conta", tipo:"Conta bancária", banco, bancoNome, ispb, agencia, conta, digito, tipoConta, titularCpf }
// (forma ausente = registro antigo de Pix).
const { Falha } = require("./erros");

// COMPE (3 dígitos) → nome e ISPB (8 dígitos, exigido pela API de Payouts do Mercado Pago). Banco fora da lista: vale o código COMPE e o repasse sai pelo painel ADM.
const BANCOS = Object.freeze([
  { codigo: "001", nome: "Banco do Brasil", ispb: "00000000" }, { codigo: "033", nome: "Santander", ispb: "90400888" },
  { codigo: "077", nome: "Banco Inter", ispb: "00416968" }, { codigo: "104", nome: "Caixa Econômica Federal", ispb: "00360305" },
  { codigo: "208", nome: "BTG Pactual", ispb: "30306294" }, { codigo: "212", nome: "Banco Original", ispb: "92894922" },
  { codigo: "237", nome: "Bradesco", ispb: "60746948" }, { codigo: "260", nome: "Nubank", ispb: "18236120" },
  { codigo: "323", nome: "Mercado Pago", ispb: "10573521" }, { codigo: "336", nome: "C6 Bank", ispb: "31872495" },
  { codigo: "341", nome: "Itaú", ispb: "60701190" }, { codigo: "380", nome: "PicPay", ispb: "22896431" },
  { codigo: "041", nome: "Banrisul", ispb: "92702067" }, { codigo: "748", nome: "Sicredi", ispb: "01181521" }, { codigo: "756", nome: "Sicoob", ispb: "02038232" }
]);
const TIPOS_CONTA = Object.freeze({ corrente: "Conta corrente", poupanca: "Conta poupança", pagamento: "Conta de pagamento" });
const soDigitos = (v) => String(v ?? "").replace(/\D/g, "");
const luhn = (d) => { let s = 0, alt = false; for (let i = d.length - 1; i >= 0; i--) { let n = +d[i]; if (alt) { n *= 2; if (n > 9) n -= 9; } s += n; alt = !alt; } return s % 10 === 0; };
const pareceCartao = (v) => { const d = soDigitos(v); return d.length >= 13 && d.length <= 19 && luhn(d); };
const MSG_CARTAO = "Isto parece o número de um cartão. Não digite os 16 números do cartão físico: informe a agência e a conta (ou a chave Pix) da sua conta bancária.";

/**
 * Valida o corpo de PUT /perfil/promotor/recebimento.
 *   Pix:    { forma:"pix", tipo:"CPF"|"Celular"|"E-mail"|"Aleatória", chave, titularCpf? }
 *   Conta:  { forma:"conta", banco:"260", agencia:"0001", conta:"1234567", digito:"8", tipoConta:"corrente"|"poupanca"|"pagamento", titularCpf }
 * `cpfCadastrado` = CPF (só dígitos) do cadastro do prestador. Devolve o objeto normalizado a cifrar. Lança Falha 400/409.
 */
function validarRecebimento(V, body, { cpfCadastrado }) {
  const b = body && typeof body === "object" ? body : {};
  const forma = b.forma === "conta" ? "conta" : "pix";
  if (!cpfCadastrado) throw new Falha(409, "Cadastre o seu CPF no perfil antes de informar os dados de recebimento: o repasse só sai para conta do mesmo CPF.", "cpf-nao-cadastrado");
  if (forma === "pix") {
    if (pareceCartao(b.chave)) throw new Falha(400, MSG_CARTAO, "parece-cartao");
    const pix = V.chavePix(b.tipo, b.chave);
    if (pix.tipo === "CPF") {
      if (soDigitos(pix.chave) !== cpfCadastrado) throw new Falha(400, "A chave Pix do tipo CPF precisa ser o mesmo CPF do seu cadastro.", "titular-diferente");
      return { forma: "pix", tipo: pix.tipo, chave: pix.chave };
    }
    const titular = soDigitos(V.cpf(b.titularCpf, "CPF do titular da chave"));
    if (titular !== cpfCadastrado) throw new Falha(400, "A chave Pix precisa estar em nome do mesmo CPF do seu cadastro. Confira o CPF do titular.", "titular-diferente");
    return { forma: "pix", tipo: pix.tipo, chave: pix.chave, titularCpf: titular };
  }
  // ---- conta bancária ----
  for (const campo of ["agencia", "conta", "digito", "banco"]) if (pareceCartao(b[campo])) throw new Falha(400, MSG_CARTAO, "parece-cartao");
  const codigo = soDigitos(b.banco).padStart(3, "0");
  if (!/^\d{3}$/.test(codigo)) throw new Falha(400, "Escolha o banco (código de 3 dígitos).", "banco-invalido");
  const banco = BANCOS.find((x) => x.codigo === codigo), tipoConta = Object.keys(TIPOS_CONTA).includes(b.tipoConta) ? b.tipoConta : null;
  if (!tipoConta) throw new Falha(400, "Escolha o tipo da conta (corrente, poupança ou de pagamento).", "tipo-conta-invalido");
  const agencia = soDigitos(b.agencia), conta = soDigitos(b.conta), digito = String(b.digito ?? "").trim().toUpperCase();
  if (!/^\d{1,5}$/.test(agencia)) throw new Falha(400, "Agência inválida: use só números (sem o dígito).", "agencia-invalida");
  if (!/^\d{3,12}$/.test(conta)) throw new Falha(400, "Número da conta inválido: use só números, sem o dígito.", "conta-invalida");
  if (!/^[0-9X]{1,2}$/.test(digito)) throw new Falha(400, "Informe o dígito da conta.", "digito-invalido");
  const titular = soDigitos(V.cpf(b.titularCpf, "CPF do titular da conta"));
  if (titular !== cpfCadastrado) throw new Falha(400, "A conta precisa estar em nome do mesmo CPF do seu cadastro. Contas de terceiros ou de empresa não recebem repasse.", "titular-diferente");
  return { forma: "conta", tipo: "Conta bancária", banco: codigo, bancoNome: banco?.nome || `Banco ${codigo}`, ispb: banco?.ispb || "", agencia, conta, digito, tipoConta, titularCpf: titular };
}

/** Texto curto e mascarado para exibir ao próprio prestador (nunca a conta inteira). */
function resumoMascarado(V, r) {
  if (!r) return null;
  if (r.forma === "conta") return { forma: "conta", tipo: r.tipo, banco: r.bancoNome || r.banco, tipoConta: TIPOS_CONTA[r.tipoConta] || "", conta: `••••${String(r.conta).slice(-2)}-${r.digito}`, agencia: r.agencia };
  return { forma: "pix", tipo: r.tipo, chaveMascarada: V.mascararChave(r.chave) };
}
module.exports = { BANCOS, TIPOS_CONTA, validarRecebimento, resumoMascarado, pareceCartao, soDigitos };
