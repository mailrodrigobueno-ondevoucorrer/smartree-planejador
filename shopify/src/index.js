/* SmarTree · integração com a Shopify
   - Instalação: a loja instala o app SmarTree (link de distribuição personalizada); a Shopify abre "/" e o serviço pede
     a autorização (OAuth) e guarda a chave de acesso da loja em influ_shopify.
   - Vendas: pedidos com cupom viram linhas em influ_vendas (mesma tabela da importação por planilha), na hora por
     webhook e numa conferência diária dos últimos dias. Pedido cancelado sai; devolução atualiza o valor.
   - Não lê nem guarda dados dos compradores: só número do pedido, data, cupom e valor. */

const API = "2026-10";
const ESCOPOS = "read_orders,write_discounts,read_discounts";
const TOPICOS = ["ORDERS_CREATE", "ORDERS_UPDATED", "ORDERS_CANCELLED", "REFUNDS_CREATE", "APP_UNINSTALLED"];
const ORIGENS = /^https:\/\/([a-z0-9-]+\.)*smartree\.com\.br$/i;
const LOJA = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
const enc = new TextEncoder();

/* ---------- utilidades ---------- */
const cors = o => ({ "Access-Control-Allow-Origin": ORIGENS.test(o || "") ? o : "https://app.smartree.com.br", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "authorization, content-type", "Access-Control-Max-Age": "86400", "Vary": "Origin" });
const json = (obj, status = 200, o) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8", ...cors(o) } });
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pagina = (titulo, texto, ok = true) => new Response(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(titulo)} · SmarTree</title>
<style>body{margin:0;background:#F6F7F9;color:#14181F;font:16px/1.55 system-ui,-apple-system,Roboto,Arial,sans-serif;display:grid;place-items:center;min-height:100vh;padding:24px;box-sizing:border-box}
main{max-width:460px;background:#fff;border:1px solid #E3E6EB;border-radius:16px;padding:32px 28px;text-align:center}.ic{width:56px;height:56px;border-radius:50%;display:grid;place-items:center;margin:0 auto 16px;font-size:26px;font-weight:700;background:${ok ? "#E3F3EA;color:#1E7A46" : "#FBEAEC;color:#B4313B"}}
h1{font-size:22px;margin:0 0 8px}p{margin:0;color:#5B6472}small{display:block;margin-top:20px;color:#8A93A0;font-size:12px}</style></head>
<body><main><div class="ic">${ok ? "✓" : "!"}</div><h1>${esc(titulo)}</h1><p>${esc(texto)}</p><small>SmarTree · integrações</small></main></body></html>`, { status: ok ? 200 : 400, headers: { "content-type": "text/html; charset=utf-8" } });

async function hmacHex(chave, msg) {
  const k = await crypto.subtle.importKey("raw", enc.encode(chave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(msg)))].map(b => b.toString(16).padStart(2, "0")).join("");
}
async function hmacB64(chave, dados) {
  const k = await crypto.subtle.importKey("raw", enc.encode(chave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", k, dados))));
}
const iguais = (a, b) => { if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
// assinatura que a Shopify põe nos endereços (instalação e retorno do OAuth)
async function consultaValida(env, url) {
  const p = new URLSearchParams(url.search), h = p.get("hmac"); if (!h) return false;
  p.delete("hmac"); p.delete("signature");
  const msg = [...p.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, v]) => `${k}=${v}`).join("&");
  return iguais(await hmacHex(env.SHOPIFY_SECRET, msg), h);
}
// "state" do OAuth sem guardar nada: loja + horário assinados com o segredo do app
const novoEstado = async (env, shop) => { const t = Date.now().toString(36); return `${t}.${(await hmacHex(env.SHOPIFY_SECRET, "st|" + shop + "|" + t)).slice(0, 32)}`; };
async function estadoValido(env, shop, st) {
  const [t, s] = String(st || "").split("."); if (!t || !s) return false;
  if (Date.now() - parseInt(t, 36) > 20 * 60 * 1000) return false;
  return iguais((await hmacHex(env.SHOPIFY_SECRET, "st|" + shop + "|" + t)).slice(0, 32), s);
}
const diaSP = iso => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const centavos = v => Math.round(parseFloat(v || "0") * 100);
const cupomOk = c => String(c || "").trim().toUpperCase().replace(/\s+/g, "");

/* ---------- Supabase (chave secreta: só este serviço usa) ---------- */
function sbCab(env, extra) {
  const k = env.SB_SECRET, h = { apikey: k, "content-type": "application/json", ...extra };
  if (/^eyJ/.test(k)) h.Authorization = "Bearer " + k; // chave service_role antiga (JWT)
  return h;
}
async function sb(env, caminho, metodo = "GET", corpo, extra) {
  const r = await fetch(env.SB_URL + "/rest/v1/" + caminho, { method: metodo, headers: sbCab(env, extra), body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const t = await r.text(); if (!r.ok) throw new Error(`Supabase ${r.status}: ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : null;
}
const lojaPorShop = async (env, shop) => (await sb(env, `influ_shopify?shop=eq.${encodeURIComponent(shop)}&select=*`))[0] || null;
const lojaPorPub = async (env, pid) => (await sb(env, `influ_shopify?publisher_id=eq.${encodeURIComponent(pid)}&select=*`))[0] || null;
const salvarLoja = (env, shop, dados) => sb(env, `influ_shopify?shop=eq.${encodeURIComponent(shop)}`, "PATCH", { ...dados, atualizado_em: new Date().toISOString() });

/* ---------- Shopify ---------- */
async function trocarCodigo(env, shop, code) {
  const r = await fetch(`https://${shop}/admin/oauth/access_token`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ client_id: env.SHOPIFY_ID, client_secret: env.SHOPIFY_SECRET, code }) });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.access_token) throw new Error("A Shopify não liberou o acesso: " + (j.error_description || j.errors || r.status));
  return j;
}
const dadosToken = j => ({ token: j.access_token, refresh_token: j.refresh_token || null, expira_em: j.expires_in ? new Date(Date.now() + (j.expires_in - 60) * 1000).toISOString() : null, escopos: j.scope || null });
async function tokenDe(env, loja) {
  if (!loja || !loja.token) throw new Error("Loja sem acesso. Instale o app de novo.");
  if (!loja.expira_em || new Date(loja.expira_em) > new Date(Date.now() + 60000) || !loja.refresh_token) return loja.token;
  const r = await fetch(`https://${loja.shop}/admin/oauth/access_token`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ client_id: env.SHOPIFY_ID, client_secret: env.SHOPIFY_SECRET, grant_type: "refresh_token", refresh_token: loja.refresh_token }) });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.access_token) throw new Error("Não foi possível renovar o acesso à loja. Instale o app de novo.");
  const d = dadosToken(j); await salvarLoja(env, loja.shop, d); Object.assign(loja, d); return d.token;
}
async function gql(env, loja, query, variables) {
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const r = await fetch(`https://${loja.shop}/admin/api/${API}/graphql.json`, { method: "POST", headers: { "content-type": "application/json", "X-Shopify-Access-Token": await tokenDe(env, loja) }, body: JSON.stringify({ query, variables }) });
    if (r.status === 429 || r.status >= 500) { await new Promise(ok => setTimeout(ok, 1500 * (tentativa + 1))); continue; }
    if (r.status === 401) throw new Error("A loja tirou o acesso da SmarTree (app desinstalado).");
    if (r.status === 403) throw new Error("A Shopify recusou o acesso (403). Confira a lista de IPs permitidos do app e as permissões.");
    const j = await r.json();
    if (j.errors && j.errors.some(e => e.extensions && e.extensions.code === "THROTTLED")) { await new Promise(ok => setTimeout(ok, 2000)); continue; }
    if (j.errors) throw new Error("Shopify: " + j.errors.map(e => e.message).join("; ").slice(0, 300));
    return j.data;
  }
  throw new Error("A Shopify está limitando as consultas. Tente de novo em alguns minutos.");
}
async function registrarWebhooks(env, loja) {
  const uri = env.BASE + "/webhooks";
  const atuais = await gql(env, loja, `{ webhookSubscriptions(first: 50) { nodes { id topic uri } } }`).catch(() => null);
  const ja = new Set(((atuais && atuais.webhookSubscriptions.nodes) || []).filter(w => w.uri === uri).map(w => w.topic));
  const falhas = [];
  for (const topic of TOPICOS) {
    if (ja.has(topic)) continue;
    const d = await gql(env, loja, `mutation($t: WebhookSubscriptionTopic!, $s: WebhookSubscriptionInput!) { webhookSubscriptionCreate(topic: $t, webhookSubscription: $s) { userErrors { message } } }`, { t: topic, s: { uri, format: "JSON" } });
    const ue = d.webhookSubscriptionCreate.userErrors; if (ue.length && !/taken|already/i.test(ue[0].message)) falhas.push(topic + ": " + ue[0].message);
  }
  if (falhas.length) throw new Error("Avisos de pedido não registrados: " + falhas.join("; "));
}

