/* SmarTree · Social Listening (protótipo)
   Perfis públicos do publisher no Instagram, TikTok e Facebook e hashtags monitoradas:
   seguidores, publicações, posts com mais engajamento, melhor dia da semana e volume das hashtags.
   Enquanto a fonte de dados não estiver ligada, os números são DADOS DE EXEMPLO gerados a partir
   dos perfis cadastrados (sempre os mesmos para o mesmo perfil), para validar a interface. */
window.SmarTreeSocial = function(ctx){
"use strict";
const {esc, NUM, norm} = ctx;
const pct = (v, d=1) => v==null || !isFinite(v) ? "—" : (v*100).toLocaleString("pt-BR",{minimumFractionDigits:d, maximumFractionDigits:d}) + "%";
const var_ = v => v==null || !isFinite(v) ? "—" : Math.abs(v) < 0.0005 ? "0%" : (v>0?"+":"") + (v*100).toLocaleString("pt-BR",{maximumFractionDigits:1}) + "%";
const num = v => v==null || !isFinite(v) ? "—" : NUM.format(v);
const comp = v => v==null || !isFinite(v) ? "—" : Number(v).toLocaleString("pt-BR",{notation:"compact", maximumFractionDigits:1});
const lsGet = k => { try { return localStorage.getItem(k); } catch(e){ return null; } };
const lsSet = (k,v) => { try { localStorage.setItem(k,v); } catch(e){} };
const DSEM = ["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"], DSEM_C = ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"], ORDEM_SEM = [1,2,3,4,5,6,0];
const isoDe = d => d.toISOString().slice(0,10);
const fmtD = iso => { const [y,m,d] = iso.split("-"); return `${d}/${m}/${y}`; };
const fmtDc = iso => { const [,m,d] = iso.split("-"); return `${d}/${m}`; };

/* redes: cor fixa por rede (validada para daltonismo), nunca pela posição */
const REDES = {
  instagram:{nome:"Instagram", cor:"#C2410C", campo:"instagram", tipos:["Reels","Carrossel","Imagem"]},
  tiktok:{nome:"TikTok", cor:"#0B8A7A", campo:"tiktok", tipos:["Vídeo"]},
  facebook:{nome:"Facebook", cor:"#1F5FBF", campo:"facebook", tipos:["Vídeo","Foto","Link"]}
};
const SOCIAL_PADRAO = () => ({facebook:"", instagram:"", tiktok:"", hashtags:[]});
const limparArroba = v => String(v||"").trim().replace(/^https?:\/\/(www\.)?(instagram\.com|tiktok\.com)\/@?/i,"").replace(/^@+/,"").replace(/[/?#].*$/,"");
const nomePerfil = (rede, v) => rede==="facebook" ? String(v||"").replace(/^https?:\/\/(www\.|m\.)?facebook\.com\//i,"").replace(/[/?#].*$/,"") : "@" + limparArroba(v);
const linkPerfil = (rede, v) => rede==="facebook" ? (/^https?:\/\//i.test(v) ? v : "https://www.facebook.com/" + v) : rede==="instagram" ? "https://www.instagram.com/" + limparArroba(v) + "/" : "https://www.tiktok.com/@" + limparArroba(v);
const normTag = t => "#" + norm(t).replace(/^#+/,"").replace(/[^a-z0-9_]/g,"");

/* ---------- dados de exemplo (determinísticos por perfil) ---------- */
function semente(txt){ let h = 2166136261; for(const c of String(txt)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function aleatorio(seed){ let a = seed || 1; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const LEGENDAS = ["Bastidores da rodada: o que ninguém viu no vestiário","Os gols mais bonitos da semana","Enquete: quem leva o clássico do fim de semana?","Análise tática do jogo de ontem","Classificação atualizada e o que muda na tabela","Entrevista exclusiva depois da partida","Mercado da bola: as negociações do dia","Top 5 defesas da temporada","Ao vivo: a cobertura completa do jogo","Os números que explicam a virada","Treino aberto e a preparação para a final","Memória: o jogo que marcou a década"];
const DIAS_HIST = 120;
function gerarExemplo(cfg){
  const hoje = new Date(); hoje.setUTCHours(12,0,0,0);
  const dias = []; for(let k=DIAS_HIST-1;k>=0;k--){ const d = new Date(hoje); d.setUTCDate(d.getUTCDate()-k); dias.push(isoDe(d)); }
  const tags = (cfg.hashtags||[]).map(normTag).filter(t=>t.length>1);
  const out = {dias, redes:{}, hashtags:{}};
  for(const [rk, R] of Object.entries(REDES)){
    const perfil = cfg[R.campo]; if(!String(perfil||"").trim()) continue;
    const rnd = aleatorio(semente(rk + "|" + norm(perfil)));
    const base = rk==="facebook" ? 60000 + rnd()*240000 : rk==="tiktok" ? 15000 + rnd()*180000 : 30000 + rnd()*120000;
    const cresc = (rk==="tiktok" ? 0.0025 : rk==="instagram" ? 0.0012 : 0.0003) * (0.5 + rnd());
    const taxa = rk==="tiktok" ? 0.028 : rk==="instagram" ? 0.025 : 0.006, porDia = rk==="facebook" ? 2.6 : rk==="instagram" ? 1.4 : 0.9;
    const pesoDs = [1.25, 0.9, 0.95, 1.0, 1.05, 1.1, 1.3].map(v => v*(0.9 + rnd()*0.2));
    const seg = [], posts = []; let f = base, totalPosts = Math.round(400 + rnd()*2600);
    dias.forEach((dia, j) => {
      f *= 1 + cresc*(0.4 + rnd()*1.2) + (rnd() < 0.03 ? cresc*8 : 0); seg.push(Math.round(f));
      const ds = new Date(dia + "T12:00:00Z").getUTCDay(), n = Math.floor(porDia*(0.6 + rnd()*0.8) + rnd());
      for(let p=0;p<n;p++){
        const tipo = R.tipos[Math.floor(rnd()*R.tipos.length)], viral = rnd() < 0.04 ? 4 + rnd()*6 : 1;
        const mult = (tipo==="Reels"||tipo==="Vídeo" ? 1.3 : tipo==="Link" ? 0.5 : 1) * pesoDs[ds] * viral * Math.exp((rnd()-0.5)*1.1);
        const curt = Math.round(f*taxa*mult*0.85), coment = Math.round(curt*(0.02 + rnd()*0.05)), compart = Math.round(curt*(rk==="facebook" ? 0.12 : 0.05)*rnd());
        const views = tipo==="Reels"||tipo==="Vídeo" ? Math.round(curt*(rk==="tiktok" ? 14 : 9)*(0.7 + rnd()*0.6)) : null;
        const usa = tags.filter(() => rnd() < 0.35);
        posts.push({rede:rk, dia, ds, tipo, legenda: LEGENDAS[Math.floor(rnd()*LEGENDAS.length)] + (usa.length ? " " + usa.join(" ") : ""), tags:usa, curt, coment, compart, views, seg: Math.round(f), id: rk + "-" + j + "-" + p});
        totalPosts++;
      }
    });
    out.redes[rk] = {perfil, seg, posts, totalPosts};
  }
  for(const t of tags){
    const rnd = aleatorio(semente("tag|" + t)), base = 20 + rnd()*400, tend = (rnd()-0.4)*0.01;
    const vol = dias.map((_,j) => Math.round(base*(1 + tend*j)*(0.6 + rnd()*0.8)*(rnd() < 0.05 ? 3 : 1)));
    const eng = dias.map(() => Math.round(80 + rnd()*900));
    const top = Array.from({length:6}, (_,i) => ({perfil:"@perfil_exemplo_" + (1 + Math.floor(rnd()*40)), rede: Object.keys(REDES)[Math.floor(rnd()*3)], dia: dias[DIAS_HIST-1-Math.floor(rnd()*30)], legenda: LEGENDAS[Math.floor(rnd()*LEGENDAS.length)] + " " + t, eng: Math.round(2000 + rnd()*40000)})).sort((a,b)=>b.eng-a.eng);
    out.hashtags[t] = {vol, eng, top};
  }
  return out;
}

/* ---------- cálculos ---------- */
const engPost = p => p.curt + p.coment + p.compart;
const taxaPost = p => p.seg ? engPost(p)/p.seg : 0;
function resumoRede(D, rk, j0, j1){
  const r = D.redes[rk]; if(!r) return null;
  const ini = D.dias[j0], fim = D.dias[j1], posts = r.posts.filter(p => p.dia >= ini && p.dia <= fim);
  const seg = r.seg[j1], segIni = r.seg[j0];
  const eng = posts.reduce((s,p)=>s+engPost(p),0), taxa = posts.length ? posts.reduce((s,p)=>s+taxaPost(p),0)/posts.length : null;
  return {rk, perfil:r.perfil, seg, ganho: seg - segIni, cresc: segIni ? seg/segIni - 1 : null, posts, nPosts: posts.length, totalPosts: r.totalPosts, eng, engMedio: posts.length ? eng/posts.length : null, taxa,
    curt: posts.reduce((s,p)=>s+p.curt,0), coment: posts.reduce((s,p)=>s+p.coment,0), views: posts.reduce((s,p)=>s+(p.views||0),0)};
}

/* ---------- gráficos ---------- */
const st = {charts:[], box:null, modo:"social", novaTag:""};
function cor(nome, alt){ const v = getComputedStyle(document.documentElement).getPropertyValue(nome).trim(); return v || alt; }
function limparGraficos(){ for(const c of st.charts) try{ c.destroy(); }catch(e){} st.charts = []; }
function grafico(id, cfg){
  const el = document.getElementById(id); if(!el || !window.Chart) return;
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily; Chart.defaults.color = cor("--muted","#5E6857");
  cfg.options = Object.assign({responsive:true, maintainAspectRatio:false, animation:false, interaction:{mode:"index", intersect:false},
    plugins:{legend:{position:"top", align:"start", labels:{boxWidth:12, boxHeight:12, usePointStyle:true}}, tooltip:{padding:10}},
    scales:{x:{grid:{display:false}, ticks:{maxRotation:0, autoSkip:true, autoSkipPadding:16}}, y:{grid:{color:cor("--line","#E1E9D5")}, border:{display:false}}}}, cfg.options||{});
  st.charts.push(new Chart(el, cfg));
}
const prefs = pid => { try{ return {periodo:"30", rede:"todas", tag:"", ordem:"eng", ...JSON.parse(lsGet("sl:"+pid)||"{}")}; }catch(e){ return {periodo:"30", rede:"todas", tag:"", ordem:"eng"}; } };

/* ---------- configuração (Configurar publisher) ---------- */
function renderConfig(box){
  st.box = box; st.modo = "config";
  const d = ctx.draft(); if(!d){ box.innerHTML = ""; return; }
  const ro = !ctx.admin(), dis = ro ? "disabled" : "";
  const c = {...SOCIAL_PADRAO(), ...(d.social||{})};
  const tags = c.hashtags||[];
  box.innerHTML = `<div class="an">
    <div class="panel section"><h3>Perfis nas redes sociais</h3>
      <p class="note">Perfis públicos de ${esc(d.nome)} acompanhados no Social Listening. Informe só o endereço da página ou o @ do perfil.</p>
      <div class="fields">
        <label>Página do Facebook<input type="text" id="sl-facebook" data-sl="facebook" value="${esc(c.facebook)}" ${dis} placeholder="https://www.facebook.com/nomedapagina"></label>
        <label>Instagram<input type="text" id="sl-instagram" data-sl="instagram" value="${esc(c.instagram)}" ${dis} placeholder="@perfil"></label>
        <label>TikTok<input type="text" id="sl-tiktok" data-sl="tiktok" value="${esc(c.tiktok)}" ${dis} placeholder="@perfil"></label>
      </div>
    </div>
    <div class="panel section"><h3>Hashtags monitoradas</h3>
      <p class="note">Assuntos acompanhados em todas as redes: volume de publicações, engajamento e os posts de maior alcance com cada hashtag.</p>
      <div class="sl-tags">${tags.length ? tags.map((t,i)=>`<span class="chip accent sl-tag">${esc(normTag(t))}${ro?"":`<button class="sl-x" data-slrm="${i}" aria-label="Remover ${esc(normTag(t))}">×</button>`}</span>`).join("") : `<span class="note">Nenhuma hashtag cadastrada.</span>`}</div>
      ${ro?"":`<div class="sl-add"><input type="text" id="sl-nova" placeholder="#hashtag (separe várias por vírgula)" value="${esc(st.novaTag)}"><button class="btn sm" id="sl-addtag">Adicionar</button></div>`}
    </div>
    <div class="panel section"><h3>Fonte dos dados</h3>
      <div class="kv"><span class="chip warn">Protótipo</span><span>Enquanto a coleta não estiver ligada, a aba Social listening mostra <b>dados de exemplo</b> gerados a partir destes perfis.</span></div>
      <details class="howto"><summary>Como os dados reais podem ser coletados</summary><ul class="an-crit">
        <li><b>Instagram:</b> a API oficial da Meta traz seguidores, número de posts, curtidas e comentários de contas comerciais e de criador, e busca posts por hashtag (com limite de hashtags diferentes por semana). Exige um app da Meta aprovado e uma conta comercial do Instagram ligada a ele.</li>
        <li><b>Facebook:</b> dados de páginas públicas pela API da Meta, com o recurso de acesso a conteúdo público de páginas, que passa por revisão da Meta.</li>
        <li><b>TikTok:</b> a API oficial dá acesso aos dados do próprio perfil quando o dono autoriza; para perfis de terceiros e hashtags, a API de pesquisa é restrita. A alternativa é um provedor de dados de redes sociais contratado.</li>
        <li>Depois de escolhida a fonte, a coleta roda todo dia e grava a base, como a atualização automática do GAM.</li></ul></details>
    </div></div>`;
  box.querySelectorAll("[data-sl]").forEach(el => el.oninput = () => { const s = d.social = {...SOCIAL_PADRAO(), ...(d.social||{})}; s[el.dataset.sl] = el.value.trim(); ctx.sujo(); });
  const add = () => { const el = document.getElementById("sl-nova"); const novas = el.value.split(/[,\s]+/).map(normTag).filter(t=>t.length>1);
    if(!novas.length) return; const s = d.social = {...SOCIAL_PADRAO(), ...(d.social||{})}; s.hashtags = [...new Set([...(s.hashtags||[]).map(normTag), ...novas])]; st.novaTag = ""; ctx.sujo(); renderConfig(box); };
  const b = document.getElementById("sl-addtag"); if(b) b.onclick = add;
  const n = document.getElementById("sl-nova"); if(n){ n.onkeydown = e => { if(e.key==="Enter"){ e.preventDefault(); add(); } }; n.oninput = () => { st.novaTag = n.value; }; }
  box.querySelectorAll("[data-slrm]").forEach(el => el.onclick = () => { const s = d.social; s.hashtags.splice(+el.dataset.slrm, 1); ctx.sujo(); renderConfig(box); });
}

/* ---------- aba Social listening ---------- */
function render(box){
  st.box = box; st.modo = "social";
  limparGraficos();
  const pid = ctx.pubId(), pub = ctx.pub();
  if(!pub){ box.innerHTML = `<div class="panel empty">Selecione um publisher.</div>`; return; }
  const cfg = {...SOCIAL_PADRAO(), ...(pub.social||{})};
  const head = `<div class="result-head"><h2>Social listening · ${esc(pub.nome)}</h2></div>`;
  const ativas = Object.keys(REDES).filter(rk => String(cfg[REDES[rk].campo]||"").trim());
  if(!ativas.length && !(cfg.hashtags||[]).length){
    box.innerHTML = `<div class="an">${head}<div class="panel empty">Nenhum perfil cadastrado. ${ctx.admin() ? `Informe a página do Facebook, o Instagram, o TikTok e as hashtags em <b>Configurar publisher</b>. <button class="btn sm primary" data-view="publisher">Ir para a configuração</button>` : "A equipe SmarTree ainda está configurando os perfis."}</div></div>`;
    return;
  }
  const D = gerarExemplo(cfg), P = prefs(pid), salvar = () => { lsSet("sl:"+pid, JSON.stringify(P)); render(box); };
  const n = Math.min(D.dias.length, +P.periodo||30), j1 = D.dias.length-1, j0 = j1-n+1, a0 = j0-n, a1 = j0-1;
  if(P.rede!=="todas" && !ativas.includes(P.rede)) P.rede = "todas";
  const redesSel = P.rede==="todas" ? ativas : [P.rede];
  const res = Object.fromEntries(ativas.map(rk => [rk, resumoRede(D, rk, j0, j1)]));
  const resAnt = a0 >= 0 ? Object.fromEntries(ativas.map(rk => [rk, resumoRede(D, rk, a0, a1)])) : {};
  const tot = redesSel.reduce((s,rk)=>({seg:s.seg+res[rk].seg, ganho:s.ganho+res[rk].ganho, posts:s.posts+res[rk].nPosts, eng:s.eng+res[rk].eng}), {seg:0, ganho:0, posts:0, eng:0});
  const totAnt = redesSel.every(rk=>resAnt[rk]) ? redesSel.reduce((s,rk)=>({posts:s.posts+resAnt[rk].nPosts, eng:s.eng+resAnt[rk].eng}), {posts:0, eng:0}) : null;
  const delta = (a, b) => a && b!=null ? `<span class="an-delta ${b/a-1>=0?"up":"down"}">${var_(b/a-1)} vs período anterior</span>` : "";

  const opt = (v,t) => `<option value="${v}"${P.periodo===v?" selected":""}>${t}</option>`;
  const filtros = `<div class="panel an-filtros">
    <label>Período<select class="in" data-slp="periodo">${opt("7","Últimos 7 dias")}${opt("30","Últimos 30 dias")}${opt("60","Últimos 60 dias")}</select></label>
    <div class="an-disp"><span class="an-rot">Rede</span><div class="an-dsem" role="group" aria-label="Rede">${[["todas","Todas"], ...ativas.map(rk=>[rk, REDES[rk].nome])].map(([k,t])=>`<button class="btn sm" data-slrede="${k}" aria-pressed="${k===P.rede}">${k!=="todas"?`<i class="sl-dot" style="background:${REDES[k].cor}"></i>`:""}${t}</button>`).join("")}</div></div>
    <span class="note">${fmtD(D.dias[j0])} a ${fmtD(D.dias[j1])} · ${n} dias</span></div>`;
  const aviso = `<div class="sysmsg sl-aviso"><b>Protótipo com dados de exemplo.</b> Os números abaixo são simulados a partir dos perfis cadastrados, para validar a interface. A coleta real entra quando a fonte de dados for escolhida.</div>`;

  const card = (k, v, d) => `<div class="card"><span class="k">${k}</span><span class="v">${v}</span>${d||""}</div>`;
  const kpis = `<div class="cards an-kpis">
    ${card("Seguidores", comp(tot.seg), `<span class="an-delta ${tot.ganho>=0?"up":"down"}">${tot.ganho>=0?"+":""}${num(tot.ganho)} no período</span>`)}
    ${card("Publicações no período", num(tot.posts), totAnt ? delta(totAnt.posts, tot.posts) : "")}
    ${card("Engajamento total", comp(tot.eng), totAnt ? delta(totAnt.eng, tot.eng) : "")}
    ${card("Engajamento por publicação", comp(tot.posts ? tot.eng/tot.posts : null), "")}
    ${card("Taxa de engajamento", pct(redesSel.length ? redesSel.reduce((s,rk)=>s+(res[rk].taxa||0)*res[rk].nPosts,0)/Math.max(1,tot.posts) : null, 2), `<span class="note">engajamento ÷ seguidores, por post</span>`)}
  </div>`;

  /* resumo por rede */
  const lin = ativas.map(rk => res[rk]);
  const melhor = f => { const v = lin.filter(x=>f(x)!=null); return v.length > 1 ? v.reduce((m,x)=>f(x)>f(m)?x:m) : null; };
  const bT = melhor(x=>x.taxa), bC = melhor(x=>x.cresc), bE = melhor(x=>x.engMedio);
  const frases = [bT && `<b>${REDES[bT.rk].nome}</b> tem a maior taxa de engajamento (${pct(bT.taxa,2)} por post)`, bC && `<b>${REDES[bC.rk].nome}</b> é a que mais cresce em seguidores (${var_(bC.cresc)} no período)`, bE && `cada publicação do <b>${REDES[bE.rk].nome}</b> gera em média ${comp(bE.engMedio)} interações`].filter(Boolean);
  const best = (x, b) => b && b.rk===x.rk ? " an-best" : "";
  const porRede = `<div class="panel section"><h3>Desempenho por rede</h3>${frases.length ? `<p class="an-leitura">${frases.join("; ")}.</p>` : ""}
    <div class="tablebox"><table class="an-tab"><thead><tr><th>Rede</th><th>Perfil</th><th class="num">Seguidores</th><th class="num">Crescimento</th><th class="num">Publicações (total)</th><th class="num">Publicações no período</th><th class="num">Curtidas</th><th class="num">Comentários</th><th class="num">Engajamento por post</th><th class="num">Taxa de engajamento</th></tr></thead><tbody>
    ${lin.map(x=>`<tr${x.rk===P.rede?' class="sel"':""}><td><button class="linkbtn" data-slrede="${x.rk}"><i class="sl-dot" style="background:${REDES[x.rk].cor}"></i>${REDES[x.rk].nome}</button></td><td><a href="${esc(linkPerfil(x.rk, x.perfil))}" target="_blank" rel="noopener">${esc(nomePerfil(x.rk, x.perfil))}</a></td><td class="num">${num(x.seg)}</td><td class="num${best(x,bC)}">${var_(x.cresc)}</td><td class="num">${num(x.totalPosts)}</td><td class="num">${num(x.nPosts)}</td><td class="num">${num(x.curt)}</td><td class="num">${num(x.coment)}</td><td class="num${best(x,bE)}">${num(x.engMedio)}</td><td class="num${best(x,bT)}">${pct(x.taxa,2)}</td></tr>`).join("")}
    </tbody></table></div><p class="note">Em destaque, a melhor rede em cada indicador. Clique numa rede para filtrar a página.</p></div>`;

  /* dia da semana: taxa média de engajamento por dia, por rede */
  const semRede = rk => { const ps = res[rk].posts, m = {}, c = {}; for(const p of ps){ m[p.ds] = (m[p.ds]||0) + taxaPost(p); c[p.ds] = (c[p.ds]||0)+1; } const g = ps.length ? ps.reduce((s,p)=>s+taxaPost(p),0)/ps.length : 0; return ORDEM_SEM.map(ds => c[ds] ? {v:m[ds]/c[ds], d: g ? (m[ds]/c[ds])/g - 1 : null, n:c[ds]} : null); };
  const celula = x => { if(!x) return `<td class="num">—</td>`; const a = x.d==null ? 0 : Math.min(1, Math.abs(x.d)/0.3); const bg = (x.d||0)>=0 ? `rgb(46 125 79 / ${(a*0.55).toFixed(2)})` : `rgb(194 65 12 / ${(a*0.5).toFixed(2)})`; return `<td class="num an-heat" style="background:${bg}">${pct(x.v,2)}<small>${var_(x.d)} · ${x.n} posts</small></td>`; };
  const semana = `<div class="panel section"><h3>Melhor dia para publicar</h3>
    <div class="tablebox"><table class="an-tab an-heattab"><thead><tr><th>Rede</th>${ORDEM_SEM.map(ds=>`<th class="num">${DSEM_C[ds]}</th>`).join("")}</tr></thead><tbody>
    ${redesSel.map(rk=>`<tr><td class="sl-rede"><i class="sl-dot" style="background:${REDES[rk].cor}"></i>${REDES[rk].nome}</td>${semRede(rk).map(celula).join("")}</tr>`).join("")}</tbody></table></div>
    <p class="note">Taxa média de engajamento das publicações feitas em cada dia da semana e a diferença para a média da rede. Verde: acima; laranja: abaixo.</p></div>`;

  /* top publicações */
  const todosPosts = redesSel.flatMap(rk => res[rk].posts);
  const ordens = {eng:["Engajamento", engPost], curt:["Curtidas", p=>p.curt], coment:["Comentários", p=>p.coment], taxa:["Taxa", taxaPost]};
  const ord = ordens[P.ordem] ? P.ordem : "eng";
  const top = [...todosPosts].sort((a,b)=>ordens[ord][1](b)-ordens[ord][1](a)).slice(0, 10);
  const tabTop = `<div class="panel section"><h3>Publicações com mais engajamento</h3>
    <div class="an-dsem" role="group" aria-label="Ordenar por"><span class="an-rot">Ordenar</span>${Object.entries(ordens).map(([k,[t]])=>`<button class="btn sm" data-slordem="${k}" aria-pressed="${k===ord}">${t}</button>`).join("")}</div>
    <div class="tablebox"><table class="an-tab sl-top"><thead><tr><th>#</th><th>Rede</th><th>Data</th><th>Tipo</th><th>Publicação</th><th class="num">Curtidas</th><th class="num">Comentários</th><th class="num">Compart.</th><th class="num">Visualizações</th><th class="num">Engajamento</th><th class="num">Taxa</th></tr></thead><tbody>
    ${top.map((p,i)=>`<tr><td>${i+1}</td><td class="sl-rede"><i class="sl-dot" style="background:${REDES[p.rede].cor}"></i>${REDES[p.rede].nome}</td><td>${fmtD(p.dia)} <span class="note">${DSEM_C[p.ds]}</span></td><td>${esc(p.tipo)}</td><td class="sl-leg">${esc(p.legenda)}</td><td class="num">${num(p.curt)}</td><td class="num">${num(p.coment)}</td><td class="num">${num(p.compart)}</td><td class="num">${p.views!=null?num(p.views):"—"}</td><td class="num"><b>${num(engPost(p))}</b></td><td class="num">${pct(taxaPost(p),2)}</td></tr>`).join("")}
    </tbody></table></div></div>`;

  /* hashtags */
  const tags = Object.keys(D.hashtags);
  if(P.tag && !tags.includes(P.tag)) P.tag = "";
  const tagSel = P.tag || tags[0];
  const somaJ = (arr, x0, x1) => arr.slice(x0, x1+1).reduce((s,v)=>s+v,0);
  const linTags = tags.map(t => { const h = D.hashtags[t], vol = somaJ(h.vol, j0, j1), volA = a0>=0 ? somaJ(h.vol, a0, a1) : null, proprios = todosPosts.filter(p=>p.tags.includes(t));
    return {t, vol, var: volA ? vol/volA - 1 : null, eng: vol ? somaJ(h.eng.map((e,i)=>e*h.vol[i]), j0, j1)/vol : null, proprios: proprios.length, engProprio: proprios.length ? proprios.reduce((s,p)=>s+engPost(p),0)/proprios.length : null}; }).sort((a,b)=>b.vol-a.vol);
  const subindo = linTags.filter(x=>x.var!=null).sort((a,b)=>b.var-a.var)[0];
  const hashtags = !tags.length ? `<div class="panel section"><h3>Hashtags monitoradas</h3><p class="note">Nenhuma hashtag cadastrada. Cadastre em Configurar publisher › Hashtags monitoradas.</p></div>` : `<div class="panel section"><h3>Hashtags monitoradas</h3>
    ${subindo ? `<p class="an-leitura">${subindo.var > 0 ? `<b>${esc(subindo.t)}</b> é a hashtag que mais cresce (${var_(subindo.var)} em publicações sobre o período anterior).` : `Nenhuma hashtag cresceu sobre o período anterior; a que menos caiu foi <b>${esc(subindo.t)}</b> (${var_(subindo.var)}).`} ${linTags[0] ? `<b>${esc(linTags[0].t)}</b> tem o maior volume: ${num(linTags[0].vol)} publicações no período.` : ""}</p>` : ""}
    <div class="tablebox"><table class="an-tab"><thead><tr><th>Hashtag</th><th class="num">Publicações no período</th><th class="num">vs período anterior</th><th class="num">Engajamento médio por post</th><th class="num">Posts do publisher com a hashtag</th><th class="num">Engajamento médio dos posts do publisher</th></tr></thead><tbody>
    ${linTags.map(x=>`<tr${x.t===tagSel?' class="sel"':""}><td><button class="linkbtn" data-sltag="${esc(x.t)}">${esc(x.t)}</button></td><td class="num">${num(x.vol)}</td><td class="num ${x.var>0.02?"pos":x.var<-0.02?"neg":""}">${var_(x.var)}</td><td class="num">${num(x.eng)}</td><td class="num">${num(x.proprios)}</td><td class="num">${num(x.engProprio)}</td></tr>`).join("")}
    </tbody></table></div>
    <h3 class="sl-sub">${esc(tagSel)}: publicações por dia</h3>
    <div class="an-chart"><canvas id="sl-ch-tag" aria-label="Publicações por dia com ${esc(tagSel)}"></canvas></div>
    <div class="tablebox"><table class="an-tab"><thead><tr><th>Publicações de maior alcance com ${esc(tagSel)}</th><th>Rede</th><th>Data</th><th class="num">Engajamento</th></tr></thead><tbody>
    ${D.hashtags[tagSel].top.map(p=>`<tr><td><b>${esc(p.perfil)}</b> <span class="sl-leg">${esc(p.legenda)}</span></td><td class="sl-rede"><i class="sl-dot" style="background:${REDES[p.rede].cor}"></i>${REDES[p.rede].nome}</td><td>${fmtD(p.dia)}</td><td class="num">${num(p.eng)}</td></tr>`).join("")}
    </tbody></table></div></div>`;

  box.innerHTML = `<div class="an">${head}${aviso}${filtros}${kpis}${porRede}
    <div class="panel section"><h3>Crescimento de seguidores</h3><div class="an-chart"><canvas id="sl-ch-seg" aria-label="Crescimento de seguidores por rede"></canvas></div><p class="note">Variação acumulada desde o início do período, para comparar redes de tamanhos diferentes.</p></div>
    <div class="panel section"><h3>Engajamento por dia</h3><div class="an-chart"><canvas id="sl-ch-eng" aria-label="Engajamento por dia"></canvas></div></div>
    ${semana}${tabTop}${hashtags}</div>`;

  /* gráficos */
  const labels = D.dias.slice(j0, j1+1).map(fmtDc);
  grafico("sl-ch-seg", {type:"line", data:{labels, datasets: redesSel.map(rk => { const s = D.redes[rk].seg, b = s[j0]; return {label:REDES[rk].nome, data:s.slice(j0, j1+1).map(v=>b ? v/b-1 : null), borderColor:REDES[rk].cor, backgroundColor:REDES[rk].cor, borderWidth:2, pointRadius:0, pointHoverRadius:4}; })},
    options:{plugins:{tooltip:{callbacks:{label: it => `${it.dataset.label}: ${var_(it.parsed.y)}`}}}, scales:{y:{ticks:{callback: v => (v*100).toLocaleString("pt-BR",{maximumFractionDigits:1})+"%"}}}}});
  grafico("sl-ch-eng", {type:"bar", data:{labels, datasets: redesSel.map(rk => ({label:REDES[rk].nome, data: D.dias.slice(j0, j1+1).map(dia => res[rk].posts.filter(p=>p.dia===dia).reduce((s,p)=>s+engPost(p),0)), backgroundColor:REDES[rk].cor, borderRadius:3, borderSkipped:"start"}))},
    options:{scales:{x:{stacked:true, grid:{display:false}}, y:{stacked:true, beginAtZero:true, grid:{color:cor("--line","#E1E9D5")}, ticks:{callback: v => Number(v).toLocaleString("pt-BR",{notation:"compact"})}}}, plugins:{tooltip:{callbacks:{label: it => `${it.dataset.label}: ${num(it.parsed.y)}`}}}}});
  if(tags.length){ const h = D.hashtags[tagSel]; grafico("sl-ch-tag", {type:"line", data:{labels, datasets:[{label:tagSel, data:h.vol.slice(j0, j1+1), borderColor:cor("--accent-strong","#1F6B45"), backgroundColor:cor("--accent-strong","#1F6B45"), borderWidth:2, pointRadius:0, pointHoverRadius:4}]}, options:{plugins:{legend:{display:false}}, scales:{y:{beginAtZero:true}}}}); }

  box.querySelectorAll("[data-slp]").forEach(el => el.onchange = () => { P[el.dataset.slp] = el.value; salvar(); });
  box.querySelectorAll("[data-slrede]").forEach(el => el.onclick = () => { P.rede = el.dataset.slrede; salvar(); });
  box.querySelectorAll("[data-slordem]").forEach(el => el.onclick = () => { P.ordem = el.dataset.slordem; salvar(); });
  box.querySelectorAll("[data-sltag]").forEach(el => el.onclick = () => { P.tag = el.dataset.sltag; salvar(); });
}

return {render, renderConfig, limpar: () => { limparGraficos(); st.novaTag = ""; }};
};
