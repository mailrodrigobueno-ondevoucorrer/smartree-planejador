/* SmarTree · módulo Influenciadores (piloto). Vendido junto com o Social Listening.
   Subpáginas no menu lateral (html[data-insec]): Visão geral, Influenciadores, Campanhas, Vendas por cupom.
   - Influenciadores: cadastro com @ do Instagram, cupom de desconto e comissão.
   - Campanhas: período, hashtags, menção à marca e mínimo de posts; a entrega de cada influenciador é conferida
     nos posts coletados todo dia pelo script do Social Listening (API oficial da Meta, Business Discovery).
   - Vendas: pedidos com cupom importados da planilha da loja (CSV ou Excel), com receita e comissão por influenciador.
   Banco: migração 016_influenciadores.sql (mesmas regras de acesso do app). */
window.SmarTreeInflu = function(ctx){
"use strict";
const {esc} = ctx;
const SECOES = [["visao","Visão geral"],["influ","Influenciadores"],["inscricoes","Inscrições"],["campanhas","Campanhas"],["vendas","Vendas por cupom"],["financeiro","Financeiro"]];
const MES3 = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
const hojeIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
const somaDias = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const fmtData = iso => { if(!iso) return "—"; const [a, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}/${a}`; };
const fmtCurta = iso => { if(!iso) return "—"; const [, m, d] = String(iso).slice(0, 10).split("-"); return `${+d} ${MES3[+m - 1]}`; };
const brl = c => ((+c || 0) / 100).toLocaleString("pt-BR", {style:"currency", currency:"BRL"});
const num = n => (n === null || n === undefined || n === "") ? "—" : (+n).toLocaleString("pt-BR");
const compacto = n => { n = +n || 0; return n >= 1e6 ? (n / 1e6).toLocaleString("pt-BR", {maximumFractionDigits:1}) + " mi" : n >= 1e4 ? Math.round(n / 1e3).toLocaleString("pt-BR") + " mil" : n.toLocaleString("pt-BR"); };
const arroba = h => String(h || "").trim().toLowerCase().replace(/^@+/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/[/?#].*$/, "");
const cupomOk = c => String(c || "").trim().toUpperCase().replace(/\s+/g, "");
const tagsDe = txt => (String(txt || "").toLowerCase().match(/#[\p{L}\p{N}_]+/gu) || []).map(t => t.slice(1));
const limpaTag = t => String(t || "").trim().toLowerCase().replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "");

/* ---------- estado por cliente ---------- */
const st = {};
const E = () => { const pid = ctx.pubId(); if(!st[pid]) st[pid] = {inf:[], camp:[], posts:[], perfis:{}, vendas:[], prog:null, inscr:[], semInscr:false, pag:[], semFin:false, shop:null, semShop:true, shopMsg:null, shopTroca:false, shopConf:false, finMes:null, finConfirma:null, finEdit:null, filtroIns:"nova", editProg:false, sugest:{}, carregado:false, carregando:false, erro:null,
  editInf:null, editCamp:null, campSel:null, confirma:null, busca:"", periodo:"30", msg:null, imp:null}; return st[pid]; };
let box = null, pelaTela = false;
const secao = () => { const s = document.documentElement.dataset.insec || "visao"; return SECOES.some(([k]) => k === s) ? s : "visao"; };

async function carregar(forcar){
  const e = E(), pid = ctx.pubId();
  if(!ctx.sb || e.carregando || (e.carregado && !forcar)) return;
  e.carregando = true;
  try{
    const q = t => ctx.sb.from(t).select("*").eq("publisher_id", pid);
    const [a, b, c, d, f] = await Promise.all([q("influ_influenciadores"), q("influ_campanhas"), q("influ_posts").order("dia", {ascending:false}).limit(5000), q("influ_perfis"), q("influ_vendas").limit(20000)]);
    const err = [a, b, c, d, f].find(r => r.error);
    if(err) throw err.error;
    e.inf = (a.data || []).sort((x, y) => String(x.nome).localeCompare(String(y.nome), "pt-BR"));
    e.camp = (b.data || []).sort((x, y) => String(y.inicio).localeCompare(String(x.inicio)));
    e.posts = c.data || []; e.perfis = {}; (d.data || []).forEach(p => { e.perfis[p.instagram] = p; }); e.vendas = f.data || [];
    e.erro = null;
    // inscrições e programa (migração 017); se ainda não existir, o resto do módulo segue funcionando
    try{
      const [g, h] = await Promise.all([q("influ_programa"), q("influ_inscricoes").order("criado_em", {ascending:false}).limit(2000)]);
      e.semInscr = !!(g.error || h.error); e.prog = (!g.error && g.data && g.data[0]) || null; e.inscr = (!h.error && h.data) || [];
    }catch(err2){ e.semInscr = true; e.prog = null; e.inscr = []; }
    // portal do influenciador e financeiro (migração 019)
    try{ const g = await q("influ_pagamentos").order("competencia", {ascending:false}).limit(5000); e.semFin = !!g.error; e.pag = (!g.error && g.data) || []; }
    catch(err3){ e.semFin = true; e.pag = []; }
    await statusShop();
  }catch(err){ e.erro = (err && err.message) || "erro"; }
  e.carregando = false; e.carregado = true;
  if(box && ctx.pubId() === pid) render(box);
}

/* ---------- regras de entrega ---------- */
// um post conta para a campanha se estiver no período, tiver pelo menos uma hashtag da campanha ou a menção à marca,
// e (se a campanha exigir) citar o cupom do influenciador
function postsDaCampanha(c, inf){
  const e = E(), h = new Set((c.hashtags || []).map(limpaTag)), men = arroba(c.mencao), cup = cupomOk(inf.cupom).toLowerCase();
  return e.posts.filter(p => {
    if(p.instagram !== inf.instagram) return false;
    const dia = String(p.dia).slice(0, 10); if(dia < c.inicio || dia > c.fim) return false;
    const leg = String(p.legenda || "").toLowerCase();
    const temTag = tagsDe(leg).some(t => h.has(t)), temMen = men && new RegExp("@" + men.replace(/\./g, "\\.") + "(?![\\w.])").test(leg);
    if(!(temTag || temMen)) return false;
    if(c.exige_cupom && !leg.includes(cup)) return false;
    return true;
  }).sort((a, b) => String(b.dia).localeCompare(String(a.dia)));
}
const fase = c => { const h = hojeIso(); return h < c.inicio ? "agendada" : h > c.fim ? "encerrada" : "andamento"; };
const FASE = {agendada:["Agendada","accent"], andamento:["Em andamento","warn"], encerrada:["Encerrada",""]};
function entrega(c, inf){
  const ps = postsDaCampanha(c, inf), n = ps.length, min = +c.posts_minimos || 1, f = fase(c);
  const sit = n >= min ? "cumpriu" : f === "encerrada" ? "nao" : f === "agendada" ? "aguarda" : "pendente";
  const eng = ps.reduce((s, p) => s + (+p.curt || 0) + (+p.coment || 0), 0);
  return {ps, n, min, sit, eng};
}
const SIT = {cumpriu:["Cumpriu","ok"], pendente:["Pendente","warn"], nao:["Não cumpriu","bad"], aguarda:["Aguardando início",""]};
const chipSit = s => `<span class="chip ${SIT[s][1]}">${SIT[s][0]}</span>`;
const infDe = id => E().inf.find(i => i.id === id);
const participantes = c => (c.participantes || []).map(infDe).filter(Boolean);

/* ---------- vendas ---------- */
function vendasPeriodo(){
  const e = E(); if(e.periodo === "tudo") return e.vendas;
  const ini = somaDias(hojeIso(), -(+e.periodo));
  return e.vendas.filter(v => String(v.dia) >= ini);
}
function porCupom(lista){
  const m = {}; lista.forEach(v => { const k = cupomOk(v.cupom); (m[k] = m[k] || {pedidos:0, valor:0}); m[k].pedidos++; m[k].valor += +v.valor_centavos || 0; });
  return m;
}

/* ---------- tela ---------- */
const nomeCliente = () => (ctx.pub() || {}).nome || "sua empresa";
const secHead = (n, h, sub) => `<header class="sv-sec-h"><span class="sv-n">${n}</span><div><h3>${h}</h3>${sub ? `<p class="note">${sub}</p>` : ""}</div></header>`;
const head = (h, sub, acoes) => `<div class="result-head sv-head"><div class="sv-tit"><h2>${h}</h2><p class="note">${sub}</p></div>${acoes ? `<div class="actions">${acoes}</div>` : ""}</div>`;
const card = (k, v, nota) => `<div class="card"><span class="k">${k}</span><span class="v">${v}</span>${nota ? `<span class="note">${nota}</span>` : ""}</div>`;
const vazio = t => `<div class="sv-vazio">${t}</div>`;
const novas = () => E().inscr.filter(x => x.status === "nova").length;
const navHtml = () => `<nav class="sv-nav" aria-label="Seções">${SECOES.map(([k, n]) => `<button type="button" data-innav="${k}" aria-current="${secao() === k ? "page" : "false"}">${n}${k === "inscricoes" && novas() ? ` (${novas()})` : ""}</button>`).join("")}</nav>`;
const aviso = () => { const e = E(); return e.erro ? `<div class="sv-aviso bad">Não foi possível carregar os dados do módulo.${ctx.admin() ? " Confira se a migração 016_influenciadores.sql foi rodada no Supabase." : ""}</div>` : e.msg ? `<div class="sv-aviso ${e.msg[1]}">${esc(e.msg[0])}</div>` : ""; };
const igLink = h => `<a class="in-ig" href="https://www.instagram.com/${encodeURIComponent(h)}/" target="_blank" rel="noopener">@${esc(h)}</a>`;

function render(b){
  box = b; const e = E();
  if(!e.carregado) carregar();
  const s = secao();
  const corpo = !e.carregado ? vazio("Carregando…") : s === "influ" ? telaInf() : s === "campanhas" ? (e.campSel ? telaCampanha() : telaCampanhas()) : s === "vendas" ? telaVendas() : s === "inscricoes" ? telaInscricoes() : s === "financeiro" ? telaFin() : telaVisao();
  box.innerHTML = `<div class="sv in-mod">${navHtml()}${aviso()}${corpo}</div>`;
  ligar();
}
function vai(sec, extra){ const e = E(); Object.assign(e, {editInf:null, editCamp:null, campSel:null, confirma:null, msg:null}, extra || {}); if(document.documentElement.dataset.insec === sec) render(box); else { pelaTela = true; document.documentElement.dataset.insec = sec; } window.scrollTo(0, 0); }

/* Visão geral */
function telaVisao(){
  const e = E(), ativos = e.inf.filter(i => i.status === "ativo"), emAnd = e.camp.filter(c => fase(c) === "andamento");
  const vp = vendasPeriodo(), pc = porCupom(vp), cupons = new Set(e.inf.map(i => cupomOk(i.cupom)));
  const dosInf = vp.filter(v => cupons.has(cupomOk(v.cupom))), receita = dosInf.reduce((s, v) => s + (+v.valor_centavos || 0), 0);
  const postsCamp = emAnd.reduce((s, c) => s + participantes(c).reduce((t, i) => t + entrega(c, i).n, 0), 0);
  if(!e.inf.length) return head("Influenciadores", `Cupons, campanhas e entregas · ${esc(nomeCliente())}`) + comoComeca();
  const rank = e.inf.map(i => {
    const v = pc[cupomOk(i.cupom)] || {pedidos:0, valor:0}, pf = (e.perfis[i.instagram] || {}).dados || {};
    const camps = e.camp.filter(c => (c.participantes || []).includes(i.id) && fase(c) !== "agendada");
    const ent = camps.map(c => entrega(c, i)), cumpriu = ent.filter(x => x.sit === "cumpriu").length, devendo = ent.filter(x => x.sit === "pendente" || x.sit === "nao").length;
    return {i, v, seg: pf.seguidores, posts: ent.reduce((s, x) => s + x.n, 0), eng: ent.reduce((s, x) => s + x.eng, 0), cumpriu, devendo, com: Math.round(v.valor * (+i.comissao_pct || 0) / 100)};
  }).sort((a, b) => b.v.valor - a.v.valor || b.eng - a.eng);
  const per = {"30":"últimos 30 dias", "90":"últimos 90 dias", "tudo":"todo o período"}[e.periodo];
  return head("Visão geral", `Influenciadores, campanhas e vendas por cupom · ${esc(nomeCliente())}`, periodoSel())
    + (novas() ? `<button type="button" class="in-alerta" data-ir="inscricoes"><b>${novas()} ${novas() === 1 ? "inscrição nova aguardando" : "inscrições novas aguardando"} aprovação</b><span>Ver inscrições →</span></button>` : "")
    + `<div class="cards">${card("Influenciadores ativos", ativos.length, `${e.inf.length - ativos.length} ${e.inf.length - ativos.length === 1 ? "pausado" : "pausados"}`)}${card("Campanhas em andamento", emAnd.length, `${e.camp.length} no total`)}${card("Posts de campanha", postsCamp, "nas campanhas em andamento")}${card("Pedidos com cupom", num(dosInf.length), per)}${card("Receita com cupom", brl(receita), per)}</div>`
    + (emAnd.length ? `<div class="panel section"><div><h3>Campanhas em andamento</h3><p class="note">Quem já entregou o combinado em cada campanha.</p></div><div class="in-camps">${emAnd.map(c => {
        const ps = participantes(c), ent = ps.map(i => entrega(c, i)), ok = ent.filter(x => x.sit === "cumpriu").length;
        const pct = ps.length ? Math.round(ok / ps.length * 100) : 0;
        return `<button type="button" class="in-camp" data-incamp="${esc(c.id)}"><span class="in-camp-t"><b>${esc(c.nome)}</b><small>${fmtCurta(c.inicio)} a ${fmtCurta(c.fim)} · ${(c.hashtags || []).map(t => "#" + esc(t)).join(" ")}</small></span>
          <span class="in-barra" role="img" aria-label="${ok} de ${ps.length} cumpriram"><i style="width:${pct}%"></i></span><span class="in-camp-n"><b>${ok} de ${ps.length}</b> cumpriram</span></button>`; }).join("")}</div></div>` : "")
    + `<div class="panel section"><div><h3>Ranking de influenciadores</h3><p class="note">Ordenado pela receita dos pedidos com o cupom de cada um (${per}). Entregas contam as campanhas já iniciadas.</p></div>
      <div class="tablebox"><table class="sv-tab in-tab"><thead><tr><th>#</th><th>Influenciador</th><th>Cupom</th><th class="num">Seguidores</th><th class="num">Posts de campanha</th><th class="num">Engajamento</th><th>Entregas</th><th class="num">Pedidos</th><th class="num">Receita</th><th class="num">Comissão</th></tr></thead><tbody>
      ${rank.map((r, k) => `<tr><td data-l="#">${k + 1}º</td><td data-l="Influenciador" class="sv-cli"><b>${esc(r.i.nome)}</b><small>${igLink(r.i.instagram)}${r.i.status === "pausado" ? " · pausado" : ""}</small></td><td data-l="Cupom"><code class="in-cupom">${esc(r.i.cupom)}</code></td>
        <td data-l="Seguidores" class="num">${r.seg ? compacto(r.seg) : "—"}</td><td data-l="Posts de campanha" class="num">${r.posts}</td><td data-l="Engajamento" class="num">${num(r.eng)}</td>
        <td data-l="Entregas">${r.cumpriu + r.devendo ? `<span class="chip ${r.devendo ? "warn" : "ok"}">${r.cumpriu} de ${r.cumpriu + r.devendo}</span>` : "—"}</td>
        <td data-l="Pedidos" class="num">${num(r.v.pedidos)}</td><td data-l="Receita" class="num"><b>${brl(r.v.valor)}</b></td><td data-l="Comissão" class="num">${r.i.comissao_pct ? brl(r.com) : "—"}</td></tr>`).join("")}
      </tbody></table></div></div>`;
}
function periodoSel(){ const e = E(); return `<label class="sv-anosel">Vendas <select id="in-per" class="in">${[["30","Últimos 30 dias"],["90","Últimos 90 dias"],["tudo","Todo o período"]].map(([v, n]) => `<option value="${v}"${e.periodo === v ? " selected" : ""}>${n}</option>`).join("")}</select></label>`; }
function comoComeca(){
  return `<div class="panel sv-folha">
    <section class="sv-bloco">${secHead(1, "Cadastre os influenciadores", "Nome, @ do Instagram (conta profissional), cupom de desconto e comissão.")}<div class="in-pad"><button type="button" class="btn primary" data-ir="influ" data-novo="1">Cadastrar influenciador</button></div></section>
    <section class="sv-bloco">${secHead(2, "Crie a campanha", "Período, hashtags e menção à marca que contam como entrega, mínimo de posts e participantes.")}</section>
    <section class="sv-bloco">${secHead(3, "Acompanhe as entregas", "Todo dia a coleta do Social Listening lê os posts públicos de cada influenciador e confere com a campanha.")}</section>
    <section class="sv-bloco">${secHead(4, "Importe as vendas", "Envie a planilha de pedidos da loja (CSV ou Excel) para ver pedidos, receita e comissão de cada cupom.")}</section></div>`;
}

/* Influenciadores */
function telaInf(){
  const e = E(), q = e.busca.trim().toLowerCase();
  const lista = e.inf.filter(i => !q || [i.nome, i.instagram, i.cupom, i.email].join(" ").toLowerCase().includes(q));
  const ult = {}; e.posts.forEach(p => { if(!ult[p.instagram] || p.dia > ult[p.instagram]) ult[p.instagram] = p.dia; });
  return head("Influenciadores", `${e.inf.length} ${e.inf.length === 1 ? "cadastrado" : "cadastrados"} · ${esc(nomeCliente())}`, `${!e.semFin && e.inf.some(i => i.portal) ? `<button type="button" class="btn" id="in-copiaportal">Copiar link do portal</button>` : ""}<button type="button" class="btn primary" id="in-novo">Novo influenciador</button>`)
    + (e.editInf ? formInf() : "")
    + (!e.inf.length ? (e.editInf ? "" : vazio("Nenhum influenciador ainda. Cadastre o primeiro em Novo influenciador."))
      : `<div class="sv-filtros"><input id="in-busca" class="in" type="search" placeholder="Buscar por nome, @, cupom ou e-mail" value="${esc(e.busca)}" aria-label="Buscar"></div>
      ${!lista.length ? vazio("Nada encontrado com essa busca.") : `<div class="tablebox"><table class="sv-tab in-tab"><thead><tr><th>Influenciador</th><th>Cupom</th><th class="num">Comissão</th><th class="num">Seguidores</th><th>Último post</th><th>Coleta</th><th>Status</th><th></th></tr></thead><tbody>
      ${lista.map(i => { const pf = e.perfis[i.instagram], d = (pf && pf.dados) || {};
        const col = !pf ? `<span class="sv-mail">Aguardando 1ª coleta</span>` : pf.erro ? `<span class="sv-mail in-bad" title="${esc(pf.erro)}">Não coletado</span>` : `<span class="sv-mail ok">${fmtCurta(String(pf.coletado_em).slice(0, 10))}</span>`;
        return `<tr><td data-l="Influenciador" class="sv-cli"><b>${esc(i.nome)}</b><small>${igLink(i.instagram)}${i.email ? " · " + esc(i.email) : ""}</small>${i.portal ? `<small class="in-portal${i.user_id ? " ok" : ""}">${i.user_id ? "Usa o portal" : "Portal liberado · ainda não entrou"}</small>` : ""}</td>
        <td data-l="Cupom"><code class="in-cupom">${esc(i.cupom)}</code>${i.desconto ? `<small>${esc(i.desconto)} de desconto</small>` : ""}${seloCupom(i)}</td><td data-l="Comissão" class="num">${i.comissao_pct ? (+i.comissao_pct).toLocaleString("pt-BR") + "%" : "—"}</td>
        <td data-l="Seguidores" class="num">${d.seguidores ? compacto(d.seguidores) : "—"}</td><td data-l="Último post">${ult[i.instagram] ? fmtData(ult[i.instagram]) : "—"}</td><td data-l="Coleta">${col}</td>
        <td data-l="Status"><span class="chip ${i.status === "ativo" ? "ok" : ""}">${i.status === "ativo" ? "Ativo" : "Pausado"}</span></td>
        <td class="sv-bt"><button type="button" class="btn sm" data-ined="${esc(i.id)}">Editar</button></td></tr>`; }).join("")}</tbody></table></div>`}`);
}
function formInf(){
  const e = E(), i = e.editInf === "novo" ? {status:"ativo", comissao_pct:0} : infDe(e.editInf) || {};
  const f = (id, rot, val, extra, cls) => `<div class="sv-f ${cls || "c2"}"><label for="in-${id}">${rot}</label><input id="in-${id}" class="in" value="${esc(val ?? "")}" ${extra || ""}></div>`;
  return `<form class="panel sv-folha in-form" id="in-finf" novalidate autocomplete="off">
    <section class="sv-bloco">${secHead(e.editInf === "novo" ? "+" : "✎", e.editInf === "novo" ? "Novo influenciador" : esc(i.nome), "O @ precisa ser de uma conta profissional (Criador ou Empresa) e pública, para a coleta funcionar.")}
    <div class="sv-grade">
      ${f("nome", 'Nome <span class="ob">*</span>', i.nome, 'maxlength="120" required', "c3 mfull")}${f("instagram", '@ do Instagram <span class="ob">*</span>', i.instagram ? "@" + i.instagram : "", 'maxlength="60" placeholder="@perfil" required autocapitalize="off"', "c3 mfull")}
      ${f("email", "E-mail", i.email, 'type="email" maxlength="120"', "c3 mfull")}${f("telefone", "WhatsApp", i.telefone, 'inputmode="tel" maxlength="20" placeholder="(11) 99999-9999"', "c3 mfull")}
      ${f("cupom", 'Cupom <span class="ob">*</span>', i.cupom, 'maxlength="40" placeholder="MARIA10" required autocapitalize="characters"')}${f("desconto", lojaCupom() ? `Desconto (10% ou R$ 20) · vai para a ${lojaCupom().nome}` : "Desconto para o cliente", i.desconto, 'maxlength="30" placeholder="10%"')}${f("comissao", "Comissão sobre vendas (%)", i.comissao_pct ? String(i.comissao_pct).replace(".", ",") : "", 'inputmode="decimal" maxlength="6" placeholder="0"')}
      <div class="sv-f c2"><label for="in-status">Status</label><select id="in-status" class="in"><option value="ativo"${i.status !== "pausado" ? " selected" : ""}>Ativo</option><option value="pausado"${i.status === "pausado" ? " selected" : ""}>Pausado (não coleta)</option></select></div>
      ${e.semFin ? "" : `<div class="sv-f c6 mfull"><label class="in-chkportal"><input type="checkbox" id="in-portal"${i.portal ? " checked" : ""}><span><b>Acesso ao portal do influenciador</b><small>Com o e-mail acima, ${esc(String(i.nome || "o influenciador").split(" ")[0])} cria a senha em <code>${esc(linkPortal())}</code> e acompanha vendas, comissão, Instagram, campanhas e pagamentos. Vê só os próprios dados.${i.portal && i.user_id ? " · Já entrou no portal." : ""}</small></span></label></div>`}
      <div class="sv-f c4 mfull"><label for="in-obs">Observações</label><input id="in-obs" class="in" maxlength="300" value="${esc(i.obs || "")}" placeholder="Nicho, contrato, forma de pagamento…"></div>
    </div></section>
    <div class="sv-cfg-acoes"><button type="submit" class="btn primary">${e.editInf === "novo" ? "Cadastrar" : "Salvar alterações"}</button><button type="button" class="btn" data-incancela="1">Cancelar</button>
      ${e.editInf !== "novo" ? (e.confirma === i.id ? `<button type="button" class="btn danger" data-inexclui="${esc(i.id)}" data-ok="1">Confirmar exclusão</button>` : `<button type="button" class="btn sv-excluir" data-inexclui="${esc(i.id)}">Excluir</button>`) : ""}
      <div id="in-fmsg"></div></div></form>`;
}

/* Inscrições: programa (página pública) e aprovação em um clique */
const linkPagina = () => { const base = String((window.SMARTREE_CONFIG || {}).dominioBase || "").trim(); const pid = ctx.pubId(); return base && pid && pid !== "demo" ? `https://${pid}.${base}/inscricao` : `${location.origin}/inscricao?p=${encodeURIComponent(pid || "")}`; };
const linkPortal = () => ctx.pubId() === "demo" ? `${location.origin}/parceiro?demo=1` : linkPagina().replace("/inscricao", "/parceiro");
const semAcento = t => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
function sugerirCupom(nome){
  const e = E(), suf = cupomOk((e.prog && e.prog.cupom_sufixo) || "10").replace(/[^A-Z0-9_-]/g, "");
  const base = cupomOk(semAcento(String(nome || "").trim().split(/\s+/)[0])).replace(/[^A-Z0-9]/g, "").slice(0, 20) || "CUPOM";
  const usados = new Set(e.inf.map(i => cupomOk(i.cupom)));
  let c = base + suf, k = 2; while(usados.has(c)) c = base + k++ + suf;
  return c;
}
function telaInscricoes(){
  const e = E(), P = e.prog, link = linkPagina();
  if(e.semInscr) return head("Inscrições", esc(nomeCliente())) + `<div class="sv-aviso bad">As inscrições ainda não estão ativas no banco.${ctx.admin() ? " Rode a migração 017_influ_inscricoes.sql no Supabase." : " Fale com a SmarTree."}</div>`;
  const cont = k => e.inscr.filter(x => x.status === k).length, lista = e.inscr.filter(x => x.status === e.filtroIns);
  return head(e.editProg || !P ? "Página de inscrição" : "Inscrições", P ? `${esc(P.nome)} · página ${P.aberto ? "aberta" : "fechada"} para novas inscrições` : "Monte a página a partir do modelo padrão e abra para inscrições",
      P ? `<button type="button" class="btn" id="in-copialink">Copiar link da página</button><a class="btn" href="${esc(link)}" target="_blank" rel="noopener">Abrir página</a>${ehMaster() ? `<button type="button" class="btn" id="in-editprog">Editar página</button>` : ""}` : "")
    + ((!P || e.editProg) && ehMaster() ? formProg() : !P ? `<div class="sv-aviso">A página de inscrição ainda não foi criada. Peça ao usuário Master da sua empresa para montar a página.</div>` : `<div class="panel in-link"><span class="chip ${P.aberto ? "ok" : ""}">${P.aberto ? "Inscrições abertas" : "Inscrições fechadas"}</span><code>${esc(link)}</code><span class="note">Coloque esse link no site, na bio do Instagram ou envie para os candidatos.</span></div>`)
    + (P && !e.editProg ? `<div class="sv-filtros"><div class="an-dsem" role="group" aria-label="Filtro">${[["nova","Novas"],["aprovada","Aprovadas"],["recusada","Recusadas"]].map(([k, n]) => `<button type="button" class="btn sm" data-infil="${k}" aria-pressed="${e.filtroIns === k}">${n} (${cont(k)})</button>`).join("")}</div></div>
      ${!lista.length ? vazio(e.filtroIns === "nova" ? "Nenhuma inscrição nova. Quando alguém se inscrever pela página, aparece aqui." : "Nada por aqui ainda.") : `<div class="in-ents">${lista.map(cardInscr).join("")}</div>`}` : "");
}
function cardInscr(x){
  const e = E(), P = e.prog || {}, nova = x.status === "nova", sg = e.sugest[x.id] || (e.sugest[x.id] = sugerirCupom(x.nome));
  const ja = e.inf.find(i => i.instagram === x.instagram), quando = String(x.criado_em || "").slice(0, 10);
  return `<article class="panel in-ent in-ins" data-insid="${esc(x.id)}"><header><div class="sv-cli"><b>${esc(x.nome)}</b><small>${igLink(x.instagram)}${x.cidade || x.uf ? " · " + esc([x.cidade, x.uf].filter(Boolean).join("/")) : ""}</small></div>
    <span class="chip ${nova ? "warn" : x.status === "aprovada" ? "ok" : ""}">${nova ? "Nova" : x.status === "aprovada" ? "Aprovada" : "Recusada"}</span></header>
    <p class="in-ins-c">${esc(x.email)}${x.telefone ? ` · ${esc(x.telefone)}` : ""} · ${fmtData(quando)}</p>
    ${x.motivo ? `<p class="in-ins-m">“${esc(x.motivo)}”</p>` : ""}
    ${nova ? (ja ? `<div class="sv-aviso">@${esc(x.instagram)} já está cadastrado como influenciador.</div><div class="in-ins-acoes"><button type="button" class="btn sm" data-inrec="${esc(x.id)}">Arquivar como recusada</button></div>`
      : `<div class="in-ins-f"><label>Cupom<input class="in" data-incup="${esc(x.id)}" value="${esc(sg)}" maxlength="40" autocapitalize="characters"></label><label>Desconto<input class="in" data-indesc="${esc(x.id)}" value="${esc(P.desconto || "")}" maxlength="30" placeholder="10%"></label><label>Comissão (%)<input class="in" data-incom="${esc(x.id)}" value="${P.comissao_pct ? String(P.comissao_pct).replace(".", ",") : ""}" inputmode="decimal" maxlength="6" placeholder="0"></label></div>
      <div class="in-ins-acoes"><button type="button" class="btn primary sm" data-inapr="${esc(x.id)}">Aprovar</button><button type="button" class="btn sm" data-inrec="${esc(x.id)}">Recusar</button><span class="in-ins-msg" data-inmsg="${esc(x.id)}"></span></div>`)
    : x.status === "aprovada" && x.influenciador_id && infDe(x.influenciador_id) ? `<p class="in-ins-c">Cupom <code class="in-cupom">${esc(infDe(x.influenciador_id).cupom)}</code></p>` : ""}
  </article>`;
}
const ehMaster = () => ["admin","master"].includes(ctx.perfil());
// modelo padrão da página: o Master parte dele e ajusta ao produto
function modeloPagina(){
  const n = nomeCliente();
  return {nome: "Programa de embaixadores " + n, aberto: false, cupom_sufixo: "10", desconto: "10%", comissao_pct: 0,
    texto: `Você cria conteúdo e já usa ${n}? Entre para o programa e ganhe um cupom exclusivo para os seus seguidores, comissão sobre as vendas e novidades em primeira mão.`,
    regulamento: "1. Podem participar maiores de 18 anos com perfil profissional e público no Instagram.\n2. O cupom é pessoal e não pode ser divulgado em sites de cupons.\n3. A comissão é calculada sobre os pedidos pagos com o seu cupom.\n4. A marca pode encerrar a participação a qualquer momento.",
    pagina: {titulo: "Faça parte do nosso time de embaixadores", cta: "Quero participar", cor: "", banner: "", formTitulo: "Faça sua inscrição", beneficiosTitulo: "O que você ganha",
      beneficios: [{t: "Cupom exclusivo", x: "Um código com o seu nome para os seus seguidores comprarem com desconto."}, {t: "Comissão sobre vendas", x: "Você ganha uma parte de cada pedido feito com o seu cupom."}, {t: "Lançamentos antes", x: "Receba as novidades antes de todo mundo."}],
      passos: [{t: "Inscreva-se", x: "Preencha o formulário com o seu @ do Instagram."}, {t: "Aprovação", x: "A equipe avalia o seu perfil e envia o seu cupom."}, {t: "Divulgue", x: "Publique com o seu cupom e acompanhe os resultados."}],
      faq: [{t: "Preciso ter muitos seguidores?", x: "Não. Avaliamos o seu conteúdo e a sua relação com a marca, não só o número de seguidores."}, {t: "Quanto tempo leva a aprovação?", x: "Respondemos em poucos dias pelo e-mail ou WhatsApp informado."}]}};
}
const LIM = {beneficios: 4, passos: 3, faq: 6};
function formProg(){
  const e = E(), base = modeloPagina(), P = e.prog ? {...base, ...e.prog, pagina: {...base.pagina, ...((e.prog && e.prog.pagina) || {})}} : base, G = P.pagina;
  const marca = (ctx.pub() || {}).marca || {}, corMarca = /^#[0-9a-f]{6}$/i.test(marca.cor || "") ? marca.cor : "#1F6B45";
  const pares = (k, tit, rotT, rotX) => { const arr = G[k] || []; return Array.from({length: LIM[k]}, (_, i) => { const it = arr[i] || {};
    return `<div class="in-par"><span class="in-par-n">${i + 1}</span><input class="in" data-pg="${k}.${i}.t" maxlength="80" value="${esc(it.t || "")}" placeholder="${esc(rotT)}"><textarea class="in" data-pg="${k}.${i}.x" maxlength="${k === "faq" ? 500 : 220}" rows="2" placeholder="${esc(rotX)}">${esc(it.x || "")}</textarea></div>`; }).join(""); };
  return `<div class="in-editor"><form class="panel sv-folha in-form" id="in-fprog" novalidate autocomplete="off">
    <section class="sv-bloco">${secHead(1, "Programa", "Nome interno e se a página está recebendo inscrições.")}<div class="sv-grade">
      <div class="sv-f c4 mfull"><label for="in-pnome">Nome do programa <span class="ob">*</span></label><input id="in-pnome" class="in" maxlength="80" value="${esc(P.nome || "")}"></div>
      <div class="sv-f c2 mfull"><label>&nbsp;</label><div class="sv-chk"><label><input type="checkbox" id="in-paberto" ${P.aberto ? "checked" : ""}> Inscrições abertas</label></div></div></div></section>
    <section class="sv-bloco">${secHead(2, "Banner", "A primeira coisa que o candidato vê. Use uma foto do produto ou de alguém usando.")}<div class="sv-grade">
      <div class="sv-f c6"><label for="in-gtit">Título</label><input id="in-gtit" class="in" data-pg="titulo" maxlength="90" value="${esc(G.titulo || "")}"></div>
      <div class="sv-f c6"><label for="in-ptexto">Chamada</label><textarea id="in-ptexto" class="in" maxlength="400" rows="3">${esc(P.texto || "")}</textarea></div>
      <div class="sv-f c2 mfull"><label for="in-gcta">Texto do botão</label><input id="in-gcta" class="in" data-pg="cta" maxlength="30" value="${esc(G.cta || "")}"></div>
      <div class="sv-f c2 mfull"><label for="in-gcor">Cor de destaque</label><div class="in-cor"><input type="color" id="in-gcor" value="${esc(/^#[0-9a-f]{6}$/i.test(G.cor || "") ? G.cor : corMarca)}"><button type="button" class="sv-lnk" id="in-cormarca">Usar a cor da marca</button></div><input type="hidden" data-pg="cor" id="in-gcorv" value="${esc(G.cor || "")}"></div>
      <div class="sv-f c6"><label>Imagem do banner</label><div class="in-banner">${G.banner ? `<img src="${esc(G.banner)}" alt="" id="in-bprev">` : `<span class="in-bvazio" id="in-bprev">Sem imagem: o banner usa a cor de destaque</span>`}
        <label class="in-arq"><input type="file" id="in-bfile" accept="image/jpeg,image/png,image/webp"><span class="btn sm">${G.banner ? "Trocar imagem" : "Enviar imagem"}</span></label><button type="button" class="sv-lnk" id="in-bdel" ${G.banner ? "" : "hidden"}>Remover</button>
        <span class="note">Foto na horizontal, de preferência 1920 × 800 px. A página escurece a foto para o texto aparecer.</span></div><input type="hidden" data-pg="banner" id="in-gban" value="${esc(G.banner || "")}"><div id="in-bmsg"></div></div></div></section>
    <section class="sv-bloco">${secHead(3, "Benefícios", "Até 4. Deixe em branco o que não quiser mostrar.")}<div class="in-pad"><div class="sv-f"><label for="in-gbt">Título da seção</label><input id="in-gbt" class="in" data-pg="beneficiosTitulo" maxlength="60" value="${esc(G.beneficiosTitulo || "")}"></div>${pares("beneficios", "", "Benefício", "Explique em uma frase")}</div></section>
    <section class="sv-bloco">${secHead(4, "Como funciona", "Os passos até o candidato começar a divulgar.")}<div class="in-pad">${pares("passos", "", "Passo", "O que acontece")}</div></section>
    <section class="sv-bloco">${secHead(5, "Formulário e regulamento", "O formulário é padrão: nome, @, e-mail, WhatsApp, cidade e motivo.")}<div class="sv-grade">
      <div class="sv-f c3 mfull"><label for="in-gft">Título do formulário</label><input id="in-gft" class="in" data-pg="formTitulo" maxlength="60" value="${esc(G.formTitulo || "")}"></div>
      <div class="sv-f c6"><label for="in-preg">Regulamento</label><textarea id="in-preg" class="in" maxlength="8000" rows="5">${esc(P.regulamento || "")}</textarea></div></div></section>
    <section class="sv-bloco">${secHead(6, "Perguntas frequentes", "Até 6. Deixe em branco o que não quiser mostrar.")}<div class="in-pad">${pares("faq", "", "Pergunta", "Resposta")}</div></section>
    <section class="sv-bloco">${secHead(7, "Padrões da aprovação", "Já vêm preenchidos ao aprovar; dá para mudar em cada inscrição.")}<div class="sv-grade">
      <div class="sv-f c2"><label for="in-psuf">Final do cupom</label><input id="in-psuf" class="in" maxlength="10" value="${esc(P.cupom_sufixo || "")}" autocapitalize="characters"><span class="note">Primeiro nome + final: MARINA${esc(cupomOk(P.cupom_sufixo || "10"))}</span></div>
      <div class="sv-f c2"><label for="in-pdesc">Desconto</label><input id="in-pdesc" class="in" maxlength="30" value="${esc(P.desconto || "")}" placeholder="10%"></div>
      <div class="sv-f c2"><label for="in-pcom">Comissão (%)</label><input id="in-pcom" class="in" maxlength="6" inputmode="decimal" value="${P.comissao_pct ? String(P.comissao_pct).replace(".", ",") : ""}" placeholder="0"></div></div></section>
    <div class="sv-cfg-acoes"><button type="submit" class="btn primary">Salvar página</button>${e.prog ? `<button type="button" class="btn" data-inprogcancela="1">Cancelar</button>` : ""}<div id="in-fmsg"></div></div></form>
    <aside class="in-prev"><div class="in-prev-bar"><b>Prévia</b><div class="an-dsem" role="group" aria-label="Tamanho da prévia"><button type="button" class="btn sm" data-inprevtam="cel" aria-pressed="true">Celular</button><button type="button" class="btn sm" data-inprevtam="desk" aria-pressed="false">Computador</button></div></div>
      <div class="in-prev-moldura cel" id="in-prevm"><iframe id="in-previa" title="Prévia da página de inscrição" src="inscricao?previa=1"></iframe></div></aside></div>`;
}
// junta o rascunho do formulário no mesmo formato que fica salvo
function coletarProg(form){
  const v = id => { const x = form.querySelector("#in-" + id); return x ? (x.value || "").trim() : ""; };
  const pagina = {beneficios: [], passos: [], faq: []};
  form.querySelectorAll("[data-pg]").forEach(el => {
    const ks = el.dataset.pg.split("."), val = (el.value || "").trim();
    if(ks.length === 1) pagina[ks[0]] = val;
    else { const arr = pagina[ks[0]], i = +ks[1]; arr[i] = arr[i] || {t: "", x: ""}; arr[i][ks[2]] = val; }
  });
  ["beneficios", "passos", "faq"].forEach(k => { pagina[k] = pagina[k].filter(it => it && (it.t || it.x)); });
  return {nome: v("pnome"), texto: v("ptexto") || null, regulamento: v("preg") || null, aberto: form.querySelector("#in-paberto").checked,
    cupom_sufixo: cupomOk(v("psuf")).replace(/[^A-Z0-9_-]/g, "") || "10", desconto: v("pdesc") || null, comissao_pct: Math.min(100, Math.max(0, parseFloat(v("pcom").replace(",", ".")) || 0)), pagina};
}
let bannerLocal = "";   // imagem escolhida mas ainda não enviada (só na prévia)
function enviarPrevia(form){
  const ifr = box && box.querySelector("#in-previa"); if(!ifr || !ifr.contentWindow) return;
  const d = coletarProg(form); if(bannerLocal && !d.pagina.banner) d.pagina.banner = bannerLocal;
  const pub = ctx.pub() || {};
  ifr.contentWindow.postMessage({tipo: "smartree-previa", dados: {nome: nomeCliente(), marca: pub.marca || {}, programa: {...d, aberto: true}}}, location.origin);
}
async function prepararBanner(file){
  const img = await new Promise((ok, falha) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => falha(new Error("Não foi possível ler a imagem.")); i.src = URL.createObjectURL(file); });
  const larg = Math.min(1920, img.naturalWidth), alt = Math.round(img.naturalHeight * larg / img.naturalWidth);
  const cv = document.createElement("canvas"); cv.width = larg; cv.height = alt; cv.getContext("2d").drawImage(img, 0, 0, larg, alt);
  const blob = await new Promise(ok => cv.toBlob(ok, "image/jpeg", 0.85));
  return {blob, aviso: img.naturalWidth < 1200 ? "A imagem é pequena (menos de 1200 px de largura) e pode ficar borrada em telas grandes." : img.naturalHeight > img.naturalWidth ? "A imagem está na vertical; no banner ela será cortada. Prefira uma foto na horizontal." : ""};
}
async function salvarProg(form){
  const e = E(), m = form.querySelector("#in-fmsg"), d = coletarProg(form);
  if(!d.nome){ m.innerHTML = `<div class="sv-aviso bad">Informe o nome do programa.</div>`; return; }
  if(bannerLocal && !d.pagina.banner){ m.innerHTML = `<div class="sv-aviso bad">A imagem do banner ainda não foi enviada. Escolha a imagem de novo ou remova.</div>`; return; }
  const r = await ctx.sb.from("influ_programa").upsert({publisher_id: ctx.pubId(), ...d, atualizado_em: new Date().toISOString()}, {onConflict: "publisher_id"});
  if(r.error){ m.innerHTML = `<div class="sv-aviso bad">Não foi possível salvar. ${esc(/row-level|policy|permission/i.test(r.error.message || "") ? "Só o perfil Master altera a página." : r.error.message || "")}</div>`; return; }
  bannerLocal = ""; e.editProg = false; e.sugest = {}; e.msg = [d.aberto ? "Página salva e aberta para inscrições." : "Página salva. Ela está fechada; marque Inscrições abertas quando quiser receber candidatos.", "ok"];
  await carregar(true);
}
function ligarEditor(){
  const fp = box.querySelector("#in-fprog"); if(!fp) return;
  const e = E(); let t = null;
  const atualiza = () => { clearTimeout(t); t = setTimeout(() => enviarPrevia(fp), 150); };
  fp.addEventListener("input", atualiza); fp.addEventListener("change", atualiza);
  const cor = fp.querySelector("#in-gcor"), corV = fp.querySelector("#in-gcorv");
  cor.addEventListener("input", () => { corV.value = cor.value; atualiza(); });
  fp.querySelector("#in-cormarca").onclick = () => { const mc = ((ctx.pub() || {}).marca || {}).cor; corV.value = ""; if(/^#[0-9a-f]{6}$/i.test(mc || "")) cor.value = mc; atualiza(); };
  const ban = fp.querySelector("#in-gban"), bmsg = fp.querySelector("#in-bmsg");
  const mostraBanner = src => { const atual = fp.querySelector("#in-bprev"); const novo = src ? Object.assign(document.createElement("img"), {src, alt: "", id: "in-bprev"}) : Object.assign(document.createElement("span"), {className: "in-bvazio", id: "in-bprev", textContent: "Sem imagem: o banner usa a cor de destaque"}); atual.replaceWith(novo); };
  fp.querySelector("#in-bfile").onchange = async ev => {
    const f = ev.target.files[0]; if(!f) return;
    bmsg.innerHTML = `<div class="sv-aviso">Preparando a imagem…</div>`;
    try{
      const {blob, aviso} = await prepararBanner(f);
      if(bannerLocal) URL.revokeObjectURL(bannerLocal);
      bannerLocal = URL.createObjectURL(blob); ban.value = ""; mostraBanner(bannerLocal); fp.querySelector("#in-bdel").hidden = false; atualiza();
      const caminho = `${ctx.pubId()}/banner-${Date.now()}.jpg`;
      const up = await ctx.sb.storage.from("influ-lp").upload(caminho, blob, {contentType: "image/jpeg", upsert: true});
      if(up.error){ bmsg.innerHTML = `<div class="sv-aviso bad">A imagem aparece na prévia, mas não foi enviada: ${esc(String(up.error.message || "erro").replace(/\.+$/, ""))}.</div>`; return; }
      const pu = ctx.sb.storage.from("influ-lp").getPublicUrl(caminho);
      ban.value = (pu && pu.data && pu.data.publicUrl) || ""; bannerLocal = ""; mostraBanner(ban.value); atualiza();
      bmsg.innerHTML = aviso ? `<div class="sv-aviso">${esc(aviso)}</div>` : `<div class="sv-aviso ok">Imagem enviada. Salve a página para publicar.</div>`;
    }catch(err){ bmsg.innerHTML = `<div class="sv-aviso bad">${esc(err.message || "Não foi possível usar essa imagem.")}</div>`; }
  };
  const del = fp.querySelector("#in-bdel"); del.onclick = () => { ban.value = ""; bannerLocal = ""; mostraBanner(""); del.hidden = true; bmsg.innerHTML = ""; atualiza(); };
  box.querySelectorAll("[data-inprevtam]").forEach(b => b.onclick = () => { box.querySelectorAll("[data-inprevtam]").forEach(x => x.setAttribute("aria-pressed", String(x === b))); box.querySelector("#in-prevm").className = "in-prev-moldura " + b.dataset.inprevtam; escala(); });
  const escala = () => { const m = box.querySelector("#in-prevm"), f = box.querySelector("#in-previa"); if(!m || !f) return; const desk = m.classList.contains("desk"), w = desk ? 1280 : 390, k = Math.min(1, m.clientWidth / w); f.style.width = w + "px"; f.style.height = Math.round((desk ? 900 : 760) / k) + "px"; f.style.transform = `scale(${k})`; m.style.height = (desk ? 900 : 760) + "px"; };
  escala(); window.addEventListener("resize", escala);
  e._prevOuvinte && window.removeEventListener("message", e._prevOuvinte);
  e._prevOuvinte = ev => { if(ev.origin === location.origin && ev.data && ev.data.tipo === "smartree-previa-pronta") enviarPrevia(fp); };
  window.addEventListener("message", e._prevOuvinte);
}
async function decidir(id, aprovar){
  const e = E(), x = e.inscr.find(i => i.id === id), msgEl = box.querySelector(`[data-inmsg="${CSS.escape(id)}"]`), agora = new Date().toISOString();
  const falha = t => { if(msgEl) msgEl.innerHTML = `<span class="in-bad">${esc(t)}</span>`; else { e.msg = [t, "bad"]; render(box); } };
  if(!x) return;
  if(!aprovar){
    const r = await ctx.sb.from("influ_inscricoes").update({status: "recusada", decidido_em: agora}).eq("id", id).select().single();
    if(r.error) return falha("Não foi possível recusar agora.");
    e.msg = [`Inscrição de ${x.nome} recusada.`, "ok"]; return carregar(true);
  }
  const val = a => { const el = box.querySelector(`[${a}="${CSS.escape(id)}"]`); return el ? el.value.trim() : ""; };
  const cupom = cupomOk(val("data-incup"));
  if(!/^[A-Z0-9_-]{2,40}$/.test(cupom)) return falha("Cupom inválido: use de 2 a 40 letras, números, - ou _.");
  const dono = e.inf.find(i => cupomOk(i.cupom) === cupom); if(dono) return falha(`O cupom ${cupom} já é de ${dono.nome}.`);
  const r = await ctx.sb.from("influ_influenciadores").insert({publisher_id: ctx.pubId(), nome: x.nome, instagram: x.instagram, email: x.email, telefone: x.telefone || null, cupom,
    desconto: val("data-indesc") || null, comissao_pct: Math.min(100, Math.max(0, parseFloat(val("data-incom").replace(",", ".")) || 0)), status: "ativo",
    obs: [x.cidade && x.uf ? `${x.cidade}/${x.uf}` : x.cidade || x.uf, "Inscrito pela página em " + fmtData(String(x.criado_em).slice(0, 10))].filter(Boolean).join(" · "), atualizado_em: agora}).select().single();
  if(r.error) return falha(/duplicate|unique/i.test(r.error.message || "") ? "Esse @ ou cupom já está cadastrado." : "Não foi possível aprovar agora.");
  await ctx.sb.from("influ_inscricoes").update({status: "aprovada", decidido_em: agora, influenciador_id: r.data && r.data.id}).eq("id", id).select().single();
  const extra = r.data && lojaCupom() ? await cupomNaLoja(r.data.id) : "";
  e.msg = [`${x.nome} aprovado com o cupom ${cupom}.` + (extra || (lojaCupom() ? "" : " Crie esse cupom na loja (ou conecte a loja em Vendas por cupom para criar sozinho).")), /não foi|Não foi|Para criar/.test(extra) ? "bad" : "ok"];
  await carregar(true);
}

/* Campanhas */
function telaCampanhas(){
  const e = E();
  return head("Campanhas", `Hashtags, menção e período que contam como entrega · ${esc(nomeCliente())}`, `<button type="button" class="btn primary" id="in-novacamp" ${e.inf.length ? "" : "disabled title=\"Cadastre um influenciador antes\""}>Nova campanha</button>`)
    + (e.editCamp ? formCamp() : "")
    + (!e.camp.length ? (e.editCamp ? "" : vazio(e.inf.length ? "Nenhuma campanha ainda. Crie a primeira em Nova campanha." : "Cadastre os influenciadores primeiro; depois crie a campanha."))
      : `<div class="tablebox"><table class="sv-tab in-tab"><thead><tr><th>Campanha</th><th>Período</th><th>Conta como entrega</th><th class="num">Participantes</th><th>Cumpriram</th><th>Situação</th><th></th></tr></thead><tbody>
      ${e.camp.map(c => { const ps = participantes(c), ok = ps.filter(i => entrega(c, i).sit === "cumpriu").length, f = fase(c);
        return `<tr><td data-l="Campanha" class="sv-cli"><b>${esc(c.nome)}</b><small>mínimo de ${c.posts_minimos} ${c.posts_minimos == 1 ? "post" : "posts"} por influenciador</small></td><td data-l="Período">${fmtData(c.inicio)} a ${fmtData(c.fim)}</td>
        <td data-l="Conta como entrega">${regraTxt(c)}</td><td data-l="Participantes" class="num">${ps.length}</td>
        <td data-l="Cumpriram">${f === "agendada" ? "—" : `<span class="chip ${ok === ps.length && ps.length ? "ok" : f === "encerrada" ? "bad" : "warn"}">${ok} de ${ps.length}</span>`}</td>
        <td data-l="Situação"><span class="chip ${FASE[f][1]}">${FASE[f][0]}</span></td>
        <td class="sv-bt"><button type="button" class="btn sm" data-incamp="${esc(c.id)}">Abrir</button><button type="button" class="btn sm" data-inedc="${esc(c.id)}">Editar</button></td></tr>`; }).join("")}</tbody></table></div>`);
}
const regraTxt = c => [(c.hashtags || []).map(t => `#${esc(t)}`).join(" "), c.mencao ? `@${esc(c.mencao)}` : ""].filter(Boolean).join(" ou ") + (c.exige_cupom ? " + cupom" : "");
function formCamp(){
  const e = E(), c = e.editCamp === "novo" ? {inicio: hojeIso(), fim: somaDias(hojeIso(), 30), posts_minimos:1, hashtags:[], participantes: e.inf.filter(i => i.status === "ativo").map(i => i.id)} : e.camp.find(x => x.id === e.editCamp) || {};
  const sel = new Set(c.participantes || []);
  return `<form class="panel sv-folha in-form" id="in-fcamp" novalidate autocomplete="off">
    <section class="sv-bloco">${secHead(1, e.editCamp === "novo" ? "Nova campanha" : esc(c.nome), "Nome e período em que os posts contam.")}<div class="sv-grade">
      <div class="sv-f c3 mfull"><label for="in-cnome">Nome da campanha <span class="ob">*</span></label><input id="in-cnome" class="in" maxlength="120" value="${esc(c.nome || "")}" placeholder="Verão 2027" required></div>
      <div class="sv-f c1"><label for="in-cini">Início <span class="ob">*</span></label><input id="in-cini" class="in" type="date" value="${esc(c.inicio || "")}" required></div>
      <div class="sv-f c1"><label for="in-cfim">Fim <span class="ob">*</span></label><input id="in-cfim" class="in" type="date" value="${esc(c.fim || "")}" required></div>
      <div class="sv-f c1"><label for="in-cmin">Posts mínimos</label><input id="in-cmin" class="in" type="number" min="1" max="50" value="${esc(c.posts_minimos || 1)}"></div>
    </div></section>
    <section class="sv-bloco">${secHead(2, "O que conta como entrega", "O post conta se tiver pelo menos uma das hashtags ou a menção à marca na legenda.")}<div class="sv-grade">
      <div class="sv-f c3 mfull"><label for="in-ctags">Hashtags da campanha</label><input id="in-ctags" class="in" maxlength="300" value="${esc((c.hashtags || []).map(t => "#" + t).join(" "))}" placeholder="#verao2027 #minhamarca" autocapitalize="off"></div>
      <div class="sv-f c3 mfull"><label for="in-cmen">Menção à marca</label><input id="in-cmen" class="in" maxlength="60" value="${c.mencao ? "@" + esc(c.mencao) : ""}" placeholder="@minhamarca" autocapitalize="off"></div>
      <div class="sv-f c6"><div class="sv-chk"><label><input type="checkbox" id="in-ccup" ${c.exige_cupom ? "checked" : ""}> O post também precisa citar o cupom do influenciador</label></div></div>
      <div class="sv-f c6"><label for="in-cbrief">Briefing (opcional)</label><textarea id="in-cbrief" class="in" maxlength="1500" rows="3" placeholder="O que cada influenciador deve publicar, formato, datas, tom…">${esc(c.briefing || "")}</textarea></div>
    </div></section>
    <section class="sv-bloco">${secHead(3, "Participantes", `${sel.size} de ${e.inf.length} selecionados`)}<div class="in-part">
      <div class="in-part-acoes"><button type="button" class="sv-lnk" data-intodos="1">Marcar todos os ativos</button><button type="button" class="sv-lnk" data-innenhum="1">Desmarcar todos</button></div>
      <div class="sv-chk in-chk">${e.inf.map(i => `<label><input type="checkbox" class="in-cpart" value="${esc(i.id)}" ${sel.has(i.id) ? "checked" : ""}> ${esc(i.nome)} <small>@${esc(i.instagram)}${i.status === "pausado" ? " · pausado" : ""}</small></label>`).join("")}</div></div></section>
    <div class="sv-cfg-acoes"><button type="submit" class="btn primary">${e.editCamp === "novo" ? "Criar campanha" : "Salvar alterações"}</button><button type="button" class="btn" data-incancela="1">Cancelar</button>
      ${e.editCamp !== "novo" ? (e.confirma === c.id ? `<button type="button" class="btn danger" data-inexcc="${esc(c.id)}" data-ok="1">Confirmar exclusão</button>` : `<button type="button" class="btn sv-excluir" data-inexcc="${esc(c.id)}">Excluir</button>`) : ""}
      <div id="in-fmsg"></div></div></form>`;
}
function telaCampanha(){
  const e = E(), c = e.camp.find(x => x.id === e.campSel);
  if(!c){ e.campSel = null; return telaCampanhas(); }
  const ps = participantes(c), ent = ps.map(i => ({i, ...entrega(c, i)})).sort((a, b) => ({cumpriu:2, pendente:1, aguarda:1, nao:0}[a.sit] - {cumpriu:2, pendente:1, aguarda:1, nao:0}[b.sit]) || b.n - a.n);
  const conta = s => ent.filter(x => x.sit === s).length, f = fase(c), totPosts = ent.reduce((s, x) => s + x.n, 0), eng = ent.reduce((s, x) => s + x.eng, 0);
  const dev = ent.filter(x => x.sit === "pendente" || x.sit === "nao");
  return head(esc(c.nome), `${fmtData(c.inicio)} a ${fmtData(c.fim)} · conta como entrega: ${regraTxt(c)} · mínimo de ${c.posts_minimos} ${c.posts_minimos == 1 ? "post" : "posts"}`,
      `<button type="button" class="btn" data-involta="1">Voltar às campanhas</button>${dev.length ? `<button type="button" class="btn" id="in-cobrar">Copiar lista de pendentes</button>` : ""}<button type="button" class="btn" data-inedc="${esc(c.id)}">Editar</button>`)
    + `<div class="cards">${card("Situação", FASE[f][0], f === "andamento" ? `faltam ${Math.max(0, Math.round((new Date(c.fim + "T23:59:59") - Date.now()) / 864e5))} dias` : "")}${card("Cumpriram", `${conta("cumpriu")} de ${ps.length}`)}${card(f === "encerrada" ? "Não cumpriram" : "Pendentes", f === "encerrada" ? conta("nao") : conta("pendente"))}${card("Posts encontrados", totPosts)}${card("Engajamento", num(eng), "curtidas + comentários")}</div>`
    + (c.briefing ? `<div class="panel section in-brief"><h3>Briefing</h3><p>${esc(c.briefing).replace(/\n/g, "<br>")}</p></div>` : "")
    + (!ps.length ? vazio("Nenhum participante nesta campanha. Use Editar para escolher os influenciadores.")
      : `<div class="in-ents">${ent.map(x => { const pf = e.perfis[x.i.instagram];
        return `<article class="panel in-ent"><header><div class="sv-cli"><b>${esc(x.i.nome)}</b><small>${igLink(x.i.instagram)} · cupom <code class="in-cupom">${esc(x.i.cupom)}</code></small></div>${chipSit(x.sit)}</header>
        <p class="in-ent-n"><b>${x.n}</b> de ${x.min} ${x.min == 1 ? "post" : "posts"}${x.n ? ` · ${num(x.eng)} de engajamento` : ""}${pf && pf.erro ? ` · <span class="in-bad">perfil não coletado</span>` : !pf ? " · aguardando a 1ª coleta" : ""}</p>
        ${x.ps.length ? `<div class="in-posts">${x.ps.slice(0, 6).map(p => `<a class="in-post" href="${esc(/^https:\/\//.test(p.link || "") ? p.link : "#")}" target="_blank" rel="noopener" title="${esc(String(p.legenda || "").slice(0, 200))}">${/^https:\/\//.test(p.thumb || "") ? `<img src="${esc(p.thumb)}" alt="" loading="lazy">` : `<span class="in-sem">${{REELS:"Reels", CAROUSEL_ALBUM:"Carrossel", IMAGE:"Foto", VIDEO:"Vídeo"}[p.tipo] || "Post"}</span>`}<span>${fmtCurta(p.dia)} · ${num((+p.curt || 0) + (+p.coment || 0))}</span></a>`).join("")}</div>` : ""}
        </article>`; }).join("")}</div>`);
}

/* Vendas por cupom */
function telaVendas(){
  const e = E(), vp = vendasPeriodo(), pc = porCupom(vp), mapaInf = {}; e.inf.forEach(i => { mapaInf[cupomOk(i.cupom)] = i; });
  const linhas = Object.keys(pc).map(k => ({k, i: mapaInf[k], ...pc[k]})).sort((a, b) => b.valor - a.valor);
  const dosInf = linhas.filter(l => l.i), outros = linhas.filter(l => !l.i);
  const rec = dosInf.reduce((s, l) => s + l.valor, 0), ped = dosInf.reduce((s, l) => s + l.pedidos, 0), com = dosInf.reduce((s, l) => s + Math.round(l.valor * (+l.i.comissao_pct || 0) / 100), 0);
  const ultimo = e.vendas.reduce((m, v) => String(v.importado_em || "") > m ? String(v.importado_em) : m, "");
  return head("Vendas por cupom", `${e.vendas.length ? `${num(e.vendas.length)} pedidos importados${ultimo ? ` · última importação em ${fmtData(ultimo.slice(0, 10))}` : ""}` : "Importe a planilha de pedidos da loja"} · ${esc(nomeCliente())}`, periodoSel())
    + painelLojas()
    + importador()
    + (!e.vendas.length ? "" : `<div class="cards">${card("Pedidos com cupom de influenciador", num(ped))}${card("Receita", brl(rec))}${card("Ticket médio", ped ? brl(Math.round(rec / ped)) : "—")}${card("Comissão a pagar", brl(com))}</div>
      ${!linhas.length ? vazio("Nenhum pedido no período escolhido.") : `<div class="tablebox"><table class="sv-tab in-tab"><thead><tr><th>Cupom</th><th>Influenciador</th><th class="num">Pedidos</th><th class="num">Receita</th><th class="num">Ticket médio</th><th class="num">Comissão</th></tr></thead><tbody>
      ${dosInf.concat(outros).map(l => `<tr><td data-l="Cupom"><code class="in-cupom">${esc(l.k)}</code></td><td data-l="Influenciador" class="sv-cli">${l.i ? `<b>${esc(l.i.nome)}</b><small>${igLink(l.i.instagram)}${l.i.comissao_pct ? ` · ${(+l.i.comissao_pct).toLocaleString("pt-BR")}% de comissão` : ""}</small>` : `<span class="sv-mail">Cupom fora do cadastro</span>`}</td>
        <td data-l="Pedidos" class="num">${num(l.pedidos)}</td><td data-l="Receita" class="num"><b>${brl(l.valor)}</b></td><td data-l="Ticket médio" class="num">${brl(Math.round(l.valor / l.pedidos))}</td><td data-l="Comissão" class="num">${l.i && l.i.comissao_pct ? brl(Math.round(l.valor * l.i.comissao_pct / 100)) : "—"}</td></tr>`).join("")}</tbody></table></div>`}`);
}
/* Shopify: conexão automática das vendas por cupom (serviço shopify.smartree.com.br, migração 020) */
const SHOPIFY_URL = "https://shopify.smartree.com.br";
async function statusShop(){
  const e = E();
  try{ const r = await ctx.sb.rpc("influ_shopify_status", {p_publisher: ctx.pubId()}); e.semShop = !!r.error && /function|schema cache|does not exist/i.test(r.error.message || ""); e.shop = r.error ? null : r.data; }
  catch(err){ e.semShop = true; e.shop = null; }
  try{ const r = await ctx.sb.rpc("influ_nuvemshop_status", {p_publisher: ctx.pubId()}); e.semNuvem = !!r.error && /function|schema cache|does not exist/i.test(r.error.message || ""); e.nuvem = r.error ? null : r.data; }
  catch(err){ e.semNuvem = true; e.nuvem = null; }
}
/* Nuvemshop: app de parceiro SmarTree (serviço integra.smartree.com.br, migração 021) */
const nuvemLig = () => { const N = E().nuvem; return !!(N && N.status === "conectada" && N.tem_acesso); };
const shopLig = () => { const S = E().shop; return !!(S && S.status === "conectada" && S.tem_acesso); };
// loja que recebe os cupons: Nuvemshop ou Shopify (a que estiver conectada)
const lojaCupom = () => nuvemLig() ? {plat: "nuvemshop", nome: "Nuvemshop", url: INTEGRA_URL + "/nuvemshop/cupom"} : shopLig() ? {plat: "shopify", nome: "Shopify", url: SHOPIFY_URL + "/cupom"} : null;
// cupom criado na SmarTree e replicado na Nuvemshop (migração 023); devolve a frase para a mensagem da tela
async function cupomNaLoja(id){
  const L = lojaCupom(); if(!L) return "";
  try{
    const r = await fetch(L.url, {method: "POST", headers: {"content-type": "application/json", Authorization: "Bearer " + await tokenSessao()}, body: JSON.stringify({publisher: ctx.pubId(), influenciador: id})});
    const j = await r.json().catch(() => ({}));
    if(!r.ok) return " " + (j.erro || `O cupom não foi criado na ${L.nome}.`).replace(/\.*$/, ".");
    return j.origem === "criado" ? (j.ativo ? ` Cupom criado na ${L.nome}.` : ` Cupom atualizado na ${L.nome} (desativado).`) : ` Cupom já existia na ${L.nome} e foi ${j.ativo ? "atualizado" : "desativado"}.`;
  }catch(err){ return ` Não foi possível falar com a ${L.nome} agora; use o botão Criar na loja depois.`; }
}
function seloCupom(i){
  const L = lojaCupom(); if(!L) return "";
  const c = i.cupom_loja, desta = c && c.plataforma === L.plat;
  if(desta && !c.erro && c.codigo === cupomOk(i.cupom)) return `<small class="in-loja-ok">${c.ativo === false ? "Desativado na " + L.nome : "Na " + L.nome}</small>`;
  return `<small class="in-loja-x"${desta && c.erro ? ` title="${esc(c.erro)}"` : ""}>${desta && c.erro ? "Erro na " + L.nome : "Não está na loja"} · <button type="button" class="sv-lnk" data-incupom="${esc(i.id)}">Criar na loja</button></small>`;
}
const INTEGRA_URL = "https://integra.smartree.com.br";
async function tokenSessao(){ try{ const {data} = await ctx.sb.auth.getSession(); return (data && data.session && data.session.access_token) || ""; }catch(err){ return ""; } }
function painelNuvem(){
  const e = E(), N = e.nuvem, m = ehMaster(), msg = e.nuvemMsg ? `<div class="sv-aviso ${e.nuvemMsg[1]}">${esc(e.nuvemMsg[0])}</div>` : "";
  const ok = N && N.status === "conectada" && N.tem_acesso, quando = N && N.ultima_sync ? new Date(N.ultima_sync).toLocaleString("pt-BR", {day:"2-digit", month:"2-digit", hour:"2-digit", minute:"2-digit"}) : null;
  return `<div class="panel section in-shop"><div class="in-shop-h"><img class="in-shop-ic img" src="assets/integracoes/nuvemshop.png" alt="" width="36" height="36"><div><h3>Nuvemshop <span class="chip ${ok ? "ok" : "warn"}">${ok ? "Conectada" : "App desinstalado"}</span></h3>
      <p class="note">${esc(N.nome || N.dominio || "Loja " + N.store_id)} · ${ok ? (quando ? `última conferência em ${quando}${N.pedidos_sync != null ? ` · ${num(N.pedidos_sync)} pedidos com cupom nos últimos 60 dias` : ""}. Pedidos novos entram na hora.` : "trazendo os pedidos dos últimos 60 dias…")
        : "A loja desinstalou o app SmarTree na Nuvemshop. Para voltar, conecte de novo."}</p></div>
      <div class="in-shop-ac">${ok ? `<button type="button" class="btn" id="in-nvsync">Atualizar agora</button>` : (m ? `<button type="button" class="btn primary" id="in-nvconectar">Conectar de novo</button>` : "")}
        ${m && ok ? (e.nuvemConf ? `<button type="button" class="btn danger" id="in-nvdesv" data-ok="1">Confirmar desconexão</button>` : `<button type="button" class="btn sv-excluir" id="in-nvdesv">Desconectar</button>`) : ""}</div></div>
    ${N.erro && ok ? `<div class="sv-aviso bad">Último erro: ${esc(N.erro)}</div>` : ""}${msg}</div>`;
}
// sem loja conectada: escolhe a plataforma
function painelLojas(){
  const e = E();
  if(e.shop && !e.shopTroca) return painelShop();
  if(e.nuvem) return painelNuvem();
  if(e.semShop && e.semNuvem) return "";
  const m = ehMaster(), msgS = e.shopMsg ? `<div class="sv-aviso ${e.shopMsg[1]}">${esc(e.shopMsg[0])}</div>` : "", msgN = e.nuvemMsg ? `<div class="sv-aviso ${e.nuvemMsg[1]}">${esc(e.nuvemMsg[0])}</div>` : "";
  return `<div class="panel section in-shop"><div><h3>Conecte a sua loja</h3><p class="note">As vendas com cupom entram sozinhas, na hora, sem precisar importar planilha. A SmarTree lê só número do pedido, data, cupom e valor, nenhum dado de comprador.</p></div>
    ${!m ? `<p class="note">Peça ao usuário Master da sua empresa para conectar a loja.</p>` : `<div class="in-lojas">
      ${e.semNuvem ? "" : `<div class="in-loja"><div class="in-shop-h"><img class="in-shop-ic img" src="assets/integracoes/nuvemshop.png" alt="" width="36" height="36"><div><b>Nuvemshop</b><p class="note">Você entra na Nuvemshop e autoriza a SmarTree. Leva um minuto.</p></div></div><div class="in-shop-ac"><button type="button" class="btn primary" id="in-nvconectar">Conectar Nuvemshop</button>${e.nuvemEspera ? `<button type="button" class="btn" id="in-nvver">Verificar</button>` : ""}</div>${msgN}</div>`}
      ${e.semShop ? "" : `<div class="in-loja"><div class="in-shop-h"><img class="in-shop-ic img" src="assets/integracoes/shopify.png" alt="" width="36" height="36"><div><b>Shopify</b><p class="note">Informe o endereço interno da loja (Configurações › Domínios, termina em .myshopify.com).</p></div></div>
        <div class="in-shopform"><input id="in-shop" class="in" placeholder="nome-da-loja.myshopify.com" autocapitalize="off" spellcheck="false" value="${esc(e.shop && e.shopTroca ? e.shop.shop : "")}" aria-label="Endereço da loja na Shopify"><button type="button" class="btn" id="in-shopvinc">Conectar</button>${e.shop ? `<button type="button" class="btn" id="in-shopcanc">Cancelar</button>` : ""}</div>${msgS}</div>`}
    </div>`}</div>`;
}
function ligarNuvem($){
  const e = E(), aviso = (t, k) => { e.nuvemMsg = t ? [t, k] : null; render(box); };
  const c = $("#in-nvconectar"); if(c) c.onclick = async () => {
    c.disabled = true; const janela = window.open("", "_blank");
    try{
      const r = await fetch(INTEGRA_URL + "/nuvemshop/iniciar", {method: "POST", headers: {"content-type": "application/json", Authorization: "Bearer " + await tokenSessao()}, body: JSON.stringify({publisher: ctx.pubId()})});
      const j = await r.json().catch(() => ({}));
      if(!r.ok || !j.url){ if(janela) janela.close(); return aviso(j.erro || "Não foi possível iniciar a conexão agora.", "bad"); }
      if(janela) janela.location = j.url; else location.href = j.url;
      aviso("Autorize a SmarTree na janela da Nuvemshop. Depois volte aqui e clique em Verificar.", "ok");
      e.nuvemEspera = true;
    }catch(err){ if(janela) janela.close(); aviso("Sem conexão com o serviço de integração. Tente de novo.", "bad"); }
  };
  const v = $("#in-nvver"); if(v) v.onclick = async () => { v.disabled = true; await statusShop(); if(e.nuvem && e.nuvem.tem_acesso){ e.nuvemEspera = false; aviso("Loja conectada. Trazendo os pedidos dos últimos 60 dias…", "ok"); sincronizarNuvem(); } else aviso("A loja ainda não autorizou. Conclua a autorização na janela da Nuvemshop.", "warn"); };
  const s = $("#in-nvsync"); if(s) s.onclick = () => { s.disabled = true; s.textContent = "Atualizando…"; sincronizarNuvem(); };
  const d = $("#in-nvdesv"); if(d) d.onclick = async () => {
    if(!d.dataset.ok){ e.nuvemConf = true; render(box); return; }
    const r = await ctx.sb.rpc("influ_nuvemshop_desvincular", {p_publisher: ctx.pubId()}); e.nuvemConf = false;
    if(r.error) return aviso("Não foi possível desconectar agora.", "bad");
    await statusShop(); aviso("Loja desconectada da SmarTree. Os pedidos já importados continuam. Para cortar o acesso de vez, desinstale o app SmarTree na Nuvemshop.", "ok");
  };
}
async function sincronizarNuvem(){
  const e = E();
  try{
    const r = await fetch(INTEGRA_URL + "/nuvemshop/sincronizar", {method: "POST", headers: {"content-type": "application/json", Authorization: "Bearer " + await tokenSessao()}, body: JSON.stringify({publisher: ctx.pubId(), dias: 60})});
    const j = await r.json().catch(() => ({}));
    e.nuvemMsg = r.ok ? [`Atualizado: ${num(j.comCupom || 0)} pedidos com cupom nos últimos 60 dias.`, "ok"] : [j.erro || "Não foi possível atualizar agora.", "bad"];
  }catch(err){ e.nuvemMsg = ["Não foi possível falar com o serviço de integração. Tente de novo em instantes.", "bad"]; }
  await statusShop(); await carregar(true);
}
function painelShop(){
  const e = E(), S = e.shop, m = ehMaster();
  if(e.semShop) return "";
  const msg = e.shopMsg ? `<div class="sv-aviso ${e.shopMsg[1]}">${esc(e.shopMsg[0])}</div>` : "";
  const form = `<div class="in-shopform"><input id="in-shop" class="in" placeholder="nome-da-loja.myshopify.com" autocapitalize="off" spellcheck="false" value="${esc(S && e.shopTroca ? S.shop : "")}" aria-label="Endereço da loja na Shopify"><button type="button" class="btn primary" id="in-shopvinc">Conectar</button>${S ? `<button type="button" class="btn" id="in-shopcanc">Cancelar</button>` : ""}</div>
    <p class="note">É o endereço interno da loja, que aparece na Shopify em Configurações › Domínios (termina em .myshopify.com).</p>`;
  if(!S || e.shopTroca) return `<div class="panel section in-shop"><div class="in-shop-h"><img class="in-shop-ic img" src="assets/integracoes/shopify.png" alt="" width="36" height="36"><div><h3>Conectar com a Shopify</h3><p class="note">As vendas com cupom entram sozinhas, na hora, sem precisar importar planilha. A SmarTree lê só número do pedido, data, cupom e valor.</p></div></div>
    ${m ? form : `<p class="note">Peça ao usuário Master da sua empresa para conectar a loja.</p>`}${msg}</div>`;
  const ok = S.status === "conectada" && S.tem_acesso, quando = S.ultima_sync ? new Date(S.ultima_sync).toLocaleString("pt-BR", {day:"2-digit", month:"2-digit", hour:"2-digit", minute:"2-digit"}) : null;
  return `<div class="panel section in-shop"><div class="in-shop-h"><img class="in-shop-ic img" src="assets/integracoes/shopify.png" alt="" width="36" height="36"><div><h3>Shopify <span class="chip ${ok ? "ok" : "warn"}">${ok ? "Conectada" : S.status === "desconectada" ? "App desinstalado" : "Aguardando instalação"}</span></h3>
      <p class="note">${esc(S.shop)} · ${ok ? (quando ? `última conferência em ${quando}${S.pedidos_sync != null ? ` · ${num(S.pedidos_sync)} pedidos com cupom nos últimos 60 dias` : ""}. Pedidos novos entram na hora.` : "trazendo os pedidos dos últimos 60 dias…")
        : S.status === "desconectada" ? "A loja desinstalou o app SmarTree na Shopify. Para voltar, instale o app de novo pelo link de instalação." : "Falta a loja instalar o app SmarTree na Shopify, pelo link de instalação enviado pela SmarTree."}</p></div>
      <div class="in-shop-ac">${ok ? `<button type="button" class="btn" id="in-shopsync">Atualizar agora</button>` : `<button type="button" class="btn" id="in-shopver">Verificar de novo</button>`}
        ${m ? (e.shopConf ? `<button type="button" class="btn danger" id="in-shopdesv" data-ok="1">Confirmar desconexão</button>` : `<button type="button" class="btn sv-excluir" id="in-shopdesv">${ok ? "Desconectar" : "Trocar loja"}</button>`) : ""}</div></div>
    ${S.erro && ok ? `<div class="sv-aviso bad">Último erro: ${esc(S.erro)}</div>` : ""}${msg}</div>`;
}
function ligarShop($){
  const e = E(), aviso = (t, k) => { e.shopMsg = t ? [t, k] : null; render(box); };
  const v = $("#in-shopvinc"); if(v) v.onclick = async () => {
    const shop = ($("#in-shop").value || "").trim(); if(!shop) return aviso("Informe o endereço da loja.", "bad");
    v.disabled = true; const r = await ctx.sb.rpc("influ_shopify_vincular", {p_publisher: ctx.pubId(), p_shop: shop});
    if(r.error) return aviso(String(r.error.message || "Não foi possível conectar.").replace(/\.+$/, "") + ".", "bad");
    e.shopTroca = false; await statusShop();
    if(e.shop && e.shop.tem_acesso){ aviso("Loja conectada. Trazendo os pedidos dos últimos 60 dias…", "ok"); sincronizarShop(); }
    else aviso("Loja registrada. Agora falta a loja instalar o app SmarTree na Shopify, pelo link que a SmarTree envia.", "ok");
  };
  const c = $("#in-shopcanc"); if(c) c.onclick = () => { e.shopTroca = false; aviso(null); };
  const sy = $("#in-shopsync"); if(sy) sy.onclick = () => { sy.disabled = true; sy.textContent = "Atualizando…"; sincronizarShop(); };
  const ve = $("#in-shopver"); if(ve) ve.onclick = async () => { ve.disabled = true; await statusShop(); if(e.shop && e.shop.tem_acesso && e.shop.status === "conectada"){ aviso("Loja conectada.", "ok"); sincronizarShop(); } else aviso("A loja ainda não instalou o app.", "warn"); };
  const d = $("#in-shopdesv"); if(d) d.onclick = async () => {
    const S = e.shop || {};
    if(!(S.status === "conectada" && S.tem_acesso)){ e.shopTroca = true; e.shopMsg = null; render(box); return; }
    if(!d.dataset.ok){ e.shopConf = true; render(box); return; }
    const r = await ctx.sb.rpc("influ_shopify_desvincular", {p_publisher: ctx.pubId()}); e.shopConf = false;
    if(r.error) return aviso("Não foi possível desconectar agora.", "bad");
    await statusShop(); aviso("Loja desconectada da SmarTree. Os pedidos já importados continuam. Para cortar o acesso de vez, desinstale o app SmarTree na Shopify.", "ok");
  };
}
async function sincronizarShop(){
  const e = E(); let token = null;
  try{ const {data} = await ctx.sb.auth.getSession(); token = data && data.session && data.session.access_token; }catch(err){}
  try{
    const r = await fetch(SHOPIFY_URL + "/sincronizar", {method: "POST", headers: {"content-type": "application/json", Authorization: "Bearer " + (token || "")}, body: JSON.stringify({publisher: ctx.pubId(), dias: 60})});
    const j = await r.json().catch(() => ({}));
    e.shopMsg = r.ok ? [`Atualizado: ${num(j.comCupom || 0)} pedidos com cupom nos últimos 60 dias.`, "ok"] : [j.erro || "Não foi possível atualizar agora.", "bad"];
  }catch(err){ e.shopMsg = ["Não foi possível falar com o serviço da Shopify. Tente de novo em instantes.", "bad"]; }
  await statusShop(); e.carregado = false; await carregar(true);
}
function importador(){
  const e = E(), imp = e.imp;
  const lig = (e.shop && e.shop.status === "conectada" && e.shop.tem_acesso) || (e.nuvem && e.nuvem.status === "conectada" && e.nuvem.tem_acesso);
  if(!imp && lig && !e.impAberto) return `<p class="note in-imp-min">As vendas chegam pela ${e.shop && e.shop.tem_acesso ? "Shopify" : "Nuvemshop"}. <button type="button" class="sv-lnk" id="in-impabrir">Importar planilha mesmo assim</button> (para pedidos antigos, de antes dos últimos 60 dias).</p>`;
  if(!imp) return `<div class="panel section in-imp"><div><h3>Importar planilha de pedidos</h3><p class="note">Exporte os pedidos da loja (Shopify, Nuvemshop, VTEX, Tray, WooCommerce ou outra) em CSV ou Excel. A SmarTree identifica as colunas de pedido, data, cupom e valor e guarda só os pedidos com cupom. Pedidos repetidos são atualizados, não duplicados.</p></div>
    <label class="in-arq"><input type="file" id="in-arq" accept=".csv,.txt,.xlsx,.xls"><span class="btn">Escolher arquivo</span><span class="note">CSV ou Excel, até 20 mil linhas</span></label></div>`;
  const opts = sel => `<option value="">—</option>` + imp.cab.map((c, k) => `<option value="${k}"${sel === k ? " selected" : ""}>${esc(c || "Coluna " + (k + 1))}</option>`).join("");
  const conv = converter(), cupons = new Set(E().inf.map(i => cupomOk(i.cupom))), conhecidos = conv.ok.filter(v => cupons.has(v.cupom)).length;
  return `<div class="panel section in-imp"><div><h3>Conferir importação · ${esc(imp.nome)}</h3><p class="note">${num(imp.linhas.length)} linhas lidas. Confira se cada informação está na coluna certa.</p></div>
    <div class="sv-grade in-map">${[["pedido","Número do pedido"],["dia","Data"],["cupom","Cupom"],["valor","Valor total"]].map(([k, n]) => `<div class="sv-f c1 mfull"><label for="in-m-${k}">${n}</label><select id="in-m-${k}" class="in" data-inmap="${k}">${opts(imp.map[k])}</select></div>`).join("")}</div>
    <div class="sv-aviso ${conv.ok.length ? "ok" : "bad"}">${conv.ok.length ? `${num(conv.ok.length)} pedidos com cupom prontos para importar · ${num(conhecidos)} com cupom de influenciador cadastrado.` : "Nenhum pedido com cupom encontrado com essas colunas."}${conv.ruins ? ` ${num(conv.ruins)} ${conv.ruins === 1 ? "linha com cupom foi ignorada" : "linhas com cupom foram ignoradas"} por data ou valor ilegível.` : ""}</div>
    ${conv.ok.length ? `<div class="tablebox"><table class="sv-tab in-tab"><thead><tr><th>Pedido</th><th>Data</th><th>Cupom</th><th class="num">Valor</th></tr></thead><tbody>${conv.ok.slice(0, 5).map(v => `<tr><td data-l="Pedido">${esc(v.pedido)}</td><td data-l="Data">${fmtData(v.dia)}</td><td data-l="Cupom"><code class="in-cupom">${esc(v.cupom)}</code></td><td data-l="Valor" class="num">${brl(v.valor_centavos)}</td></tr>`).join("")}</tbody></table></div>` : ""}
    <div class="in-imp-acoes"><button type="button" class="btn primary" id="in-importar" ${conv.ok.length ? "" : "disabled"}>Importar ${num(conv.ok.length)} pedidos</button><button type="button" class="btn" id="in-impcancela">Cancelar</button></div></div>`;
}
// leitura de CSV (vírgula, ponto e vírgula ou tab; aspas) e de Excel (SheetJS já carregado no app)
function lerCsv(txt){
  txt = txt.replace(/^﻿/, "");
  const prim = txt.split(/\r?\n/, 1)[0] || "", sep = [";", ",", "\t"].map(s => [s, prim.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cel = "", q = false;
  for(let k = 0; k < txt.length; k++){
    const ch = txt[k];
    if(q){ if(ch === '"'){ if(txt[k + 1] === '"'){ cel += '"'; k++; } else q = false; } else cel += ch; }
    else if(ch === '"') q = true;
    else if(ch === sep){ row.push(cel); cel = ""; }
    else if(ch === "\n" || ch === "\r"){ if(ch === "\r" && txt[k + 1] === "\n") k++; row.push(cel); rows.push(row); row = []; cel = ""; }
    else cel += ch;
  }
  if(cel !== "" || row.length){ row.push(cel); rows.push(row); }
  return rows.filter(r => r.some(c => String(c).trim() !== ""));
}
function adivinhar(cab){
  const n = cab.map(c => String(c || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""));
  const acha = (...res) => { for(const re of res){ const k = n.findIndex(c => re.test(c)); if(k >= 0) return k; } return null; };
  return {
    cupom: acha(/cupo|coupon|discount code|codigo de desconto|cod.*desconto|voucher|promo/),
    pedido: acha(/^(n(umero|o|º)?\.?\s*(do\s*)?pedido|pedido|order\s*(id|number|#)?|id do pedido)$/, /pedido|order|^name$|^id$/),
    dia: acha(/data (do )?pedido|data da compra|order date|created at|^data$|^date$/, /data|date|criad|created/),
    valor: acha(/^(valor )?total( do pedido)?$|^total$|order total|valor total|total pago|^valor$/, /total|valor|amount|subtotal/)
  };
}
function paraData(v){
  if(v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
  if(typeof v === "number" && v > 20000 && v < 80000){ const d = new Date(Math.round((v - 25569) * 864e5)); return d.toISOString().slice(0, 10); }
  const s = String(v || "").trim(); let m;
  if((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return `${m[1]}-${m[2]}-${m[3]}`;
  if((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(s))){ const a = m[3].length === 2 ? "20" + m[3] : m[3]; return `${a}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
  return null;
}
function paraCentavos(v){
  if(typeof v === "number") return Math.round(v * 100);
  let s = String(v || "").replace(/[^\d,.-]/g, ""); if(!s) return null;
  const uv = s.lastIndexOf(","), up = s.lastIndexOf(".");
  if(uv > up) s = s.replace(/\./g, "").replace(",", "."); else s = s.replace(/,/g, "");
  const n = parseFloat(s); return isFinite(n) ? Math.round(n * 100) : null;
}
function converter(){
  const imp = E().imp, m = imp.map, ok = {}, vistos = new Set(); let ruins = 0;
  if(m.cupom === null || m.cupom === undefined || m.cupom === "") return {ok: [], ruins: 0};
  imp.linhas.forEach((r, k) => {
    const cupom = cupomOk(r[m.cupom]); if(!cupom || cupom === "-") return;
    const dia = m.dia !== null && m.dia !== "" ? paraData(r[m.dia]) : null, valor = m.valor !== null && m.valor !== "" ? paraCentavos(r[m.valor]) : null;
    if(!dia || valor === null){ ruins++; return; }
    const pedido = String((m.pedido !== null && m.pedido !== "" ? r[m.pedido] : "") || `linha-${k + 2}`).trim().slice(0, 80);
    if(vistos.has(pedido)) return; vistos.add(pedido); // Shopify repete o pedido em cada item: fica a 1ª linha
    ok[pedido] = {pedido, dia, cupom: cupom.split(/[,;]/)[0], valor_centavos: valor};
  });
  return {ok: Object.values(ok), ruins};
}
async function abrirArquivo(file){
  const e = E(); let linhas;
  try{
    if(/\.xlsx?$/i.test(file.name)){
      if(!window.XLSX) throw new Error("Leitor de Excel indisponível. Salve a planilha como CSV.");
      const wb = window.XLSX.read(await file.arrayBuffer(), {type: "array", cellDates: true});
      linhas = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {header: 1, raw: true, defval: ""});
    } else {
      const buf = await file.arrayBuffer(); let txt = new TextDecoder("utf-8").decode(buf);
      if(txt.includes("�")) txt = new TextDecoder("windows-1252").decode(buf);
      linhas = lerCsv(txt);
    }
  }catch(err){ e.msg = [err.message || "Não foi possível ler o arquivo.", "bad"]; render(box); return; }
  if(!linhas || linhas.length < 2){ e.msg = ["A planilha está vazia ou só tem o cabeçalho.", "bad"]; render(box); return; }
  if(linhas.length > 20001){ e.msg = ["A planilha tem mais de 20 mil linhas. Exporte um período menor.", "bad"]; render(box); return; }
  const cab = linhas[0].map(c => String(c ?? "").trim());
  e.imp = {nome: file.name, cab, linhas: linhas.slice(1), map: adivinhar(cab)}; e.msg = null; render(box);
}
async function importar(){
  const e = E(), conv = converter(), pid = ctx.pubId(), agora = new Date().toISOString();
  const lotes = conv.ok.map(v => ({publisher_id: pid, ...v, importado_em: agora}));
  const b = box.querySelector("#in-importar"); if(b){ b.disabled = true; b.textContent = "Importando…"; }
  for(let k = 0; k < lotes.length; k += 500){
    const r = await ctx.sb.from("influ_vendas").upsert(lotes.slice(k, k + 500), {onConflict: "publisher_id,pedido"});
    if(r.error){ e.msg = ["Não foi possível importar agora. " + (r.error.message || ""), "bad"]; render(box); return; }
  }
  e.imp = null; e.msg = [`${num(lotes.length)} pedidos com cupom importados.`, "ok"]; e.carregado = false; await carregar(true);
}

/* ---------- Financeiro: fechamento do mês, notas e pagamentos (migração 019) ---------- */
const MESES_L = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
const mesAtual = () => hojeIso().slice(0, 7);
const somaMes = (ym, k) => { const [a, m] = ym.split("-").map(Number), d = new Date(a, m - 1 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const mesNome = ym => { const [a, m] = ym.split("-"); return `${MESES_L[+m - 1]} de ${a}`; };
const ST_PG = {a_pagar:["A pagar","warn"], nf_enviada:["Nota recebida","accent"], pago:["Pago","ok"], cancelado:["Cancelado",""]};
const PIX_N = {cpf:"CPF", cnpj:"CNPJ", email:"E-mail", telefone:"Celular", aleatoria:"Chave aleatória"};
const mascDoc = v => { v = String(v || "").replace(/\D/g, ""); return v.length === 11 ? v.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : v.length === 14 ? v.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5") : v; };
function linhasFin(ym){
  const e = E(), pc = porCupom(e.vendas.filter(v => String(v.dia).slice(0, 7) === ym));
  return e.inf.map(i => {
    const v = pc[cupomOk(i.cupom)] || {pedidos:0, valor:0}, g = e.pag.find(p => p.influenciador_id === i.id && String(p.competencia).slice(0, 7) === ym && p.status !== "cancelado");
    return {i, v, g, calc: Math.round(v.valor * (+i.comissao_pct || 0) / 100)};
  }).filter(x => x.g || x.calc > 0).sort((a, b) => (b.g ? +b.g.valor_centavos : b.calc) - (a.g ? +a.g.valor_centavos : a.calc));
}
function telaFin(){
  const e = E();
  if(e.semFin) return head("Financeiro", esc(nomeCliente())) + `<div class="sv-aviso bad">O financeiro e o portal do influenciador ainda não estão ativos no banco.${ctx.admin() ? " Rode a migração 019_influ_portal.sql no Supabase." : " Fale com a SmarTree."}</div>`;
  const ym = e.finMes || (e.finMes = somaMes(mesAtual(), -1)), aberto = ym >= mesAtual(), L = linhasFin(ym);
  const fechados = L.filter(x => x.g), total = L.reduce((s, x) => s + (x.g ? +x.g.valor_centavos : x.calc), 0);
  const conta = st => fechados.filter(x => x.g.status === st);
  const pagos = conta("pago"), notas = conta("nf_enviada"), aPagar = conta("a_pagar"), semDados = L.filter(x => !(x.i.receb && x.i.receb.pix_chave));
  const pend = e.pag.filter(g => g.status === "nf_enviada" && String(g.competencia).slice(0, 7) !== ym);
  const meses = Array.from({length: 13}, (_, k) => somaMes(mesAtual(), -k));
  const fechar = !aberto && L.some(x => !x.g || x.g.status === "a_pagar");
  return head("Financeiro", `Comissões de cada influenciador por mês · ${esc(nomeCliente())}`,
      `<label class="sv-anosel">Mês <select id="in-finmes" class="in">${meses.map(m => `<option value="${m}"${m === ym ? " selected" : ""}>${mesNome(m)}${m === mesAtual() ? " (em andamento)" : ""}</option>`).join("")}</select></label>${L.length ? `<button type="button" class="btn" id="in-fincsv">Baixar CSV</button>` : ""}`)
    + (pend.length ? `<div class="sv-aviso">${pend.length === 1 ? "Há 1 nota recebida" : `Há ${pend.length} notas recebidas`} de outros meses aguardando pagamento: ${[...new Set(pend.map(g => mesNome(String(g.competencia).slice(0, 7))))].join(", ")}.</div>` : "")
    + `<div class="cards">${card(aberto ? "Comissão estimada" : fechados.length ? "Total do mês" : "A fechar", brl(total), aberto ? "o mês ainda não terminou" : `${L.length} ${L.length === 1 ? "influenciador" : "influenciadores"}`)}${card("A pagar", brl(aPagar.concat(notas).reduce((s, x) => s + +x.g.valor_centavos, 0)), `${aPagar.length} sem nota · ${notas.length} com nota`)}${card("Pagos", brl(pagos.reduce((s, x) => s + +x.g.valor_centavos, 0)), `${pagos.length} de ${fechados.length || L.length}`)}${card("Sem dados de PIX", semDados.length, semDados.length ? "o influenciador preenche no portal" : "todos preenchidos")}</div>`
    + `<div class="panel section"><div class="in-finhead"><div><h3>${aberto ? "Prévia de " : ""}${esc(mesNome(ym))}</h3><p class="note">${aberto ? "Valores estimados com as vendas importadas até agora. Feche o mês depois que ele terminar e as vendas estiverem importadas."
        : fechados.length ? "Mês fechado: os valores ficam congelados e aparecem no portal de cada influenciador para o envio da nota fiscal." : "Confira as vendas importadas e feche o mês. Cada influenciador vê o valor no portal e envia a nota."}</p></div>
      ${fechar ? (e.finConfirma === ym ? `<div class="in-fin-conf"><span>Fechar ${esc(mesNome(ym))} com ${brl(L.filter(x => !x.g || x.g.status === "a_pagar").reduce((s, x) => s + x.calc, 0))} em comissões?</span><button type="button" class="btn primary" id="in-fechar" data-ok="1">Confirmar fechamento</button><button type="button" class="btn" id="in-fincanc">Cancelar</button></div>`
        : `<button type="button" class="btn primary" id="in-fechar">${fechados.length ? "Recalcular os que estão a pagar" : "Fechar o mês"}</button>`) : ""}</div>
      ${!L.length ? vazio(aberto ? "Ainda não há vendas com cupom neste mês." : "Nenhuma comissão neste mês. Confira se as vendas do mês foram importadas em Vendas por cupom.")
      : `<div class="tablebox"><table class="sv-tab in-tab"><thead><tr><th>Influenciador</th><th class="num">Pedidos</th><th class="num">Vendas</th><th class="num">%</th><th class="num">Comissão</th><th>Recebimento</th><th>Situação</th><th></th></tr></thead><tbody>
      ${L.map(x => { const g = x.g, r = x.i.receb || {}, val = g ? +g.valor_centavos : x.calc, mudou = g && g.status === "a_pagar" && g.valor_centavos !== x.calc;
        const st = g ? ST_PG[g.status] : aberto ? ["Estimativa",""] : ["Não fechado",""];
        return `<tr><td data-l="Influenciador" class="sv-cli"><b>${esc(x.i.nome)}</b><small><code class="in-cupom">${esc(x.i.cupom)}</code>${x.i.portal ? "" : " · sem portal"}</small></td>
        <td data-l="Pedidos" class="num">${num(g ? g.pedidos : x.v.pedidos)}</td><td data-l="Vendas" class="num">${brl(g ? g.receita_centavos : x.v.valor)}</td><td data-l="%" class="num">${(+(g ? g.comissao_pct : x.i.comissao_pct) || 0).toLocaleString("pt-BR")}%</td>
        <td data-l="Comissão" class="num"><b>${brl(val)}</b>${mudou ? `<small class="in-bad" title="Vendas importadas depois do fechamento">agora ${brl(x.calc)}</small>` : ""}</td>
        <td data-l="Recebimento">${r.pix_chave ? `<span class="in-pix"><b>${esc(r.tipo === "PJ" ? "PJ" : "PF")} · ${esc(r.nome || "")}</b><small>${esc(mascDoc(r.documento))} · PIX ${esc(PIX_N[r.pix_tipo] || "")}: ${esc(r.pix_chave)}</small></span>` : `<span class="sv-mail">${x.i.portal ? "Aguardando o influenciador" : "Libere o portal"}</span>`}</td>
        <td data-l="Situação"><span class="chip ${st[1]}">${st[0]}${g && g.status === "pago" && g.pago_em ? " " + fmtCurta(g.pago_em) : ""}</span>${g && g.nf_numero ? `<small class="sv-mail">NF ${esc(g.nf_numero)}</small>` : ""}</td>
        <td class="sv-bt in-finbt">${!g ? "" : [g.nf_arquivo ? `<button type="button" class="btn sm" data-innf="${esc(g.id)}">Ver nota</button>` : "",
            r.pix_chave && g.status !== "pago" ? `<button type="button" class="btn sm" data-inpix="${esc(r.pix_chave)}">Copiar PIX</button>` : "",
            g.status !== "pago" ? `<button type="button" class="btn sm primary" data-inpago="${esc(g.id)}">Marcar como pago</button>` : `<button type="button" class="btn sm" data-indesf="${esc(g.id)}">Desfazer</button>`].join("")}</td></tr>`; }).join("")}
      </tbody></table></div>`}
      <p class="note">A comissão é calculada sobre os pedidos importados em Vendas por cupom, com o percentual de cada influenciador. Pessoa física envia recibo; empresa envia nota fiscal de serviço.</p></div>`;
}
async function fecharMes(ym){
  const e = E(), pid = ctx.pubId(), agora = new Date().toISOString();
  const linhas = linhasFin(ym).filter(x => !x.g || x.g.status === "a_pagar").map(x => ({id: x.g ? x.g.id : (crypto.randomUUID ? crypto.randomUUID() : undefined), publisher_id: pid, influenciador_id: x.i.id, competencia: ym + "-01",
    pedidos: x.v.pedidos, receita_centavos: x.v.valor, comissao_pct: +x.i.comissao_pct || 0, valor_centavos: x.calc, status: "a_pagar", atualizado_em: agora}));
  const zerar = linhas.filter(x => !x.valor_centavos).map(x => x.id);
  const r = await ctx.sb.from("influ_pagamentos").upsert(linhas.filter(x => x.valor_centavos), {onConflict: "publisher_id,influenciador_id,competencia"});
  if(r.error){ e.msg = ["Não foi possível fechar o mês. " + (r.error.message || ""), "bad"]; render(box); return; }
  for(const id of zerar) await ctx.sb.from("influ_pagamentos").update({status: "cancelado", atualizado_em: agora}).eq("id", id);
  e.finConfirma = null; e.msg = [`${mesNome(ym)} fechado. Os valores já aparecem no portal de cada influenciador.`, "ok"];
  await carregar(true);
}
async function mudarPg(id, dados){
  const e = E(), r = await ctx.sb.from("influ_pagamentos").update({...dados, atualizado_em: new Date().toISOString()}).eq("id", id);
  if(r.error){ e.msg = ["Não foi possível salvar agora. " + (r.error.message || ""), "bad"]; render(box); return; }
  const g = e.pag.find(p => p.id === id); if(g) Object.assign(g, dados); e.msg = null; render(box);
}
function csvFin(){
  const e = E(), ym = e.finMes, L = linhasFin(ym), c = v => `"${String(v ?? "").replace(/"/g, '""')}"`, n = v => ((+v || 0) / 100).toFixed(2).replace(".", ",");
  const linhas = [["Mês","Influenciador","Instagram","Cupom","Pedidos","Vendas (R$)","Comissão %","Comissão (R$)","Situação","Tipo","Nome/Razão social","CPF/CNPJ","Tipo de chave PIX","Chave PIX","NF","Pago em"]]
    .concat(L.map(x => { const g = x.g, r = x.i.receb || {}; return [ym, x.i.nome, "@" + x.i.instagram, x.i.cupom, g ? g.pedidos : x.v.pedidos, n(g ? g.receita_centavos : x.v.valor), String(g ? g.comissao_pct : x.i.comissao_pct).replace(".", ","), n(g ? g.valor_centavos : x.calc),
      g ? ST_PG[g.status][0] : "Não fechado", r.tipo || "", r.nome || "", mascDoc(r.documento), PIX_N[r.pix_tipo] || "", r.pix_chave || "", (g && g.nf_numero) || "", g && g.pago_em ? fmtData(g.pago_em) : ""]; }));
  const blob = new Blob(["﻿" + linhas.map(l => l.map(c).join(";")).join("\r\n")], {type: "text/csv;charset=utf-8"});
  const a = Object.assign(document.createElement("a"), {href: URL.createObjectURL(blob), download: `comissoes-${ctx.pubId()}-${ym}.csv`}); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function ligarFin($){
  const e = E();
  const ms = $("#in-finmes"); if(ms) ms.onchange = () => { Object.assign(e, {finMes: ms.value, finConfirma: null, msg: null}); render(box); };
  const fc = $("#in-fechar"); if(fc) fc.onclick = () => { if(fc.dataset.ok){ fc.disabled = true; fecharMes(e.finMes); } else { e.finConfirma = e.finMes; render(box); } };
  const fx = $("#in-fincanc"); if(fx) fx.onclick = () => { e.finConfirma = null; render(box); };
  const cs = $("#in-fincsv"); if(cs) cs.onclick = csvFin;
  box.querySelectorAll("[data-inpago]").forEach(b => b.onclick = () => { b.disabled = true; mudarPg(b.dataset.inpago, {status: "pago", pago_em: hojeIso()}); });
  box.querySelectorAll("[data-indesf]").forEach(b => b.onclick = () => { const g = e.pag.find(p => p.id === b.dataset.indesf); b.disabled = true; mudarPg(b.dataset.indesf, {status: g && g.nf_arquivo ? "nf_enviada" : "a_pagar", pago_em: null}); });
  box.querySelectorAll("[data-inpix]").forEach(b => b.onclick = async () => { try{ await navigator.clipboard.writeText(b.dataset.inpix); b.textContent = "Copiado"; }catch(err){ b.textContent = "Não copiou"; } setTimeout(() => { if(b.isConnected) b.textContent = "Copiar PIX"; }, 2000); });
  box.querySelectorAll("[data-innf]").forEach(b => b.onclick = async () => {
    const g = e.pag.find(p => p.id === b.dataset.innf); if(!g || !g.nf_arquivo) return;
    const w = window.open("", "_blank"); b.disabled = true;
    const r = await ctx.sb.storage.from("influ-nf").createSignedUrl(g.nf_arquivo, 600); b.disabled = false;
    if(r.error || !r.data){ if(w) w.close(); e.msg = ["Não foi possível abrir a nota. " + ((r.error && r.error.message) || ""), "bad"]; render(box); return; }
    if(w) w.location = r.data.signedUrl; else location.href = r.data.signedUrl;
  });
}

/* ---------- gravação ---------- */
async function salvarInf(form){
  const e = E(), v = id => (form.querySelector("#in-" + id).value || "").trim(), m = form.querySelector("#in-fmsg");
  const dados = {nome: v("nome"), instagram: arroba(v("instagram")), email: v("email") || null, telefone: v("telefone") || null, cupom: cupomOk(v("cupom")), desconto: v("desconto") || null,
    comissao_pct: Math.min(100, Math.max(0, parseFloat(v("comissao").replace(",", ".")) || 0)), status: form.querySelector("#in-status").value, obs: v("obs") || null, atualizado_em: new Date().toISOString()};
  const cp = form.querySelector("#in-portal"); if(cp) dados.portal = cp.checked;
  const erro = !dados.nome ? "Informe o nome." : !/^[a-z0-9._]{1,30}$/.test(dados.instagram) ? "Confira o @ do Instagram (letras, números, ponto e _)." : !/^[A-Z0-9_-]{2,40}$/.test(dados.cupom) ? "O cupom deve ter de 2 a 40 letras, números, - ou _ (sem espaço)." : dados.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dados.email) ? "Confira o e-mail." : dados.portal && !dados.email ? "Para liberar o portal, informe o e-mail do influenciador." : "";
  const dup = !erro && e.inf.find(i => i.id !== e.editInf && (i.instagram === dados.instagram || cupomOk(i.cupom) === dados.cupom));
  if(erro || dup){ m.innerHTML = `<div class="sv-aviso bad">${esc(erro || (dup.instagram === dados.instagram ? `@${dados.instagram} já está cadastrado.` : `O cupom ${dados.cupom} já é de ${dup.nome}.`))}</div>`; return; }
  const antesInf = infDe(e.editInf) ? {...infDe(e.editInf)} : null, antesPortal = !!(antesInf || {}).portal;
  const r = e.editInf === "novo" ? await ctx.sb.from("influ_influenciadores").insert({...dados, publisher_id: ctx.pubId()}).select().single()
    : await ctx.sb.from("influ_influenciadores").update(dados).eq("id", e.editInf).select().single();
  if(r.error){ m.innerHTML = `<div class="sv-aviso bad">Não foi possível salvar. ${esc(/duplicate|unique/i.test(r.error.message || "") ? "Esse @ ou cupom já está cadastrado." : r.error.message || "")}</div>`; return; }
  const novo = e.editInf === "novo";
  const liberou = dados.portal && !antesPortal;
  // cupom replicado na Nuvemshop quando a loja está conectada (novo cadastro, troca de cupom, desconto ou status)
  const idInf = (r.data && r.data.id) || e.editInf, ant = antesInf || {};
  const mudouCupom = novo || ant.cupom !== dados.cupom || ant.desconto !== dados.desconto || ant.status !== dados.status || !(ant.cupom_loja && ant.cupom_loja.id && lojaCupom() && ant.cupom_loja.plataforma === lojaCupom().plat);
  const extra = lojaCupom() && mudouCupom ? await cupomNaLoja(idInf) : "";
  e.editInf = null; e.msg = [(novo ? `${dados.nome} cadastrado. Os posts aparecem depois da próxima coleta diária do Social Listening.` : "Alterações salvas.") + extra + (liberou ? ` Portal liberado: envie para ${dados.email} o link ${linkPortal()} (primeiro acesso cria a senha).` : ""), /não foi|Não foi|Para criar/.test(extra) ? "bad" : "ok"];
  await carregar(true);
}
async function salvarCamp(form){
  const e = E(), v = id => (form.querySelector("#in-" + id).value || "").trim(), m = form.querySelector("#in-fmsg");
  const tags = [...new Set(v("ctags").split(/[\s,;]+/).map(limpaTag).filter(Boolean))].slice(0, 20);
  const dados = {nome: v("cnome"), inicio: v("cini"), fim: v("cfim"), hashtags: tags, mencao: arroba(v("cmen")) || null, exige_cupom: form.querySelector("#in-ccup").checked,
    posts_minimos: Math.min(50, Math.max(1, parseInt(v("cmin"), 10) || 1)), briefing: v("cbrief") || null,
    participantes: [...form.querySelectorAll(".in-cpart:checked")].map(x => x.value), atualizado_em: new Date().toISOString()};
  const erro = !dados.nome ? "Informe o nome da campanha." : !dados.inicio || !dados.fim ? "Informe o início e o fim." : dados.fim < dados.inicio ? "O fim não pode ser antes do início." : !tags.length && !dados.mencao ? "Informe pelo menos uma hashtag ou a menção à marca." : !dados.participantes.length ? "Escolha pelo menos um participante." : "";
  if(erro){ m.innerHTML = `<div class="sv-aviso bad">${esc(erro)}</div>`; return; }
  const r = e.editCamp === "novo" ? await ctx.sb.from("influ_campanhas").insert({...dados, publisher_id: ctx.pubId()}).select().single()
    : await ctx.sb.from("influ_campanhas").update(dados).eq("id", e.editCamp).select().single();
  if(r.error){ m.innerHTML = `<div class="sv-aviso bad">Não foi possível salvar. ${esc(r.error.message || "")}</div>`; return; }
  const id = (r.data && r.data.id) || e.editCamp;
  e.editCamp = null; e.campSel = id; e.msg = ["Campanha salva.", "ok"];
  await carregar(true);
}
async function excluir(tab, id){
  const e = E(), r = await ctx.sb.from(tab).delete().eq("id", id);
  if(r.error){ e.msg = ["Não foi possível excluir agora.", "bad"]; render(box); return; }
  Object.assign(e, {editInf: null, editCamp: null, campSel: null, confirma: null, msg: ["Excluído.", "ok"]});
  await carregar(true);
}

/* ---------- eventos ---------- */
function ligar(){
  const e = E(), $ = s => box.querySelector(s);
  box.querySelectorAll("[data-innav]").forEach(b => b.onclick = () => vai(b.dataset.innav));
  box.querySelectorAll("[data-ir]").forEach(b => b.onclick = () => vai(b.dataset.ir, b.dataset.novo ? {editInf: "novo"} : null));
  box.querySelectorAll("[data-incamp]").forEach(b => b.onclick = () => vai("campanhas", {campSel: b.dataset.incamp}));
  box.querySelectorAll("[data-inedc]").forEach(b => b.onclick = () => vai("campanhas", {editCamp: b.dataset.inedc}));
  box.querySelectorAll("[data-incupom]").forEach(b => b.onclick = async () => { b.disabled = true; b.textContent = "Criando…"; const t = await cupomNaLoja(b.dataset.incupom); e.msg = [t.trim(), /não foi|Não foi|Para criar/.test(t) ? "bad" : "ok"]; await carregar(true); });
  box.querySelectorAll("[data-ined]").forEach(b => b.onclick = () => { Object.assign(e, {editInf: b.dataset.ined, confirma: null, msg: null}); render(box); window.scrollTo(0, 0); });
  box.querySelectorAll("[data-incancela]").forEach(b => b.onclick = () => { Object.assign(e, {editInf: null, editCamp: null, confirma: null, msg: null}); render(box); });
  box.querySelectorAll("[data-involta]").forEach(b => b.onclick = () => { Object.assign(e, {campSel: null, msg: null}); render(box); });
  box.querySelectorAll("[data-inexclui]").forEach(b => b.onclick = () => { if(b.dataset.ok) excluir("influ_influenciadores", b.dataset.inexclui); else { e.confirma = b.dataset.inexclui; render(box); } });
  box.querySelectorAll("[data-inexcc]").forEach(b => b.onclick = () => { if(b.dataset.ok) excluir("influ_campanhas", b.dataset.inexcc); else { e.confirma = b.dataset.inexcc; render(box); } });
  const nv = $("#in-novo"); if(nv) nv.onclick = () => { Object.assign(e, {editInf: "novo", confirma: null, msg: null}); render(box); setTimeout(() => { const x = box.querySelector("#in-nome"); if(x) x.focus(); }, 0); };
  const nc = $("#in-novacamp"); if(nc) nc.onclick = () => { Object.assign(e, {editCamp: "novo", campSel: null, confirma: null, msg: null}); render(box); };
  const fi = $("#in-finf"); if(fi) fi.onsubmit = ev => { ev.preventDefault(); salvarInf(fi); };
  const fc = $("#in-fcamp"); if(fc){
    fc.onsubmit = ev => { ev.preventDefault(); salvarCamp(fc); };
    const conta = () => { const t = fc.querySelectorAll(".in-cpart:checked").length, n = fc.querySelector(".in-part").closest(".sv-bloco").querySelector(".note"); if(n) n.textContent = `${t} de ${e.inf.length} selecionados`; };
    fc.querySelectorAll(".in-cpart").forEach(x => x.onchange = conta);
    const todos = fc.querySelector("[data-intodos]"); if(todos) todos.onclick = () => { fc.querySelectorAll(".in-cpart").forEach(x => { const i = infDe(x.value); x.checked = !!i && i.status === "ativo"; }); conta(); };
    const nen = fc.querySelector("[data-innenhum]"); if(nen) nen.onclick = () => { fc.querySelectorAll(".in-cpart").forEach(x => x.checked = false); conta(); };
  }
  const bu = $("#in-busca"); if(bu) bu.addEventListener("input", () => { e.busca = bu.value; const pos = bu.selectionStart; render(box); const nb = box.querySelector("#in-busca"); if(nb){ nb.focus(); nb.setSelectionRange(pos, pos); } });
  const pe = $("#in-per"); if(pe) pe.onchange = () => { e.periodo = pe.value; render(box); };
  const ar = $("#in-arq"); if(ar) ar.onchange = () => { if(ar.files[0]) abrirArquivo(ar.files[0]); };
  box.querySelectorAll("[data-inmap]").forEach(s => s.onchange = () => { e.imp.map[s.dataset.inmap] = s.value === "" ? null : +s.value; render(box); });
  const im = $("#in-importar"); if(im) im.onclick = importar;
  const ia = $("#in-impabrir"); if(ia) ia.onclick = () => { e.impAberto = true; render(box); };
  const ic = $("#in-impcancela"); if(ic) ic.onclick = () => { e.imp = null; render(box); };
  box.querySelectorAll("[data-infil]").forEach(b => b.onclick = () => { e.filtroIns = b.dataset.infil; render(box); });
  box.querySelectorAll("[data-inapr]").forEach(b => b.onclick = () => { b.disabled = true; decidir(b.dataset.inapr, true).finally(() => { if(b.isConnected) b.disabled = false; }); });
  box.querySelectorAll("[data-inrec]").forEach(b => b.onclick = () => { b.disabled = true; decidir(b.dataset.inrec, false); });
  box.querySelectorAll("[data-incup]").forEach(i => i.oninput = () => { e.sugest[i.dataset.incup] = i.value; });
  const fp = $("#in-fprog"); if(fp){ fp.onsubmit = ev => { ev.preventDefault(); salvarProg(fp); }; ligarEditor(); }
  const ep = $("#in-editprog"); if(ep) ep.onclick = () => { e.editProg = true; render(box); };
  box.querySelectorAll("[data-inprogcancela]").forEach(b => b.onclick = () => { e.editProg = false; render(box); });
  const cpo = $("#in-copiaportal"); if(cpo) cpo.onclick = async () => { try{ await navigator.clipboard.writeText(linkPortal()); cpo.textContent = "Link copiado"; }catch(err){ cpo.textContent = "Não foi possível copiar"; } setTimeout(() => { if(cpo.isConnected) cpo.textContent = "Copiar link do portal"; }, 2500); };
  ligarFin($); ligarShop($); ligarNuvem($);
  const cl = $("#in-copialink"); if(cl) cl.onclick = async () => { try{ await navigator.clipboard.writeText(linkPagina()); cl.textContent = "Link copiado"; }catch(err){ cl.textContent = "Não foi possível copiar"; } setTimeout(() => { if(cl.isConnected) cl.textContent = "Copiar link da página"; }, 2500); };
  const co = $("#in-cobrar"); if(co) co.onclick = async () => {
    const c = e.camp.find(x => x.id === e.campSel), dev = participantes(c).map(i => ({i, ...entrega(c, i)})).filter(x => x.sit === "pendente" || x.sit === "nao");
    const txt = `Campanha ${c.nome} (${fmtData(c.inicio)} a ${fmtData(c.fim)}) · ainda sem a entrega combinada:\n` + dev.map(x => `• ${x.i.nome} (@${x.i.instagram})${x.i.telefone ? " · " + x.i.telefone : ""} · ${x.n} de ${x.min} ${x.min == 1 ? "post" : "posts"}`).join("\n") + `\nConta como entrega: ${[(c.hashtags || []).map(t => "#" + t).join(" "), c.mencao ? "@" + c.mencao : ""].filter(Boolean).join(" ou ")}${c.exige_cupom ? " + cupom" : ""}.`;
    try{ await navigator.clipboard.writeText(txt); co.textContent = "Lista copiada"; }catch(err){ co.textContent = "Não foi possível copiar"; }
    setTimeout(() => { if(co.isConnected) co.textContent = "Copiar lista de pendentes"; }, 2500);
  };
}

// troca de subpágina pelo menu lateral (ui3 muda html[data-insec])
new MutationObserver(() => { if(box && box.isConnected && !box.closest("[hidden]")){ if(!pelaTela) Object.assign(E(), {editInf: null, editCamp: null, campSel: null, confirma: null, msg: null, editProg: false, finConfirma: null, shopMsg: null, shopTroca: false, shopConf: false, nuvemMsg: null, nuvemConf: false}); pelaTela = false; render(box); } }).observe(document.documentElement, {attributes: true, attributeFilter: ["data-insec"]});

return {render, limpar: () => { box = null; }, recarregar: () => carregar(true)};
};
