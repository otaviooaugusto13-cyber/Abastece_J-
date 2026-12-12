// Custódia (escrow): APROVAÇÃO DO GERENTE, repasse ao prestador, regras de cancelamento (Root) e AVALIAÇÕES com moderação.
//   POST /aprovarServico            loja     → { solicitacaoId }: o gerente aprova o serviço executado; o líquido do prestador é liberado e repassado
//   POST /avaliarServico            loja|promotor → { solicitacaoId, estrelas 1–5, comentario? }: avaliação mútua; nasce "pending_moderation" (nada público até o ADM aprovar)
//   GET  /admin/avaliacoes          admin    → ?status=pending_moderation|approved|rejected
//   POST /admin/avaliacoes/:id/moderar admin → { decisao: "aprovar" | "ocultar", motivo? }
//   GET/PUT /root/cancelamento      root     → taxa de deslocamento, taxa operacional e perda temporária de prioridade (auditado)
//   POST /admin/repasses/atualizar  admin    → confere no Mercado Pago os repasses enviados e fecha os pagos
// O dinheiro em si (ledger, estorno) mora em lib/carteira.js; o envio ao prestador em lib/repasse.js.
module.exports = (app, x) => {
  const { db, FieldValue, auth, V, C, Falha, envelope, limitar, carteira, repasse, cancelamento, root, taxas } = x;
  const porUsuario = (nome, max, janelaMs = 60_000) => limitar({ janelaMs, max, nome, porUsuario: true });
  const ADM = [limitar({ janelaMs: 60_000, max: 120, nome: "admin", porUsuario: true }), auth.exigir("admin")];
  const iso = (ts) => { const d = ts?.toDate ? ts.toDate() : null; return d ? d.toISOString() : null; };
  const AUTO_APROVA_H = Number.parseInt(process.env.AUTO_APROVACAO_HORAS, 10) > 0 ? Number.parseInt(process.env.AUTO_APROVACAO_HORAS, 10) : 72;
  const ctxPix = (uid) => `profissionais_privado/pix/${uid}`;

  // ---------- aprovação ----------
  /**
   * Aprova o serviço (idempotente). `lojaUid` = dono do pedido (null quando é a aprovação automática do cron). Devolve { valorCentavos, repasse, jaAprovado? }.
   * repasse: "pago" | "em-processamento" | "fila-manual" | "aguardando-dados".
   */
  async function aprovar(sid, { lojaUid = null, ator = "gerente" } = {}) {
    const ref = db.collection("solicitacoes").doc(sid), s = (await ref.get()).data();
    if (!s || (lojaUid && s.uid !== lojaUid)) throw new Falha(404, "Pedido não encontrado.", "nao-encontrado");
    if (!s.escrow) throw new Falha(409, "Este pedido segue o fluxo antigo de pagamento.", "estado-invalido");
    if (s.statusServico === "approved") return { jaAprovado: true, valorCentavos: s.valorPromotorCentavos || 0, repasse: s.repasse?.status || "pago" };
    if (s.pagamentoStatus !== "paid") throw new Falha(409, "O pagamento deste serviço ainda não foi confirmado.", "pagamento-pendente");
    if (s.statusServico !== "awaiting_manager_approval" || s.fase !== "executada") throw new Falha(409, "O prestador ainda não finalizou o serviço (check-out com a foto da gôndola).", "execucao-pendente");
    const priv = (await db.collection("profissionais_privado").doc(s.promotorUid).get()).data() || {};
    const lib = await carteira.liberarCustodia({ pedidoId: sid, promotorUid: s.promotorUid, pixEnc: priv.pixEnc || null, pixTipo: priv.pixTipo || null, ator });
    let situacao = lib.repasse === "sem-dados-de-recebimento" ? "aguardando-dados" : "fila-manual";
    if (lib.saqueId) {
      const e = await repasse.enviar(lib.saqueId);
      situacao = e.enviado ? "em-processamento" : "fila-manual";
      if (e.enviado && (await repasse.atualizar(lib.saqueId)).status === "pago") situacao = "pago";
    }
    await ref.update({ status: "paga", statusServico: "approved", aprovadoEm: FieldValue.serverTimestamp(), aprovadoPor: ator, repasse: { status: situacao, saqueId: lib.saqueId || null } });
    return { valorCentavos: lib.valorCentavos, repasse: situacao };
  }
  x.aprovarServico = aprovar;

  app.post("/aprovarServico", porUsuario("aprovar", 20), auth.exigir("loja"), envelope(async (req, res) => {
    const sid = V.idDoc(req.body?.solicitacaoId, "solicitacaoId");
    const r = await aprovar(sid, { lojaUid: req.usuario.uid, ator: req.usuario.uid });
    await auth.auditar(req, "loja.servico.aprovar", sid, { repasse: r.repasse });
    res.json({ ok: true, ...r });
  }));

  /** Cron: serviço executado e SEM resposta do gerente depois de AUTO_APROVACAO_HORAS (padrão 72 h) é aprovado sozinho: o prestador autônomo não fica refém do silêncio da loja. Foto contestada não é aprovada sozinha. */
  async function autoAprovar({ limite = 50 } = {}) {
    const corte = Date.now() - AUTO_APROVA_H * 3_600_000, q = await db.collection("solicitacoes").where("statusServico", "==", "awaiting_manager_approval").limit(200).get();
    let aprovados = 0;
    for (const d of q.docs.slice(0, limite)) {
      const s = d.data(), ate = s.executadaEm?.toMillis?.() || 0;
      if (!ate || ate > corte || s.auditoriaLoja?.resultado === "contestada") continue;
      try { await aprovar(d.id, { ator: "auto" }); aprovados++; } catch (e) { console.warn("auto-aprovação", d.id, e.codigo || e.message); }
    }
    return { analisados: q.size, aprovados };
  }
  x.autoAprovar = autoAprovar;

  app.post("/admin/repasses/atualizar", ...ADM, envelope(async (req, res) => { const r = await repasse.atualizarPendentes({ limite: 100 }); await auth.auditar(req, "admin.repasses.atualizar", "", r); res.json(r); }));

  // ---------- Root: regras de cancelamento ----------
  const LER = [...root.exigirRoot, limitar({ janelaMs: 60_000, max: 120, nome: "root", porUsuario: true })];
  const ESCREVER = [...root.exigirRoot, limitar({ janelaMs: 3600_000, max: 30, nome: "root-salvar", porUsuario: true })];
  app.get("/root/cancelamento", ...LER, envelope(async (req, res) => { res.json({ ...(await cancelamento.obter()), padrao: cancelamento.padrao() }); }));
  app.put("/root/cancelamento", ...ESCREVER, envelope(async (req, res) => {
    auth.exigirRecente(req.usuario);
    const { erro, cfg } = cancelamento.validar(req.body), v = req.body?.versao === undefined ? undefined : Number(req.body.versao);
    if (erro) throw new Falha(400, erro, "cancelamento-invalido");
    if (v !== undefined && !Number.isInteger(v)) throw new Falha(400, "Versão inválida.", "cancelamento-invalido");
    const atual = await cancelamento.obter();
    await root.comAuditoria(req, { acao: "root.cancelamento.alterar", alvoId: "cancelamento", resumo: "Regras de cancelamento alteradas pelo Root", antes: { ...atual }, depois: cfg },
      async () => { const r = await cancelamento.salvar(cfg, { ator: req.usuario.uid, versaoEsperada: v }); return { antes: atual, depois: r.depois }; });
    res.json({ ok: true, ...(await cancelamento.obter()) });
  }));

  // ---------- Avaliações (loja ⇄ prestador) com moderação ----------
  app.post("/avaliarServico", porUsuario("avaliar", 20), auth.exigir("loja", "promotor"), envelope(async (req, res) => {
    const u = req.usuario, sid = V.idDoc(req.body?.solicitacaoId, "solicitacaoId"), estrelas = V.inteiro(req.body?.estrelas, "estrelas", { min: 1, max: 5 });
    const comentario = V.texto(req.body?.comentario || "", "observação", { max: 300, obrigatorio: false });
    const ref = db.collection("solicitacoes").doc(sid), papel = u.role === "promotor" ? "promotor" : "loja", campo = papel === "loja" ? "avaliacao" : "avaliacaoPromotor";
    const avRef = db.collection("avaliacoes").doc(`${sid}_${papel}`);
    await db.runTransaction(async (tx) => {
      const [sS, aS] = await Promise.all([tx.get(ref), tx.get(avRef)]), s = sS.data();
      if (!s || (papel === "loja" ? s.uid !== u.uid : s.promotorUid !== u.uid)) throw new Falha(404, "Pedido não encontrado.", "nao-encontrado");
      if (!(s.statusServico === "approved" || s.status === "paga" || s.status === "concluida")) throw new Falha(409, "A avaliação abre depois que o gerente aprova o serviço.", "estado-invalido");
      if (aS.exists || s[campo]) throw new Falha(409, "Este serviço já foi avaliado por você.", "ja-avaliado");
      const para = papel === "loja" ? s.promotorUid : s.uid;
      tx.set(avRef, { pedidoId: sid, de: u.uid, deRole: papel, para, paraRole: papel === "loja" ? "promotor" : "loja", estrelas, comentario, status: "pending_moderation", loja: String(s.loja || "").slice(0, 160), promotorNome: String(s.promotorNome || "").slice(0, 100), criadoEm: FieldValue.serverTimestamp() });
      tx.update(ref, { [campo]: { estrelas, comentario, status: "pending_moderation", em: FieldValue.serverTimestamp() } });   // só a PRÓPRIA tela de quem avaliou lê isto (o outro lado não vê até a moderação)
    });
    res.json({ ok: true, status: "pending_moderation" });
  }));

  const ROT = { pending_moderation: "Aguardando moderação", approved: "Publicada", rejected: "Oculta" };
  app.get("/admin/avaliacoes", ...ADM, envelope(async (req, res) => {
    const status = V.opcao(req.query.status || "pending_moderation", Object.keys(ROT), "status");
    const q = await db.collection("avaliacoes").where("status", "==", status).limit(200).get();
    res.json(q.docs.map((d) => ({ id: d.id, ...d.data(), criadoEm: iso(d.data().criadoEm), moderadoEm: iso(d.data().moderadoEm), rotulo: ROT[d.data().status] })).sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm))));
  }));
  app.post("/admin/avaliacoes/:id/moderar", ...ADM, envelope(async (req, res) => {
    const id = V.idDoc(req.params.id, "id"), decisao = V.opcao(req.body?.decisao, ["aprovar", "ocultar"], "decisão"), motivo = V.texto(req.body?.motivo || "", "motivo", { max: 200, obrigatorio: false });
    const avRef = db.collection("avaliacoes").doc(id), novo = decisao === "aprovar" ? "approved" : "rejected";
    const r = await db.runTransaction(async (tx) => {
      const aS = await tx.get(avRef), a = aS.data();
      if (!a) throw new Falha(404, "Avaliação não encontrada.", "nao-encontrado");
      if (a.status === novo) return { status: novo, mudou: false };
      const alvoRef = db.collection(a.paraRole === "promotor" ? "profissionais" : "contratantes").doc(a.para), alvo = (await tx.get(alvoRef)).data() || {};
      let qtd = alvo.ratingQtd || 0, soma = (alvo.ratingMedia || 0) * qtd;
      if (a.status === "approved") { qtd -= 1; soma -= a.estrelas; }          // estava publicada: sai da média
      if (novo === "approved") { qtd += 1; soma += a.estrelas; }               // média pública = SÓ avaliações aprovadas
      qtd = Math.max(0, qtd);
      tx.set(alvoRef, { ratingQtd: qtd, ratingMedia: qtd ? Math.round((soma / qtd) * 100) / 100 : 0 }, { merge: true });
      tx.update(avRef, { status: novo, moderadoPor: req.usuario.uid, moderadoEm: FieldValue.serverTimestamp(), moderacaoMotivo: motivo });
      tx.update(db.collection("solicitacoes").doc(a.pedidoId), { [a.deRole === "loja" ? "avaliacao.status" : "avaliacaoPromotor.status"]: novo });
      return { status: novo, mudou: true };
    });
    await auth.auditar(req, "admin.avaliacao.moderar", id, { decisao, motivo });
    res.json({ ok: true, ...r });
  }));
};
