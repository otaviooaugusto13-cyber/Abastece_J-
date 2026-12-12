// Admin ROOT: topo da hierarquia. Autoridade = custom claim `is_root: true` (assinada no token; só o servidor a escreve) + papel admin.
// Toda alteração passa por comAuditoria(): grava a INTENÇÃO na trilha antes de mexer (se a trilha falhar, nada muda),
// aplica, e grava o RESULTADO (aplicado/falhou). Trilha = root_auditoria, encadeada por hash (ver lib/ti/auditoria.js):
//   alterar/apagar um registro no banco quebra a cadeia e GET /root/auditoria/verificar acusa.
const crypto = require("crypto");
const { Falha } = require("./erros");
const { criarAuditoria } = require("./ti/auditoria");
const Seg = require("./seguranca");

function criarRoot({ db, admin, FieldValue, Timestamp, auth }) {
  const auditoria = criarAuditoria({ db, FieldValue, Timestamp, colecao: "root_auditoria", cadeia: "root_auditoria_cadeia" });

  /** Quem age: identidade do token + IP (req.ip respeita `trust proxy`, ou seja, o IP real atrás do Render) + user-agent + rota. */
  const atorDe = (req) => ({ uid: req.usuario?.uid || "", nome: String(req.usuario?.name || ""), email: req.usuario?.email || "", nivel: "root",
    ip: req.ip || "", ua: String(req.get?.("user-agent") || ""), rota: `${req.method} ${req.path}`, reqId: req.reqId || "" });

  const marcarReq = (req, res, next) => { req.reqId = crypto.randomBytes(6).toString("hex"); res.setHeader?.("X-Request-Id", req.reqId); next(); };
  const soRoot = async (req, res, next) => {
    if (Seg.ehRoot(req.usuario)) { req.usuario.is_root = true; return next(); }   // claim gravada OU e-mail Root verificado (sem exigir um segundo login)
    await auditoria.registrar(atorDe(req), { acao: "root.acesso.negado", resultado: "negado", resumo: "Administrador sem a flag is_root tentou usar o painel Root." });
    next(new Falha(403, "Apenas o administrador Root pode alterar estes parâmetros.", "sem-root"));
  };
  /** Cadeia de middlewares: login válido (não revogado) → papel admin → is_root. Use com spread: ...root.exigirRoot */
  const exigirRoot = [marcarReq, auth.exigir("admin"), soRoot];

  /**
   * Executa `aplicar()` cercado por auditoria. `antes`/`depois` = proposta (o que está e o que o Root pediu).
   * `aplicar` devolve { resultado, depois? } — o `depois` real (já lido do banco) vai para o registro final.
   */
  async function comAuditoria(req, { acao, alvoId = "", resumo = "", antes = null, depois = null }, aplicar) {
    const ator = atorDe(req);
    const pre = await auditoria.registrar(ator, { acao, alvoTipo: "config", alvoId, resumo, antes, depois, resultado: "solicitado" });
    if (!pre) throw new Falha(503, "A trilha de auditoria está indisponível; por segurança nada foi alterado.", "auditoria-indisponivel");
    try {
      const r = await aplicar();
      await auditoria.registrar(ator, { acao, alvoTipo: "config", alvoId, resumo, antes: r?.antes ?? antes, depois: r?.depois ?? depois, resultado: "aplicado", meta: { solicitadoSeq: pre.seq } });
      return r;
    } catch (e) {
      await auditoria.registrar(ator, { acao, alvoTipo: "config", alvoId, resumo: `${resumo} — recusado: ${e.codigo || e.message}`.slice(0, 300), antes, depois, resultado: "falhou", meta: { solicitadoSeq: pre.seq } });
      throw e;
    }
  }

  /**
   * Grava as claims Root no start do servidor, para as Regras do Firestore e o painel enxergarem a conta mesmo antes de ela entrar de novo.
   * Contas promovidas: as de Seg.emailsRoot() (e-mail fixo da plataforma + ROOT_EMAILS) e as de ROOT_BOOTSTRAP_EMAIL (legado).
   * Para as contas da lista Root o papel admin é concedido junto (o Root é o topo da hierarquia: não precisa de ADMIN_BOOTSTRAP_EMAIL antes).
   * Idempotente; nunca lança. Contas inexistentes são ignoradas (o servidor também as reconhece pelo e-mail, no login — ver lib/seguranca.js).
   * Conta de TI ou de marca nunca é convertida.
   */
  const naoExiste = (e) => e?.code === "auth/user-not-found" || /not.?found/i.test(String(e?.message || ""));
  async function bootstrap(env = process.env) {
    const fixos = Seg.emailsRoot(env);
    const legado = String(env.ROOT_BOOTSTRAP_EMAIL || "").split(/[,;\s]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);
    const emails = [...new Set([...legado, ...fixos])], saida = [];
    for (const email of emails) {
      try {
        const u = await admin.auth().getUserByEmail(email), c = u.customClaims || {};
        if (u.emailVerified === false) { saida.push({ email, feito: false, motivo: "email-nao-verificado" }); console.warn(`⚠️  Root: ${email} tem e-mail não verificado; não foi promovido.`); continue; }
        if (!fixos.includes(email) && c.admin !== true && c.role !== "admin") { saida.push({ email, feito: false, motivo: "nao-e-admin" }); console.warn(`⚠️  Root: ${email} não é admin (ROOT_BOOTSTRAP_EMAIL só eleva admins).`); continue; }
        if (c.role === "ti" || c.role === "marca") { saida.push({ email, feito: false, motivo: `conta-${c.role}` }); console.warn(`⚠️  Root: ${email} é conta de ${c.role}; use outra conta Google.`); continue; }
        if (c.is_root === true && c.admin === true && Array.isArray(c.perfis) && c.perfis.includes("admin")) { saida.push({ email, feito: false, motivo: "ja-e-root" }); continue; }
        const perfis = [...new Set([...(Array.isArray(c.perfis) ? c.perfis : []), "admin"])];
        await admin.auth().setCustomUserClaims(u.uid, { ...c, admin: true, is_root: true, perfis, role: c.role || "admin" });
        await auditoria.registrar({ uid: "sistema", nome: "Bootstrap (e-mail Root)", email: "", nivel: "root", ip: "", ua: "", rota: "start", reqId: "" }, { acao: "root.conceder", alvoTipo: "usuario", alvoId: u.uid, resumo: `Flag is_root + admin concedidas a ${email}` });
        saida.push({ email, feito: true, uid: u.uid });
        console.log(`✅ Root: ${email} agora é Root (admin + is_root).`);
      } catch (e) { saida.push({ email, feito: false, motivo: naoExiste(e) ? "conta-inexistente" : "erro" }); if (!naoExiste(e)) console.error(`⚠️  Root: falha ao promover ${email}: ${e.code || e.message}`); }
    }
    return saida;
  }

  return { exigirRoot, comAuditoria, auditoria, bootstrap, atorDe };
}
module.exports = { criarRoot };
