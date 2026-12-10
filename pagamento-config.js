// Configuração pública de pagamento vinda do SERVIDOR (GET /config/pagamentos): chave pública do Mercado Pago e se o cartão pré-cadastrado é exigido.
// Uma só fonte (variáveis do Render): o navegador não diverge do servidor. Sem resposta (servidor acordando/offline), vale o padrão de config.js.
import { FUNCTIONS_BASE, MP_PUBLIC_KEY } from "./config.js";

export const configPagamento = { exigeCartao: true, publicKey: MP_PUBLIC_KEY || "", carregada: false };
let emVoo = null;
/** Carrega uma vez (e de novo se falhou). Nunca lança. Devolve a própria configPagamento. */
export function carregarConfigPagamento() {
    if (configPagamento.carregada) return Promise.resolve(configPagamento);
    emVoo ||= (async () => {
        const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
        try {
            const r = await fetch(`${FUNCTIONS_BASE}/config/pagamentos`, { cache: "no-store", signal: ctl.signal });
            if (!r.ok) return configPagamento;
            const j = await r.json();
            if (typeof j.exigeCartao === "boolean") configPagamento.exigeCartao = j.exigeCartao;
            if (typeof j.publicKey === "string" && /^(APP_USR|TEST)-[\w-]{10,}$/.test(j.publicKey)) configPagamento.publicKey = j.publicKey;
            configPagamento.carregada = true;
        } catch (e) { /* offline: mantém o padrão */ }
        finally { clearTimeout(t); emVoo = null; }
        return configPagamento;
    })();
    return emVoo;
}