/* ---------- pedidos → influ_vendas ---------- */
// um pedido (formato do webhook ou da consulta) vira linha de venda, ou "apagar" se cancelado/sem cupom
function linhaVenda(pid, o) {
  const codigos = (o.discount_codes ? o.discount_codes.map(d => d.code) : o.discountCodes) || [];
  const cupom = cupomOk(codigos[0]), criado = o.created_at || o.createdAt, cancelado = o.cancelled_at || o.cancelledAt, teste = o.test;
  const total = o.current_total_price ?? (o.currentTotalPriceSet && o.currentTotalPriceSet.shopMoney.amount) ?? o.total_price;
  if (!o.name || !criado) return null;
  if (!cupom) return null; // sem cupom: fora do módulo
  if (cancelado || teste) return { apagar: o.name };
  return { publisher_id: pid, pedido: String(o.name).slice(0, 80), dia: diaSP(criado), cupom: cupom.slice(0, 40), valor_centavos: centavos(total), importado_em: new Date().toISOString(), origem: "shopify" };
}
async function gravar(env, pid, linhas) {
  const sobe = linhas.filter(l => l && !l.apagar), apaga = linhas.filter(l => l && l.apagar).map(l => l.apagar);
  for (let k = 0; k < sobe.length; k += 500) await sb(env, "influ_vendas?on_conflict=publisher_id,pedido", "POST", sobe.slice(k, k + 500), { Prefer: "resolution=merge-duplicates,return=minimal" });
  for (let k = 0; k < apaga.length; k += 80) {
    const lista = apaga.slice(k, k + 80).map(n => `"${String(n).replace(/"/g, "")}"`).join(",");
    await sb(env, `influ_vendas?publisher_id=eq.${encodeURIComponent(pid)}&pedido=in.(${encodeURIComponent(lista)})`, "DELETE", undefined, { Prefer: "return=minimal" });
  }
  return sobe.length;
}
// confere os pedidos dos últimos N dias (no máximo 60 com a permissão read_orders)
async function sincronizar(env, loja, dias) {
  if (!loja.publisher_id) return { pedidos: 0, comCupom: 0 };
  const desde = new Date(Date.now() - Math.min(dias, 60) * 864e5).toISOString().slice(0, 10);
  const Q = `query($q: String!, $after: String) { orders(first: 250, after: $after, query: $q, sortKey: CREATED_AT) { pageInfo { hasNextPage endCursor }
    nodes { name createdAt cancelledAt test discountCodes currentTotalPriceSet { shopMoney { amount } } } } }`;
  let after = null, total = 0, paginas = 0; const linhas = [];
  do { // junta tudo e grava de uma vez (menos chamadas por execução)
    const d = await gql(env, loja, Q, { q: `created_at:>=${desde}`, after });
    total += d.orders.nodes.length;
    d.orders.nodes.forEach(o => { const l = linhaVenda(loja.publisher_id, o); if (l) linhas.push(l); });
    after = d.orders.pageInfo.hasNextPage ? d.orders.pageInfo.endCursor : null;
  } while (after && ++paginas < 40);
  const cup = await gravar(env, loja.publisher_id, linhas);
  await salvarLoja(env, loja.shop, { ultima_sync: new Date().toISOString(), pedidos_sync: cup, erro: null });
  return { pedidos: total, comCupom: cup };
}

