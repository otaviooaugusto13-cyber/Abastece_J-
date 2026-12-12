// REPASSE ao prestador depois da aprovação do gerente (custódia → conta do prestador), pela API de Payouts do Mercado Pago:
//   POST /v1/payouts  (transactions[].type = "pix" | "account")   ·   GET /v1/payouts/{id}/transactions
// Fonte: documentação oficial (mercadopago.com.br/developers → Payouts). Requer a conta da plataforma habilitada para Payouts e saldo disponível.
//
// O repasse nasce como um SAQUE (`saques/rep_<pedido>`, status "solicitado") criado na transação de aprovação (carteira.liberarCustodia): o ledger já está certo.
// Aqui só se tenta PAGAR esse saque:
//   • MP_PAYOUT_ATIVO=1 e dados compatíveis → envia o payout; quando o MP confirma "success" o saque vira "pago" (comprovante = id do payout);
//   • caso contrário (desligado, chave aleatória, banco fora da lista, chave trocada há < 24 h, erro do MP) → o saque continua "solicitado" e aparece
//     no painel ADM com o motivo, para pagamento manual por Pix. NUNCA há duas tentativas para o mesmo saque (X-Idempotency-Key fixa + marca no documento).
// Assinatura (X-signature): exigida em produção pelo MP; se MP_PAYOUT_SIGNATURE_KEY (PEM) existir, o corpo é assinado com RSA-SHA256/base64.
// Confirme o procedimento de assinatura com o suporte do Mercado Pago ao habilitar Payouts: a documentação pública não detalha o algoritmo.
const crypto = require("crypto");

