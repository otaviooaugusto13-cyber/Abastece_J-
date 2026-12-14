// Privacidade do titular (LGPD): exclusão de conta dentro do app. A página pública /excluir-conta.html explica o caminho
// para quem não tem o app instalado (e a Google Play exige essa página). Regras e anonimização: ../lib/exclusao-conta.js.
module.exports = (app, x) => {
  const { auth, Falha, envelope, limitar, exclusao, C, Cripto, CRON_SECRET } = x;
  const PAPEIS = ["loja", "promotor"];
  const FRASE = "EXCLUIR";

  // O que acontece e o que impede excluir agora (a tela mostra antes de pedir a confirmação).
  app.get("/conta/exclusao", limitar({ janelaMs: 60_000, max: 20, nome: "conta-exclusao-info", porUsuario: true }), auth.exigir(...PAPEIS), envelope(async (req, res) => {
    const b = await exclusao.bloqueios(req.usuario.uid);
    res.json({ podeExcluir: b.motivos.length === 0, motivos: b.motivos, perfis: b.perfis, retencaoAnos: C.RETENCAO_FINANCEIRA_ANOS, frase: FRASE });
  }));

  // Exclusão definitiva. Exige login recente (5 min) e a frase de confirmação; fica na trilha de auditoria.
  app.post("/conta/excluir", limitar({ janelaMs: 3_600_000, max: 5, nome: "conta-excluir", porUsuario: true }), auth.exigir(...PAPEIS), envelope(async (req, res) => {
    auth.exigirRecente(req.usuario);
    if (String(req.body?.confirmacao || "").trim().toUpperCase() !== FRASE) throw new Falha(400, `Para confirmar, digite ${FRASE}.`, "confirmacao-invalida");
    const uid = req.usuario.uid;
    const r = await exclusao.excluir(uid, { claims: req.usuario });
    await auth.auditar(req, "conta.excluir", uid, { anonimizados: r.anonimizados, apagados: r.apagados, pedidosCancelados: r.pedidosCancelados, retencaoAnos: r.retencaoAnos });
    res.json({ ok: true, retencaoAnos: r.retencaoAnos });
  }));

  // Cron (Render): elimina os registros financeiros anonimizados que passaram do prazo de retenção.
  app.post("/interno/retencao", limitar({ janelaMs: 60_000, max: 6, nome: "cron-retencao" }), envelope(async (req, res) => {
    if (!CRON_SECRET || !Cripto.igualSeguro(req.get("x-cron-secret") || "", CRON_SECRET)) throw new Falha(401, "não autorizado", "nao-autenticado");
    res.json({ ok: true, eliminados: await exclusao.varrerRetencao() });
  }));
};
