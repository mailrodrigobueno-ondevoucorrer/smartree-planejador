/* SmarTree · Report de campanhas
   Campanhas programadas no Google Ad Manager (um pedido = uma campanha), atualizadas todo dia pelo relatório
   agendado "SmarTree - Campanhas diárias". Visão consolidada, entrega por dia, Excel e acesso para o cliente
   (anunciante ou agência) acompanhar as próprias campanhas sem acionar o publisher. */
window.SmarTreeReport = function(ctx){
const esc = ctx.esc;
const $ = s => document.querySelector(s);
const num = v => v==null || isNaN(v) ? "—" : Math.round(v).toLocaleString("pt-BR");
const pct = (v, n=2) => v==null || !isFinite(v) ? "—" : (v*100).toLocaleString("pt-BR", {minimumFractionDigits:n, maximumFractionDigits:n}) + "%";
const iso = d => d.toISOString().slice(0,10);
const dataDe = s => new Date(s + "T12:00:00Z");
const somaDias = (s, n) => { const d = dataDe(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const fd = s => !s ? "—" : s.startsWith("9999") ? "sem término" : `${s.slice(8,10)}/${s.slice(5,7)}/${s.slice(0,4)}`;
const fdc = s => `${s.slice(8,10)}/${s.slice(5,7)}`;
const DSEM = ["dom","seg","ter","qua","qui","sex","sáb"];
const MESES = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
const norm = s => String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const nomeCamp = n => String(n || "").replace(/_/g, " ").replace(/\s+/g, " ").trim();
const lsGet = k => { try{ return localStorage.getItem(k); }catch(e){ return null; } };
const lsSet = (k, v) => { try{ localStorage.setItem(k, v); }catch(e){} };

const st = {box:null, pid:null, dados:{}, det:null, acc:null, integ:null, msg:"", imp:null};
const perfil = () => ctx.perfil();
const ehCliente = () => perfil() === "cliente";
const gestor = () => ctx.admin() || perfil() === "master" || perfil() === "admin";
const secao = () => { const s = document.documentElement.dataset.rpsec || "campanhas"; return (s === "acessos" && !gestor()) || (s === "config" && !ctx.admin()) ? "campanhas" : s; };
const prefs = pid => { try{ return {periodo:"mes", status:"todos", anunciante:"", busca:"", internos:false, ...JSON.parse(lsGet("rp:" + pid) || "{}")}; }catch(e){ return {periodo:"mes", status:"todos", anunciante:"", busca:"", internos:false}; } };
const salvarPrefs = (pid, P) => lsSet("rp:" + pid, JSON.stringify({...P, busca:""}));

/* campanhas internas do publisher (autopromoção): anunciante com o mesmo nome do publisher, ou listados na configuração */
const internos = pub => { const lista = ((pub && pub.report && pub.report.internos) || []).map(String); const base = norm(pub && pub.nome).replace(/[^a-z0-9]/g, "");
  return c => lista.includes(String(c.anunciante_id)) || (base.length >= 3 && norm(c.anunciante).replace(/[^a-z0-9]/g, "") === base); };

/* período */
function janela(P, ult){
  const fim = ult || iso(new Date()), m = fim.slice(0,7);
  if(P.periodo === "mes") return {ini: m + "-01", fim, rot: `${MESES[+m.slice(5)-1]} de ${m.slice(0,4)}`};
  if(P.periodo === "mesant"){ const d = dataDe(m + "-01"); d.setUTCDate(0); const f = iso(d); return {ini: f.slice(0,7) + "-01", fim: f, rot: `${MESES[+f.slice(5,7)-1]} de ${f.slice(0,4)}`}; }
  if(P.periodo === "ano") return {ini: fim.slice(0,4) + "-01-01", fim, rot: `${fim.slice(0,4)} até agora`};
  if(P.periodo === "pers" && P.ini && P.fim) return {ini: P.ini, fim: P.fim, rot: `${fd(P.ini)} a ${fd(P.fim)}`};
  const n = +P.periodo || 30; return {ini: somaDias(fim, -(n-1)), fim, rot: `últimos ${n} dias`};
}

/* status da campanha na data da última atualização */
function status(c, ult){
  const ug = c.ultimo_geral || c.ultimo;
  if(c.ini && c.ini > ult) return ["accent", "Agendada", "ag"];
  if(ug && ug >= somaDias(ult, -2)) return ["ok", "Em andamento", "and"];
  if(c.fim && !c.fim.startsWith("9999") && c.fim < ult) return ["", "Finalizada", "fin"];
  return ["warn", "Sem entrega recente", "sem"];
}

/* ---------- dados ---------- */
async function carregar(pid, P, forcar){
  const k = pid + "|" + JSON.stringify([P.periodo, P.ini, P.fim]);
  if(!forcar && st.dados[k] && st.dados[k].status !== "erro") return st.dados[k];
  const ult0 = st.ultimo && st.ultimo[pid];
  const w = janela(P, ult0);
  st.dados[k] = {status:"carregando"};
  const r = await ctx.sb.rpc("report_campanhas", {p_publisher: pid, p_ini: w.ini, p_fim: w.fim});
  if(r.error){ st.dados[k] = {status:"erro", msg: /report_campanhas|function/i.test(r.error.message||"") ? "Rode a migração supabase/migracoes/027_report.sql no Supabase para ligar o Report." : "Não foi possível carregar as campanhas agora."}; return st.dados[k]; }
  const d = r.data || {};
  st.ultimo = st.ultimo || {};
  if(d.atualizado && d.atualizado !== ult0){ st.ultimo[pid] = d.atualizado; if(["mes","mesant","ano","7","30","90"].includes(P.periodo)) return carregar(pid, P, true); }
  st.dados[k] = {status:"ok", w: janela(P, d.atualizado), camps: d.campanhas || [], ult: d.atualizado || null, primeiro: d.primeiro || null};
  return st.dados[k];
}
async function carregarDet(pid, c, w){
  st.det = {c, w, status:"carregando"};
  const ini = c.ini && c.ini > w.ini ? c.ini : w.ini, fimC = c.fim && !c.fim.startsWith("9999") && c.fim < w.fim ? c.fim : w.fim;
  const r = await ctx.sb.rpc("report_campanha", {p_publisher: pid, p_pedido: c.pedido_id, p_ini: ini, p_fim: fimC});
  if(!st.det || st.det.c !== c) return;
  st.det = r.error ? {c, w, status:"erro"} : {c, w, status:"ok", dias: (r.data && r.data.dias) || [], itens: (r.data && r.data.itens) || []};
}

/* ---------- render ---------- */
function render(box){
  st.box = box;
  const pid = ctx.pubId(), pub = ctx.pub();
  if(!pid || !pub){ box.innerHTML = `<div class="panel empty">Selecione um publisher.</div>`; return; }
  if(st.pid !== pid){ st.pid = pid; st.det = null; st.acc = null; st.integ = null; st.imp = null; }
  aplicaMenu();
  const s = secao();
  const nav = `<nav class="rp-nav" aria-label="Seções do Report">${[["campanhas","Campanhas"], ...(gestor() ? [["acessos","Acessos de clientes"]] : []), ...(ctx.admin() ? [["config","Configuração"]] : [])].map(([k,n]) => `<button type="button" class="btn sm" data-rpnav="${k}" aria-pressed="${s===k}">${n}</button>`).join("")}</nav>`;
  if(s === "acessos") return renderAcessos(box, pid, pub, nav);
  if(s === "config") return renderConfig(box, pid, pub, nav);
  const P = prefs(pid);
  const k = pid + "|" + JSON.stringify([P.periodo, P.ini, P.fim]);
  const D = st.dados[k];
  if(!D || D.status === "carregando"){ box.innerHTML = `<div class="rp">${nav}<div class="panel empty">Carregando as campanhas…</div></div>`; if(!D) carregar(pid, P).then(() => { if(st.box === box && ctx.pubId() === pid) render(box); }); ligarNav(box); return; }
  if(D.status === "erro"){ box.innerHTML = `<div class="rp">${nav}<div class="panel empty">${esc(D.msg)} <button class="btn sm" id="rp-retry">Tentar de novo</button></div></div>`; ligarNav(box); $("#rp-retry").onclick = () => { delete st.dados[k]; render(box); }; return; }
  if(st.det) return renderDet(box, pid, pub, D, nav);
  renderLista(box, pid, pub, P, D, nav);
}

function filtrar(P, D, pub){
  const ehInt = internos(pub);
  let l = D.camps.map(c => ({...c, _st: status(c, D.ult || D.w.fim), _int: ehInt(c)}));
  if(!ehCliente() && !P.internos) l = l.filter(c => !c._int);
  if(P.anunciante && !ehCliente()) l = l.filter(c => String(c.anunciante_id) === P.anunciante);
  if(P.status !== "todos") l = l.filter(c => c._st[2] === P.status);
  if(P.busca){ const q = norm(P.busca); l = l.filter(c => norm(c.pedido).replace(/_/g," ").includes(q) || (!ehCliente() && norm(c.anunciante).includes(q))); }
  return l;
}
const tot = l => l.reduce((a, c) => ({i: a.i + (+c.imps||0), k: a.k + (+c.cliques||0), v: a.v + (+c.visiveis||0), m: a.m + (+c.mensuraveis||0)}), {i:0, k:0, v:0, m:0});
const pilVA = v => v==null || !isFinite(v) ? "—" : `<span class="an-pil ${v<0.5?"bad":v<0.7?"warn":"ok"}">${pct(v,0)}</span>`;
function andamento(c, ult){
  if(!c.fim || c.fim.startsWith("9999")) return `<div class="note">contínua</div>`;
  const a = dataDe(c.ini || c.fim), b = dataDe(c.fim), h = dataDe(ult), p = b > a ? Math.max(0, Math.min(1, (h - a)/(b - a))) : 1, rest = Math.round((b - h)/864e5);
  return `<div class="rp-prog" title="${pct(p,0)} do período da campanha"><div><i style="width:${(p*100).toFixed(0)}%"></i></div><span>${rest > 0 ? `faltam ${rest} dia${rest>1?"s":""}` : rest === 0 ? "termina hoje" : "encerrada"}</span></div>`;
}

function renderLista(box, pid, pub, P, D, nav){
  const l = filtrar(P, D, pub), t = tot(l), cli = ehCliente(), ult = D.ult || D.w.fim;
  const anuns = [...new Map(D.camps.map(c => [String(c.anunciante_id), c.anunciante])).entries()].sort((a,b) => a[1].localeCompare(b[1], "pt-BR"));
  const qtdInt = cli ? 0 : D.camps.filter(internos(pub)).length;
  const opt = (v, t, s) => `<option value="${esc(v)}"${String(s)===String(v)?" selected":""}>${esc(t)}</option>`;
  const nomeCli = cli && anuns.length === 1 ? anuns[0][1] : null;
  box.innerHTML = `<div class="rp">${nav}
    ${cli ? `<div class="rp-cli">Você está vendo ${nomeCli ? `as campanhas de <b>${esc(nomeCli)}</b>` : "as campanhas liberadas para você"} na ${esc(pub.nome)}.</div>` : ""}
    <div class="result-head"><div><h2>${cli ? "Minhas campanhas" : `Campanhas · ${esc(pub.nome)}`}</h2><p class="note">${cli ? "Impressões, cliques e CTR de cada campanha, atualizados todo dia" : "Campanhas programadas no Google Ad Manager: um pedido = uma campanha"}</p></div>
      <div class="actions">${!cli && gestor() ? `<button class="btn" data-rpnav="acessos">Acessos de clientes</button>` : ""}<button class="btn" id="rp-xlsx"${l.length ? "" : " disabled"}>Exportar Excel</button></div></div>
    <div class="panel an-filtros rp-f">
      <label>Período<select class="in" data-rpp="periodo">${opt("mes","Este mês",P.periodo)}${opt("mesant","Mês passado",P.periodo)}${opt("7","Últimos 7 dias",P.periodo)}${opt("30","Últimos 30 dias",P.periodo)}${opt("90","Últimos 90 dias",P.periodo)}${opt("ano","Este ano",P.periodo)}${opt("pers","Personalizado",P.periodo)}</select></label>
      ${P.periodo === "pers" ? `<label>De<input type="date" class="in" data-rpp="ini" value="${esc(P.ini || D.w.ini)}"${D.primeiro ? ` min="${D.primeiro}"` : ""}${D.ult ? ` max="${D.ult}"` : ""}></label><label>Até<input type="date" class="in" data-rpp="fim" value="${esc(P.fim || D.w.fim)}"${D.primeiro ? ` min="${D.primeiro}"` : ""}${D.ult ? ` max="${D.ult}"` : ""}></label>` : ""}
      <label>Status<select class="in" data-rpp="status">${opt("todos","Todos",P.status)}${opt("and","Em andamento",P.status)}${opt("sem","Sem entrega recente",P.status)}${opt("fin","Finalizadas",P.status)}</select></label>
      ${!cli && anuns.length > 1 ? `<label>Anunciante<select class="in" data-rpp="anunciante">${opt("","Todos os anunciantes",P.anunciante)}${anuns.map(([id,n]) => opt(id, n, P.anunciante)).join("")}</select></label>` : ""}
      <label class="rp-busca">${cli ? "Buscar campanha" : "Buscar"}<input class="in" type="search" id="rp-busca" placeholder="${cli ? "Nome da campanha" : "Campanha ou anunciante"}" value="${esc(P.busca || "")}"></label>
      ${!cli && qtdInt ? `<label class="rp-ck"><input type="checkbox" data-rpp="internos"${P.internos ? " checked" : ""}> Mostrar campanhas internas da ${esc(pub.nome)} (${qtdInt})</label>` : ""}
      <span class="note rp-per">${esc(D.w.rot)} · ${fd(D.w.ini)} a ${fd(D.w.fim)}</span>
    </div>
    ${!D.camps.length ? `<div class="panel empty">${D.ult ? `Nenhuma campanha com entrega em ${esc(D.w.rot)}.` : cli ? "Ainda não há campanhas liberadas para você. Fale com o seu contato na " + esc(pub.nome) + "." : "Ainda não há dados de campanhas. " + (ctx.admin() ? `Importe o relatório do GAM em <button class="linkbtn" data-rpnav="config">Configuração</button>.` : "Assim que a equipe SmarTree ligar o relatório do GAM, as campanhas aparecem aqui.")}</div>` : `
    <div class="cards an-kpis">
      <div class="card"><span class="k">Campanhas</span><span class="v">${l.length}</span><span class="note">${l.filter(c => c._st[2]==="and").length} em andamento</span></div>
      <div class="card an-dest"><span class="k">Impressões</span><span class="v">${num(t.i)}</span></div>
      <div class="card"><span class="k">Cliques</span><span class="v">${num(t.k)}</span></div>
      <div class="card"><span class="k">CTR</span><span class="v">${pct(t.i ? t.k/t.i : null)}</span><span class="note">cliques ÷ impressões</span></div>
      ${t.m ? `<div class="card"><span class="k">Viewability</span><span class="v">${pct(t.v/t.m, 1)}</span><span class="note">Active View</span></div>` : ""}
    </div>
    <div class="panel section">${l.length ? `<div class="tablebox"><table class="an-tab rp-tab"><thead><tr><th>Campanha</th><th>Período</th><th>Status</th><th class="num">Impressões</th><th class="num">Cliques</th><th class="num">CTR</th>${t.m ? `<th class="num">Viewability</th>` : ""}</tr></thead><tbody>
      ${l.map(c => `<tr><td><button class="linkbtn rp-nome" data-rpcamp="${esc(c.pedido_id)}"><b>${esc(nomeCamp(c.pedido))}</b></button>${cli && anuns.length === 1 ? "" : `<div class="note">${esc(c.anunciante)}${c._int ? " · interna" : ""}</div>`}</td>
        <td class="rp-per-c">${fd(c.ini)} a ${fd(c.fim)}${andamento(c, ult)}</td><td><span class="chip ${c._st[0]}">${c._st[1]}</span></td>
        <td class="num">${num(c.imps)}</td><td class="num">${num(c.cliques)}</td><td class="num">${pct(c.imps ? c.cliques/c.imps : null)}</td>${t.m ? `<td class="num">${pilVA(c.mensuraveis ? c.visiveis/c.mensuraveis : null)}</td>` : ""}</tr>`).join("")}
      <tr class="tot"><td><b>Total</b></td><td></td><td></td><td class="num"><b>${num(t.i)}</b></td><td class="num"><b>${num(t.k)}</b></td><td class="num"><b>${pct(t.i ? t.k/t.i : null)}</b></td>${t.m ? `<td class="num"><b>${pct(t.v/t.m,0)}</b></td>` : ""}</tr>
      </tbody></table></div>` : `<p class="note">Nenhuma campanha com esses filtros.</p>`}
      <p class="note">Clique numa campanha para ver a entrega por dia. Fonte: Google Ad Manager (impressões e cliques do servidor de anúncios)${D.ult ? `, dados até ${fd(D.ult)}` : ""}. Atualizado todo dia pela manhã.</p></div>`}
  </div>`;
  ligarNav(box);
  const salvar = () => { salvarPrefs(pid, P); render(box); };
  box.querySelectorAll("[data-rpp]").forEach(el => el.onchange = () => { const k = el.dataset.rpp; P[k] = el.type === "checkbox" ? el.checked : el.value;
    if(k === "periodo" && P.periodo === "pers" && !P.ini){ P.ini = D.w.ini; P.fim = D.w.fim; }
    if(k === "ini" || k === "fim"){ if(!P.ini || !P.fim) return; if(P.ini > P.fim){ const x = P.ini; P.ini = P.fim; P.fim = x; } }
    salvar(); });
  const b = $("#rp-busca"); if(b){ b.oninput = () => { P.busca = b.value; clearTimeout(st.tb); st.tb = setTimeout(() => { const pos = b.selectionStart; renderLista(box, pid, pub, P, D, nav); const nb = $("#rp-busca"); if(nb){ nb.focus(); try{ nb.setSelectionRange(pos, pos); }catch(e){} } }, 250); }; }
  box.querySelectorAll("[data-rpcamp]").forEach(el => el.onclick = () => { const c = l.find(x => String(x.pedido_id) === el.dataset.rpcamp); if(!c) return; carregarDet(pid, c, D.w).then(() => { if(st.box === box) render(box); }); render(box); window.scrollTo({top:0}); });
  const x = $("#rp-xlsx"); if(x) x.onclick = () => exportarLista(pub, D, l).catch(() => alertaMsg(box, "Não foi possível gerar o Excel agora."));
}

function barras(dias, idx, cls, fmt, eixo){
  // dias: [[data, imps, cliques], ...] com todos os dias da janela (null = futuro)
  const W = 900, H = 170, ml = 62, mr = 8, mt = 10, mb = 24, n = dias.length, bw = (W - ml - mr)/Math.max(1, n);
  const mx0 = Math.max(1, ...dias.map(d => d[idx] || 0)), passo = [1,2,5,10,20,25,50,100,200,250,500,1000,2000,2500,5000,10000,20000,25000,50000,100000,200000,250000,500000,1e6,2e6,5e6].find(p => mx0*1.1/p <= 5) || Math.ceil(mx0/4);
  const mx = Math.ceil(mx0*1.1/passo)*passo, ys = v => mt + (1 - v/mx)*(H - mt - mb);
  let s = `<svg viewBox="0 0 ${W} ${H}" class="an-svg" role="img" aria-label="${esc(eixo)} por dia">`;
  for(let v = 0; v <= mx; v += passo) s += `<line class="an-grid" x1="${ml}" x2="${W-mr}" y1="${ys(v)}" y2="${ys(v)}"/><text class="an-ax" x="${ml-6}" y="${ys(v)+4}" text-anchor="end">${fmt(v)}</text>`;
  const cada = Math.max(1, Math.ceil(n/8));
  dias.forEach((d, i) => { const x = ml + i*bw, g = Math.min(4, bw*0.2);
    if(d[idx] == null) s += `<rect class="rp-fut" x="${(x+g/2).toFixed(1)}" y="${H-mb-5}" width="${Math.max(1,bw-g).toFixed(1)}" height="5" rx="2"/>`;
    else { const h = Math.max(d[idx] > 0 ? 1.5 : 0, d[idx]/mx*(H-mt-mb)); s += `<rect class="${cls}" x="${(x+g/2).toFixed(1)}" y="${(H-mb-h).toFixed(1)}" width="${Math.max(1,bw-g).toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(3, bw/4).toFixed(1)}"><title>${fdc(d[0])}: ${num(d[idx])} ${eixo.toLowerCase()}</title></rect>`; }
    if(i % cada === 0 || i === n-1) s += `<text class="an-ax" x="${(x+bw/2).toFixed(1)}" y="${H-6}" text-anchor="middle">${fdc(d[0])}</text>`; });
  return s + `</svg>`;
}

function renderDet(box, pid, pub, D, nav){
  const T = st.det, c = T.c, cli = ehCliente();
  const voltar = `<p class="rp-bc"><button class="linkbtn" id="rp-voltar">${cli ? "Minhas campanhas" : "Campanhas"}</button> › ${esc(nomeCamp(c.pedido))}</p>`;
  const head = `<div class="result-head"><div><h2>${esc(nomeCamp(c.pedido))}</h2><p class="note">${esc(c.anunciante)} · ${fd(c.ini)} a ${fd(c.fim)}${cli ? "" : ` · pedido ${esc(c.pedido_id)}`} · dados de ${esc(T.w.rot)}</p></div><div class="actions"><button class="btn" id="rp-xlsx-det"${T.status==="ok" ? "" : " disabled"}>Exportar Excel</button></div></div>`;
  if(T.status !== "ok"){ box.innerHTML = `<div class="rp">${nav}${voltar}${head}<div class="panel empty">${T.status === "erro" ? "Não foi possível carregar a campanha agora." : "Carregando a entrega por dia…"}</div></div>`; ligarDet(box, pid, pub, D); return; }
  const dias = T.dias.map(d => [String(d[0]).slice(0,10), +d[1]||0, +d[2]||0, d[3]==null ? null : +d[3], d[4]==null ? null : +d[4]]);
  const t = dias.reduce((a, d) => ({i:a.i+d[1], k:a.k+d[2], v:a.v+(d[3]||0), m:a.m+(d[4]||0)}), {i:0,k:0,v:0,m:0});
  // eixo: do início (dentro do período) até o fim da campanha, com os dias que faltam em cinza; sem término = até o último dia com dado
  const ult = D.ult || T.w.fim, ini = c.ini && c.ini > T.w.ini ? c.ini : T.w.ini;
  const fimEixo = c.fim && !c.fim.startsWith("9999") && c.fim <= somaDias(ult, 62) && T.w.fim >= ult ? c.fim : (c.fim && !c.fim.startsWith("9999") && c.fim < T.w.fim ? c.fim : T.w.fim);
  const mapa = new Map(dias.map(d => [d[0], d])), serie = [];
  for(let d = ini; d <= fimEixo && serie.length < 400; d = somaDias(d, 1)) serie.push(mapa.get(d) || (d > ult ? [d, null, null] : [d, 0, 0]));
  const diasCom = dias.filter(d => d[1] > 0).length, media = diasCom ? t.i/diasCom : 0;
  const total = c.fim && !c.fim.startsWith("9999") && c.ini ? Math.round((dataDe(c.fim) - dataDe(c.ini))/864e5) + 1 : null;
  const corridos = total ? Math.max(0, Math.min(total, Math.round((dataDe(ult) - dataDe(c.ini))/864e5) + 1)) : null;
  const melhor = dias.length ? dias.reduce((a, d) => d[1] > a[1] ? d : a) : null;
  box.innerHTML = `<div class="rp">${nav}${voltar}${head}
    <div class="cards an-kpis">
      <div class="card an-dest"><span class="k">Impressões</span><span class="v">${num(t.i)}</span><span class="note">média de ${num(media)} por dia</span></div>
      <div class="card"><span class="k">Cliques</span><span class="v">${num(t.k)}</span></div>
      <div class="card"><span class="k">CTR</span><span class="v">${pct(t.i ? t.k/t.i : null)}</span></div>
      ${t.m ? `<div class="card"><span class="k">Viewability</span><span class="v">${pct(t.v/t.m,1)}</span><span class="note">Active View</span></div>` : ""}
      <div class="card"><span class="k">Andamento</span><span class="v">${total ? `${corridos} de ${total} dias` : "Contínua"}</span><span class="note">${total ? (dataDe(c.fim) >= dataDe(ult) ? `termina em ${fd(c.fim)}` : `terminou em ${fd(c.fim)}`) : "sem data de término"}</span></div>
    </div>
    ${t.k === 0 && t.i > 10000 ? `<p class="rp-alerta">Nenhum clique registrado com ${num(t.i)} impressões. Vale conferir se o criativo tem a marcação de clique no Ad Manager.</p>` : ""}
    <div class="panel section"><div class="an-h"><div><h3>Entrega por dia</h3><p class="note">${melhor ? `Melhor dia: ${fdc(melhor[0])} (${DSEM[dataDe(melhor[0]).getUTCDay()]}), com ${num(melhor[1])} impressões. ` : ""}${serie.some(d => d[1] == null) ? "Os dias que ainda não aconteceram aparecem em cinza até o fim da campanha." : ""}</p></div></div>
      <p class="rp-lg"><i class="rp-li"></i>Impressões</p>${barras(serie, 1, "rp-bi", v => v >= 1000 ? num(v/1000) + " mil" : num(v), "Impressões")}
      <p class="rp-lg"><i class="rp-lk"></i>Cliques</p>${barras(serie, 2, "rp-bk", v => num(v), "Cliques")}</div>
    <div class="rp-2">
      <div class="panel section"><h3>Dia a dia</h3><div class="tablebox rp-scroll"><table class="an-tab"><thead><tr><th>Data</th><th class="num">Impressões</th><th class="num">Cliques</th><th class="num">CTR</th></tr></thead><tbody>
        <tr class="tot"><td><b>Total</b></td><td class="num"><b>${num(t.i)}</b></td><td class="num"><b>${num(t.k)}</b></td><td class="num"><b>${pct(t.i ? t.k/t.i : null)}</b></td></tr>
        ${[...dias].reverse().map(d => `<tr><td>${fdc(d[0])} · ${DSEM[dataDe(d[0]).getUTCDay()]}</td><td class="num">${num(d[1])}</td><td class="num">${num(d[2])}</td><td class="num">${pct(d[1] ? d[2]/d[1] : null)}</td></tr>`).join("")}</tbody></table></div><p class="note">Do dia mais recente para o mais antigo.</p></div>
      <div class="panel section"><h3>Por item de linha</h3><div class="tablebox"><table class="an-tab"><thead><tr><th>Item de linha</th><th class="num">Impressões</th><th class="num">Cliques</th><th class="num">CTR</th></tr></thead><tbody>
        ${T.itens.map(x => `<tr><td>${esc(x[0])}</td><td class="num">${num(x[1])}</td><td class="num">${num(x[2])}</td><td class="num">${pct(+x[1] ? x[2]/x[1] : null)}</td></tr>`).join("") || `<tr><td colspan="4" class="note">Sem entrega no período.</td></tr>`}</tbody></table></div>
        <p class="note">Cada formato ou praça da campanha (item de linha no Ad Manager) aparece aqui.</p></div>
    </div></div>`;
  ligarDet(box, pid, pub, D, dias);
}
function ligarDet(box, pid, pub, D, dias){
  ligarNav(box);
  const v = $("#rp-voltar"); if(v) v.onclick = () => { st.det = null; render(box); window.scrollTo({top:0}); };
  const x = $("#rp-xlsx-det"); if(x && dias) x.onclick = () => exportarDet(pub, st.det, dias).catch(() => alertaMsg(box, "Não foi possível gerar o Excel agora."));
}
function alertaMsg(box, t){ const p = document.createElement("p"); p.className = "rp-alerta"; p.textContent = t; const r = box.querySelector(".rp"); if(r) r.prepend(p); }

/* ---------- Excel ---------- */
function cabXl(ws, titulo, sub){
  ws.addRow([titulo]).font = {bold:true, size:14};
  ws.addRow([sub]).font = {color:{argb:"FF5E6857"}};
  ws.addRow([]);
}
function headXl(ws){ const acc = (getComputedStyle(document.documentElement).getPropertyValue("--accent-strong").trim() || "#4A7A12").replace("#","").toUpperCase();
  const r = ws.lastRow; r.font = {bold:true, color:{argb:"FFFFFFFF"}}; r.fill = {type:"pattern", pattern:"solid", fgColor:{argb:"FF" + acc}}; r.height = 20; }
const INT = '#,##0', PC = '0.00%', PC0 = '0%';
async function exportarLista(pub, D, l){
  if(!window.ExcelJS) throw new Error("ExcelJS");
  const wb = new ExcelJS.Workbook(); wb.creator = "SmarTree";
  const ws = wb.addWorksheet("Campanhas", {views:[{showGridLines:false, state:"frozen", ySplit:4}]});
  cabXl(ws, `Campanhas · ${pub.nome}`, `${D.w.rot}: ${fd(D.w.ini)} a ${fd(D.w.fim)} · fonte: Google Ad Manager`);
  ws.addRow(["Campanha","Anunciante","Início","Término","Status","Impressões","Cliques","CTR","Viewability"]); headXl(ws);
  for(const c of l) ws.addRow([nomeCamp(c.pedido), c.anunciante, c.ini ? dataDe(c.ini) : null, c.fim && !c.fim.startsWith("9999") ? dataDe(c.fim) : "sem término", c._st[1], +c.imps||0, +c.cliques||0, c.imps ? c.cliques/c.imps : null, c.mensuraveis ? c.visiveis/c.mensuraveis : null]);
  const t = tot(l), n = ws.lastRow.number;
  const rt = ws.addRow(["Total", "", "", "", "", {formula:`SUM(F5:F${n})`, result:t.i}, {formula:`SUM(G5:G${n})`, result:t.k}, {formula:`IF(F${n+1}=0,"",G${n+1}/F${n+1})`, result: t.i ? t.k/t.i : 0}, t.m ? t.v/t.m : null]); rt.font = {bold:true};
  [null, null, "dd/mm/yyyy", "dd/mm/yyyy", null, INT, INT, PC, PC0].forEach((f, i) => { if(f) ws.getColumn(i+1).numFmt = f; });
  ws.columns.forEach((c, i) => c.width = [44,24,12,13,20,15,11,10,13][i]);
  ws.autoFilter = {from:{row:4, column:1}, to:{row:4, column:9}};
  await ctx.salvar(`Campanhas ${pub.nome} ${D.w.ini} a ${D.w.fim}.xlsx`, await wb.xlsx.writeBuffer());
}
async function exportarDet(pub, T, dias){
  if(!window.ExcelJS) throw new Error("ExcelJS");
  const c = T.c, wb = new ExcelJS.Workbook(); wb.creator = "SmarTree";
  const ws = wb.addWorksheet("Dia a dia", {views:[{showGridLines:false, state:"frozen", ySplit:4}]});
  cabXl(ws, nomeCamp(c.pedido), `${c.anunciante} · campanha de ${fd(c.ini)} a ${fd(c.fim)} · ${T.w.rot} · fonte: Google Ad Manager`);
  ws.addRow(["Data","Dia da semana","Impressões","Cliques","CTR","Viewability"]); headXl(ws);
  for(const d of dias) ws.addRow([dataDe(d[0]), DSEM[dataDe(d[0]).getUTCDay()], d[1], d[2], d[1] ? d[2]/d[1] : null, d[4] ? d[3]/d[4] : null]);
  const n = ws.lastRow.number, ti = dias.reduce((s,d)=>s+d[1],0), tk = dias.reduce((s,d)=>s+d[2],0);
  ws.addRow(["Total", "", {formula:`SUM(C5:C${n})`, result:ti}, {formula:`SUM(D5:D${n})`, result:tk}, {formula:`IF(C${n+1}=0,"",D${n+1}/C${n+1})`, result: ti ? tk/ti : 0}, null]).font = {bold:true};
  ["dd/mm/yyyy", null, INT, INT, PC, PC0].forEach((f, i) => { if(f) ws.getColumn(i+1).numFmt = f; });
  ws.columns.forEach((col, i) => col.width = [12,14,15,11,10,13][i]);
  const w2 = wb.addWorksheet("Itens de linha", {views:[{showGridLines:false}]});
  cabXl(w2, nomeCamp(c.pedido), "Entrega por item de linha no período");
  w2.addRow(["Item de linha","Impressões","Cliques","CTR"]); headXl(w2);
  for(const x of T.itens) w2.addRow([x[0], +x[1]||0, +x[2]||0, +x[1] ? x[2]/x[1] : null]);
  [null, INT, INT, PC].forEach((f, i) => { if(f) w2.getColumn(i+1).numFmt = f; });
  w2.columns.forEach((col, i) => col.width = [44,15,11,10][i]);
  await ctx.salvar(`${nomeCamp(c.pedido)} ${T.w.ini} a ${T.w.fim}.xlsx`, await wb.xlsx.writeBuffer());
}

/* ---------- acessos de clientes ---------- */
async function carregarAcc(pid){
  st.acc = {status:"carregando"};
  const r = await ctx.sb.rpc("report_anunciantes", {p_publisher: pid});
  st.acc = r.error ? {status:"erro", msg: r.error.message} : {status:"ok", ...(r.data || {anunciantes:[], pedidos:[], clientes:[]})};
}
function renderAcessos(box, pid, pub, nav){
  if(!st.acc || st.acc.status === "carregando"){ box.innerHTML = `<div class="rp">${nav}<div class="panel empty">Carregando os acessos…</div></div>`; ligarNav(box); if(!st.acc) carregarAcc(pid).then(() => { if(st.box === box) render(box); }); return; }
  if(st.acc.status === "erro"){ box.innerHTML = `<div class="rp">${nav}<div class="panel empty">${/report_anunciantes|function/i.test(st.acc.msg||"") ? "Rode a migração supabase/migracoes/027_report.sql no Supabase para ligar o Report." : esc(st.acc.msg || "Não foi possível carregar os acessos.")}</div></div>`; ligarNav(box); return; }
  const A = st.acc, ehInt = internos(pub), anNome = new Map(A.anunciantes.map(a => [String(a.id), a.nome])), pdNome = new Map(A.pedidos.map(p => [String(p.id), p.nome]));
  const f = st.form || (st.form = {email:"", nome:"", modo:"anunciante", anunciantes:[], pedidos:[], busca:"", editando:null});
  const anunsExt = A.anunciantes.filter(a => !ehInt({anunciante_id:a.id, anunciante:a.nome}));
  const q = norm(f.busca);
  const lista = f.modo === "anunciante" ? anunsExt.filter(a => !q || norm(a.nome).includes(q)).map(a => [String(a.id), a.nome, `${A.pedidos.filter(p => String(p.anunciante_id) === String(a.id)).length} campanha(s)`])
    : A.pedidos.filter(p => !ehInt({anunciante_id:p.anunciante_id, anunciante:anNome.get(String(p.anunciante_id))}) && (!q || norm(p.nome).replace(/_/g," ").includes(q) || norm(anNome.get(String(p.anunciante_id))).includes(q))).slice(0, 80)
        .map(p => [String(p.id), nomeCamp(p.nome), `${anNome.get(String(p.anunciante_id)) || ""} · última entrega ${fd(String(p.ultimo).slice(0,10))}`]);
  const marcados = f.modo === "anunciante" ? f.anunciantes : f.pedidos;
  box.innerHTML = `<div class="rp">${nav}
    <div class="result-head"><div><h2>Acessos de clientes</h2><p class="note">Cada pessoa vê só as campanhas liberadas para ela e baixa o Excel delas. Não vê outros anunciantes, receita nem as campanhas internas da ${esc(pub.nome)}.</p></div></div>
    ${st.msg ? `<p class="rp-ok">${esc(st.msg)}</p>` : ""}
    <div class="panel section"><h3>Clientes com acesso (${A.clientes.length})</h3>
      ${A.clientes.length ? `<div class="tablebox"><table class="an-tab"><thead><tr><th>Pessoa</th><th>Liberado por</th><th>Campanhas visíveis</th><th>Situação</th><th></th></tr></thead><tbody>
      ${A.clientes.map(c => { const an = (c.anunciantes||[]).map(i => anNome.get(String(i)) || i), pd = (c.pedidos||[]).map(i => nomeCamp(pdNome.get(String(i)) || i));
        const qtd = A.pedidos.filter(p => (c.anunciantes||[]).includes(String(p.anunciante_id)) || (c.pedidos||[]).includes(String(p.id))).length;
        return `<tr><td><b>${esc(c.nome || c.email.split("@")[0])}</b><div class="note">${esc(c.email)}</div></td>
        <td>${an.length ? `<span class="chip accent">${an.length > 1 ? "Anunciantes" : "Anunciante"}: ${esc(an.join(", "))}</span>` : ""}${pd.length ? `<span class="chip warn">${pd.length} campanha${pd.length>1?"s":""} específica${pd.length>1?"s":""}</span>` : ""}</td>
        <td>${an.length ? `${qtd} campanha${qtd!==1?"s":""}, inclusive as novas` : esc(pd.slice(0,2).join(", ")) + (pd.length > 2 ? ` e mais ${pd.length-2}` : "")}</td>
        <td>${c.ativo ? `<span class="chip ok">Acesso ativo</span>` : `<span class="chip">Convite enviado</span>`}</td>
        <td class="rp-acoes"><button class="linkbtn" data-rpedit="${esc(c.email)}">Editar</button> ${st.rmConf === c.email ? `<button class="btn sm danger-o" data-rprmok="${esc(c.email)}">Confirmar remoção</button> <button class="linkbtn" data-rprmnao>Cancelar</button>` : `<button class="linkbtn" data-rprm="${esc(c.email)}">Remover</button>`}</td></tr>`; }).join("")}
      </tbody></table></div>` : `<p class="note">Ninguém de fora tem acesso ainda. Convide o primeiro cliente abaixo.</p>`}</div>
    <div class="panel section rp-conv" id="rp-form"><h3>${f.editando ? "Editar acesso" : "Convidar cliente"}</h3>
      <div class="fields rp-fields"><label>E-mail<input class="in" type="email" id="rp-email" value="${esc(f.email)}" placeholder="pessoa@anunciante.com.br"${f.editando ? " readonly" : ""}></label>
        <label>Nome (opcional)<input class="in" id="rp-nome" value="${esc(f.nome)}" placeholder="Nome ou área"></label></div>
      <div class="an-dsem rp-modo" role="group" aria-label="Liberar por"><span class="an-rot">Liberar por</span><button type="button" class="btn sm" data-rpmodo="anunciante" aria-pressed="${f.modo==="anunciante"}">Anunciante (inclui campanhas futuras)</button><button type="button" class="btn sm" data-rpmodo="pedido" aria-pressed="${f.modo==="pedido"}">Campanhas específicas</button></div>
      <input class="in rp-fbusca" type="search" id="rp-fbusca" placeholder="${f.modo==="anunciante" ? "Buscar anunciante" : "Buscar campanha ou anunciante"}" value="${esc(f.busca)}">
      <div class="rp-escolha">${lista.map(([id, n, sub]) => `<label class="rp-op"><input type="checkbox" value="${esc(id)}"${marcados.includes(id) ? " checked" : ""}><span>${esc(n)}</span><small>${esc(sub)}</small></label>`).join("") || `<p class="note">Nada encontrado.</p>`}</div>
      <p class="note">${f.anunciantes.length ? `${f.anunciantes.length} anunciante(s)` : ""}${f.anunciantes.length && f.pedidos.length ? " e " : ""}${f.pedidos.length ? `${f.pedidos.length} campanha(s)` : ""}${f.anunciantes.length || f.pedidos.length ? " marcado(s)." : "Marque ao menos um anunciante ou uma campanha."} O cliente entra pelo endereço da ${esc(pub.nome)} na SmarTree, cria a senha com este e-mail e já cai nas campanhas dele.</p>
      ${st.erro ? `<p class="rp-alerta">${esc(st.erro)}</p>` : ""}
      <div class="rp-btns"><button class="btn primary" id="rp-salvar">${f.editando ? "Salvar alterações" : "Liberar acesso"}</button>${f.editando ? `<button class="btn" id="rp-cancelar">Cancelar</button>` : ""}</div></div>
  </div>`;
  ligarNav(box);
  const ler = () => { f.email = $("#rp-email").value.trim(); f.nome = $("#rp-nome").value; };
  box.querySelectorAll(".rp-op input").forEach(el => el.onchange = () => { const arr = f.modo === "anunciante" ? f.anunciantes : f.pedidos; const i = arr.indexOf(el.value); if(el.checked && i < 0) arr.push(el.value); if(!el.checked && i >= 0) arr.splice(i, 1); ler(); render(box); });
  box.querySelectorAll("[data-rpmodo]").forEach(el => el.onclick = () => { ler(); f.modo = el.dataset.rpmodo; f.busca = ""; render(box); });
  const fb = $("#rp-fbusca"); fb.oninput = () => { clearTimeout(st.tb); st.tb = setTimeout(() => { ler(); f.busca = fb.value; const pos = fb.selectionStart; render(box); const n = $("#rp-fbusca"); n.focus(); try{ n.setSelectionRange(pos, pos); }catch(e){} }, 250); };
  box.querySelectorAll("[data-rpedit]").forEach(el => el.onclick = () => { const c = A.clientes.find(x => x.email === el.dataset.rpedit); st.form = {email:c.email, nome:c.nome || "", modo:(c.anunciantes||[]).length ? "anunciante" : "pedido", anunciantes:[...(c.anunciantes||[])].map(String), pedidos:[...(c.pedidos||[])].map(String), busca:"", editando:c.email}; st.erro = ""; st.msg = ""; render(box); $("#rp-form").scrollIntoView({behavior:"smooth"}); });
  box.querySelectorAll("[data-rprm]").forEach(el => el.onclick = () => { st.rmConf = el.dataset.rprm; render(box); });
  box.querySelectorAll("[data-rprmnao]").forEach(el => el.onclick = () => { st.rmConf = null; render(box); });
  box.querySelectorAll("[data-rprmok]").forEach(el => el.onclick = async () => { const r = await ctx.sb.rpc("report_cliente_remover", {p_publisher: pid, p_email: el.dataset.rprmok}); st.rmConf = null; st.msg = r.error ? "" : "Acesso removido."; st.erro = r.error ? "Não foi possível remover: " + r.error.message : ""; await carregarAcc(pid); render(box); });
  const cc = $("#rp-cancelar"); if(cc) cc.onclick = () => { st.form = null; st.erro = ""; render(box); };
  $("#rp-salvar").onclick = async () => { ler(); st.erro = ""; st.msg = "";
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)){ st.erro = "Informe um e-mail válido."; return render(box); }
    if(!f.anunciantes.length && !f.pedidos.length){ st.erro = "Marque ao menos um anunciante ou uma campanha."; return render(box); }
    const btn = $("#rp-salvar"); btn.disabled = true; btn.textContent = "Salvando…";
    const r = await ctx.sb.rpc("report_cliente_salvar", {p_publisher: pid, p_email: f.email, p_nome: f.nome, p_anunciantes: f.anunciantes, p_pedidos: f.pedidos});
    if(r.error){ st.erro = r.error.message || "Não foi possível salvar."; return render(box); }
    st.msg = f.editando ? "Acesso atualizado." : (r.data && r.data.jaTemConta ? `Acesso liberado para ${f.email}. A pessoa já tem conta e vê as campanhas no próximo acesso.` : `Acesso liberado para ${f.email}. Envie o endereço da ${pub.nome} na SmarTree: no primeiro acesso, a pessoa cria a senha com este e-mail.`);
    st.form = null; await carregarAcc(pid); render(box); };
}

/* ---------- configuração (admin): importação manual e script de atualização automática ---------- */
const COLS = {
  dia:[/^data$/, /^date$/, /^dia$/],
  anunciante_id:[/^id do anunciante$/, /^advertiser id$/],
  anunciante:[/^anunciante$/, /^advertiser$/],
  pedido_id:[/^id do pedido$/, /^order id$/],
  pedido:[/^pedido$/, /^order$/],
  item_id:[/^id do item de linha$/, /^line item id$/],
  item:[/^item de linha$/, /^line item$/],
  ini:[/^data de inicio do pedido$/, /^order start date$/],
  fim:[/^data de termino do pedido$/, /^order end date$/],
  tipo:[/^tipo de item de linha$/, /^line item type$/],
  imps:[/^impressoes do servidor de anuncios$/, /^ad server impressions$/],
  cliques:[/^cliques do servidor de anuncios$/, /^ad server clicks$/],
  vis:[/^total de impressoes visiveis do active view$/, /^total active view viewable impressions$/, /impressoes visiveis do active view do servidor/, /ad server active view viewable impressions/],
  mens:[/^total de impressoes mensuraveis do active view$/, /^total active view measurable impressions$/, /impressoes mensuraveis do active view do servidor/, /ad server active view measurable impressions/]
};
function detectarRp(cab){
  const n = cab.map(c => String(c == null ? "" : c).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()), o = {};
  for(const k in COLS){ o[k] = -1; for(const re of COLS[k]){ const i = n.findIndex(c => re.test(c)); if(i >= 0){ o[k] = i; break; } } }
  return o;
}
function converterRp(linhas){
  let c = null, ini = 0;
  for(let i = 0; i < Math.min(linhas.length, 40); i++){ const d = detectarRp(linhas[i]); if(d.dia >= 0 && d.pedido_id >= 0 && d.item_id >= 0 && d.imps >= 0){ c = d; ini = i + 1; break; } }
  if(!c) return {erro:"O arquivo não tem as colunas Data, ID do pedido, ID do item de linha e Impressões do servidor de anúncios."};
  const int = v => { const s = String(v == null ? "" : v).replace(/[^\d-]/g, ""); return s === "" || s === "-" ? null : parseInt(s, 10); };
  const dt = v => { const s = String(v == null ? "" : v).trim(); let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if(m) return `${m[1]}-${m[2]}-${m[3]}`; m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}` : ""; };
  const g = (l, k) => c[k] >= 0 ? l[c[k]] : null, regs = [];
  for(const l of linhas.slice(ini)){
    const d = dt(g(l, "dia")), ped = String(g(l, "pedido_id") || "").trim(), it = String(g(l, "item_id") || "").trim();
    if(!d || !ped || ped === "0" || !it || it === "0") continue;
    regs.push([d, String(g(l, "anunciante_id") || "").trim(), String(g(l, "anunciante") || "").trim(), ped, String(g(l, "pedido") || "").trim(), it, String(g(l, "item") || "").trim(),
      dt(g(l, "ini")) || null, dt(g(l, "fim")) || null, String(g(l, "tipo") || "").trim(), int(g(l, "imps")) || 0, int(g(l, "cliques")) || 0, int(g(l, "vis")), int(g(l, "mens"))]);
  }
  return {regs};
}
function parseCsv(texto){
  texto = texto.replace(/^\uFEFF/, "");
  const prim = texto.split("\n").slice(0, 15).join("\n"), sep = prim.includes("\t") ? "\t" : (prim.split(";").length > prim.split(",").length ? ";" : ",");
  const out = []; let l = [], c = "", q = false;
  for(let i = 0; i < texto.length; i++){ const ch = texto[i];
    if(q){ if(ch === '"'){ if(texto[i+1] === '"'){ c += '"'; i++; } else q = false; } else c += ch; }
    else if(ch === '"') q = true; else if(ch === sep){ l.push(c); c = ""; } else if(ch === "\n"){ l.push(c.replace(/\r$/, "")); out.push(l); l = []; c = ""; } else c += ch; }
  if(c || l.length){ l.push(c.replace(/\r$/, "")); out.push(l); }
  return out;
}
async function carregarInteg(pid){
  const r = await ctx.sb.from("integracoes").select("publisher_id,token,config").eq("publisher_id", pid).maybeSingle();
  st.integ = r.error ? {status:"erro"} : {status:"ok", row: r.data || null};
}
function renderConfig(box, pid, pub, nav){
  if(!st.integ){ box.innerHTML = `<div class="rp">${nav}<div class="panel empty">Carregando…</div></div>`; ligarNav(box); carregarInteg(pid).then(() => { if(st.box === box) render(box); }); return; }
  const row = st.integ.row, cfg = {relatorio:"SmarTree - Campanhas diárias", hora:7, ...((row && row.config && row.config.report) || {})}, I = st.imp;
  const ultimaAuto = row && row.config && row.config.reportAtualizacao;
  box.innerHTML = `<div class="rp">${nav}
    <div class="result-head"><div><h2>Configuração do Report</h2><p class="note">Visível só para a equipe SmarTree.</p></div></div>
    <div class="panel section"><h3>1. Carga inicial pelo CSV do Ad Manager</h3>
      <p class="note">Exporte o relatório "SmarTree - Campanhas diárias" com o período que quiser (por exemplo, o ano todo) e importe aqui. Dias e itens de linha que já existem são substituídos; o resto é mantido.</p>
      <label class="btn" style="margin-top:10px">Escolher arquivo CSV<input type="file" id="rp-file" accept=".csv,.tsv,.txt" hidden></label>
      ${I ? I.lendo ? `<p class="note">Lendo ${esc(I.arquivo)}…</p>` : I.erro ? `<p class="rp-alerta">${esc(I.erro)}</p>` : I.enviando ? `<p class="note">Enviando ${num(I.enviados)} de ${num(I.regs.length)} linhas…</p>` : I.ok ? `<p class="rp-ok">${esc(I.ok)}</p>` : `
        <div class="rp-prev"><p><b>${esc(I.arquivo)}</b>: ${num(I.regs.length)} linhas de ${fd(I.min)} a ${fd(I.max)}, ${I.pedidos} campanhas de ${I.anuns} anunciantes, ${num(I.imps)} impressões.</p>
        <button class="btn primary" id="rp-enviar">Importar para a SmarTree</button> <button class="btn" id="rp-imp-canc">Cancelar</button></div>` : ""}
    </div>
    <div class="panel section"><h3>2. Atualização automática todo dia</h3>
      ${!row ? `<p class="note">Este publisher ainda não tem código de integração. Gere o código na Análise de receita (Configuração da atualização automática) ou aqui.</p><button class="btn" id="rp-token">Gerar código de integração</button>` : `
      <ol class="rp-passos">
        <li>No Ad Manager, agende o relatório <b>${esc(cfg.relatorio)}</b>: todo dia às 6h, formato CSV, período <b>Últimos 14 dias</b>, enviado para o Gmail que vai rodar o script.</li>
        <li>Em <b>script.google.com</b>, crie um projeto novo (separado do script da Análise de receita), apague o conteúdo e cole o script abaixo.</li>
        <li>Rode <code>atualizarReport</code> uma vez para autorizar o acesso ao Gmail e conferir; depois rode <code>agendarReport</code> para criar a execução diária às ${cfg.hora}h.</li></ol>
      <div class="fields rp-fields"><label>Nome do relatório no GAM<input class="in" id="rp-rel" value="${esc(cfg.relatorio)}"></label><label>Hora da execução<input class="in" type="number" min="0" max="23" id="rp-hora" value="${esc(cfg.hora)}"></label></div>
      <div class="rp-btns"><button class="btn" id="rp-copiar">Copiar script</button><button class="btn" id="rp-salvar-cfg">Salvar</button><span class="note">${ultimaAuto ? `Última atualização automática: ${new Date(ultimaAuto).toLocaleString("pt-BR")}` : "Ainda não houve atualização automática."}</span></div>
      <pre class="rp-code" id="rp-code">${esc(scriptGAS(pub, pid, row.token, cfg))}</pre>`}
    </div></div>`;
  ligarNav(box);
  const fi = $("#rp-file"); if(fi) fi.onchange = async e => { const f = e.target.files[0]; e.target.value = ""; if(!f) return; st.imp = {arquivo:f.name, lendo:true}; render(box);
    try{ const t = await f.text(); const r = converterRp(parseCsv(t)); if(r.erro) throw new Error(r.erro); if(!r.regs.length) throw new Error("Nenhuma linha de campanha no arquivo.");
      const ds = r.regs.map(x => x[0]).sort(); st.imp = {arquivo:f.name, regs:r.regs, min:ds[0], max:ds[ds.length-1], pedidos:new Set(r.regs.map(x=>x[3])).size, anuns:new Set(r.regs.map(x=>x[1])).size, imps:r.regs.reduce((s,x)=>s+x[10],0)}; }
    catch(err){ st.imp = {arquivo:f.name, erro: err.message || "Não consegui ler o arquivo."}; }
    render(box); };
  const ca = $("#rp-imp-canc"); if(ca) ca.onclick = () => { st.imp = null; render(box); };
  const en = $("#rp-enviar"); if(en) en.onclick = async () => { const I = st.imp; I.enviando = true; I.enviados = 0; render(box);
    try{ for(let i = 0; i < I.regs.length; i += 2000){ const r = await ctx.sb.rpc("report_importar", {p_publisher: pid, p_token: (row && row.token) || "", p_linhas: I.regs.slice(i, i+2000), p_origem: "Importação manual: " + I.arquivo}); if(r.error) throw r.error; I.enviados = Math.min(I.regs.length, i + 2000); render(box); }
      st.imp = {ok: `${num(I.regs.length)} linhas importadas de ${I.arquivo}.`}; st.dados = {}; }
    catch(err){ st.imp = {arquivo:I.arquivo, erro: "A importação parou: " + (err.message || "erro desconhecido") + (/report_importar|function/i.test(err.message||"") ? " Rode a migração 027_report.sql no Supabase." : "")}; }
    render(box); };
  const tk = $("#rp-token"); if(tk) tk.onclick = async () => { const a = new Uint8Array(24); crypto.getRandomValues(a); const token = [...a].map(x => x.toString(16).padStart(2,"0")).join("");
    const r = await ctx.sb.from("integracoes").insert({publisher_id: pid, token, config:{}}); if(r.error) alertaMsg(box, "Não foi possível gerar o código: " + r.error.message); await carregarInteg(pid); render(box); };
  const lerCfg = () => ({relatorio: ($("#rp-rel").value || "").trim() || "SmarTree - Campanhas diárias", hora: Math.min(23, Math.max(0, parseInt($("#rp-hora").value, 10) || 7))});
  const sv = $("#rp-salvar-cfg"); if(sv) sv.onclick = async () => { const novo = {...(row.config || {}), report: lerCfg()}; const r = await ctx.sb.from("integracoes").update({config: novo}).eq("publisher_id", pid); if(r.error) return alertaMsg(box, "Não foi possível salvar: " + r.error.message); await carregarInteg(pid); render(box); };
  const cp = $("#rp-copiar"); if(cp) cp.onclick = () => { const t = scriptGAS(pub, pid, row.token, lerCfg()); navigator.clipboard.writeText(t).then(() => { cp.textContent = "Copiado"; setTimeout(() => cp.textContent = "Copiar script", 1800); }).catch(() => { const r = document.createRange(); r.selectNodeContents($("#rp-code")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }); };
}
function scriptGAS(pub, pid, token, cfg){
  const lit = v => JSON.stringify(String(v == null ? "" : v));
  const cols = "{" + Object.entries(COLS).map(([k, rs]) => `${k}:[${rs.map(r => r.toString()).join(", ")}]`).join(",\n  ") + "}";
  return `/**
 * SmarTree · Report de campanhas · atualização automática (via e-mail do GAM)
 * Publisher: ${pub.nome}
 *
 * O Google Ad Manager envia por e-mail o relatório agendado "${cfg.relatorio}" (CSV, últimos 14 dias).
 * Este script lê o anexo do e-mail mais recente e envia as linhas para a SmarTree.
 * Dias e itens de linha repetidos são substituídos; o histórico fica guardado na SmarTree.
 *
 *   atualizarReport()  lê o e-mail mais recente e atualiza a SmarTree
 *   agendarReport()    cria a execução automática (todo dia, às ${cfg.hora}h)
 *
 * O código de integração abaixo permite gravar dados só deste publisher. Não compartilhe.
 */
const CONFIG_REPORT = {
  publisher: ${lit(pid)},
  relatorio: ${lit(cfg.relatorio)},
  supabaseUrl: ${lit(ctx.sbUrl)},
  chavePublica: ${lit(ctx.sbKey)},
  codigoIntegracao: ${lit(token)}
};
const COLS_REPORT = ${cols};

function atualizarReport() {
  const busca = 'has:attachment newer_than:20d subject:"' + CONFIG_REPORT.relatorio.replace(/"/g, '') + '"';
  let msg = null;
  GmailApp.search(busca, 0, 10).forEach(function (c) {
    c.getMessages().forEach(function (m) { if (m.getAttachments().length && (!msg || m.getDate() > msg.getDate())) msg = m; });
  });
  if (!msg) throw new Error('Nenhum e-mail do relatório "' + CONFIG_REPORT.relatorio + '" com anexo nos últimos 20 dias. Confira o agendamento no GAM.');
  const anexos = msg.getAttachments();
  const arquivo = anexos.filter(function (a) { return /\\.(csv|tsv|txt|zip|gz)$/i.test(a.getName()); })[0] || anexos[0];
  let blob = arquivo.copyBlob();
  if (/\\.gz$/i.test(arquivo.getName())) blob = Utilities.ungzip(blob.setContentType('application/x-gzip'));
  if (/\\.zip$/i.test(arquivo.getName())) blob = Utilities.unzip(blob)[0];
  const texto = blob.getDataAsString('UTF-8').replace(/^\\uFEFF/, '');
  const prim = texto.split('\\n').slice(0, 15).join('\\n');
  const sep = prim.indexOf('\\t') >= 0 ? '\\t' : (prim.split(';').length > prim.split(',').length ? ';' : ',');
  const r = converterRp(Utilities.parseCsv(texto, sep));
  if (r.erro) throw new Error(r.erro + ' (anexo ' + arquivo.getName() + ')');
  let gravados = 0;
  for (let i = 0; i < r.regs.length; i += 2000) {
    const resp = UrlFetchApp.fetch(CONFIG_REPORT.supabaseUrl + '/rest/v1/rpc/report_importar', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { apikey: CONFIG_REPORT.chavePublica, Authorization: 'Bearer ' + CONFIG_REPORT.chavePublica },
      payload: JSON.stringify({ p_publisher: CONFIG_REPORT.publisher, p_token: CONFIG_REPORT.codigoIntegracao, p_linhas: r.regs.slice(i, i + 2000), p_origem: 'E-mail do GAM: ' + arquivo.getName() })
    });
    if (resp.getResponseCode() >= 300) throw new Error('A SmarTree recusou os dados (' + resp.getResponseCode() + '): ' + resp.getContentText().slice(0, 300));
    gravados += JSON.parse(resp.getContentText()).gravados || 0;
  }
  console.log('Report atualizado: ' + r.regs.length + ' linhas lidas de ' + arquivo.getName() + ' (e-mail de ' + msg.getDate() + '), ' + gravados + ' gravadas.');
}

/** Rode uma vez para criar a atualização automática (todo dia, às ${cfg.hora}h). */
function agendarReport() {
  ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'atualizarReport'; }).forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('atualizarReport').timeBased().everyDays(1).atHour(${cfg.hora}).create();
}

/* ---------- leitura do relatório (mesmas regras da importação manual da SmarTree) ---------- */
const COLS = COLS_REPORT;
const detectarRp = ${detectarRp.toString()};
const converterRp = ${converterRp.toString()};
`;
}

/* ---------- navegação ---------- */
function ligarNav(box){ box.querySelectorAll("[data-rpnav]").forEach(b => b.onclick = () => { st.det = null; st.msg = ""; st.erro = ""; document.documentElement.dataset.rpsec = b.dataset.rpnav; window.scrollTo(0, 0); }); }
function aplicaMenu(){
  document.querySelectorAll('.ui3-subs[data-de="report"] [data-sec="acessos"]').forEach(b => b.hidden = !gestor());
  document.querySelectorAll('.ui3-subs[data-de="report"] [data-sec="config"]').forEach(b => b.hidden = !ctx.admin());
}
new MutationObserver(() => { if(st.box && st.box.isConnected && !st.box.closest("[hidden]")){ st.det = null; render(st.box); } }).observe(document.documentElement, {attributes: true, attributeFilter: ["data-rpsec"]});

return {render, limpar: () => { st.box = null; st.dados = {}; st.det = null; }};
};
