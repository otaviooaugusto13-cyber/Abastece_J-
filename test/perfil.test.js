// Testes do perfil inteligente, geolocalização e cursos (puros, sem rede): node test/perfil.test.js
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import * as G from "../geo.js";
import * as P from "../perfil-inteligente.js";
import * as K from "../cursos.js";
import { SETORES } from "../core.js";
const C = createRequire(import.meta.url)("../server/lib/config.js");
let n = 0; const t = (nome, fn) => { fn(); n++; console.log("  ✓ " + nome); };

t("paridade navegador×servidor: áreas, instintos, categorias de curso e limites", () => {
    assert.deepEqual(P.AREAS_VALIDAS, C.AREAS_EXPERIENCIA);
    assert.deepEqual(Object.keys(P.INSTINTOS), C.ENEAGRAMA_INSTINTOS);
    assert.equal(P.MAX_EXPERIENCIAS, C.PERFIL_MAX_EXPERIENCIAS); assert.equal(P.MAX_PALAVRAS, C.PERFIL_MAX_PALAVRAS);
    assert.deepEqual(K.CATEGORIAS.map((c) => c.id), C.CURSO_CATEGORIAS);
    assert.deepEqual(P.AREAS.slice(0, 6).map((a) => a.v), ["Mercearia", "Hortifruti / FLV", "Frios & Laticínios", "Bebidas", "Auditoria / Inventário", "Montagem de ilhas"], "as 6 primeiras áreas são os setores de reposição (ordem das matrizes)");
    for (const s of SETORES) assert.ok(P.AREAS.slice(0, 6).some((a) => a.v === s.v) || P.AREAS.slice(0, 6).some((a) => a.v === P.SETOR_PROXY[s.v]), "setor sem coluna nas matrizes e sem proxy: " + s.v);
    for (const a of P.AREAS) assert.equal(a.rel.length, 6);
    for (const [k, e] of Object.entries(P.ENEAGRAMA)) assert.equal(e.afin.length, 6, "tipo " + k);
});
t("distância: Itapira→Mogi Guaçu ≈ 14 km (dentro do raio) e Itapira→Campinas ≈ 58 km (fora)", () => {
    const it = G.acharCidade("itapira - sp"), mg = G.acharCidade("Mogi Guaçu"), ca = G.acharCidade("Campinas");
    assert.ok(Math.abs(G.distanciaKm(it, mg) - 14.4) < 1), assert.ok(G.distanciaKm(it, ca) > G.RAIO_KM);
    assert.equal(G.RAIO_KM, 20); assert.equal(G.distanciaKm(null, it), Infinity);
});
t("filtro de raio de 20 km usa coordenadas da vaga e cai para a cidade; ordena do mais perto", () => {
    const it = G.acharCidade("Itapira"), eu = { lat: it.lat, lng: it.lng };
    const v = [{ id: "a", cidade: "Campinas" }, { id: "b", cidade: "Mogi Guaçu" }, { id: "c", lat: it.lat + .01, lng: it.lng }, { id: "d" }];
    const r = G.filtrarPorRaio(v, eu);
    assert.deepEqual(r.map((x) => x.id), ["c", "b"]); assert.ok(r[0].distKm < 2);
});
t("contadores por localidade somam por cidade normalizada e ignoram vagas sem localização", () => {
    const v = [...Array(3)].map(() => ({ cidade: "itapira/sp" })).concat([{ cidade: "Itapira" }, { cidade: "Campinas - SP" }, { cidade: "campinas" }, { cidade: "São Paulo" }, {}]);
    assert.deepEqual(G.contarPorCidade(v), [{ cidade: "Itapira - SP", vagas: 4 }, { cidade: "Campinas - SP", vagas: 2 }, { cidade: "São Paulo - SP", vagas: 1 }]);
});
t("cidade mais próxima e formatação de distância", () => {
    assert.equal(G.cidadeMaisProxima({ lat: -22.44, lng: -46.83 }).n, "Itapira"); assert.equal(G.cidadeMaisProxima({ lat: 0, lng: 0 }), null);
    assert.equal(G.fmtKm(0.43), "450 m"); assert.equal(G.fmtKm(3.24), "3,2 km");
});
t("código do Eneagrama: ida e volta, asa vizinha e entradas inválidas", () => {
    assert.equal(P.codigoEneagrama({ tipo: 3, asa: 2, instinto: "SO" }), "PM-3w2-SO");
    assert.deepEqual(P.lerCodigoEneagrama("PM-3w2-SO"), { tipo: 3, asa: 2, instinto: "SO" });
    assert.deepEqual(P.lerCodigoEneagrama("9-1-SP"), { tipo: 9, asa: 1, instinto: "SP" });
    assert.equal(P.lerCodigoEneagrama("PM-3w7-SO").asa, 0, "asa não vizinha é descartada");
    assert.equal(P.lerCodigoEneagrama("lixo"), null); assert.equal(P.lerCodigoEneagrama("PM-0"), null);
    assert.ok(P.eneagramaValido({ tipo: 1, asa: 9 })); assert.ok(!P.eneagramaValido({ tipo: 1, asa: 5 })); assert.ok(!P.eneagramaValido({ tipo: 10 }));
});
t("bio: ≤300 caracteres, em português, combina experiência + traços; sem dados não inventa", () => {
    const d = { experiencias: [{ area: "Mercearia", anos: 3 }, { area: "Prevenção de perdas", anos: 2 }, { area: "Bebidas", anos: 1 }], eneagrama: { tipo: 1, asa: 2, instinto: "SP" } };
    const b = P.gerarBio(d); assert.ok(b.length <= 300 && b.length > 80, b); assert.match(b, /3 anos em mercearia/); assert.match(b, /Organizado/);
    for (let tp = 1; tp <= 9; tp++) for (const inst of ["", "SP", "SO", "SX"]) { const x = P.gerarBio({ experiencias: P.AREAS.map((a) => ({ area: a.v, anos: 12 })), eneagrama: { tipo: tp, instinto: inst } }); assert.ok(x.length <= 300, `tipo ${tp}: ${x.length}`); }
    assert.doesNotMatch(P.gerarBio({}), /\d+ anos/); assert.match(P.gerarBio({ eneagrama: { tipo: 5 } }), /Analítico/);
});
t("palavras-chave: únicas, até 12, incluem áreas e traços; entrada suja é filtrada", () => {
    const k = P.gerarPalavrasChave({ experiencias: [{ area: "Mercearia", anos: 4 }, { area: "Mercearia", anos: 9 }, { area: "Inexistente", anos: 1 }, { area: "Bebidas", anos: 2 }], eneagrama: { tipo: 6 } });
    assert.ok(k.length <= 12 && new Set(k.map((x) => x.toLowerCase())).size === k.length); assert.ok(k.includes("mercearia") && k.includes("bebidas") && k.includes("responsabilidade") && k.includes("4+ anos de experiência"));
    assert.deepEqual(P.gerarPalavrasChave({}), []);
});
t("pontuação: perto + experiência vencem; o Eneagrama NÃO entra (ranking por perfil psicológico desligado); fatores desconhecidos não penalizam", () => {
    const ctx = { experiencias: [{ area: "Mercearia", anos: 5 }], eneagrama: { tipo: 1, asa: 9 } };
    const bom = P.pontuarOferta({ foco: "Mercearia" }, { ...ctx, distKm: 1 }), ruim = P.pontuarOferta({ foco: "Montagem de ilhas" }, { ...ctx, distKm: 18 });
    assert.ok(bom.score >= 90 && bom.nivel === "alto" && bom.razoes.length === 2, JSON.stringify(bom)); assert.equal(bom.partes.enea, null); assert.ok(!bom.razoes.some((r) => /perfil|Eneagrama|🧠/i.test(r)));
    for (const e of [{ tipo: 1, asa: 9 }, { tipo: 8 }, null]) assert.deepEqual(P.pontuarOferta({ foco: "Mercearia" }, { experiencias: ctx.experiencias, eneagrama: e, distKm: 1 }), bom, "o Eneagrama mudou a pontuação"); assert.ok(ruim.score < 55, JSON.stringify(ruim));
    const so = P.pontuarOferta({ foco: "Mercearia" }, { distKm: 0 }); assert.equal(so.score, 100); assert.equal(so.conhecidos, 1);
    assert.equal(P.pontuarOferta({ foco: "Bebidas" }, {}).score, null);
    assert.equal(P.pontuarOferta({ foco: "Mercearia" }, { distKm: 25 }).partes.dist, 0, "além do raio zera a proximidade");
});
t("ranquearOfertas (helper) ordena por score, depois distância — e o Eneagrama não muda a ordem", () => {
    const r = P.ranquearOfertas([{ id: "ilha", foco: "Montagem de ilhas", distKm: 2, data: "2026-11-01", entrada: "08:00" }, { id: "merc", foco: "Mercearia", distKm: 2, data: "2026-11-01", entrada: "08:00" }], { experiencias: [{ area: "Mercearia", anos: 3 }], eneagrama: { tipo: 1 } });
    assert.deepEqual(r.map((x) => x.id), ["merc", "ilha"]);
    const inv = P.ranquearOfertas([{ id: "ilha", foco: "Montagem de ilhas", distKm: 2, data: "2026-11-01", entrada: "08:00" }, { id: "merc", foco: "Mercearia", distKm: 2, data: "2026-11-01", entrada: "08:00" }], { experiencias: [{ area: "Mercearia", anos: 3 }], eneagrama: { tipo: 9 } });
    assert.deepEqual(inv.map((x) => [x.id, x.match.score]), r.map((x) => [x.id, x.match.score]));
});
t("tela do prestador: ofertas ordenadas por distância e categoria, sem \"match\" nem Eneagrama no ranking", () => {
    const js = fs.readFileSync(new URL("../script-personal.js", import.meta.url), "utf8"), html = fs.readFileSync(new URL("../promotor.html", import.meta.url), "utf8");
    assert.match(js, /ordem = "perto"/); assert.doesNotMatch(js, /ordem = "match"|ranquearOfertas|pontuarOferta|% de match|Melhor match|Sugeridas para você/);
    assert.doesNotMatch(html, /Melhor match|ordenadas por compatibilidade|sugerir vagas com a sua cara/);
});
t("cursos: agrupa por categoria na ordem, esconde vazias e trata módulos antigos como habilitação", () => {
    const g = K.agruparCursos([{ id: "1", ordem: 2, concluido: true }, { id: "2", ordem: 1, concluido: false, obrigatorio: true, categoria: "habilitacao" }, { id: "3", ordem: 1, categoria: "perdas", obrigatorio: false }, { id: "4", ordem: 1, obrigatorio: false }]);
    assert.deepEqual(g.map((c) => c.id), ["habilitacao", "perdas", "geral"]); assert.deepEqual(g[0].itens.map((m) => m.id), ["2", "1"]); assert.equal(g[0].concluidos, 1);
});
t("segurança: geolocalização liberada só para a própria origem e nada de links externos no promotor", () => {
    const seg = fs.readFileSync(new URL("../server/lib/seguranca.js", import.meta.url), "utf8"); assert.match(seg, /geolocation=\(self\)/);
    const js = fs.readFileSync(new URL("../script-personal.js", import.meta.url), "utf8");
    assert.doesNotMatch(js, /window\.open\((?!"https:\/\/api\.whatsapp)/, "só o compartilhamento por WhatsApp (ação explícita) abre aba");
    assert.doesNotMatch(js, /maps\.google|google\.com\/maps/);
});
t("admin: 'Encerrar sessões' e 'copiar chave Pix' ligados a rotas que existem no servidor", () => {
    const adm = fs.readFileSync(new URL("../admin.js", import.meta.url), "utf8"), srv = fs.readFileSync(new URL("../server/rotas/admin.js", import.meta.url), "utf8");
    assert.match(adm, /admin\/usuarios\/\$\{encodeURIComponent\(uid\)\}\/revogar-sessoes/); assert.match(srv, /\/admin\/usuarios\/:uid\/revogar-sessoes/);
    assert.match(adm, /case "sessoes": return encerrarSessoes\(uid\)/); assert.match(adm, /#f-saq-b code/);
    assert.match(fs.readFileSync(new URL("../admin.css", import.meta.url), "utf8"), /#f-saq-b code/);
    assert.equal((adm.match(/data-acao="sessoes"/g) || []).length, 2, "botão na ficha do promotor E na da loja");
});
t("conta banida: botão 'Contestar com o suporte' nos dois painéis, chat por cima da tela vermelha e rota liberada só para o suporte", () => {
    const ler = (f) => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
    assert.match(ler("gamificacao-ui.js"), /export function telaBanido\(r, aoSair, aoContestar\)[\s\S]*banido-contestar/);
    for (const f of ["script.js", "script-personal.js"]) assert.match(ler(f), /telaBanido\(rep,[\s\S]{0,300}abrirSuporte\(\{ rascunho/, f + " passa o callback de contestação");
    assert.match(ler("suporte.js"), /export function abrirSuporte\(opcoes\)[\s\S]*rascunho/);
    const z = (css, sel) => Number(new RegExp(sel.replace(/[.#]/g, "\\$&") + "[^{]*\\{[^}]*z-index:\\s*(\\d+)").exec(css)?.[1]);
    const css = ler("style-jogo.css"); assert.ok(z(css, "#sheet-suporte") > z(css, ".banido-tela"), "o chat precisa abrir acima da tela de banido");
    const srv = ler("server/rotas/suporte.js");
    assert.match(srv, /\/suporte\/mensagem", auth\.exigirMesmoBanido/); assert.match(srv, /\/suporte\/lido", auth\.exigirMesmoBanido/);
});
console.log(`\n${n}/${n} testes do perfil inteligente passaram`);
