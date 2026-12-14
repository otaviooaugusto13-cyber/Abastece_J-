// Pedidos de turno. Toda mudança de estado acontece AQUI (transações); o navegador só lê.
module.exports = (app, x) => {
  const { db, FieldValue, Timestamp, auth, V, C, S, G, Falha, envelope, limitar, habilitacao, taxas, operacao, reputacao, hojeSP, visaoLoja, MODO_TESTE } = x;
  const porUsuario = (nome, max, janelaMs = 60_000) => limitar({ janelaMs, max, nome, porUsuario: true });
  const ehTeste = (u) => MODO_TESTE && u.teste === true && ["teste-loja", "teste-promotor"].includes(u.uid);

  // Pré-cadastro de cartão (tokenização) é exigido por padrão. EXIGE_CARTAO_CADASTRADO=0 desliga a trava (o pagamento usa o Checkout Pro,
  // em que o cartão/Pix é digitado no Mercado Pago): útil se a API de cartões do Mercado Pago ficar fora do ar e travar os pedidos.
  const EXIGE_CARTAO = !["0", "false", "nao", "não"].includes(String(process.env.EXIGE_CARTAO_CADASTRADO ?? "1").trim().toLowerCase());
  /** Contas do revisor do Google Play (scripts/criar-contas-revisor.js) existem só para navegar: nunca criam, aceitam nem pagam serviço real. */
  async function bloquearContaRevisor(colecao, uid) {
    if ((await db.collection(colecao).doc(uid).get()).data()?.contaRevisor === true) throw new Falha(403, "Esta é uma conta de demonstração: ela não cria, aceita nem paga serviços reais.", "conta-demonstracao");
  }
  async function exigirCartao(uid) {
    await bloquearContaRevisor("contratantes", uid);                  // cobre criarPedido e criarRuptura (ambos passam por aqui)
    if (!EXIGE_CARTAO) return;
    const c = await db.collection("cartoes").doc(uid).get();
    if (!c.exists || c.data().status !== "ativo") throw new Falha(402, "Cadastre um cartão de crédito válido para solicitar ou pagar serviços.", "cartao-obrigatorio");
  }
  x.exigirCartao = exigirCartao;
  const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];
  /** Cidade/UF: base das métricas por região do painel B2B. */
  const regiaoValida = (b) => ({ cidade: V.texto(b?.cidade, "cidade", { min: 2, max: 80 }), uf: V.opcao(String(b?.uf || "").toUpperCase(), UFS, "UF") });
  /** Local da loja (lat/lng + região): o do pedido, se enviado; senão o salvo no perfil. É o ponto do geofence do check-in. */
  async function localDaLoja(uid, override) {
    if (override && typeof override === "object") return { ...G.coordenadas(override, "loja"), ...regiaoValida(override) };
    const l = ((await db.collection("contratantes").doc(uid).get()).data() || {}).localizacao;
    if (!l || !Number.isFinite(l.lat) || !Number.isFinite(l.lng)) throw new Falha(409, "Defina a localização da sua loja (GPS) antes de pedir um promotor: é ela que valida o check-in.", "localizacao-obrigatoria");
    return { lat: l.lat, lng: l.lng, cidade: l.cidade || "", uf: l.uf || "" };
  }
  /** Marca/indústria (opcional) a que o serviço se refere: alimenta o painel B2B daquela marca. */
  async function marcaDoPedido(id) {
    if (id === undefined || id === null || id === "") return null;
    const mid = V.idDoc(id, "marcaId"), m = (await db.collection("marcas").doc(mid).get()).data();
    if (!m || m.ativo === false) throw new Falha(400, "Marca não encontrada.", "dados-invalidos");
    return { marcaId: mid, marcaNome: String(m.nome || "").slice(0, 80) };
  }
  x.localDaLoja = localDaLoja; x.marcaDoPedido = marcaDoPedido; x.regiaoValida = regiaoValida; x.UFS = UFS;
  const somaDias = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

  // ---------- Configuração pública de pagamento (o navegador lê daqui: uma só fonte da chave pública e da regra do cartão) ----------
  app.get("/config/pagamentos", limitar({ janelaMs: 60_000, max: 120, nome: "pagamentos-publicos" }), (req, res) => {
    res.json({ exigeCartao: EXIGE_CARTAO, publicKey: x.MP_PUBLIC_KEY || "" });   // a public key é pública por natureza (a secreta, MP_ACCESS_TOKEN, nunca sai do servidor)
  });

  // ---------- Cartão (loja) ----------
  const emCurso = new Set();   // uma tentativa por loja de cada vez (duplo toque / duas abas não criam dois cartões no Mercado Pago)
  const MSG_CARTAO = "O Mercado Pago não aceitou este cartão. Confira número, validade e CVV, ou tente outro cartão.";
  /** Cartões do cliente no Mercado Pago (lista vazia se a consulta falhar: limpeza é só de melhor esforço). */
  const cartoesDoCliente = async (clienteId) => { try { const r = await x.mp(`/v1/customers/${encodeURIComponent(clienteId)}/cards`); return Array.isArray(r) ? r : Array.isArray(r?.cards) ? r.cards : []; } catch { return []; } };
  const apagarCartaoMp = async (clienteId, cardId) => { try { await x.mp(`/v1/customers/${encodeURIComponent(clienteId)}/cards/${encodeURIComponent(cardId)}`, { method: "DELETE" }); return true; } catch (e) { console.warn("cartão não removido no MP:", e.detalhe?.status || e.message); return false; } };

  app.post("/cartao/registrar", porUsuario("cartao", 10), auth.exigir("loja"), envelope(async (req, res) => {
    const u = req.usuario, b = req.body || {};
    if (emCurso.has(u.uid)) throw new Falha(409, "Já estamos validando seu cartão. Aguarde alguns segundos.", "cartao-em-andamento");
    emCurso.add(u.uid);
    try {
      let cartao, privado = {};
      if (b.simulado === true) {
        if (!ehTeste(u)) throw new Falha(403, "Só contas de teste podem usar esta rota.", "so-teste");
        const ultimos4 = V.soDigitos(b.ultimos4);
        if (ultimos4.length !== 4) throw new Falha(400, "cartão inválido", "cartao-invalido");
        cartao = { bandeira: V.texto(b.bandeira || "cartão", "bandeira", { max: 20, obrigatorio: false }), ultimos4, mes: V.inteiro(Number(b.mes), "mes", { min: 1, max: 12 }), ano: V.inteiro(Number(b.ano), "ano", { min: 2000, max: 2100 }), simulado: true };
      } else {
        if (!x.MP_ACCESS_TOKEN) throw new Falha(500, "Cadastro de cartão não configurado no servidor.", "mp-nao-configurado");
        const token = V.texto(b.cardToken, "token do cartão", { min: 8, max: 200 });
        if (!/^[A-Za-z0-9_-]+$/.test(token)) throw new Falha(400, "Token do cartão inválido. Digite os dados do cartão novamente.", "cartao-invalido");
        const email = u.email || `${u.uid}@abastece.ja`;
        const busca = await x.mp(`/v1/customers/search?email=${encodeURIComponent(email)}`);
        let clienteId = busca.results?.[0]?.id;
        if (!clienteId) {
          try { clienteId = (await x.mp("/v1/customers", { method: "POST", body: JSON.stringify({ email }) })).id; }
          catch (e) { clienteId = (await x.mp(`/v1/customers/search?email=${encodeURIComponent(email)}`)).results?.[0]?.id; if (!clienteId) throw e; }   // criado por outra requisição no meio: reaproveita
        }
        const anterior = ((await db.collection("cartoes_privado").doc(u.uid).get()).data() || {}).mpCardId;
        const adicionar = () => x.mp(`/v1/customers/${clienteId}/cards`, { method: "POST", body: JSON.stringify({ token }) });
        let c;
        try { c = await adicionar(); }
        catch (e) {
          if (e.codigo !== "mp" || [401, 403].includes(e.detalhe?.status)) throw e;
          // Causa comum: o mesmo cartão já existe no cliente (foi "removido" aqui, mas continuava no Mercado Pago). Limpa os cartões antigos e tenta UMA vez de novo.
          const velhos = (await cartoesDoCliente(clienteId)).filter((k) => k?.id && String(k.id) !== String(anterior));
          const apagados = (await Promise.all(velhos.map((k) => apagarCartaoMp(clienteId, k.id)))).filter(Boolean).length;
          if (!apagados) throw new Falha(422, MSG_CARTAO, "cartao-recusado", { causas: e.detalhe?.causas || [], status: e.detalhe?.status });
          try { c = await adicionar(); } catch (e2) { throw new Falha(422, MSG_CARTAO, "cartao-recusado", { causas: e2.detalhe?.causas || [], status: e2.detalhe?.status }); }
        }
        if (!c?.id || !c?.last_four_digits) throw new Falha(502, "O Mercado Pago respondeu de forma inesperada. Tente de novo.", "mp");
        cartao = { bandeira: c.payment_method?.name || "cartão", ultimos4: String(c.last_four_digits), mes: c.expiration_month, ano: c.expiration_year, simulado: false };
        privado = { mpCustomerId: String(clienteId), mpCardId: String(c.id) };
        // um cartão por loja: o anterior (se houver) sai do Mercado Pago depois que o novo foi aceito
        if (anterior && String(anterior) !== String(c.id)) apagarCartaoMp(clienteId, anterior);
      }
      const lote = db.batch();
      lote.set(db.collection("cartoes").doc(u.uid), { ...cartao, uid: u.uid, status: "ativo", atualizadoEm: FieldValue.serverTimestamp() });      // só dados de exibição
      if (Object.keys(privado).length) lote.set(db.collection("cartoes_privado").doc(u.uid), { uid: u.uid, ...privado });                          // IDs do gateway: só servidor
      await lote.commit();
      res.json({ ok: true, cartao: { bandeira: cartao.bandeira, ultimos4: cartao.ultimos4, mes: cartao.mes, ano: cartao.ano } });
    } finally { emCurso.delete(u.uid); }
  }));
  app.post("/cartao/remover", porUsuario("cartao", 10), auth.exigir("loja"), envelope(async (req, res) => {
    const uid = req.usuario.uid, priv = (await db.collection("cartoes_privado").doc(uid).get()).data();
    if (priv?.mpCustomerId && priv?.mpCardId && x.MP_ACCESS_TOKEN) await apagarCartaoMp(priv.mpCustomerId, priv.mpCardId);   // sai também do Mercado Pago (senão cadastrar o mesmo cartão de novo falhava por duplicidade)
    await db.collection("cartoes").doc(uid).set({ status: "removido", atualizadoEm: FieldValue.serverTimestamp() }, { merge: true });
    await db.collection("cartoes_privado").doc(uid).delete();
    res.json({ ok: true });
  }));

  // ---------- Criar pedido (loja) ----------
  /** Chave de idempotência enviada pelo navegador (um valor novo por formulário preenchido): duplo clique, retry de rede ou reenvio não criam pedido repetido. */
  const chaveIdem = (v) => { if (v === undefined || v === null || v === "") return ""; if (typeof v !== "string" || !/^[A-Za-z0-9_-]{16,64}$/.test(v)) throw new Falha(400, "Chave de envio inválida.", "dados-invalidos"); return v; };
  const idDoPedido = (uid, chave) => "p" + require("crypto").createHash("sha256").update(`${uid}:${chave}`).digest("hex").slice(0, 38);   // id determinístico por (loja, chave): outra conta nunca colide

  app.post("/criarPedido", porUsuario("pedido", 20), operacao.exigir("missoes"), auth.exigir("loja"), envelope(async (req, res) => {
    const u = req.usuario, b = req.body || {};
    await exigirCartao(u.uid);
    const loja = V.texto(b.loja, "loja", { min: 3, max: 160 });
    const data = b.data, entrada = String(b.entrada || ""), saida = String(b.saida || "");
    if (!V.dataIsoValida(data) || data < hojeSP() || data > somaDias(hojeSP(), 90)) throw new Falha(400, "Escolha hoje ou uma data nos próximos 90 dias.", "dados-invalidos");
    const foco = V.opcao(b.foco, C.SETORES, "setor");
    const cfg = await taxas.obter();                                    // taxas vigentes AGORA (editáveis pelo admin)
    const erroTurno = S.validarTurno(entrada, saida, cfg);
    if (erroTurno) throw new Falha(400, erroTurno, "turno-invalido");
    // Valor oferecido pela loja: piso = diária padrão, teto e passo em split.js (limitesOferta). Sem o campo, vale o padrão. A divisão (taxa MP, comissão,
    // repasse) é SEMPRE recalculada aqui sobre o valor validado: o navegador nunca envia split, total, comissão ou repasse.
    const oferta = S.validarOferta(b.valorCentavos, cfg);
    if (oferta.erro) throw new Falha(400, oferta.erro, "valor-invalido", { ...S.limitesOferta(cfg) });
    const cfgPedido = S.cfgComValor(cfg, oferta.valorCentavos);
    const sp = S.calcularTurno(S.minutosEntre(entrada, saida), cfgPedido);   // congelada neste pedido (pagamentos_internos.split): pedido, aceite, pagamento e carteira leem DAQUI
    const chave = chaveIdem(b.chaveEnvio);
    const [local, marca] = await Promise.all([localDaLoja(u.uid, b.local), marcaDoPedido(b.marcaId)]);
    const ref = chave ? db.collection("solicitacoes").doc(idDoPedido(u.uid, chave)) : db.collection("solicitacoes").doc();   // sem argumento = id automático (passar undefined falha no Firestore)
    const pedido = {
      uid: u.uid, loja, data, entrada, saida, horario: `${entrada} – ${saida}`, minutos: sp.minutos, foco,
      valorCentavos: sp.valor, valorPromotorCentavos: sp.promotor, modelo: sp.modelo, status: "aberta", criadoEm: FieldValue.serverTimestamp(),
      tipo: "padrao", exigeExecucao: true, escrow: true, pagamentoStatus: "pending", local: { lat: local.lat, lng: local.lng }, regiao: { cidade: local.cidade, uf: local.uf }, raioM: C.GEO.RAIO_METROS, ...(marca || {})
    };
    if (b.promotorPreferido) {
      const pid = V.idDoc(b.promotorPreferido, "promotorPreferido"), pp = (await db.collection("profissionais").doc(pid).get()).data();
      if (!pp || pp.status !== "ativo") throw new Falha(400, "Profissional indisponível para pedido direto.", "dados-invalidos");
      pedido.promotorPreferido = pid; pedido.promotorPreferidoNome = String(pp.nome || "").slice(0, 100);
      pedido.exclusivoAte = Timestamp.fromMillis(Date.now() + 5 * 60 * 1000);
    }
    // Transação: se esta chave já criou o pedido, devolve o MESMO pedido (HTTP 200, repetido: true) em vez de criar outro.
    const repetido = await db.runTransaction(async (tx) => {
      if (chave) { const ja = await tx.get(ref); if (ja.exists) return ja.data().uid === u.uid; }
      tx.set(ref, pedido);
      tx.set(db.collection("solicitacoes_financeiro").doc(ref.id), { uid: u.uid, ...visaoLoja(sp), criadoEm: FieldValue.serverTimestamp() });
      tx.set(db.collection("pagamentos_internos").doc(ref.id), { uid: u.uid, split: sp, status: "criado", criadoEm: FieldValue.serverTimestamp() });
      return false;
    });
    if (repetido) { const f = (await db.collection("solicitacoes_financeiro").doc(ref.id).get()).data() || {}; return res.json({ id: ref.id, repetido: true, ...visaoLoja(f) }); }
    res.json({ id: ref.id, ...visaoLoja(sp) });
  }));

  // ---------- Aceitar turno (profissional) ----------
  app.post("/aceitarTurno", porUsuario("aceite", 30), auth.exigir("promotor"), envelope(async (req, res) => {
    const u = req.usuario, sid = V.idDoc(req.body?.solicitacaoId, "solicitacaoId");
    await bloquearContaRevisor("profissionais", u.uid);
    const sRef = db.collection("solicitacoes").doc(sid), profRef = db.collection("profissionais").doc(u.uid);
    const previa = (await sRef.get()).data();
    if (!previa) throw new Falha(404, "Pedido não encontrado.", "nao-encontrado");
    // TRAVAS DE HABILITAÇÃO (aprovação, idade, responsável, treinamento PRATICAMENTE, regras de menor)
    await habilitacao.exigirPodeAceitar(u.uid, previa);
    const cfg = await taxas.obter();
    await reputacao.varrerFaltas({ uid: u.uid });                   // quem faltou a um turno anterior é punido ANTES de pegar outro
    const nivel = await reputacao.nivelParaAceite(u.uid);           // a comissão do turno fica "congelada" no nível de agora

    await db.runTransaction(async (tx) => {
      const [prof, snap, meus, pgSnap] = await Promise.all([tx.get(profRef), tx.get(sRef), tx.get(db.collection("solicitacoes").where("promotorUid", "==", u.uid)), tx.get(db.collection("pagamentos_internos").doc(sid))]);
      const p = prof.data(), s = snap.data();
      if (!p || p.status !== "ativo") throw new Falha(403, "Seu cadastro ainda não foi aprovado.", "promotor-inativo");
      if ((p.prioridadeReduzidaAteMs || 0) > Date.now()) throw new Falha(403, `Novas oportunidades ficam indisponíveis para você até ${new Date(p.prioridadeReduzidaAteMs).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })} (perda temporária de prioridade por cancelamento de serviço já pago pelo estabelecimento).`, "prioridade-reduzida", { ate: new Date(p.prioridadeReduzidaAteMs).toISOString() });
      if (!s) throw new Falha(404, "Pedido não encontrado.", "nao-encontrado");
      if (s.status !== "aberta") throw new Falha(409, "Turno indisponível ou já aceito.", "turno-indisponivel");
      if (s.tipo === "ruptura" && s.expiraEm && s.expiraEm.toMillis() < Date.now()) throw new Falha(409, "Este chamado relâmpago expirou.", "turno-expirado");
      if (s.data < hojeSP()) throw new Falha(409, "Este turno já passou.", "turno-indisponivel");
      if (s.exclusivoAte && s.exclusivoAte.toMillis() > Date.now() && s.promotorPreferido && s.promotorPreferido !== u.uid) throw new Falha(403, "Este turno está sob janela de exclusividade para outro profissional.", "exclusivo");
      const historico = meus.docs.map((d) => ({ id: d.id, ...d.data() }));
      if (S.vezesNaSemana(historico, s.uid, s.data, snap.id || sid) >= cfg.maxSemana) throw new Falha(409, `Limite atingido: máximo de ${cfg.maxSemana} turnos por semana nesta loja.`, "limite-semanal");
      const conflito = historico.some((t) => t.id !== sid && S.STATUS_QUE_CONTAM.includes(t.status) && t.data === s.data && !(t.saida <= s.entrada || t.entrada >= s.saida));
      if (conflito) throw new Falha(409, "Você já tem um turno neste horário.", "conflito-horario");
      // Os 2 primeiros turnos do promotor (aceitos, pagos ou concluídos) têm comissão 0%. Contagem dentro da transação: dois aceites simultâneos não furam o limite.
      const semTaxa = Math.max(historico.filter((t) => t.id !== sid && S.STATUS_QUE_CONTAM.includes(t.status)).length, nivel.concluidosRep || 0) < S.TURNOS_SEM_TAXA;
      const sp = S.calcularDiaria(S.cfgDoSplit(pgSnap.data()?.split) || cfg, nivel.id, s.bonusCentavos || 0, { semTaxa });   // taxas congeladas no pedido + nível/turno promocional de agora; meio ainda indefinido → taxa MP estimada em 5%
      tx.update(sRef, { status: "aceita", promotorUid: u.uid, promotorNome: String(p.nome || "Promotor").slice(0, 100), aceitoEm: FieldValue.serverTimestamp(),
        promotorNivel: nivel.id, nivelAceite: nivel.id, semTaxa, comissaoPct: semTaxa ? 0 : nivel.comissaoPct, valorPromotorCentavos: sp.promotor });
    });
    res.json({ ok: true });
  }));

  // ---------- Cancelar (loja) / Desistir (profissional) ----------
  /** "Em cima da hora" = faltam menos de CANCELAMENTO_TARDIO_HORAS para o início do turno (ou ele já começou). */
  const emCimaDaHora = (s, agora = Date.now()) => !!s?.data && !!s?.entrada && V.instanteSP(s.data, s.entrada) - agora < C.CANCELAMENTO_TARDIO_HORAS * 3_600_000;

  app.post("/cancelarPedido", porUsuario("cancelar", 20), auth.exigir("loja"), envelope(async (req, res) => {
    const sid = V.idDoc(req.body?.solicitacaoId, "solicitacaoId"), ref = db.collection("solicitacoes").doc(sid);
    const { tardio, s: pedido } = await db.runTransaction(async (tx) => {
      const s = (await tx.get(ref)).data();
      if (!s || s.uid !== req.usuario.uid) throw new Falha(404, "Pedido não encontrado.", "nao-encontrado");      // 404 (não 403): não confirma existência a terceiros (IDOR)
      if (!["aberta", "aceita"].includes(s.status)) throw new Falha(409, "Este pedido não pode mais ser cancelado.", "estado-invalido");
      if (s.fase) throw new Falha(409, "O promotor já está no local: o serviço não pode mais ser cancelado. Fale com o suporte se houver problema.", "servico-em-andamento");
      tx.update(ref, { status: "cancelada", canceladoEm: FieldValue.serverTimestamp(), canceladoPor: "loja" });
      return { tardio: s.status === "aceita" && emCimaDaHora(s), s };       // com promotor escalado e em cima da hora = taxa administrativa de cancelamento tardio
    });
    let infracao = null;
    if (tardio) infracao = await reputacao.aplicarInfracao({ uid: req.usuario.uid, papel: "loja", tipo: "cancelamento_tardio_loja", pedidoId: sid, chave: String(pedido.aceitoEm?.toMillis?.() || ""), detalhe: `${pedido.loja} · ${pedido.data} ${pedido.horario || ""}`.trim() });
    // Custódia: o valor já pago volta para a loja. Cancelamento com antecedência = estorno total; em cima da hora = estorno parcial (fica retida a taxa de
    // deslocamento do prestador + a taxa operacional da plataforma, regras do Root).
    const reembolso = pedido.pagamentoStatus === "paid" ? await x.reembolsarCustodia({ pedidoId: sid, motivo: tardio ? "Cancelamento tardio pelo estabelecimento" : "Cancelamento pelo estabelecimento", ator: req.usuario.uid, parcial: tardio }) : null;
    res.json({ ok: true, infracao, reembolso: reembolso && { ...reembolso, saldoNegativo: undefined } });
  }));
  app.post("/desistirTurno", porUsuario("desistir", 20), auth.exigir("promotor"), envelope(async (req, res) => {
    const sid = V.idDoc(req.body?.solicitacaoId, "solicitacaoId"), ref = db.collection("solicitacoes").doc(sid);
    const cfgCancel = await x.cancelamento.obter();
    const { tardio, pago, s: pedido } = await db.runTransaction(async (tx) => {
      const s = (await tx.get(ref)).data();
      if (!s || s.promotorUid !== req.usuario.uid) throw new Falha(404, "Turno não encontrado.", "nao-encontrado");
      if (s.status !== "aceita") throw new Falha(409, "Não é possível desistir deste turno.", "estado-invalido");
      if (s.fase) throw new Falha(409, "Você já fez check-in neste turno. Finalize o serviço (check-out) ou fale com o suporte.", "servico-em-andamento");
      const pago = s.pagamentoStatus === "paid";
      if (pago) {
        // Custódia: o estabelecimento já pagou. O serviço é cancelado, o valor volta 100% para a loja e o prestador perde prioridade por um tempo.
        tx.update(ref, { status: "cancelada", motivoCancelamento: "cancelado_pelo_prestador", canceladoPor: "promotor", canceladoEm: FieldValue.serverTimestamp() });
        if (cfgCancel.bloqueioHoras > 0) tx.set(db.collection("profissionais").doc(req.usuario.uid), { prioridadeReduzidaAteMs: Date.now() + cfgCancel.bloqueioHoras * 3_600_000 }, { merge: true });
        return { tardio: emCimaDaHora(s), pago, s };
      }
      const congeladoPg = (await tx.get(db.collection("pagamentos_internos").doc(sid))).data()?.split;
      tx.update(ref, { status: "aberta", promotorUid: FieldValue.delete(), promotorNome: FieldValue.delete(), aceitoEm: FieldValue.delete(), promotorNivel: FieldValue.delete(), nivelAceite: FieldValue.delete(), comissaoPct: FieldValue.delete(), semTaxa: FieldValue.delete(),
        valorPromotorCentavos: S.calcularDiaria(S.cfgDoSplit(congeladoPg) || S.PADRAO, "bronze", s.bonusCentavos || 0).promotor });
      return { tardio: emCimaDaHora(s), pago, s };
    });
    let infracao = null;
    if (tardio) infracao = await reputacao.aplicarInfracao({ uid: req.usuario.uid, papel: "promotor", tipo: "desistencia_tardia", pedidoId: sid, chave: String(pedido.aceitoEm?.toMillis?.() || ""), detalhe: `${pedido.loja} · ${pedido.data} ${pedido.horario || ""}`.trim() });
    const reembolso = pago ? await x.reembolsarCustodia({ pedidoId: sid, motivo: "Cancelamento pelo prestador (estorno total)", ator: req.usuario.uid, parcial: false }) : null;
    res.json({ ok: true, infracao, perdeuPrioridadeHoras: pago ? cfgCancel.bloqueioHoras : 0, reembolso: reembolso && { reembolsado: reembolso.reembolsado, pendente: !!reembolso.pendente } });
  }));

  // Avaliações (loja ⇄ prestador, com moderação): rotas/custodia.js
};