function criarRepasse({ db, FieldValue, mp, Cripto, carteira, C, enabled = () => C.MP_PAYOUT_ATIVO }) {
  const ctxPix = (uid) => `profissionais_privado/pix/${uid}`;
  const ref = (id) => db.collection("saques").doc(id);
  const TIPO_PIX = { CPF: "CPF", "E-mail": "EMAIL", Celular: "PHONE" };   // "Aleatória" não tem tipo documentado na API: vai para pagamento manual
  const soDig = (v) => String(v || "").replace(/\D/g, "");
  const limpo = (v) => String(v || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 50);

  /** Monta transactions[0] ou devolve { motivo } quando o destino não é pagável automaticamente. */
  function transacao(dest, saque, nomeTitular) {
    const amount = { currency: "BRL", value: Number((saque.valorCentavos / 100).toFixed(2)) }, external_reference = limpo(`rep_${saque.pedidoId || saque.id}`);
    if (dest.forma === "conta") {
      if (!/^\d{8}$/.test(dest.ispb || "")) return { motivo: "banco-fora-da-lista" };
      if (!nomeTitular) return { motivo: "sem-nome-titular" };
      return { transacao: { type: "account", external_reference, amount, description: "Repasse Abastece Ja",
        account: { number: `${dest.conta}${dest.digito}`, bank_id: dest.ispb, branch: dest.agencia, account_type: dest.tipoConta === "poupanca" ? "savings" : "checking_account", owner_type: "CPF", owner_value: dest.titularCpf, holder: String(nomeTitular).slice(0, 100) } } };
    }
    const tipo = TIPO_PIX[dest.tipo];
    if (!tipo) return { motivo: "chave-pix-nao-suportada" };
    const chave = dest.tipo === "Celular" ? `+55${soDig(dest.chave)}` : dest.chave;
    return { transacao: { type: "pix", external_reference, amount, description: "Repasse Abastece Ja", pix: { type: tipo, chave } } };
  }

  async function chamarPayout(corpo, idem) {
    const texto = JSON.stringify(corpo), headers = { "X-Idempotency-Key": idem };
    const chave = process.env.MP_PAYOUT_SIGNATURE_KEY;
    if (chave) { headers["X-enforce-signature"] = "true"; headers["X-signature"] = crypto.sign("sha256", Buffer.from(texto), chave.replace(/\\n/g, "\n")).toString("base64"); }
    else headers["X-enforce-signature"] = "false";
    return mp("/v1/payouts", { method: "POST", body: texto, headers });
  }

  /** Tenta pagar o saque de repasse. Devolve { enviado, motivo?, payoutId? }. Nunca lança (o aprovar do gerente não pode falhar por causa do MP). */
  async function enviar(saqueId) {
    try {
      const s = (await ref(saqueId).get()).data();
      if (!s || s.status !== "solicitado") return { enviado: false, motivo: "saque-resolvido" };
      if (s.envioAutomatico?.status === "enviado") return { enviado: true, payoutId: s.envioAutomatico.payoutId, jaEnviado: true };
      const marca = (motivo, extra = {}) => ref(saqueId).set({ envioAutomatico: { status: "manual", motivo, em: FieldValue.serverTimestamp(), ...extra } }, { merge: true });
      if (!enabled()) { await marca("payout-desligado"); return { enviado: false, motivo: "payout-desligado" }; }
      const priv = (await db.collection("profissionais_privado").doc(s.uid).get()).data() || {};
      if (priv.pixAlteradoEm?.toMillis?.() && Date.now() - priv.pixAlteradoEm.toMillis() < 24 * 3600_000) { await marca("dados-alterados-recentemente"); return { enviado: false, motivo: "dados-alterados-recentemente" }; }
      let dest; try { dest = Cripto.decifrar(s.pixEnc, ctxPix(s.uid)); } catch { await marca("dados-ilegiveis"); return { enviado: false, motivo: "dados-ilegiveis" }; }
      const nome = (await db.collection("profissionais").doc(s.uid).get()).data()?.nome || "";
      const t = transacao(dest, { ...s, id: saqueId }, nome);
      if (!t.transacao) { await marca(t.motivo); return { enviado: false, motivo: t.motivo }; }
      // marca ANTES de chamar: se o processo cair no meio, o ADM vê "em envio" e confere no MP em vez de pagar em dobro
      await ref(saqueId).set({ envioAutomatico: { status: "enviando", em: FieldValue.serverTimestamp() } }, { merge: true });
      let r;
      try { r = await chamarPayout({ external_reference: limpo(`rep_${s.pedidoId || saqueId}`), description: "Repasse Abastece Ja", transactions: [t.transacao] }, `rep-${saqueId}`); }
      catch (e) { await marca("erro-mp", { erro: String(e.codigo || e.message).slice(0, 80), status: e.detalhe?.status || null }); return { enviado: false, motivo: "erro-mp" }; }
      await ref(saqueId).set({ envioAutomatico: { status: "enviado", payoutId: String(r.id || ""), mpStatus: String(r.status || ""), em: FieldValue.serverTimestamp() } }, { merge: true });
      return { enviado: true, payoutId: String(r.id || "") };
    } catch (e) { console.error("repasse.enviar", saqueId, e?.message); return { enviado: false, motivo: "erro-interno" }; }
  }

  /** Consulta o MP e fecha o saque: success → "pago"; error/failed/canceled → volta para a fila manual com o motivo. */
  async function atualizar(saqueId) {
    try {
      const s = (await ref(saqueId).get()).data();
      if (!s || s.status !== "solicitado" || s.envioAutomatico?.status !== "enviado" || !s.envioAutomatico.payoutId) return { atualizado: false };
      const id = s.envioAutomatico.payoutId, r = await mp(`/v1/payouts/${encodeURIComponent(id)}/transactions?limit=5`);
      const t = (r.results || r.transactions || r.data || [])[0];
      const st = String(t?.status || "").toLowerCase();
      if (st === "success") { await carteira.resolverSaque({ saqueId, aprovar: true, adminUid: "mercadopago", comprovante: `MP payout ${id}` }); return { atualizado: true, status: "pago" }; }
      if (["error", "failed", "canceled", "cancelled"].includes(st)) { await ref(saqueId).set({ envioAutomatico: { ...s.envioAutomatico, status: "falhou", motivo: String(t?.status_detail || st).slice(0, 80), em: FieldValue.serverTimestamp() } }, { merge: true }); return { atualizado: true, status: "falhou" }; }
      return { atualizado: false, status: st || "pendente" };
    } catch (e) { console.error("repasse.atualizar", saqueId, e?.message); return { atualizado: false }; }
  }

  /** Confere todos os repasses "enviados" e ainda não fechados (chamado pelo cron e pelo painel ADM). */
  async function atualizarPendentes({ limite = 50 } = {}) {
    const q = await db.collection("saques").where("origem", "==", "repasse_aprovacao").where("status", "==", "solicitado").limit(limite).get();
    let fechados = 0; for (const d of q.docs) if (d.data().envioAutomatico?.status === "enviado" && (await atualizar(d.id)).atualizado) fechados++;
    return { analisados: q.size, fechados };
  }
  return { enviar, atualizar, atualizarPendentes, transacao };
}
module.exports = { criarRepasse };
