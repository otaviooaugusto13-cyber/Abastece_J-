// ============================================================
// EXCLUSÃO DE CONTA (LGPD art. 18, VI · exigência da Google Play: exclusão dentro do app E por página pública)
//
//  1) bloqueios(uid)  → o que impede excluir AGORA (pedido em andamento, repasse pendente, saldo/custódia, contestação aberta)
//  2) excluir(uid)    → confere os bloqueios, cancela pedidos ainda abertos, e executa concluir(uid)
//  3) concluir(uid)   → ANONIMIZA o que a lei manda guardar (registros financeiros: pedido, pagamento, nota, livro-razão, saque),
//                       APAGA todo o resto (cadastro, documentos, cartões, Pix, localização, push, suporte, avaliações…) e
//                       remove a credencial do Firebase Auth. É idempotente: pode ser repetida até terminar.
//  4) varrerRetencao()→ depois de RETENCAO_FINANCEIRA_ANOS os registros anonimizados são eliminados de vez (cron).
//
// O prazo (padrão 5 anos) é UMA constante: RETENCAO_FINANCEIRA_ANOS em lib/config.js (ou a variável de ambiente de mesmo nome).
// Anonimizar = trocar uid/nome/documento/endereço/GPS/Pix por valores neutros; valores, datas e identificadores de pagamento ficam
// (base legal: obrigação legal/regulatória e exercício regular de direitos; a redação final é de advogado/contador).
// ============================================================
const ANON = "excluido";
const RETIDAS = ["solicitacoes", "solicitacoes_financeiro", "pagamentos_internos", "notas", "lancamentos", "saques", "presencas", "fotos_checkout", "carteiras"];
const brl = (c) => `R$ ${(Math.abs(c) / 100).toFixed(2).replace(".", ",")}`;

