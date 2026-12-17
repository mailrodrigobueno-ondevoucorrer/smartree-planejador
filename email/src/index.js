/* SmarTree · envio de e-mails pela Resend
   POST /servicos: cópia de uma OS ou orçamento, com o PDF anexado.
   Segurança: o serviço lê a OS no banco com o login de quem pediu (as regras do Supabase decidem se ele pode ver).
   Os destinatários vêm do banco (e-mail da empresa nas configurações + e-mail do contratante gravado na OS),
   nunca do pedido: ninguém consegue usar o serviço para mandar e-mail para outro endereço. */

const ORIGENS = /^https:\/\/([a-z0-9-]+\.)*smartree\.com\.br$/i;
const EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]{2,}$/;
const cors = o => ({ "Access-Control-Allow-Origin": ORIGENS.test(o || "") ? o : "https://app.smartree.com.br", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "authorization, content-type", "Access-Control-Max-Age": "86400", "Vary": "Origin" });
const json = (obj, status, o) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8", ...cors(o) } });

async function sb(env, token, caminho, corpo) {
  const r = await fetch(env.SB_URL + "/rest/v1/" + caminho, { method: corpo ? "POST" : "GET", headers: { apikey: env.SB_KEY, Authorization: "Bearer " + (token || env.SB_KEY), "content-type": "application/json" }, body: corpo ? JSON.stringify(corpo) : undefined });
  if (!r.ok) return null;
  return r.json();
}
// nome do remetente: só letras, números e pontuação simples (vai no cabeçalho From)
const nomeLimpo = s => String(s || "SmarTree").replace(/[^\p{L}\p{N} .,&()-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 70) || "SmarTree";

async function servicos(env, req) {
  const o = req.headers.get("Origin"), token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ erro: "Entre de novo na SmarTree." }, 401, o);
  let b; try { b = await req.json(); } catch (e) { return json({ erro: "Pedido inválido." }, 400, o); }
  const id = String(b.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ erro: "Documento inválido." }, 400, o);
  const assunto = String(b.assunto || "").replace(/[\r\n]+/g, " ").slice(0, 200), html = String(b.html || ""), texto = String(b.texto || "");
  if (!assunto || !html || html.length > 300000 || texto.length > 100000) return json({ erro: "Conteúdo do e-mail inválido." }, 400, o);
  const pdf = String(b.pdf || ""), pdfNome = String(b.pdfNome || "documento.pdf").replace(/[^\w.\-]/g, "_").slice(0, 100);
  if (pdf && (pdf.length > 10 * 1024 * 1024 || !/^[A-Za-z0-9+/=]+$/.test(pdf.slice(0, 2000)))) return json({ erro: "PDF inválido ou grande demais." }, 400, o);

  // a OS, lida com o login de quem pediu: se as regras não deixarem ver, não envia
  const linhas = await sb(env, token, `servicos?id=eq.${id}&select=id,publisher_id,tipo,numero,dados`);
  const doc = linhas && linhas[0];
  if (!doc) return json({ erro: "Sem permissão para este documento. Entre de novo na SmarTree." }, 403, o);
  const cfg = ((await sb(env, token, `servicos_config?publisher_id=eq.${encodeURIComponent(doc.publisher_id)}&select=email_empresa`)) || [])[0] || {};
  const empresa = String(cfg.email_empresa || "").trim().toLowerCase(), cliente = String((doc.dados || {}).email || "").trim().toLowerCase();
  const para = [...new Set([empresa, cliente].filter(x => EMAIL.test(x)))];
  if (!para.length) return json({ erro: "Nenhum e-mail válido: confira o e-mail da empresa nas Configurações e o do contratante." }, 400, o);
  const marca = await sb(env, null, "rpc/marca_publica", { p_id: doc.publisher_id }).catch(() => null);
  const nome = nomeLimpo((marca && (marca.nome || (marca.dados && marca.dados.nome))) || b.empresa);

  const envio = {
    from: `${nome} <documentos@${env.REMETENTE}>`, to: para, subject: assunto, html, text: texto || undefined,
    ...(EMAIL.test(empresa) ? { reply_to: empresa } : {}),
    ...(pdf ? { attachments: [{ filename: pdfNome, content: pdf }] } : {}),
    tags: [{ name: "modulo", value: "servicos" }, { name: "cliente", value: String(doc.publisher_id).replace(/[^\w-]/g, "_").slice(0, 60) }]
  };
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + env.RESEND_KEY, "content-type": "application/json" }, body: JSON.stringify(envio) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error("resend", r.status, JSON.stringify(j));
    const m = String(j.message || "");
    const erro = r.status === 429 ? "Limite de envios atingido. Tente de novo em alguns minutos."
      : /domain/i.test(m) && /verif/i.test(m) ? "O domínio de envio ainda não foi verificado na Resend."
      : /api key/i.test(m) ? "Chave da Resend inválida no serviço de e-mail." : "O serviço de e-mail recusou o envio: " + m.slice(0, 200);
    return json({ erro }, 502, o);
  }
  return json({ ok: true, id: j.id, para }, 200, o);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), o = req.headers.get("Origin");
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(o) });
    if (url.pathname === "/saude") return json({ ok: true, chave: !!env.RESEND_KEY }, 200, o);
    if (!env.RESEND_KEY) return json({ erro: "Serviço de e-mail em configuração (falta a chave da Resend)." }, 503, o);
    try {
      if (url.pathname === "/servicos" && req.method === "POST") return await servicos(env, req);
      return new Response("Não encontrado", { status: 404 });
    } catch (e) { console.error(e); return json({ erro: "Falha no serviço de e-mail. Tente de novo." }, 500, o); }
  }
};
