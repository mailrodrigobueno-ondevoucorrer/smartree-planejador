/* SmarTree · integração com a Nuvemshop (app de parceiro "SmarTree", distribuição "Para os seus clientes")
   - Conexão: o Master clica em "Conectar Nuvemshop" na SmarTree; o serviço devolve o link de autorização com um
     "state" assinado que diz qual cliente SmarTree está conectando. O lojista autoriza e volta em /nuvemshop/retorno.
     Se a loja instalar pelo link do portal (sem state), a loja fica registrada e é ligada no próximo "Conectar".
   - Vendas: pedidos com cupom viram linhas em influ_vendas (origem "nuvemshop"); aviso na hora por webhook, que só
     traz o número interno do pedido: o serviço busca o pedido completo na API. Cancelado/estornado sai.
   - Não lê nem guarda dados de compradores (nome, e-mail, endereço). */

const API = "https://api.nuvemshop.com.br/v1";
const EVENTOS = ["order/created", "order/paid", "order/updated", "order/cancelled", "app/uninstalled"];
const UA = "SmarTree (rodrigo@smartree.com.br)";
const enc = new TextEncoder();

export function criarNuvemshop({ sb, json, pagina, cors, iguais }) {
  async function hmacHex(chave, dados) {
    const k = await crypto.subtle.importKey("raw", enc.encode(chave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, typeof dados === "string" ? enc.encode(dados) : dados))].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  const diaSP = iso => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  const cupomOk = c => String(c || "").trim().toUpperCase().replace(/\s+/g, "");
  const BASE = env => env.BASE_INTEGRA || "https://integra.smartree.com.br";

  // "state": cliente SmarTree + horário, assinado com o segredo do app (vale 30 min)
  const novoEstado = async (env, pid) => { const t = Date.now().toString(36), c = `${pid}.${t}`; return `${c}.${(await hmacHex(env.NUVEM_SECRET, "nv|" + c)).slice(0, 32)}`; };
  async function lerEstado(env, st) {
    const p = String(st || "").split("."); if (p.length !== 3) return null;
    const [pid, t, s] = p; if (!/^[a-z0-9-]{1,64}$/.test(pid) || Date.now() - parseInt(t, 36) > 30 * 60 * 1000) return null;
    return iguais((await hmacHex(env.NUVEM_SECRET, `nv|${pid}.${t}`)).slice(0, 32), s) ? pid : null;
  }

  const lojaPorId = async (env, id) => (await sb(env, `influ_nuvemshop?store_id=eq.${encodeURIComponent(id)}&select=*`))[0] || null;
  const lojaPorPub = async (env, pid) => (await sb(env, `influ_nuvemshop?publisher_id=eq.${encodeURIComponent(pid)}&select=*`))[0] || null;
  const salvar = (env, id, d) => sb(env, `influ_nuvemshop?store_id=eq.${encodeURIComponent(id)}`, "PATCH", { ...d, atualizado_em: new Date().toISOString() });

  async function api(env, loja, caminho, metodo = "GET", corpo) {
    for (let tentativa = 0; tentativa < 4; tentativa++) {
      const r = await fetch(`${API}/${loja.store_id}/${caminho}`, { method: metodo, headers: { Authentication: "bearer " + loja.token, "User-Agent": UA, "content-type": "application/json" }, body: corpo ? JSON.stringify(corpo) : undefined });
      if (r.status === 429 || r.status >= 500) { await new Promise(ok => setTimeout(ok, 1500 * (tentativa + 1))); continue; }
      if (r.status === 401) throw new Error("A loja tirou o acesso da SmarTree (app desinstalado na Nuvemshop).");
      if (r.status === 404) return { naoEncontrado: true, dados: null };
      const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
      if (!r.ok) throw new Error(`Nuvemshop ${r.status}: ${(j && (j.description || j.message)) || t.slice(0, 200)}`);
      return { dados: j };
    }
    throw new Error("A Nuvemshop está limitando as consultas. Tente de novo em alguns minutos.");
  }

  async function registrarWebhooks(env, loja) {
    const url = BASE(env) + "/nuvemshop/webhooks";
    const atuais = ((await api(env, loja, "webhooks?per_page=200")).dados || []);
    const ja = new Set(atuais.filter(w => w.url === url).map(w => w.event));
    const falhas = [];
    for (const event of EVENTOS) {
      if (ja.has(event)) continue;
      try { await api(env, loja, "webhooks", "POST", { event, url }); } catch (e) { falhas.push(event + ": " + e.message); }
    }
    if (falhas.length) throw new Error("Avisos de pedido não registrados: " + falhas.join("; ").slice(0, 250));
  }

  // pedido da Nuvemshop → linha de venda (ou "apagar" se cancelado/estornado; null se não tem cupom)
  function linhaVenda(pid, o) {
    if (!o || !o.number || !o.created_at) return null;
    const cups = Array.isArray(o.coupon) ? o.coupon : o.coupon ? [o.coupon] : [];
    const cupom = cupomOk(cups[0] && (cups[0].code || cups[0]));
    if (!cupom) return null;
    const pedido = String(o.number);
    if (o.status === "cancelled" || o.cancelled_at || ["voided", "refunded"].includes(o.payment_status)) return { apagar: pedido };
    return { publisher_id: pid, pedido, dia: diaSP(o.created_at), cupom: cupom.slice(0, 40), valor_centavos: Math.round(parseFloat(o.total || "0") * 100), importado_em: new Date().toISOString(), origem: "nuvemshop" };
  }
  async function gravar(env, pid, linhas) {
    const sobe = linhas.filter(l => l && !l.apagar), apaga = linhas.filter(l => l && l.apagar).map(l => l.apagar);
    for (let k = 0; k < sobe.length; k += 500) await sb(env, "influ_vendas?on_conflict=publisher_id,pedido", "POST", sobe.slice(k, k + 500), { Prefer: "resolution=merge-duplicates,return=minimal" });
    for (let k = 0; k < apaga.length; k += 80) {
      const lista = apaga.slice(k, k + 80).map(n => `"${String(n).replace(/"/g, "")}"`).join(",");
      await sb(env, `influ_vendas?publisher_id=eq.${encodeURIComponent(pid)}&origem=eq.nuvemshop&pedido=in.(${encodeURIComponent(lista)})`, "DELETE", undefined, { Prefer: "return=minimal" });
    }
    return sobe.length;
  }
  const CAMPOS = "id,number,created_at,coupon,total,status,payment_status,cancelled_at";
  async function sincronizar(env, loja, dias) {
    if (!loja.publisher_id || !loja.token) return { pedidos: 0, comCupom: 0 };
    const desde = new Date(Date.now() - Math.min(dias, 365) * 864e5).toISOString();
    const linhas = []; let total = 0;
    for (let pag = 1; pag <= 40; pag++) {
      const r = await api(env, loja, `orders?created_at_min=${encodeURIComponent(desde)}&per_page=200&page=${pag}&fields=${CAMPOS}`);
      const lista = r.dados || []; total += lista.length;
      lista.forEach(o => { const l = linhaVenda(loja.publisher_id, o); if (l) linhas.push(l); });
      if (r.naoEncontrado || lista.length < 200) break;
    }
    const cup = await gravar(env, loja.publisher_id, linhas);
    await salvar(env, loja.store_id, { ultima_sync: new Date().toISOString(), pedidos_sync: cup, erro: null });
    return { pedidos: total, comCupom: cup };
  }

  // quem chama pela tela: confere o login na SmarTree e se é Master (ou admin) do cliente
  async function quem(env, req, soMaster) {
    const tk = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    let b = {}; try { b = await req.json(); } catch (e) {}
    const pid = String(b.publisher || ""); if (!/^[a-z0-9-]{1,64}$/.test(pid) || !tk) return { erro: "Pedido inválido." };
    const r = await fetch(env.SB_URL + "/rest/v1/rpc/" + (soMaster ? "influ_integracao_master" : "influ_shopify_pode"), { method: "POST", headers: { apikey: env.SB_KEY, Authorization: "Bearer " + tk, "content-type": "application/json" }, body: JSON.stringify({ p_publisher: pid }) });
    if (!r.ok || (await r.json()) !== true) return { erro: soMaster ? "Só o usuário Master conecta a loja." : "Sem permissão. Entre de novo na SmarTree." };
    return { pid, b };
  }

  /* cupom: a SmarTree é a origem; a loja recebe o mesmo código, tipo e valor; pausado = cupom desativado na loja */
  function lerDesconto(t) {
    const x = String(t || "").trim(), n = parseFloat(x.replace(/[^\d,.]/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", "."));
    if (!x || !(n > 0)) return null;
    if (/r\$|reais|real/i.test(x)) return { type: "absolute", value: n.toFixed(2) };
    return n <= 100 ? { type: "percentage", value: n.toFixed(2) } : null;
  }
  async function acharCupom(env, loja, codigo) {
    const igual = c => String(c.code || "").toUpperCase() === codigo;
    const r = await api(env, loja, `coupons?q=${encodeURIComponent(codigo)}&per_page=200`);
    let achado = (r.dados || []).find(igual);
    for (let pag = 1; !achado && pag <= 10; pag++) {
      const t = await api(env, loja, `coupons?per_page=200&page=${pag}`), lista = t.dados || [];
      achado = lista.find(igual); if (t.naoEncontrado || lista.length < 200) break;
    }
    return achado || null;
  }
  async function cupom(env, req) {
    const o = req.headers.get("Origin"), tk = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, ""), q = await quem(env, req, false);
    if (q.erro) return json({ erro: q.erro }, 403, o);
    const id = String(q.b.influenciador || ""); if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ erro: "Influenciador inválido." }, 400, o);
    // lê o influenciador com o login de quem pediu (as regras do banco decidem)
    const r = await fetch(`${env.SB_URL}/rest/v1/influ_influenciadores?id=eq.${id}&publisher_id=eq.${encodeURIComponent(q.pid)}&select=id,nome,cupom,desconto,status,cupom_loja`, { headers: { apikey: env.SB_KEY, Authorization: "Bearer " + tk } });
    const inf = r.ok ? (await r.json())[0] : null; if (!inf) return json({ erro: "Influenciador não encontrado." }, 404, o);
    const loja = await lojaPorPub(env, q.pid);
    if (!loja || !loja.token || loja.status !== "conectada") return json({ erro: "A Nuvemshop não está conectada." }, 409, o);
    const gravar = d => sb(env, `influ_influenciadores?id=eq.${id}`, "PATCH", { cupom_loja: { plataforma: "nuvemshop", em: new Date().toISOString(), ...d } });
    const codigo = cupomOk(inf.cupom), desc = lerDesconto(inf.desconto), ativo = inf.status === "ativo", ant = inf.cupom_loja || {};
    if (!desc) { await gravar({ codigo, erro: "Desconto sem valor válido. Use, por exemplo, 10% ou R$ 20." }); return json({ erro: "Para criar o cupom na loja, informe o desconto como 10% ou R$ 20." }, 400, o); }
    try {
      // código trocado: o cupom antigo criado pela SmarTree é desativado
      if (ant.plataforma === "nuvemshop" && ant.id && ant.codigo && ant.codigo !== codigo && ant.origem === "criado") await api(env, loja, `coupons/${ant.id}`, "PUT", { valid: false }).catch(() => {});
      // se a loja recusar o campo "valid" (ativo), tenta de novo sem ele
      const enviar = async (caminho, metodo, corpo) => { try { return await api(env, loja, caminho, metodo, corpo); } catch (e) { if (!/valid/i.test(e.message)) throw e; const { valid, ...resto } = corpo; return api(env, loja, caminho, metodo, resto); } };
      const ja = await acharCupom(env, loja, codigo);
      let c, origem;
      if (ja) { c = (await enviar(`coupons/${ja.id}`, "PUT", { type: desc.type, value: desc.value, valid: ativo })).dados || ja; origem = ant.id === ja.id ? (ant.origem || "existente") : "existente"; }
      else { c = (await enviar("coupons", "POST", { code: codigo, type: desc.type, value: desc.value, valid: ativo })).dados; origem = "criado"; }
      if (!c || !c.id) throw new Error("a Nuvemshop não devolveu o cupom criado");
      await gravar({ id: c.id, codigo, origem, ativo, erro: null });
      return json({ ok: true, origem, ativo }, 200, o);
    } catch (e) {
      await gravar({ codigo, erro: String(e.message).slice(0, 200) }).catch(() => {});
      return json({ erro: "Não foi possível criar o cupom na Nuvemshop: " + e.message }, 502, o);
    }
  }

  async function iniciar(env, req) {
    const o = req.headers.get("Origin"), q = await quem(env, req, true);
    if (q.erro) return json({ erro: q.erro }, 403, o);
    return json({ url: `https://www.nuvemshop.com.br/apps/${env.NUVEM_ID}/authorize?state=${encodeURIComponent(await novoEstado(env, q.pid))}` }, 200, o);
  }
  async function retorno(env, url, ctx) {
    const code = url.searchParams.get("code");
    if (!code) return pagina("Não foi possível conectar", "A Nuvemshop não enviou a autorização. Tente conectar de novo pela SmarTree.", false);
    const r = await fetch("https://www.nuvemshop.com.br/apps/authorize/token", { method: "POST", headers: { "content-type": "application/json", "User-Agent": UA }, body: JSON.stringify({ client_id: env.NUVEM_ID, client_secret: env.NUVEM_SECRET, grant_type: "authorization_code", code }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token || !j.user_id) return pagina("Não foi possível conectar", "A Nuvemshop não liberou o acesso" + (j.error_description ? ": " + j.error_description : ". O link pode ter expirado; tente de novo pela SmarTree."), false);
    const storeId = String(j.user_id), pid = await lerEstado(env, url.searchParams.get("state")), agora = new Date().toISOString();
    if (pid) await sb(env, `influ_nuvemshop?publisher_id=eq.${encodeURIComponent(pid)}&store_id=neq.${encodeURIComponent(storeId)}`, "PATCH", { publisher_id: null, atualizado_em: agora });
    const loja = { store_id: storeId, status: "conectada", token: j.access_token, escopos: j.scope || null, conectada_em: agora, erro: null, atualizado_em: agora, ...(pid ? { publisher_id: pid } : {}) };
    await sb(env, "influ_nuvemshop?on_conflict=store_id", "POST", [loja], { Prefer: "resolution=merge-duplicates,return=minimal" });
    const salva = await lojaPorId(env, storeId);
    ctx.waitUntil((async () => {
      try { const s = await api(env, salva, "store?fields=name,original_domain"); if (s.dados) await salvar(env, storeId, { nome: (s.dados.name && (s.dados.name.pt || Object.values(s.dados.name)[0])) || null, dominio: s.dados.original_domain || null }); } catch (e) {}
      try { await registrarWebhooks(env, salva); } catch (e) { await salvar(env, storeId, { erro: String(e.message).slice(0, 300) }); }
      try { await sincronizar(env, salva, 60); } catch (e) { await salvar(env, storeId, { erro: String(e.message).slice(0, 300) }); }
    })());
    return pagina("Loja conectada à SmarTree", salva && salva.publisher_id ? "Pronto! Estamos trazendo os pedidos com cupom dos últimos 60 dias. Em alguns minutos eles aparecem no módulo de Influenciadores. Pode fechar esta página."
      : "A loja autorizou a SmarTree. Para concluir, o usuário Master entra na SmarTree, em Influenciadores › Vendas por cupom, e clica em Conectar Nuvemshop.");
  }
  async function webhook(env, req, ctx) {
    const corpo = await req.arrayBuffer(), h = req.headers.get("x-linkedstore-hmac-sha256") || "";
    if (!iguais(await hmacHex(env.NUVEM_SECRET, corpo), h)) return new Response("assinatura inválida", { status: 401 });
    let d = {}; try { d = JSON.parse(new TextDecoder().decode(corpo)); } catch (e) {}
    const storeId = String(d.store_id || ""), ev = String(d.event || "");
    ctx.waitUntil((async () => {
      const loja = await lojaPorId(env, storeId); if (!loja) return;
      if (ev === "app/uninstalled") { await salvar(env, storeId, { status: "desconectada", token: null }); return; }
      if (!loja.publisher_id || !loja.token || !ev.startsWith("order/") || !d.id) return;
      const r = await api(env, loja, `orders/${encodeURIComponent(d.id)}?fields=${CAMPOS}`);
      const l = r.dados && linhaVenda(loja.publisher_id, r.dados); if (l) await gravar(env, loja.publisher_id, [l]);
    })().catch(e => salvar(env, storeId, { erro: ("Aviso de pedido: " + e.message).slice(0, 300) }).catch(() => {})));
    return new Response("ok");
  }
  async function lgpd(env, req, ctx, tipo) {
    const corpo = await req.arrayBuffer(), h = req.headers.get("x-linkedstore-hmac-sha256") || "";
    // não guardamos dados de compradores; ao pedir para apagar a loja, some o acesso dela
    if (tipo === "loja" && h && iguais(await hmacHex(env.NUVEM_SECRET, corpo), h)) {
      let d = {}; try { d = JSON.parse(new TextDecoder().decode(corpo)); } catch (e) {}
      if (d.store_id) ctx.waitUntil(sb(env, `influ_nuvemshop?store_id=eq.${encodeURIComponent(String(d.store_id))}`, "DELETE").catch(() => {}));
    }
    return new Response("ok");
  }
  async function sincronizarAgora(env, req) {
    const o = req.headers.get("Origin"), q = await quem(env, req, false);
    if (q.erro) return json({ erro: q.erro }, 403, o);
    const loja = await lojaPorPub(env, q.pid);
    if (!loja || !loja.token || loja.status !== "conectada") return json({ erro: "A loja ainda não autorizou a SmarTree na Nuvemshop." }, 409, o);
    try {
      await registrarWebhooks(env, loja).catch(e => salvar(env, loja.store_id, { erro: String(e.message).slice(0, 300) }));
      return json({ ok: true, ...(await sincronizar(env, loja, Math.max(1, Math.min(365, +q.b.dias || 60)))) }, 200, o);
    } catch (e) { await salvar(env, loja.store_id, { erro: String(e.message).slice(0, 300) }).catch(() => {}); return json({ erro: e.message }, 502, o); }
  }

  return {
    async rota(req, env, ctx, url) {
      const o = req.headers.get("Origin"), p = url.pathname;
      if (p.startsWith("/nuvemshop/lgpd/") && req.method === "POST") return lgpd(env, req, ctx, p.split("/").pop());
      if (p.startsWith("/nuvemshop/lgpd/")) return new Response("ok");
      if (!env.NUVEM_ID || !env.NUVEM_SECRET || !env.SB_SECRET) return p === "/nuvemshop/retorno" ? pagina("Integração em configuração", "Falta o segredo da Nuvemshop no serviço (NUVEM_SECRET).", false) : json({ erro: "Integração com a Nuvemshop em configuração." }, 503, o);
      if (p === "/nuvemshop/retorno" && req.method === "GET") return retorno(env, url, ctx);
      if (p === "/nuvemshop/webhooks" && req.method === "POST") return webhook(env, req, ctx);
      if (p === "/nuvemshop/iniciar" && req.method === "POST") return iniciar(env, req);
      if (p === "/nuvemshop/sincronizar" && req.method === "POST") return sincronizarAgora(env, req);
      if (p === "/nuvemshop/cupom" && req.method === "POST") return cupom(env, req);
      return new Response("Não encontrado", { status: 404 });
    },
    async diario(env) {
      const lojas = await sb(env, "influ_nuvemshop?status=eq.conectada&publisher_id=not.is.null&token=not.is.null&select=*");
      for (const loja of lojas) { try { await sincronizar(env, loja, 3); } catch (e) { await salvar(env, loja.store_id, { erro: String(e.message).slice(0, 300) }).catch(() => {}); } }
    }
  };
}