/* ---------- rotas ---------- */
async function instalar(env, url) {
  // a Shopify abre "/" ao instalar o app (e quando alguém abre o app no admin)
  const shop = (url.searchParams.get("shop") || "").toLowerCase();
  if (!LOJA.test(shop) || !(await consultaValida(env, url))) return pagina("Integração SmarTree", "Esta página é usada pela Shopify para conectar a sua loja à SmarTree. Instale o app pelo link enviado pela SmarTree.", false);
  const loja = await lojaPorShop(env, shop);
  if (loja && loja.token && loja.status === "conectada" && !url.searchParams.get("refazer")) return pagina("Loja conectada", loja.publisher_id ? "Sua loja está conectada à SmarTree. As vendas com cupom aparecem no módulo de Influenciadores." : `Sua loja está conectada. Para concluir, o usuário Master informa ${shop} no módulo de Influenciadores, em Vendas por cupom.`);
  const auth = new URL(`https://${shop}/admin/oauth/authorize`);
  auth.search = new URLSearchParams({ client_id: env.SHOPIFY_ID, scope: ESCOPOS, redirect_uri: env.BASE + "/callback", state: await novoEstado(env, shop) }).toString();
  return Response.redirect(auth.toString(), 302);
}
async function retorno(env, url, ctx) {
  const shop = (url.searchParams.get("shop") || "").toLowerCase(), code = url.searchParams.get("code");
  if (!LOJA.test(shop) || !code || !(await consultaValida(env, url)) || !(await estadoValido(env, shop, url.searchParams.get("state"))))
    return pagina("Não foi possível conectar", "O link de autorização expirou ou não é válido. Abra o app SmarTree de novo no admin da Shopify.", false);
  const tok = dadosToken(await trocarCodigo(env, shop, code)), agora = new Date().toISOString();
  await sb(env, "influ_shopify?on_conflict=shop", "POST", [{ shop, status: "conectada", ...tok, conectada_em: agora, erro: null, atualizado_em: agora }], { Prefer: "resolution=merge-duplicates,return=minimal" });
  const loja = await lojaPorShop(env, shop);
  ctx.waitUntil((async () => {
    try { await registrarWebhooks(env, loja); } catch (e) { await salvarLoja(env, shop, { erro: String(e.message).slice(0, 300) }); }
    try { await sincronizar(env, loja, 60); } catch (e) { await salvarLoja(env, shop, { erro: String(e.message).slice(0, 300) }); }
  })());
  return pagina("Loja conectada à SmarTree", loja.publisher_id ? "Pronto! Estamos trazendo os pedidos com cupom dos últimos 60 dias. Em alguns minutos eles aparecem no módulo de Influenciadores."
    : `Pronto! Para concluir, o usuário Master informa ${shop} no módulo de Influenciadores, em Vendas por cupom.`);
}
async function webhook(env, req, ctx) {
  const corpo = await req.arrayBuffer(), h = req.headers.get("X-Shopify-Hmac-Sha256") || "";
  if (!iguais(await hmacB64(env.SHOPIFY_SECRET, corpo), h)) return new Response("assinatura inválida", { status: 401 });
  const topico = req.headers.get("X-Shopify-Topic") || "", shop = (req.headers.get("X-Shopify-Shop-Domain") || "").toLowerCase();
  let dados = {}; try { dados = JSON.parse(new TextDecoder().decode(corpo)); } catch (e) {}
  // pedidos de LGPD/GDPR da Shopify: não guardamos dados de compradores; ao apagar a loja, some o acesso
  if (topico === "customers/data_request" || topico === "customers/redact") return new Response("ok");
  if (topico === "shop/redact") { ctx.waitUntil(sb(env, `influ_shopify?shop=eq.${encodeURIComponent(shop)}`, "DELETE").catch(() => {})); return new Response("ok"); }
  ctx.waitUntil((async () => {
    const loja = await lojaPorShop(env, shop); if (!loja) return;
    if (topico === "app/uninstalled") { await salvarLoja(env, shop, { status: "desconectada", token: null, refresh_token: null, expira_em: null }); return; }
    if (!loja.publisher_id) return;
    if (topico === "refunds/create") {
      if (!dados.order_id) return;
      const d = await gql(env, loja, `query($id: ID!) { order(id: $id) { name createdAt cancelledAt test discountCodes currentTotalPriceSet { shopMoney { amount } } } }`, { id: "gid://shopify/Order/" + dados.order_id });
      const l = d.order && linhaVenda(loja.publisher_id, d.order); if (l) await gravar(env, loja.publisher_id, [l]);
      return;
    }
    const l = topico.startsWith("orders/") && linhaVenda(loja.publisher_id, dados); if (l) await gravar(env, loja.publisher_id, [l]);
  })().catch(e => salvarLoja(env, shop, { erro: ("Aviso de pedido: " + e.message).slice(0, 300) }).catch(() => {})));
  return new Response("ok");
}
/* ---------- cupom: criado na SmarTree e replicado na Shopify (migração 023) ---------- */
function lerDesconto(t) {
  const x = String(t || "").trim(), n = parseFloat(x.replace(/[^\d,.]/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", "."));
  if (!x || !(n > 0)) return null;
  if (/r\$|reais|real/i.test(x)) return { tipo: "valor", n };
  return n <= 100 ? { tipo: "percentual", n } : null;
}
const valorShopify = d => d.tipo === "valor" ? { discountAmount: { amount: d.n.toFixed(2), appliesOnEachItem: false } } : { percentage: Math.round(d.n * 100) / 10000 };
async function cupomShopify(env, req) {
  const o = req.headers.get("Origin"), tk = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  let b = {}; try { b = await req.json(); } catch (e) {}
  const pid = String(b.publisher || ""), id = String(b.influenciador || "");
  if (!/^[a-z0-9-]{1,64}$/.test(pid) || !/^[0-9a-f-]{36}$/i.test(id) || !tk) return json({ erro: "Pedido inválido." }, 400, o);
  const pode = await fetch(env.SB_URL + "/rest/v1/rpc/influ_shopify_pode", { method: "POST", headers: { apikey: env.SB_KEY, Authorization: "Bearer " + tk, "content-type": "application/json" }, body: JSON.stringify({ p_publisher: pid }) });
  if (!pode.ok || (await pode.json()) !== true) return json({ erro: "Sem permissão. Entre de novo na SmarTree." }, 403, o);
  const ri = await fetch(`${env.SB_URL}/rest/v1/influ_influenciadores?id=eq.${id}&publisher_id=eq.${encodeURIComponent(pid)}&select=id,nome,cupom,desconto,status,cupom_loja`, { headers: { apikey: env.SB_KEY, Authorization: "Bearer " + tk } });
  const inf = ri.ok ? (await ri.json())[0] : null; if (!inf) return json({ erro: "Influenciador não encontrado." }, 404, o);
  const loja = await lojaPorPub(env, pid);
  if (!loja || !loja.token || loja.status !== "conectada") return json({ erro: "A Shopify não está conectada." }, 409, o);
  const gravar = d => sb(env, `influ_influenciadores?id=eq.${id}`, "PATCH", { cupom_loja: { plataforma: "shopify", em: new Date().toISOString(), ...d } });
  const codigo = cupomOk(inf.cupom), desc = lerDesconto(inf.desconto), ativo = inf.status === "ativo", ant = inf.cupom_loja || {};
  if (!desc) { await gravar({ codigo, erro: "Desconto sem valor válido. Use, por exemplo, 10% ou R$ 20." }); return json({ erro: "Para criar o cupom na loja, informe o desconto como 10% ou R$ 20." }, 400, o); }
  const erros = (r, k) => { const ue = r && r[k] && r[k].userErrors; if (ue && ue.length) throw new Error(ue.map(x => x.message).join("; ")); return r[k]; };
  const ativar = async (gid, sim) => { const k = sim ? "discountCodeActivate" : "discountCodeDeactivate"; erros(await gql(env, loja, `mutation($id: ID!) { ${k}(id: $id) { userErrors { message } } }`, { id: gid }), k); };
  try {
    // código trocado: o cupom antigo criado pela SmarTree é desativado
    if (ant.plataforma === "shopify" && ant.id && ant.codigo && ant.codigo !== codigo && ant.origem === "criado") await ativar(ant.id, false).catch(() => {});
    const achado = (await gql(env, loja, `query($c: String!) { codeDiscountNodeByCode(code: $c) { id codeDiscount { __typename ... on DiscountCodeBasic { status } } } }`, { c: codigo })).codeDiscountNodeByCode;
    const corpo = { title: `${codigo} · ${String(inf.nome || "").slice(0, 60)} (SmarTree)`, customerGets: { value: valorShopify(desc), items: { all: true } } };
    let gid, origem;
    if (achado) {
      gid = achado.id; origem = ant.id === gid ? (ant.origem || "existente") : "existente";
      if (achado.codeDiscount && achado.codeDiscount.__typename !== "DiscountCodeBasic") throw new Error("esse código já existe na loja num tipo de desconto que a SmarTree não altera (frete grátis, leve-pague etc.)");
      erros(await gql(env, loja, `mutation($id: ID!, $d: DiscountCodeBasicInput!) { discountCodeBasicUpdate(id: $id, basicCodeDiscount: $d) { userErrors { message } } }`, { id: gid, d: corpo }), "discountCodeBasicUpdate");
    } else {
      const base = { ...corpo, code: codigo, startsAt: new Date().toISOString(), appliesOncePerCustomer: false };
      const criar = d => gql(env, loja, `mutation($d: DiscountCodeBasicInput!) { discountCodeBasicCreate(basicCodeDiscount: $d) { codeDiscountNode { id } userErrors { message } } }`, { d });
      // versões novas da API usam "context"; as antigas, "customerSelection"
      let r; try { r = erros(await criar({ ...base, context: { all: "ALL" } }), "discountCodeBasicCreate"); }
      catch (e) { if (!/context|customerSelection|argument|field/i.test(e.message)) throw e; r = erros(await criar({ ...base, customerSelection: { all: true } }), "discountCodeBasicCreate"); }
      gid = r.codeDiscountNode.id; origem = "criado";
    }
    const status = achado && achado.codeDiscount ? achado.codeDiscount.status : "ACTIVE";
    if (!ativo || (achado && status !== "ACTIVE")) await ativar(gid, ativo);
    await gravar({ id: gid, codigo, origem, ativo, erro: null });
    return json({ ok: true, origem, ativo }, 200, o);
  } catch (e) {
    await gravar({ codigo, erro: String(e.message).slice(0, 200) }).catch(() => {});
    return json({ erro: "Não foi possível criar o cupom na Shopify: " + e.message }, 502, o);
  }
}

// chamado pelo módulo (usuário logado na SmarTree): sincronizar agora
async function sincronizarAgora(env, req, ctx) {
  const o = req.headers.get("Origin"), tk = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  let b = {}; try { b = await req.json(); } catch (e) {}
  const pid = String(b.publisher || ""); if (!/^[a-z0-9-]{1,64}$/.test(pid) || !tk) return json({ erro: "Pedido inválido." }, 400, o);
  const pode = await fetch(env.SB_URL + "/rest/v1/rpc/influ_shopify_pode", { method: "POST", headers: { apikey: env.SB_KEY, Authorization: "Bearer " + tk, "content-type": "application/json" }, body: JSON.stringify({ p_publisher: pid }) });
  if (!pode.ok || (await pode.json()) !== true) return json({ erro: "Sem permissão. Entre de novo na SmarTree." }, 403, o);
  const loja = await lojaPorPub(env, pid);
  if (!loja || !loja.token || loja.status !== "conectada") return json({ erro: "A loja ainda não instalou o app SmarTree na Shopify." }, 409, o);
  try {
    await registrarWebhooks(env, loja).catch(e => salvarLoja(env, loja.shop, { erro: String(e.message).slice(0, 300) }));
    const r = await sincronizar(env, loja, Math.max(1, Math.min(60, +b.dias || 60)));
    return json({ ok: true, ...r }, 200, o);
  } catch (e) { await salvarLoja(env, loja.shop, { erro: String(e.message).slice(0, 300) }).catch(() => {}); return json({ erro: e.message }, 502, o); }
}

import { criarNuvemshop } from "./nuvemshop.js";
const NUVEM = criarNuvemshop({ sb, json, pagina, cors, iguais });

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), o = req.headers.get("Origin");
    try {
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(o) });
      if (url.pathname.startsWith("/nuvemshop/")) return await NUVEM.rota(req, env, ctx, url);
      if ((!env.SHOPIFY_ID || !env.SHOPIFY_SECRET || !env.SB_SECRET)) return pagina("Integração em configuração", "Faltam os segredos do serviço (SHOPIFY_ID, SHOPIFY_SECRET e SB_SECRET).", false);
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(o) });
      if (url.pathname === "/" && req.method === "GET") return await instalar(env, url);
      if (url.pathname === "/callback" && req.method === "GET") return await retorno(env, url, ctx);
      if (url.pathname === "/webhooks" && req.method === "POST") return await webhook(env, req, ctx);
      if (url.pathname === "/sincronizar" && req.method === "POST") return await sincronizarAgora(env, req, ctx);
      if (url.pathname === "/cupom" && req.method === "POST") return await cupomShopify(env, req);
      if (url.pathname === "/saude") return json({ ok: true, api: API });
      return new Response("Não encontrado", { status: 404 });
    } catch (e) {
      console.error(e);
      if (url.pathname === "/sincronizar" || url.pathname === "/cupom" || /^\/nuvemshop\/(iniciar|sincronizar|cupom)$/.test(url.pathname)) return json({ erro: e.message }, 500, o);
      return pagina("Não foi possível conectar", e.message, false);
    }
  },
  // conferência diária: últimos 3 dias de cada loja conectada (pega o que algum aviso tenha perdido)
  async scheduled(ev, env, ctx) {
    if (env.NUVEM_SECRET) { try { await NUVEM.diario(env); } catch (e) { console.error(e); } }
    if (!env.SHOPIFY_SECRET) return;
    const lojas = await sb(env, "influ_shopify?status=eq.conectada&publisher_id=not.is.null&select=*");
    for (const loja of lojas) { try { await sincronizar(env, loja, 3); } catch (e) { await salvarLoja(env, loja.shop, { erro: String(e.message).slice(0, 300) }).catch(() => {}); } }
  }
};
