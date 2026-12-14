// Painel administrativo (papel "admin"). O papel é uma custom claim assinada, concedida só por scripts/definir-admin.js.
// Toda ação sensível é auditada; operações de dinheiro exigem login recente.
const { paraCSV, dinheiro, dataBR } = require("../lib/csv");

module.exports = (app, x) => {
  const { db, admin, FieldValue, auth, V, C, S, Cripto, Falha, envelope, limitar, carteira, treinamento, categorias, habilitacao, suporte, mp, CRON_SECRET, ti, exclusao } = x;
  const PAGINA = { loja: "index.html", promotor: "promotor.html" };
  /** Registra a mensagem no chat do usuário e avisa o aparelho dele (push é melhor esforço). */
  const avisarNoChat = async (req, uid, tipo, texto) => { await suporte.postar({ uid, de: "suporte", texto, autorUid: req.usuario.uid, dica: tipo }); await suporte.enviarPush({ uid, titulo: "Suporte Abastece Já", corpo: texto, url: `${PAGINA[tipo]}?suporte=1` }); };
  const ADM = [limitar({ janelaMs: 60_000, max: 120, nome: "admin", porUsuario: true }), auth.exigir("admin")];
  const iso = (ts) => { const d = ts?.toDate ? ts.toDate() : null; return d ? d.toISOString() : null; };
  const cx = (campo, uid) => `profissionais_privado/${campo}/${uid}`;
  const tentar = (fn) => { try { return fn(); } catch { return null; } };

  // ---------- Profissionais ----------
  app.get("/admin/promotores", ...ADM, envelope(async (req, res) => {
    const status = V.opcao(req.query.status || "pendente", ["pendente", "ativo", "bloqueado"], "status");
    const s = await db.collection("profissionais").where("status", "==", status).limit(200).get();
    res.json(s.docs.map((d) => { const p = d.data(); return { uid: d.id, nome: p.nome || "", cidade: p.cidade || "", status: p.status, treinamentoOk: !!p.treinamentoOk, ratingMedia: p.ratingMedia || null, criadoEm: iso(p.criadoEm) }; }));
  }));

  /** Ficha para análise de cadastro (inclui dados do responsável de menores). A leitura é auditada. */
  app.get("/admin/promotores/:uid", ...ADM, envelope(async (req, res) => {
    const uid = V.idDoc(req.params.uid, "uid"), { pub, priv, nascimento } = await habilitacao.perfil(uid);
    if (!pub) throw new Falha(404, "Profissional não encontrado.", "nao-encontrado");
    const cpf = tentar(() => Cripto.decifrar(priv.cpfEnc, cx("cpf", uid))), resp = tentar(() => Cripto.decifrar(priv.responsavelEnc, cx("responsavel", uid)));
    const idade = nascimento ? V.calcularIdade(nascimento) : null;
    await auth.auditar(req, "admin.promotor.ver_ficha", uid);
    res.json({
      uid, nome: pub.nome, email: (await db.collection("usuarios").doc(uid).get()).data()?.email || "", status: pub.status, cidade: pub.cidade || "", bio: pub.bio || "", especialidade: pub.especialidade || "",
      valorMin: Number.isInteger(pub.valorMin) ? pub.valorMin : null, disponibilidade: pub.disponibilidade || null, idade, menor: idade !== null && idade < C.IDADE_MAIORIDADE,
      nascimento: nascimento || null, cpfMascarado: cpf ? V.mascararCPF(cpf) : "", telefone: tentar(() => Cripto.decifrar(priv.telefoneEnc, cx("telefone", uid))) || "",
      responsavel: resp ? { nome: resp.nome, parentesco: resp.parentesco, cpfMascarado: V.mascararCPF(resp.cpf), telefone: resp.telefone } : null, autorizacaoEm: iso(priv.autorizacaoResponsavelEm),
      treinamento: await treinamento.estado(uid), habilitacao: await habilitacao.situacao(uid)
    });
  }));

  /** Recado do suporte para um promotor ou uma loja, sem mudar status (ex.: "confira seu CPF e fale com o suporte"). */
  app.post("/admin/recado/:tipo/:uid", ...ADM, envelope(async (req, res) => {
    const tipo = V.opcao(req.params.tipo, ["loja", "promotor"], "tipo"), uid = V.idDoc(req.params.uid, "uid");
    const texto = V.texto(req.body?.texto, "mensagem", { min: 3, max: 300 });
    const ref = db.collection(tipo === "loja" ? "contratantes" : "profissionais").doc(uid);
    if (!(await ref.get()).exists) throw new Falha(404, "Cadastro não encontrado.", "nao-encontrado");
    await ref.set({ recado: { texto, tipo: "info", por: "suporte", em: FieldValue.serverTimestamp() } }, { merge: true });
    await avisarNoChat(req, uid, tipo, texto);
    await auth.auditar(req, "admin.recado.enviar", uid, { tipo, texto });
    res.json({ ok: true });
  }));

  app.post("/admin/promotores/:uid/status", ...ADM, envelope(async (req, res) => {
    const uid = V.idDoc(req.params.uid, "uid"), status = V.opcao(req.body?.status, ["ativo", "pendente", "bloqueado"], "status");
    const motivo = V.texto(req.body?.motivo || "", "motivo", { max: 300, obrigatorio: false });
    const { pub, priv, nascimento } = await habilitacao.perfil(uid);
    if (!pub) throw new Falha(404, "Profissional não encontrado.", "nao-encontrado");
    // DESBLOQUEIO (bloqueado → ativo/pendente) nunca depende de dados cadastrais faltando (contas antigas sem nascimento ficavam presas).
    // Mesmo liberada, a pessoa só ACEITA turnos depois de completar tudo: habilitacao.exigirPodeAceitar() confere nascimento, idade,
    // responsável e treinamento a cada aceite — a trava legal continua, só deixou de impedir a reativação.
    const desbloqueando = pub.status === "bloqueado" && status !== "bloqueado";
    if (status === "ativo" && !desbloqueando) {                                  // 1ª aprovação exige cadastro legalmente completo (use "Editar" para corrigir os dados)
      if (!nascimento) throw new Falha(409, "Não é possível aprovar: data de nascimento ausente. Abra Editar perfil e informe a data (ou peça ao promotor para completar o cadastro).", "cadastro-incompleto");
      const idade = V.calcularIdade(nascimento);
      if (idade < C.IDADE_MINIMA) throw new Falha(409, `Não é possível aprovar: menor de ${C.IDADE_MINIMA} anos.`, "idade-minima");
      if (idade < C.IDADE_MAIORIDADE && !(priv.responsavelEnc && priv.autorizacaoResponsavelEm)) throw new Falha(409, "Não é possível aprovar: falta autorização do responsável legal.", "responsavel-pendente");
    } else if (desbloqueando && nascimento && V.calcularIdade(nascimento) < C.IDADE_MINIMA) {
      throw new Falha(409, `Não é possível liberar: a data de nascimento cadastrada indica menor de ${C.IDADE_MINIMA} anos. Corrija o dado em Editar perfil, se estiver errado.`, "idade-minima");   // data AUSENTE passa; data conhecida < 16 não
    }
    // O motivo vira um recado visível para o próprio promotor (ao aprovar, o recado antigo some).
    const recado = motivo && status !== "ativo" ? { texto: motivo, tipo: status, por: "suporte", em: FieldValue.serverTimestamp() } : FieldValue.delete();
    await db.collection("profissionais").doc(uid).set({ status, statusMotivo: motivo, statusPor: req.usuario.uid, statusEm: FieldValue.serverTimestamp(), recado }, { merge: true });
    if (motivo && status !== "ativo") await avisarNoChat(req, uid, "promotor", motivo);   // o motivo também entra no histórico do chat
    if (status === "bloqueado") await admin.auth().revokeRefreshTokens(uid);   // derruba as sessões do bloqueado
    await auth.auditar(req, "admin.promotor.status", uid, { status, motivo, desbloqueio: desbloqueando, semNascimento: !nascimento });
    res.json({ ok: true, status });
  }));


  // ---------- Equipe de TI (o admin cadastra, remove e libera o acesso dos operadores do painel /painel-ti) ----------
  // O admin é a autoridade sobre a equipe de TI: aqui NÃO vale a trava "sempre sobra um gestor" (o admin sempre pode cadastrar outro).
  // Tudo cai em DOIS logs: o do admin (`auditoria`) e a trilha encadeada do TI (`ti_auditoria`), onde o gestor de TI enxerga o que o admin fez.
  const RECENTE = (req, res, next) => { try { auth.exigirRecente(req.usuario); next(); } catch (e) { next(e); } };   // login recente (o painel reautentica sozinho)
  const euAdmin = (req) => ({ uid: req.usuario.uid, nome: "Administrador", email: req.usuario.email || "", nivel: "admin", tipo: "admin" });
  const atorTI = (req) => ({ ...euAdmin(req), ip: req.ip || "", ua: String(req.get?.("user-agent") || ""), rota: `${req.method} ${req.path}`, reqId: "" });
  /** Registra nos dois logs. `acao` sem prefixo (ex.: "criar"). Nunca lança (auditoria é melhor esforço, como no resto do painel). */
  const auditarTI = async (req, acao, uid, resumo, { antes = null, depois = null, meta = null } = {}) => {
    await auth.auditar(req, `admin.ti.${acao}`, uid, { resumo, ...(meta || {}) });
    await ti.auditoria.registrar(atorTI(req), { acao: `operador.${acao}`, alvoTipo: "operador", alvoId: uid, resumo: `[Admin] ${resumo}`, antes, depois, meta: { origem: "painel-admin", ...(meta || {}) } });
  };
  const uidTI = (req) => V.idDoc(req.params.uid, "uid");

  app.get("/admin/ti/operadores", ...ADM, envelope(async (req, res) => {
    res.json(await ti.operadores.listar({ status: V.opcao(req.query.status || "ativo", ["ativo", "excluido"], "status") }));
  }));

  app.post("/admin/ti/operadores", ...ADM, RECENTE, envelope(async (req, res) => {
    const b = V.somente(req.body, ["nome", "email", "nivel", "senha", "acesso", "exigirTroca"]);
    const r = await ti.operadores.criar({ nome: b.nome, email: b.email, nivel: b.nivel, senha: b.senha, acesso: b.acesso, exigirTroca: b.exigirTroca === true }, euAdmin(req));
    await auditarTI(req, "criar", r.operador.uid, `Cadastrou ${r.operador.nome} (${r.operador.nivel}, acesso ${r.operador.acesso})`, { depois: { nome: r.operador.nome, email: r.operador.email, nivel: r.operador.nivel, acesso: r.operador.acesso, senhaTemporaria: !!r.senhaTemporaria } });
    res.json(r);
  }));

  app.put("/admin/ti/operadores/:uid/nivel", ...ADM, RECENTE, envelope(async (req, res) => {
    const uid = uidTI(req), r = await ti.operadores.alterarNivel(uid, req.body?.nivel, euAdmin(req)); ti.tempoReal.encerrarDe(uid);
    await auditarTI(req, "nivel", uid, `Nível de ${r.operador.nome}: ${r.antes.nivel} → ${r.depois.nivel}`, { antes: r.antes, depois: r.depois });
    res.json({ operador: r.operador });
  }));

  /** Define a senha: informada pelo admin (`senha`) ou temporária aleatória (sem `senha`). Revoga as sessões; por padrão exige trocar no próximo acesso. */
  app.post("/admin/ti/operadores/:uid/senha", ...ADM, envelope(async (req, res) => {
    const uid = uidTI(req), b = V.somente(req.body, ["senha", "exigirTroca", "motivo"]), motivo = V.texto(b.motivo, "motivo", { min: 5, max: 200 }), informada = typeof b.senha === "string" && b.senha !== "";
    const r = await ti.operadores.definirSenha(uid, informada ? { senha: b.senha, forcarTroca: b.exigirTroca !== false } : { temporaria: true }); ti.tempoReal.encerrarDe(uid);
    await auditarTI(req, "senha", uid, informada ? "Definiu uma nova senha e revogou as sessões" : "Gerou senha temporária e revogou as sessões", { depois: { trocarSenha: informada ? b.exigirTroca !== false : true }, meta: { motivo } });
    res.json(r);
  }));

  /** Remover = exclusão lógica: desativa o login, revoga as sessões e devolve os chamados dele à fila. O histórico/auditoria continuam apontando para a pessoa. */
  app.post("/admin/ti/operadores/:uid/excluir", ...ADM, envelope(async (req, res) => {
    const uid = uidTI(req), r = await ti.operadores.excluir(uid, req.body?.motivo, euAdmin(req));
    const devolvidos = await ti.chamados.devolverFila(uid, { uid: req.usuario.uid, nome: "Administrador", nivel: "admin", tipo: "admin" }); ti.tempoReal.encerrarDe(uid);
    await auditarTI(req, "excluir", uid, `Removeu ${r.operador.nome} (exclusão lógica)`, { antes: r.antes, depois: r.depois, meta: { motivo: r.operador.motivoExclusao, chamadosDevolvidos: devolvidos } });
    res.json({ operador: r.operador, chamadosDevolvidos: devolvidos });
  }));

  /** Libera o acesso de volta a um operador removido (senha temporária nova, ou só Google se ele era só-Google). */
  app.post("/admin/ti/operadores/:uid/restaurar", ...ADM, RECENTE, envelope(async (req, res) => {
    const uid = uidTI(req), r = await ti.operadores.restaurar(uid);
    await auditarTI(req, "restaurar", uid, `Liberou o acesso de ${r.operador.nome} novamente`, { antes: { status: "excluido" }, depois: { status: "ativo" } });
    res.json(r);
  }));

  // ---------- Edição de perfis (promotor e loja) ----------
  // Admin altera qualquer dado cadastral. NÃO edita aqui: chave Pix e saldos (destino/valor de dinheiro = vetor clássico de fraude interna;
  // use "Recado" para pedir que a pessoa regrave a chave com login recente) e o e-mail de login (é a identidade Google da conta).
  const vazioParaNada = (v) => (v === "" || v === null ? "" : v);
  app.put("/admin/promotores/:uid", ...ADM, envelope(async (req, res) => {
    const uid = V.idDoc(req.params.uid, "uid"), b = V.somente(req.body, ["nome", "cidade", "bio", "especialidade", "valorMin", "disponibilidade", "cpf", "nascimento", "telefone"]);
    const pubRef = db.collection("profissionais").doc(uid), privRef = db.collection("profissionais_privado").doc(uid);
    const [pubSnap, privSnap] = await Promise.all([pubRef.get(), privRef.get()]);
    if (!pubSnap.exists) throw new Falha(404, "Profissional não encontrado.", "nao-encontrado");
    const atual = privSnap.data() || {}, pub = {}, priv = {}, campos = [];
    if (b.nome !== undefined) { pub.nome = V.texto(b.nome, "nome", { min: 2, max: 100 }); campos.push("nome"); }
    if (b.cidade !== undefined) { pub.cidade = V.texto(vazioParaNada(b.cidade), "cidade", { max: 80, obrigatorio: false }); campos.push("cidade"); }
    if (b.bio !== undefined) { pub.bio = V.texto(vazioParaNada(b.bio), "bio", { max: 300, obrigatorio: false }); campos.push("bio"); }
    if (b.especialidade !== undefined) { pub.especialidade = V.texto(vazioParaNada(b.especialidade), "especialidade", { max: 60, obrigatorio: false }); campos.push("especialidade"); }   // o app grava o RÓTULO do setor (ex.: "Hortifruti"), não o valor da lista
    if (b.valorMin !== undefined) { pub.valorMin = b.valorMin === null || b.valorMin === "" ? FieldValue.delete() : V.inteiro(b.valorMin, "valorMin", { min: 0, max: 100000 }); campos.push("valorMin"); }
    if (b.disponibilidade !== undefined) {
      const d = b.disponibilidade;
      if (d === null) pub.disponibilidade = FieldValue.delete();
      else { if (typeof d !== "object" || Array.isArray(d)) throw new Falha(400, "Campo inválido: disponibilidade", "dados-invalidos"); pub.disponibilidade = { inicio: V.hhmm(d.inicio, "disponibilidade.inicio"), fim: V.hhmm(d.fim, "disponibilidade.fim") }; }
      campos.push("disponibilidade");
    }
    if (b.telefone !== undefined) { priv.telefoneEnc = Cripto.cifrar(V.telefone(b.telefone), cx("telefone", uid)); campos.push("telefone"); }
    if (b.nascimento !== undefined) { const n = V.validarNascimento(b.nascimento); priv.nascimentoEnc = Cripto.cifrar(n.nascimento, cx("nascimento", uid)); priv.nascimentoTravadoEm = FieldValue.serverTimestamp(); campos.push("nascimento"); }
    if (b.cpf !== undefined) {
      const cpf = V.cpf(b.cpf);
      if (await habilitacao.cpfEmUso(cpf, uid)) throw new Falha(409, "Este CPF já pertence a outro cadastro.", "cpf-duplicado");
      priv.cpfEnc = Cripto.cifrar(cpf, cx("cpf", uid)); priv.cpfIdx = Cripto.indiceCego(cpf); campos.push("cpf");
    }
    if (!campos.length) throw new Falha(400, "Nenhum campo para alterar.", "dados-invalidos");
    const meta = { atualizadoEm: FieldValue.serverTimestamp(), editadoPor: req.usuario.uid };
    const lote = db.batch();
    if (Object.keys(pub).length) lote.set(pubRef, { ...pub, ...meta }, { merge: true });
    if (Object.keys(priv).length) lote.set(privRef, { uid, ...priv, ...meta }, { merge: true });
    await lote.commit();
    await auth.auditar(req, "admin.promotor.editar", uid, { campos });   // só os NOMES dos campos: dados pessoais não vão para o log
    res.json({ ok: true, campos });
  }));

  app.put("/admin/lojas/:uid", ...ADM, envelope(async (req, res) => {
    const uid = V.idDoc(req.params.uid, "uid"), b = V.somente(req.body, ["nome", "razaoSocial", "documento", "endereco", "email", "telefone", "ramo"]);
    const ref = db.collection("contratantes").doc(uid);
    if (!(await ref.get()).exists) throw new Falha(404, "Loja não encontrada.", "nao-encontrado");
    const novo = {};
    if (b.nome !== undefined) novo.nome = V.texto(vazioParaNada(b.nome), "nome", { max: 100, obrigatorio: false });
    if (b.razaoSocial !== undefined) novo.razaoSocial = V.texto(b.razaoSocial, "razão social", { min: 3, max: 160 });
    if (b.documento !== undefined) novo.documento = b.documento === "" || b.documento === null ? "" : V.documento(b.documento);
    if (b.endereco !== undefined) novo.endereco = V.texto(vazioParaNada(b.endereco), "endereço", { max: 200, obrigatorio: false });
    if (b.email !== undefined) {
      const e = V.texto(vazioParaNada(b.email), "e-mail", { max: 120, obrigatorio: false });
      if (e && !/^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(e)) throw new Falha(400, "Campo inválido: e-mail", "dados-invalidos", { campo: "email" });
      novo.email = e;
    }
    if (b.telefone !== undefined) novo.telefone = b.telefone === "" || b.telefone === null ? "" : V.telefone(b.telefone);
    if (b.ramo !== undefined) novo.ramo = V.texto(vazioParaNada(b.ramo), "ramo", { max: 60, obrigatorio: false });
    const campos = Object.keys(novo);
    if (!campos.length) throw new Falha(400, "Nenhum campo para alterar.", "dados-invalidos");
    await ref.set({ ...novo, atualizadoEm: FieldValue.serverTimestamp(), editadoPor: req.usuario.uid }, { merge: true });
    await auth.auditar(req, "admin.loja.editar", uid, { campos });
    res.json({ ok: true, campos });
  }));

  // ---------- Exclusão permanente de perfil ----------
  // Remove os dados pessoais e as credenciais (Firebase Auth). MANTÉM o que a lei/contabilidade exige e a conciliação precisa:
  // pedidos, notas, pagamentos, lançamentos, saques, estornos e auditoria (guardam só o uid, sem dados pessoais).
  const brlTxt = (c) => ((Number(c) || 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  async function usuarioAuth(uid) { try { return await admin.auth().getUser(uid); } catch (e) { if (e.code === "auth/user-not-found") return null; throw e; } }

  async function excluirPerfil(req, res, tipo) {
    auth.exigirRecente(req.usuario);                                              // ação destrutiva: login recente (o painel reautentica sozinho)
    const uid = V.idDoc(req.params.uid, "uid"), motivo = V.texto(req.body?.motivo, "motivo", { min: 5, max: 200 });
    if (req.body?.confirmar !== "EXCLUIR") throw new Falha(400, "Confirmação ausente: digite EXCLUIR.", "confirmacao-obrigatoria");
    if (uid === req.usuario.uid) throw new Falha(409, "Você não pode excluir a própria conta.", "exclusao-proibida");
    const colecao = tipo === "loja" ? "contratantes" : "profissionais", outra = tipo === "loja" ? "profissionais" : "contratantes";
    const [perfilSnap, outraSnap, conta] = await Promise.all([db.collection(colecao).doc(uid).get(), db.collection(outra).doc(uid).get(), usuarioAuth(uid)]);
    if (!perfilSnap.exists && !conta) throw new Falha(404, "Cadastro não encontrado.", "nao-encontrado");
    if (!perfilSnap.exists && outraSnap.exists) throw new Falha(404, `Esta conta é de ${tipo === "loja" ? "promotor" : "loja"}, não de ${tipo}.`, "nao-encontrado");
    const claims = conta?.customClaims || {};
    if (claims.role === "admin" || claims.admin === true || (claims.perfis || []).includes("admin")) throw new Falha(409, "Esta conta tem permissão de administrador. Remova o acesso de admin (scripts/definir-admin.js) antes de excluir.", "exclusao-proibida");

    // Trava de dinheiro e de trabalho em andamento
    const motivos = []; let canceladas = [];
    if (tipo === "promotor") {
      const [ped, saq, cart] = await Promise.all([db.collection("solicitacoes").where("promotorUid", "==", uid).get(), db.collection("saques").where("uid", "==", uid).where("status", "==", "solicitado").get(), db.collection("carteiras").doc(uid).get()]);
      const aceitos = ped.docs.filter((d) => d.data().status === "aceita").length;
      if (aceitos) motivos.push(`${aceitos} turno(s) aceito(s) ainda sem pagamento`);
      if (saq.docs.length) motivos.push(`${saq.docs.length} saque(s) aguardando pagamento`);
      const w = cart.data() || {}, saldo = (w.pendenteCentavos || 0) + (w.disponivelCentavos || 0);
      if (saldo !== 0) motivos.push(`saldo na carteira de ${brlTxt(saldo)} (pague/rejeite os saques, aguarde a carência ou estorne antes)`);
    } else {
      const ped = await db.collection("solicitacoes").where("uid", "==", uid).where("status", "in", ["aberta", "aceita"]).get();
      canceladas = ped.docs.map((d) => d.ref);                                    // pedidos não pagos da loja são cancelados junto (não há quem os cancele depois)
    }
    if (motivos.length) throw new Falha(409, `Não é possível excluir agora: ${motivos.join("; ")}.`, "exclusao-bloqueada", { motivos });

    try { await admin.auth().revokeRefreshTokens(uid); } catch (e) { if (e.code !== "auth/user-not-found") throw e; }
    const lote = db.batch();
    for (const r of canceladas) lote.update(r, { status: "cancelada", canceladoEm: FieldValue.serverTimestamp(), canceladoPor: "admin" });
    const apagar = tipo === "loja"
      ? [["contratantes", uid], ["cartoes", uid], ["cartoes_privado", uid], ["usuarios", uid]]
      : [["profissionais", uid], ["profissionais_privado", uid], ["usuarios", uid]];
    if (tipo === "promotor") for (const m of await db.collection("treinamento_progresso").where("uid", "==", uid).get().then((q) => q.docs)) lote.delete(m.ref);
    for (const [c, id] of apagar) lote.delete(db.collection(c).doc(id));
    await lote.commit();
    await exclusao.concluir(uid);                                     // mesma regra da exclusão pelo titular: anonimiza pedidos/pagamentos/notas e apaga o resto (Pix, GPS, push, suporte…)
    if (conta) { try { await admin.auth().deleteUser(uid); } catch (e) { if (e.code !== "auth/user-not-found") throw new Falha(500, "Dados removidos, mas a credencial do Auth não pôde ser apagada. Repita a exclusão para concluir.", "auth-pendente"); } }
    await auth.auditar(req, `admin.${tipo}.excluir`, uid, { motivo, pedidosCancelados: canceladas.length, authRemovido: !!conta });
    res.json({ ok: true, pedidosCancelados: canceladas.length });
  }
  app.post("/admin/promotores/:uid/excluir", limitar({ janelaMs: 3600_000, max: 30, nome: "excluir", porUsuario: true }), auth.exigir("admin"), envelope((req, res) => excluirPerfil(req, res, "promotor")));
  app.post("/admin/lojas/:uid/excluir", limitar({ janelaMs: 3600_000, max: 30, nome: "excluir", porUsuario: true }), auth.exigir("admin"), envelope((req, res) => excluirPerfil(req, res, "loja")));

  app.post("/admin/usuarios/:uid/revogar-sessoes", ...ADM, envelope(async (req, res) => {
    const uid = V.idDoc(req.params.uid, "uid"); await admin.auth().revokeRefreshTokens(uid);
    await auth.auditar(req, "admin.sessoes.revogar", uid); res.json({ ok: true });
  }));

  // ---------- Catálogo de treinamento PRATICAMENTE ----------
  app.get("/admin/treinamento/modulos", ...ADM, envelope(async (req, res) => res.json(await treinamento.listarTodos())));
  app.post("/admin/treinamento/modulos", ...ADM, envelope(async (req, res) => { const r = await treinamento.salvarModulo(null, req.body || {}); await auth.auditar(req, "admin.treinamento.criar", r.id); res.json(r); }));
  app.put("/admin/treinamento/modulos/:id", ...ADM, envelope(async (req, res) => { const r = await treinamento.salvarModulo(V.idDoc(req.params.id), req.body || {}); await auth.auditar(req, "admin.treinamento.editar", r.id); res.json(r); }));

  // ---------- Pagamentos / estornos ----------
  // ---------- Conteúdo da habilitação por categoria (vídeo + 3 a 4 perguntas com gabarito) ----------
  app.get("/admin/habilitacoes/categorias", ...ADM, envelope(async (req, res) => res.json(await categorias.listarAdmin())));
  app.put("/admin/habilitacoes/categorias/:id", ...ADM, envelope(async (req, res) => { const r = await categorias.salvarCategoria(req.params.id, req.body || {}); await auth.auditar(req, "admin.habilitacao.salvar", r.id); res.json(r); }));

  app.get("/admin/pagamentos", ...ADM, envelope(async (req, res) => {
    const s = await db.collection("pagamentos_internos").where("status", "in", ["aprovado", "estornado"]).limit(300).get();
    res.json(s.docs.map((d) => ({ id: d.id, ...resumoPag(d.data()) })).sort((a, b) => String(b.pagoEm).localeCompare(String(a.pagoEm))));
  }));
  const resumoPag = (p) => ({ status: p.status, totalCentavos: p.split?.total, repasseCentavos: p.split?.promotor, comissaoCentavos: p.split?.app, mpPaymentId: p.mpPaymentId || "", metodo: p.metodo || "", simulado: !!p.simulado, pagoEm: iso(p.pagoEm), estornoParcialCentavos: p.estornoParcialCentavos || 0, promotorUid: p.promotorUid || "" });

  app.post("/admin/pedidos/:id/estornar", limitar({ janelaMs: 3600_000, max: 20, nome: "estorno", porUsuario: true }), auth.exigir("admin"), envelope(async (req, res) => {
    auth.exigirRecente(req.usuario);
    const id = V.idDoc(req.params.id, "id"), motivo = V.texto(req.body?.motivo, "motivo", { min: 5, max: 200 });
    const r = await x.estornarPagamento({ pedidoId: id, motivo, ator: req.usuario.uid, origem: "admin" });
    await auth.auditar(req, "admin.pagamento.estornar", id, { motivo, resultado: r });
    res.json({ ok: true, ...r });
  }));

  // ---------- Saques ----------
  app.get("/admin/saques", ...ADM, envelope(async (req, res) => {
    const status = V.opcao(req.query.status || "solicitado", ["solicitado", "pago", "rejeitado"], "status");
    const s = await db.collection("saques").where("status", "==", status).limit(200).get();
    const lista = s.docs.map((d) => ({ id: d.id, ...d.data() })).map((q) => {
      const pix = q.status === "solicitado" ? tentar(() => Cripto.decifrar(q.pixEnc, cx("pix", q.uid))) : null;   // chave Pix/conta só aparece para quem vai pagar
      return { id: q.id, uid: q.uid, valorCentavos: q.valorCentavos, status: q.status, em: iso(q.criadoEm), pagoEm: iso(q.pagoEm), comprovante: q.comprovante || "", pix: pix ? { tipo: pix.tipo, chave: pix.chave } : null,
        destino: pix ? (pix.forma === "conta" ? { forma: "conta", banco: `${pix.bancoNome || ""} (${pix.banco})`, agencia: pix.agencia, conta: `${pix.conta}-${pix.digito}`, tipoConta: pix.tipoConta, titularCpf: pix.titularCpf } : { forma: "pix", tipo: pix.tipo, chave: pix.chave }) : null,
        origem: q.origem || "saque", pedidoId: q.pedidoId || null, envioAutomatico: q.envioAutomatico ? { status: q.envioAutomatico.status, motivo: q.envioAutomatico.motivo || "" } : null };
    });
    if (status === "solicitado") await auth.auditar(req, "admin.saques.listar_com_pix", "", { qtd: lista.length });
    res.json(lista);
  }));
  app.post("/admin/saques/:id/pagar", limitar({ janelaMs: 60_000, max: 30, nome: "saque-admin", porUsuario: true }), auth.exigir("admin"), envelope(async (req, res) => {
    auth.exigirRecente(req.usuario);
    const id = V.idDoc(req.params.id, "id"), comprovante = V.texto(req.body?.comprovante, "comprovante", { min: 3, max: 120 });
    const r = await carteira.resolverSaque({ saqueId: id, aprovar: true, adminUid: req.usuario.uid, comprovante });
    await auth.auditar(req, "admin.saque.pagar", id, { comprovante }); res.json({ ok: true, ...r });
  }));
  app.post("/admin/saques/:id/rejeitar", limitar({ janelaMs: 60_000, max: 30, nome: "saque-admin", porUsuario: true }), auth.exigir("admin"), envelope(async (req, res) => {
    auth.exigirRecente(req.usuario);
    const id = V.idDoc(req.params.id, "id"), motivo = V.texto(req.body?.motivo, "motivo", { min: 3, max: 200 });
    const r = await carteira.resolverSaque({ saqueId: id, aprovar: false, adminUid: req.usuario.uid, motivo });
    await auth.auditar(req, "admin.saque.rejeitar", id, { motivo }); res.json({ ok: true, ...r });
  }));

  // ---------- Conciliação / liberação / auditoria ----------
  const mpConferir = async (id) => { const p = await mp(`/v1/payments/${encodeURIComponent(id)}`); return { status: p.status, valorCentavos: Math.round(Number(p.transaction_amount) * 100) }; };
  app.get("/admin/conciliacao", limitar({ janelaMs: 60_000, max: 6, nome: "conciliar", porUsuario: true }), auth.exigir("admin"), envelope(async (req, res) => {
    const r = await carteira.conciliar({ mpConferir: req.query.mp === "1" ? mpConferir : null });
    await auth.auditar(req, "admin.conciliacao", "", { ok: r.ok, divergencias: r.divergencias.length }); res.json(r);
  }));
  app.post("/admin/liberar-saldos", ...ADM, envelope(async (req, res) => { const r = await carteira.liberarVencidos({ limite: 500 }); await auth.auditar(req, "admin.liberar_saldos", "", r); res.json(r); }));
  // Agendador externo (Render Cron): POST com o cabeçalho x-cron-secret
  app.post("/interno/liberar", limitar({ janelaMs: 60_000, max: 10, nome: "cron" }), envelope(async (req, res) => {
    if (!CRON_SECRET || !Cripto.igualSeguro(req.get("x-cron-secret") || "", CRON_SECRET)) throw new Falha(401, "não autorizado", "nao-autenticado");
    const liberados = await carteira.liberarVencidos({ limite: 500 });
    const autoAprovados = await x.autoAprovar?.().catch((e) => ({ erro: e.message })), repasses = await x.repasse?.atualizarPendentes().catch((e) => ({ erro: e.message }));   // custódia: aprovação automática após o prazo + fechamento dos repasses enviados
    res.json({ ...liberados, autoAprovados, repasses });
  }));
  app.get("/admin/auditoria", ...ADM, envelope(async (req, res) => {
    const s = await db.collection("auditoria").orderBy("em", "desc").limit(Math.min(Number(req.query.limite) || 100, 300)).get();
    res.json(s.docs.map((d) => ({ id: d.id, ...d.data(), em: iso(d.data().em) })));
  }));

  // ---------- Aviso global (exibido aos usuários via GET /aviso) ----------
  const AVISO = () => db.collection("configuracoes").doc("aviso");
  app.get("/admin/aviso", ...ADM, envelope(async (req, res) => { const d = (await AVISO().get()).data() || {}; res.json({ ativo: !!d.ativo, nivel: d.nivel || "info", texto: d.texto || "" }); }));
  app.put("/admin/aviso", ...ADM, envelope(async (req, res) => {
    const texto = V.texto(req.body?.texto || "", "texto", { max: 280, obrigatorio: false }), nivel = V.opcao(req.body?.nivel || "info", ["info", "alerta"], "nivel"), ativo = !!req.body?.ativo && !!texto;
    await AVISO().set({ ativo, nivel, texto, porUid: req.usuario.uid, em: FieldValue.serverTimestamp() });
    await auth.auditar(req, "admin.aviso.salvar", "", { ativo, nivel }); res.json({ ok: true, ativo });
  }));
  app.get("/aviso", limitar({ janelaMs: 60_000, max: 60, nome: "aviso" }), envelope(async (req, res) => { const d = (await AVISO().get()).data() || {}; res.json(d.ativo ? { ativo: true, nivel: d.nivel || "info", texto: d.texto } : { ativo: false }); }));

  // Registra na auditoria as exportações feitas na própria tela (as de CSV do servidor já se auditam sozinhas).
  app.post("/admin/auditar-exportacao", ...ADM, envelope(async (req, res) => {
    const tipo = V.opcao(req.body?.tipo, ["merchandisers", "lojas", "missoes", "pagamentos", "auditoria"], "tipo");
    await auth.auditar(req, "admin.exportar", tipo, { linhas: Math.min(Number(req.body?.linhas) || 0, 1_000_000), origem: "tela" }); res.json({ ok: true });
  }));
  // Resumo financeiro leve (sem dados de Pix): saques parados aparecem no painel sem consultar chaves.
  app.get("/admin/financeiro/resumo", ...ADM, envelope(async (req, res) => {
    const s = await db.collection("saques").where("status", "==", "solicitado").limit(500).get();
    let valorCentavos = 0, antigo = null;
    for (const d of s.docs) { const q = d.data(), t = q.criadoEm?.toDate ? q.criadoEm.toDate() : null; valorCentavos += q.valorCentavos || 0; if (t && (!antigo || t < antigo)) antigo = t; }
    res.json({ saquesAbertos: { qtd: s.size, valorCentavos, maisAntigoEm: antigo ? antigo.toISOString() : null } });
  }));

  // ---------- Exportações CSV ----------
  app.get("/admin/exportar/:tipo", limitar({ janelaMs: 60_000, max: 6, nome: "csv", porUsuario: true }), auth.exigir("admin"), envelope(async (req, res) => {
    const tipo = V.opcao(String(req.params.tipo).replace(/\.csv$/, ""), ["lancamentos", "pagamentos", "saques", "estornos", "conciliacao"], "tipo");
    const linhas = []; let cab;
    if (tipo === "lancamentos") {
      cab = ["Data", "Carteira", "Tipo", "Descrição", "Pedido", "Saque", "Carência (R$)", "Disponível (R$)", "Situação"];
      for await (const docs of carteira.paginas("lancamentos")) for (const d of docs) { const l = d.data(); linhas.push([dataBR(l.criadoEm), l.carteiraUid, l.tipo, l.descricao, l.pedidoId || "", l.saqueId || "", dinheiro(l.dPendente), dinheiro(l.dDisponivel), l.situacao || ""]); }
    } else if (tipo === "pagamentos") {
      cab = ["Pedido", "Status", "Total (R$)", "Repasse (R$)", "Comissão (R$)", "Taxa MP (R$)", "ID Mercado Pago", "Método", "Pago em", "Simulado"];
      for await (const docs of carteira.paginas("pagamentos_internos")) for (const d of docs) { const p = d.data(); if (!["aprovado", "estornado"].includes(p.status)) continue; linhas.push([d.id, p.status, dinheiro(p.split.total), dinheiro(p.split.promotor), dinheiro(p.split.app), dinheiro(p.taxaMpCentavos || 0), p.mpPaymentId || "", p.metodo || "", dataBR(p.pagoEm), p.simulado ? "sim" : "não"]); }
    } else if (tipo === "saques") {
      cab = ["Saque", "Profissional", "Valor (R$)", "Status", "Solicitado em", "Pago em", "Comprovante"];
      for await (const docs of carteira.paginas("saques")) for (const d of docs) { const q = d.data(); linhas.push([d.id, q.uid, dinheiro(q.valorCentavos), q.status, dataBR(q.criadoEm), dataBR(q.pagoEm), q.comprovante || ""]); }
    } else if (tipo === "estornos") {
      cab = ["Pedido", "Valor (R$)", "Motivo", "Origem", "Profissional", "ID reembolso MP", "Data"];
      for await (const docs of carteira.paginas("estornos")) for (const d of docs) { const e = d.data(); linhas.push([e.pedidoId, dinheiro(e.valorCentavos), e.motivo, e.origem, e.promotorUid, e.mpRefundId || "", dataBR(e.criadoEm)]); }
    } else {
      const r = await carteira.conciliar();
      cab = ["Tipo", "Referência", "Esperado", "Encontrado", "Descrição", "Informativo"];
      for (const d of r.divergencias) linhas.push([d.tipo, d.ref, JSON.stringify(d.esperado), JSON.stringify(d.encontrado), d.descricao, d.informativo ? "sim" : "não"]);
      linhas.push(["TOTAIS", "", "", "", `recebido líquido ${r.totais.recebidoLiquidoCentavos} | saldos ${r.totais.saldosCentavos} | saques ${r.totais.saquesSolicitadosCentavos + r.totais.saquesPagosCentavos} | diferença ${r.totais.diferencaCentavos} (centavos)`, ""]);
    }
    await auth.auditar(req, "admin.exportar", tipo, { linhas: linhas.length });
    x.enviarCSV(res, `abastece-ja-${tipo}-${V.hojeSP()}.csv`, paraCSV(cab, linhas));
  }));

  // ---------- Chamados dos departamentos ADM/Financeiro e Suporte (roteados pelo roteador automático) ----------
  // O TI tem painel próprio (/painel-ti). Aqui o administrador vê e atende só as filas de ADM e Suporte; um chamado do TI devolve 404.
  // Mesmas regras de estado do módulo de TI (chamados.js); as métricas/ranking do painel de TI não contam estes chamados.
  const KC = ti.K, chamados = ti.chamados;
  const atorChamado = (req) => ({ uid: req.usuario.uid, nome: String(req.usuario.name || req.usuario.email || "Administrador").slice(0, 100), tipo: "admin", nivel: "gestor" });
  const doMeuSetor = async (req) => { let t = await chamados.detalhe(V.idDoc(req.params.id, "id")); if (!KC.DEPARTAMENTOS_ADMIN.includes(t.departamento)) throw new Falha(404, "Chamado não encontrado.", "nao-encontrado");
    if (t.logsTecnicos) { const { stack, arquivo, ...resumo } = t.logsTecnicos; t = { ...t, logsTecnicos: resumo }; }   // stack trace e arquivo são do TI; ADM/Suporte veem só o resumo do erro
    return t; };
  const depsDaConsulta = (q) => { const d = String(q.departamento || ""); return d === "adm" || d === "suporte" ? [d] : KC.DEPARTAMENTOS_ADMIN; };
  app.get("/admin/chamados/resumo", ...ADM, envelope(async (req, res) => { const c = await chamados.contagens(); res.json({ adm: c.departamentos.adm, suporte: c.departamentos.suporte }); }));
  app.get("/admin/chamados", ...ADM, envelope(async (req, res) => {
    const q = req.query;
    res.json(await chamados.listar({ visao: q.visao || "abertos", departamentos: depsDaConsulta(q), prioridade: q.prioridade || undefined, q: q.q ? V.texto(String(q.q), "busca", { max: 60 }) : undefined,
      limite: q.limite, cursor: q.cursor ? V.texto(String(q.cursor), "cursor", { max: 16, re: /^\d{1,16}$/ }) : undefined }));
  }));
  app.get("/admin/chamados/:id", ...ADM, envelope(async (req, res) => res.json(await doMeuSetor(req))));
  /** Executa a ação, audita e devolve o chamado. `acao` sem o prefixo "admin.chamado.". */
  const agir = (acao, fn) => [...ADM, envelope(async (req, res) => {
    const antes = await doMeuSetor(req), t = await fn(req, antes);
    await auth.auditar(req, `admin.chamado.${acao}`, antes.id, { protocolo: antes.protocolo, departamento: antes.departamento, de: antes.status, para: t.status, para_departamento: t.departamento });
    res.json(chamados.visaoTI(t));
  })];
  app.post("/admin/chamados/:id/assumir", ...agir("assumir", (req, antes) => chamados.assumir(antes.id, atorChamado(req))));
  app.post("/admin/chamados/:id/status", ...agir("status", (req, antes) => chamados.mudarStatus(antes.id, atorChamado(req), req.body?.status, req.body?.nota)));
  /** `interno: false` é uma resposta que a loja/promotor enxerga na linha do tempo do próprio chamado. */
  app.post("/admin/chamados/:id/comentarios", ...agir("comentar", (req, antes) => chamados.comentar(antes.id, atorChamado(req), req.body?.texto, req.body?.interno !== false)));
  app.post("/admin/chamados/:id/transferir", ...agir("transferir", (req, antes) => chamados.transferir(antes.id, atorChamado(req), req.body?.departamento, req.body?.motivo)));
};