function criarExclusao({ db, admin, FieldValue, Timestamp, Falha, C, apagarCurriculo = async () => {}, removerCartaoMp = async () => {} }) {
  const DEL = () => FieldValue.delete();
  const doc = (c, id) => db.collection(c).doc(id);
  const por = async (c, campo, valor) => (await db.collection(c).where(campo, "==", valor).get()).docs;
  const retencaoAte = () => Timestamp.fromMillis(Date.now() + C.RETENCAO_FINANCEIRA_ANOS * 365.25 * 86_400_000);
  const marca = () => ({ anonimizadoEm: FieldValue.serverTimestamp(), retencaoAte: retencaoAte() });
  const em10 = (l) => Array.from({ length: Math.ceil(l.length / 10) }, (_, i) => l.slice(i * 10, i * 10 + 10));

  async function aplicar(itens) {            // [{ ref, op: "update" | "delete", data }] em lotes de 400 (limite do Firestore: 500)
    for (let i = 0; i < itens.length; i += 400) {
      const b = db.batch();
      for (const it of itens.slice(i, i + 400)) { if (it.op === "delete") b.delete(it.ref); else b.update(it.ref, it.data); }
      await b.commit();
    }
    return itens.length;
  }

  /** O que impede a exclusão agora. `motivos` vazio = pode excluir. */
  async function bloqueios(uid) {
    const [lojaS, promS, comoLoja, comoProm, saques, cart, contest] = await Promise.all([
      doc("contratantes", uid).get(), doc("profissionais", uid).get(), por("solicitacoes", "uid", uid), por("solicitacoes", "promotorUid", uid),
      por("saques", "uid", uid), doc("carteiras", uid).get(), por("contestacoes", "uid", uid)     // contestacoes: criada no bloco do prestador; sem a coleção, não bloqueia
    ]);
    const motivos = [], add = (codigo, texto) => motivos.push({ codigo, texto });
    const n = (docs, st) => docs.filter((d) => d.data().status === st).length;
    const aceitos = n(comoLoja, "aceita") + n(comoProm, "aceita");
    if (aceitos) add("pedido-em-andamento", `${aceitos} serviço(s) aceito(s) ainda em andamento ou aguardando aprovação. Conclua ou cancele antes de excluir.`);
    const pendentes = saques.filter((d) => d.data().status === "solicitado").length;
    if (pendentes) add("repasse-pendente", `${pendentes} repasse(s) em análise. Aguarde o envio ao seu Pix ou à sua conta.`);
    const w = cart.data() || {}, saldo = (w.pendenteCentavos || 0) + (w.disponivelCentavos || 0);
    if (saldo !== 0) add("saldo-em-custodia", `Há ${brl(saldo)} em custódia ou disponível na carteira. Aguarde a aprovação e o repasse (ou o estorno) antes de excluir.`);
    const abertas = contest.filter((d) => ["aberta", "em_analise"].includes(d.data().status)).length;
    if (abertas) add("contestacao-aberta", `${abertas} contestação(ões) em andamento. Aguarde a resposta do suporte.`);
    return { motivos, perfis: { loja: lojaS.exists, promotor: promS.exists }, abertas: comoLoja.filter((d) => d.data().status === "aberta") };
  }

  /** Apaga/anonimiza tudo da conta. Idempotente. Não confere bloqueios (quem chama confere). */
  async function concluir(uid) {
    const r = { anonimizados: 0, apagados: 0 };
    const [comoLoja, comoProm] = await Promise.all([por("solicitacoes", "uid", uid), por("solicitacoes", "promotorUid", uid)]);
    const sidsProm = comoProm.map((d) => d.id);
    const anon = [], del = [];

    // ---- registros financeiros: ANONIMIZADOS e mantidos até retencaoAte ----
    for (const d of comoLoja) {
      const x = d.data(), u = { uid: ANON, loja: "Estabelecimento excluído", local: DEL(), ...marca() };
      if (x.avaliacao) u["avaliacao.comentario"] = ""; if (x.avaliacaoPromotor) u["avaliacaoPromotor.comentario"] = "";
      anon.push({ ref: d.ref, op: "update", data: u });
    }
    for (const d of comoProm) {
      const x = d.data(), u = { promotorUid: ANON, promotorNome: DEL(), ...marca() };
      if (x.promotorPreferido) { u.promotorPreferido = ANON; u.promotorPreferidoNome = DEL(); }
      for (const etapa of ["checkin", "checkout"]) if (x[etapa]) { u[`${etapa}.lat`] = DEL(); u[`${etapa}.lng`] = DEL(); }   // some só o GPS; hora, distância e foto ficam como prova do serviço
      if (x.avaliacao) u["avaliacao.comentario"] = ""; if (x.avaliacaoPromotor) u["avaliacaoPromotor.comentario"] = "";
      anon.push({ ref: d.ref, op: "update", data: u });
    }
    const sobre = async (col, campo, dados) => { for (const d of await por(col, campo, uid)) anon.push({ ref: d.ref, op: "update", data: { ...dados, ...marca() } }); };
    await sobre("solicitacoes_financeiro", "uid", { uid: ANON });
    await sobre("pagamentos_internos", "uid", { uid: ANON });
    await sobre("pagamentos_internos", "promotorUid", { promotorUid: ANON });
    await sobre("lancamentos", "carteiraUid", { carteiraUid: ANON });
    await sobre("lancamentos", "ator", { ator: ANON });
    await sobre("saques", "uid", { uid: ANON, pixEnc: DEL(), pixTipo: DEL() });
    { const c = doc("carteiras", uid); if ((await c.get()).exists) anon.push({ ref: c, op: "update", data: { uid: ANON, ...marca() } }); }   // saldo (zerado) fica como registro financeiro; só o id pseudônimo permanece até o prazo
    await sobre("presencas", "promotorUid", { promotorUid: ANON, lat: DEL(), lng: DEL() });
    await sobre("presencas", "lojaUid", { lojaUid: ANON });
    await sobre("fotos_checkout", "promotorUid", { promotorUid: ANON });
    await sobre("fotos_checkout", "lojaUid", { lojaUid: ANON });
    for (const d of await por("notas", "contratanteUid", uid))
      anon.push({ ref: d.ref, op: "update", data: { contratanteUid: ANON, tomador: { razaoSocial: "Conta excluída", documento: "", endereco: "", email: "" }, "servico.loja": "Estabelecimento excluído", ...marca() } });
    for (const grupo of em10(sidsProm))
      for (const d of (await db.collection("notas").where("solicitacaoId", "in", grupo).get()).docs)
        anon.push({ ref: d.ref, op: "update", data: { prestador: { nome: "Prestador excluído", documento: "" }, ...marca() } });

    // ---- todo o resto: APAGADO ----
    const apagarPorCampo = async (col, campo) => { for (const d of await por(col, campo, uid)) del.push({ ref: d.ref, op: "delete" }); };
    for (const [col, campo] of [["push_tokens", "uid"], ["suporte_mensagens", "uid"], ["treinamento_progresso", "uid"], ["infracoes", "uid"], ["niveis_historico", "uid"],
      ["avaliacoes", "de"], ["avaliacoes", "para"], ["vagas_candidaturas", "freelancerUid"]]) await apagarPorCampo(col, campo);
    for (const d of (await db.collection(`documentos_identidade/${uid}/lados`).get()).docs) del.push({ ref: d.ref, op: "delete" });
    for (const col of ["documentos_identidade", "profissionais_perfil", "reputacao", "alertas_promotor", "promotores_online", "suporte_conversas", "cartoes", "cartoes_privado",
      "profissionais_privado", "profissionais", "contratantes", "usuarios"]) del.push({ ref: doc(col, uid), op: "delete" });

    // serviços externos (melhor esforço: falha aqui não impede a exclusão; o TI vê no log)
    try { const priv = (await doc("cartoes_privado", uid).get()).data(); if (priv?.mpCustomerId && priv?.mpCardId) await removerCartaoMp(priv.mpCustomerId, priv.mpCardId); } catch (e) { console.error("exclusao: cartão no MP", e.message); }
    try { await apagarCurriculo(uid); } catch (e) { console.error("exclusao: currículo", e.message); }

    r.anonimizados = await aplicar(anon); r.apagados = await aplicar(del);
    try { await admin.auth().deleteUser(uid); r.auth = true; } catch (e) { if (e.code !== "auth/user-not-found") throw new Falha(500, "Seus dados foram removidos, mas a credencial de acesso não pôde ser apagada. Tente excluir de novo para concluir.", "auth-pendente"); r.auth = false; }
    return r;
  }

  /** Exclusão pedida pelo próprio titular. */
  async function excluir(uid, { claims = {} } = {}) {
    const equipe = claims.admin === true || claims.is_root === true || ["admin", "ti", "marca"].includes(claims.role) || (claims.perfis || []).some((p) => ["admin", "ti", "marca"].includes(p));
    if (equipe) throw new Falha(403, "Contas de equipe e de marca são excluídas pelo administrador. Fale com o suporte.", "exclusao-so-admin");
    const b = await bloqueios(uid);
    if (b.motivos.length) throw new Falha(409, `Não é possível excluir agora: ${b.motivos.map((m) => m.texto).join(" ")}`, "exclusao-bloqueada", { motivos: b.motivos });
    try { await admin.auth().revokeRefreshTokens(uid); } catch (e) { if (e.code !== "auth/user-not-found") throw e; }
    if (b.abertas.length) await aplicar(b.abertas.map((d) => ({ ref: d.ref, op: "update", data: { status: "cancelada", canceladoEm: FieldValue.serverTimestamp(), canceladoPor: "exclusao-de-conta" } })));
    const r = await concluir(uid);
    return { ...r, pedidosCancelados: b.abertas.length, retencaoAnos: C.RETENCAO_FINANCEIRA_ANOS };
  }

  /** Cron: elimina de vez o que já passou do prazo de retenção. */
  async function varrerRetencao(limite = 400) {
    const agora = Timestamp.now(), out = {};
    for (const col of RETIDAS) {
      const s = await db.collection(col).where("retencaoAte", "<=", agora).limit(limite).get();
      out[col] = await aplicar(s.docs.map((d) => ({ ref: d.ref, op: "delete" })));
    }
    return out;
  }

  return { bloqueios, excluir, concluir, varrerRetencao, ANON, RETIDAS };
}
module.exports = { criarExclusao, ANON, RETIDAS };
