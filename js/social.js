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
const SOCIAL_PADRAO = () => ({facebook:"", instagram:"", tiktok:"", hashtags:[], concorrentes:[]});
const MAX_CONC = 5;
const FAIXAS = [["Madrugada","0h–6h",0,5],["Manhã","6h–12h",6,11],["Tarde","12h–18h",12,17],["Noite","18h–24h",18,23]];
const MOMENTO = ["de madrugada","de manhã","à tarde","à noite"];
const faixaDe = h => h==null ? null : FAIXAS.findIndex(f => h>=f[2] && h<=f[3]);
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
        const hora = [7,9,11,12,13,17,18,19,20,21,22][Math.floor(rnd()*11)];
        posts.push({rede:rk, dia, ds, hora, tipo, legenda: LEGENDAS[Math.floor(rnd()*LEGENDAS.length)] + (usa.length ? " " + usa.join(" ") : ""), tags:usa, curt, coment, compart, views, seg: Math.round(f), id: rk + "-" + j + "-" + p});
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

/* ---------- dados reais (tabela social_bases, gravada pela coleta diária) ---------- */
const reais = {};   // pubId → {status, dados, msg}
async function carregarReais(pid, forcar){
  if(reais[pid] && !forcar && reais[pid].status!=="erro") return reais[pid];
  reais[pid] = {status:"carregando"};
  if(!ctx.sb){ reais[pid] = {status:"ok", dados:null}; return reais[pid]; }
  const r = await ctx.sb.from("social_bases").select("dados,atualizado_em").eq("publisher_id", pid).maybeSingle();
  reais[pid] = r.error ? {status: /social_bases/.test(r.error.message||"") ? "sem-tabela" : "erro", dados:null} : {status:"ok", dados: r.data && r.data.dados};
  return reais[pid];
}
const TIPO_IG = {REELS:"Reels", CAROUSEL_ALBUM:"Carrossel", IMAGE:"Imagem", VIDEO:"Vídeo", FEED:"Imagem", STORY:"Story"};
/* ---------- concorrentes em detalhe: uma aba por concorrente, sempre comparando com o cliente ---------- */
const TONS = [
  ["Oferta e venda", /\b(cupom|desconto|off|promo|promocao|frete|compre|comprar|loja|site|link na bio|aproveite|oferta|preco|r\$|parcel)/],
  ["Pergunta ao público", /\?|\b(comente|comenta|conta pra gente|conta aqui|marque|marca (um|uma|quem)|qual (o|a|e) seu|qual sua|voce prefere|me conta)/],
  ["Emoção e inspiração", /\b(amor|amo|gratidao|sonho|feliz|felicidade|inspira|energia|vida|coracao|paixao|especial)|❤|💚|💜|🧡|✨|🥰|😍/],
  ["Dica e conteúdo", /\b(dica|dicas|como fazer|passo a passo|beneficio|aprenda|receita|guia|saiba|voce sabia|entenda)/],
  ["Lançamento e produto", /\b(lancamento|lancou|chegou|novidade|novo sabor|nova linha|colecao|edicao limitada|conheca)/],
  ["Parceria e influência", /\b(parceria|parceiro|collab|publi|embaixador|embaixadora|atleta|time)|@\w/]
];
const normTom = t => String(t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const engDe = p => (+p.curt||0) + (+p.coment||0) + (+p.compart||0);
function perfilDetalhe(x){
  const ps = x.ps || [], n = ps.length, engT = ps.reduce((s,p)=>s+engDe(p),0), engM = n ? engT/n : 0;
  const coment = n ? ps.reduce((s,p)=>s+(+p.coment||0),0)/n : null;
  const vs = ps.filter(p => p.views!=null && +p.views > 0), views = vs.length ? vs.reduce((s,p)=>s+(+p.views),0)/vs.length : null;
  const fmts = {}; for(const p of ps){ const t = TIPO_IG[p.tipo] || p.tipo || "Imagem"; (fmts[t] = fmts[t] || {n:0, e:0}); fmts[t].n++; fmts[t].e += engDe(p); }
  const melhorDe = chave => { const g = {}; for(const p of ps){ const k = chave(p); if(k==null) continue; (g[k] = g[k] || {n:0, e:0}); g[k].n++; g[k].e += engDe(p); } const v = Object.entries(g).filter(([,o]) => o.n >= 2).map(([k,o]) => ({k, m:o.e/o.n})).sort((a,b)=>b.m-a.m); return v[0] || null; };
  const dsDe = p => { const d = new Date(p.dia + "T12:00:00Z"); return isNaN(d) ? null : d.getUTCDay(); };
  const bDia = melhorDe(dsDe), bFx = melhorDe(p => p.hora==null ? null : FAIXAS.findIndex(f => +p.hora >= f[2] && +p.hora <= f[3]));
  const tons = TONS.map(([nome, re]) => { const com = ps.filter(p => re.test(normTom(p.legenda))); const m = com.length ? com.reduce((s,p)=>s+engDe(p),0)/com.length : null; return {nome, share: n ? com.length/n : 0, idx: m!=null && engM ? m/engM : null, n: com.length}; });
  const top = [...ps].sort((a,b)=>engDe(b)-engDe(a)).slice(0,5);
  return {n, engM, coment, views, fmts, bDia, bFx, tons, top, seg: x.seg, taxa: x.taxa, porSemana: x.porSemana};
}
/* extras por perfil: visualizações, crescimento, publicações fora da curva, hashtags e menções, bio */
function medirExtra(ps, perfil, fotos, ini, fim){
  const n = ps.length, engT = ps.reduce((s,p)=>s+engDe(p),0), engM = n ? engT/n : 0, seg = perfil && +perfil.seguidores || null;
  const vs = ps.filter(p => p.views!=null && +p.views > 0), views = vs.length ? vs.reduce((s,p)=>s+(+p.views),0)/vs.length : null;
  const dias = Object.keys(fotos||{}).filter(d => d >= ini && d <= fim && fotos[d] && fotos[d].seg!=null).sort();
  const cres = dias.length >= 2 ? {ganho: +fotos[dias[dias.length-1]].seg - +fotos[dias[0]].seg, pct: (+fotos[dias[dias.length-1]].seg - +fotos[dias[0]].seg) / (+fotos[dias[0]].seg || 1), dias: dias.length, de: dias[0], ate: dias[dias.length-1]} : (dias.length ? {ganho:0, pct:0, dias:1} : null);
  const fora = n >= 5 ? ps.filter(p => engDe(p) >= 2*engM) : [];
  const mais = arr => { const c = {}; arr.forEach(k => { if(k!=null) c[k] = (c[k]||0)+1; }); const e = Object.entries(c).sort((a,b)=>b[1]-a[1])[0]; return e ? e[0] : null; };
  const faixa = p => p.hora==null || p.hora==="" ? null : FAIXAS.find(f => +p.hora >= f[2] && +p.hora <= f[3])[0];
  const tomDe = p => { const t = TONS.find(([,re]) => re.test(normTom(p.legenda))); return t ? t[0] : "Sem tom marcado"; };
  const tamanho = arr => arr.length ? Math.round(arr.reduce((s,p)=>s+String(p.legenda||"").length,0)/arr.length) : null;
  const marcas = (re) => { const g = {}; for(const p of ps){ const vistos = new Set((String(p.legenda||"").match(re)||[]).map(t=>t.toLowerCase())); for(const t of vistos){ (g[t] = g[t] || {n:0, e:0}); g[t].n++; g[t].e += engDe(p); } } return Object.entries(g).map(([t,o]) => ({t, n:o.n, idx: engM ? o.e/o.n/engM : null})).sort((a,b)=>b.n-a.n || (b.idx||0)-(a.idx||0)); };
  return {views, viewsRel: views!=null && seg ? views/seg : null, cres,
    fora: {n: fora.length, share: n ? fora.length/n : 0, formato: mais(fora.map(p => TIPO_IG[p.tipo] || p.tipo)), faixa: mais(fora.map(faixa)), tom: mais(fora.map(tomDe)), tamFora: tamanho(fora), tamTodos: tamanho(ps), ok: n >= 5},
    hashtags: marcas(/#[\p{L}\p{N}_]+/gu), mencoes: marcas(/@[A-Za-z0-9._]+/g),
    bio: perfil && perfil.bio!=null ? String(perfil.bio) : null, site: perfil && perfil.site ? String(perfil.site) : "", bioHist: perfil && Array.isArray(perfil.bioHist) ? perfil.bioHist : null};
}
function foraHtml(lista){
  const com = lista.filter(x => x.fora && x.fora.ok);
  if(!com.length) return "";
  return `<h4 class="sl-sub" style="margin-top:6px">Publicações fora da curva</h4>
    <p class="note">Publicações com pelo menos o dobro do engajamento médio do próprio perfil no período, e o que elas têm em comum.</p>
    <div class="tablebox"><table class="an-tab"><thead><tr><th>Perfil</th><th class="num">Fora da curva</th><th class="num">% das publicações</th><th>Formato mais comum</th><th>Período mais comum</th><th>Tom mais comum</th><th class="num">Legenda (fora da curva × média)</th></tr></thead><tbody>
    ${[...com].sort((a,b)=>b.fora.share-a.fora.share).map(x => `<tr${x.cliente?' class="sel"':""}><td>${esc(x.nome)}</td><td class="num">${num(x.fora.n)}</td><td class="num">${pct(x.fora.share,0)}</td><td>${x.fora.n ? esc(x.fora.formato||"—") : "—"}</td><td>${x.fora.n ? esc((x.fora.faixa||"—").toLowerCase()) : "—"}</td><td>${x.fora.n ? esc(x.fora.tom||"—") : "—"}</td><td class="num">${x.fora.n && x.fora.tamFora!=null ? `${num(x.fora.tamFora)} × ${num(x.fora.tamTodos)} caracteres` : "—"}</td></tr>`).join("")}
    </tbody></table></div>`;
}
const linkSeguro = u => { const s = String(u||"").trim(); if(!s) return ""; const url = /^https?:\/\//i.test(s) ? s : "https://" + s; return /^https:\/\/|^http:\/\//i.test(url) ? url.replace(/^http:/i, "https:") : ""; };
function bioHtml(lista){
  const comBio = lista.filter(x => x.bioHist);
  if(!comBio.length) return `<h4 class="sl-sub" style="margin-top:6px">Mudanças de bio e link</h4><p class="note">O monitor começa a registrar a partir da próxima coleta com o script atualizado (Configurar publisher › Social listening › Fonte dos dados).</p>`;
  const mud = []; let desde = null;
  for(const x of comBio){ const h = x.bioHist; if(h[0] && (!desde || h[0].dia < desde)) desde = h[0].dia; for(let i=1;i<h.length;i++) mud.push({x, dia:h[i].dia, antes:h[i-1], depois:h[i]}); }
  mud.sort((a,b) => b.dia.localeCompare(a.dia));
  const linha = m => { const mudouBio = m.antes.bio !== m.depois.bio, mudouSite = m.antes.site !== m.depois.site, lk = linkSeguro(m.depois.site);
    return `<li><span class="bio-quando">${fmtDc(m.dia)}</span><b>${esc(m.x.nome)}</b> ${mudouBio && mudouSite ? "mudou a bio e o link" : mudouBio ? "mudou a bio" : "mudou o link"}${mudouBio ? `<span class="bio-txt">“${esc(m.depois.bio || "(bio vazia)")}”</span>` : ""}${mudouSite ? `<span class="bio-txt">Link: ${lk ? `<a href="${esc(lk)}" target="_blank" rel="noopener">${esc(m.depois.site)}</a>` : "(sem link)"}</span>` : ""}</li>`; };
  return `<h4 class="sl-sub" style="margin-top:6px">Mudanças de bio e link</h4>
    ${mud.length ? `<ul class="bio-lista">${mud.slice(0,8).map(linha).join("")}</ul>` : `<p class="note">Nenhuma mudança de bio ou link desde ${fmtDc(desde)}. Mudanças costumam indicar campanha ou lançamento novo.</p>`}`;
}

function detalheConcorrentes(cliC, sel, umaCasa){
  const A = perfilDetalhe(sel), C = perfilDetalhe(cliC), nA = esc(sel.nome), nC = esc(cliC.nome);
  const comp = (a, c) => { if(a==null || c==null || !c) return ""; const r = a/c; return r >= 1.95 ? `${umaCasa(r)}× ${nC}` : r <= 0.51 ? `${umaCasa(c/a)}× menos que ${nC}` : `${r>=1?"+":"−"}${pct(Math.abs(r-1),0)} vs ${nC}`; };
  const card = (k, va, vc, a, c) => `<div class="card"><span class="k">${k}</span><span class="v">${va}</span><span class="note">${nC}: ${vc}</span>${a!=null && c ? `<span class="an-delta ${a>=c?"up":"down"}">${comp(a,c)}</span>` : ""}</div>`;
  const fx = o => o ? `${DSEM[o.k].toLowerCase()}` : "—", fxF = o => o ? `${FAIXAS[o.k][0].toLowerCase()}` : "—";
  // leitura
  const lei = [];
  if(sel.porSemana && cliC.porSemana) lei.push(`${nA} publica ${sel.porSemana >= cliC.porSemana*1.15 ? `${umaCasa(sel.porSemana/cliC.porSemana)}× mais que` : sel.porSemana <= cliC.porSemana*0.85 ? `${umaCasa(cliC.porSemana/sel.porSemana)}× menos que` : "no mesmo ritmo de"} ${nC}`);
  if(sel.taxa!=null && cliC.taxa){ const r = sel.taxa/cliC.taxa; lei.push(`com taxa de engajamento ${r >= 1.5 ? `${umaCasa(r)}× maior` : r >= 1.1 ? `${pct(r-1,0)} maior` : r <= 1/1.5 ? `${umaCasa(1/r)}× menor` : r <= 0.9 ? `${pct(1-r,0)} menor` : "parecida"} (${pct(sel.taxa,2)} contra ${pct(cliC.taxa,2)})`); }
  const fA = Object.entries(A.fmts).filter(([,o])=>o.n>=2).map(([k,o])=>({k, m:o.e/o.n})).sort((a,b)=>b.m-a.m)[0];
  const tomA = A.tons.filter(t => t.n >= 3 && t.idx!=null).sort((a,b)=>b.idx-a.idx)[0];
  let lei2 = fA ? `O formato que mais rende para ${nA} é <b>${esc(fA.k)}</b>` : "";
  if(tomA && tomA.idx >= 1.1) lei2 += `${lei2 ? ", e as" : "As"} legendas de <b>${esc(tomA.nome.toLowerCase())}</b> engajam ${pct(tomA.idx-1,0)} acima da média do perfil`;
  const leitura = `<p class="an-leitura">${lei.length ? lei.join(", ") + "." : ""}${lei2 ? " " + lei2 + "." : ""}</p>`;
  // formatos
  const todosF = [...new Set([...Object.keys(A.fmts), ...Object.keys(C.fmts)])].sort((a,b)=>((A.fmts[b]||{n:0}).n+(C.fmts[b]||{n:0}).n)-((A.fmts[a]||{n:0}).n+(C.fmts[a]||{n:0}).n));
  const linhaF = (nome, D) => `<div class="cc-mix"><span class="cc-mix-n">${nome}</span><span class="cc-mix-b">${todosF.map((f,i)=>{ const o = D.fmts[f]; return o ? `<i class="cc-f${i%4}" style="width:${(o.n/D.n*100).toFixed(1)}%" title="${esc(f)}: ${pct(o.n/D.n,0)} das publicações"></i>` : ""; }).join("")}</span></div>`;
  const tabF = `<div class="tablebox"><table class="an-tab cc-tab"><thead><tr><th>Formato</th><th class="num">${nA}: % dos posts</th><th class="num">${nA}: engaj. por post</th><th class="num">${nC}: % dos posts</th><th class="num">${nC}: engaj. por post</th></tr></thead><tbody>${todosF.map((f,i)=>{ const a = A.fmts[f], c = C.fmts[f]; return `<tr><td><i class="cc-dot cc-f${i%4}"></i>${esc(f)}</td><td class="num">${a?pct(a.n/A.n,0):"—"}</td><td class="num">${a?num(a.e/a.n):"—"}</td><td class="num">${c?pct(c.n/C.n,0):"—"}</td><td class="num">${c?num(c.e/c.n):"—"}</td></tr>`; }).join("")}</tbody></table></div>`;
  // tom das legendas
  const idxTxt = t => t.idx==null ? "—" : `<span class="${t.idx>=1.1?"pos":t.idx<=0.9?"neg":""}">${Math.abs(t.idx-1)<0.005?"":t.idx>=1?"+":"−"}${pct(Math.abs(t.idx-1),0)}</span>`;
  const tabT = `<div class="tablebox"><table class="an-tab cc-tab"><thead><tr><th>Tom da legenda</th><th class="num">${nA}: % dos posts</th><th class="num">${nA}: engaj. vs média</th><th class="num">${nC}: % dos posts</th><th class="num">${nC}: engaj. vs média</th></tr></thead><tbody>${A.tons.map((t,i)=>{ const c = C.tons[i]; return `<tr><td>${esc(t.nome)}</td><td class="num">${pct(t.share,0)}</td><td class="num">${t.n>=2?idxTxt(t):"—"}</td><td class="num">${pct(c.share,0)}</td><td class="num">${c.n>=2?idxTxt(c):"—"}</td></tr>`; }).join("")}</tbody></table></div>`;
  // melhores publicações do concorrente
  const top = A.top.map((p,i) => { const ok = p.thumb && /^(https:\/\/|data:image\/svg\+xml)/.test(p.thumb), lk = p.link && /^https:\/\//.test(p.link), t = TIPO_IG[p.tipo] || p.tipo || "";
    const corpo = `<span class="sl-mos-img"><span class="sl-mos-ph">${esc(String(t).slice(0,1))}</span>${ok ? `<img src="${esc(p.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}<span class="sl-mos-rank">${i+1}</span><span class="sl-mos-eng">${num(engDe(p))} <small>interações</small></span></span><span class="sl-mos-cap"><b>${esc(t)}</b><span>${fmtDc(p.dia)}${p.hora!=null?` · ${p.hora}h`:""}</span></span><span class="sl-mos-leg">${esc(String(p.legenda||"(sem legenda)").slice(0,90))}</span>`;
    return lk ? `<a class="sl-mos" href="${esc(p.link)}" target="_blank" rel="noopener">${corpo}</a>` : `<div class="sl-mos">${corpo}</div>`; }).join("");
  const handle = sel.nome.replace(/^@/,"");
  return `<div class="cc-corpo" role="tabpanel">
      ${sel.bio!=null ? `<div class="cc-bio"><span class="cc-bio-k">Bio</span><span>${esc(sel.bio || "(vazia)")}${linkSeguro(sel.site) ? ` · <a href="${esc(linkSeguro(sel.site))}" target="_blank" rel="noopener">${esc(sel.site)}</a>` : ""}</span>${sel.bioHist && sel.bioHist.length > 1 ? `<span class="chip warn">mudou em ${fmtDc(sel.bioHist[sel.bioHist.length-1].dia)}</span>` : ""}</div>` : ""}
      <div class="cc-topo"><span>Comparando <b>${nA}</b> com <b>${nC}</b> no período.</span><span class="cc-links"><a href="https://www.instagram.com/${encodeURIComponent(handle)}/" target="_blank" rel="noopener">Ver perfil</a><a href="https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=BR&search_type=keyword_unordered&q=${encodeURIComponent(handle)}" target="_blank" rel="noopener">Ver anúncios ativos</a></span></div>
      ${leitura}
      <div class="cards an-kpis">
        ${card("Seguidores", comp_(A.seg), comp_(C.seg), A.seg, C.seg)}
        ${card("Posts por semana", umaCasa(A.porSemana), umaCasa(C.porSemana), A.porSemana, C.porSemana)}
        ${card("Engajamento por post", num(A.engM), num(C.engM), A.engM, C.engM)}
        ${card("Taxa de engajamento", pct(A.taxa,2), pct(C.taxa,2), A.taxa, C.taxa)}
        ${card("Comentários por post", A.coment!=null?umaCasa(A.coment):"—", C.coment!=null?umaCasa(C.coment):"—", A.coment, C.coment)}
        ${A.views!=null || C.views!=null ? card("Visualizações por vídeo", A.views!=null?comp_(A.views):"—", C.views!=null?comp_(C.views):"—", A.views, C.views) : ""}
        ${sel.cres && sel.cres.dias >= 7 && cliC.cres && cliC.cres.dias >= 7 ? `<div class="card"><span class="k">Crescimento no período</span><span class="v">${sel.cres.pct>=0?"+":""}${pct(sel.cres.pct,1)}</span><span class="note">${nC}: ${cliC.cres.pct>=0?"+":""}${pct(cliC.cres.pct,1)}</span><span class="note">${sel.cres.ganho>=0?"+":"−"}${num(Math.abs(sel.cres.ganho))} seguidores em ${sel.cres.dias} dias</span></div>` : ""}
      </div>
      <div class="cc-grid">
        <div><h4 class="sl-sub">Mix de formatos</h4>${linhaF(nA, A)}${linhaF(nC, C)}${tabF}</div>
        <div><h4 class="sl-sub">Quando engaja mais</h4>
          <div class="tablebox"><table class="an-tab cc-tab"><thead><tr><th></th><th>${nA}</th><th>${nC}</th></tr></thead><tbody>
            <tr><td>Melhor dia</td><td>${fx(A.bDia)}</td><td>${fx(C.bDia)}</td></tr>
            <tr><td>Melhor período</td><td>${fxF(A.bFx)}</td><td>${fxF(C.bFx)}</td></tr>
            <tr><td>Publicações no período</td><td>${num(A.n)}</td><td>${num(C.n)}</td></tr></tbody></table></div>
          <h4 class="sl-sub" style="margin-top:16px">Tom das legendas</h4>${tabT}
          <p class="note">Classificação automática das legendas das publicações por palavras e sinais (ex.: pergunta, cupom, emoji de coração). Uma legenda pode ter mais de um tom. "Engaj. vs média" compara as publicações com esse tom com a média do próprio perfil.</p>
        </div>
      </div>
      <div class="cc-grid">
        ${sel.fora && sel.fora.ok ? `<div><h4 class="sl-sub">Publicações fora da curva</h4><div class="tablebox"><table class="an-tab cc-tab"><thead><tr><th></th><th>${nA}</th><th>${nC}</th></tr></thead><tbody>
          <tr><td>Publicações com 2× o engajamento médio</td><td>${num(sel.fora.n)} (${pct(sel.fora.share,0)})</td><td>${cliC.fora && cliC.fora.ok ? `${num(cliC.fora.n)} (${pct(cliC.fora.share,0)})` : "—"}</td></tr>
          <tr><td>Formato mais comum entre elas</td><td>${sel.fora.n ? esc(sel.fora.formato||"—") : "—"}</td><td>${cliC.fora && cliC.fora.n ? esc(cliC.fora.formato||"—") : "—"}</td></tr>
          <tr><td>Período mais comum</td><td>${sel.fora.n ? esc((sel.fora.faixa||"—").toLowerCase()) : "—"}</td><td>${cliC.fora && cliC.fora.n ? esc((cliC.fora.faixa||"—").toLowerCase()) : "—"}</td></tr>
          <tr><td>Tom mais comum</td><td>${sel.fora.n ? esc(sel.fora.tom||"—") : "—"}</td><td>${cliC.fora && cliC.fora.n ? esc(cliC.fora.tom||"—") : "—"}</td></tr>
          <tr><td>Tamanho da legenda (fora da curva × média)</td><td>${sel.fora.n ? `${num(sel.fora.tamFora)} × ${num(sel.fora.tamTodos)}` : "—"}</td><td>${cliC.fora && cliC.fora.n ? `${num(cliC.fora.tamFora)} × ${num(cliC.fora.tamTodos)}` : "—"}</td></tr>
        </tbody></table></div></div>` : ""}
        <div><h4 class="sl-sub">Hashtags e menções nas legendas</h4>
          <div class="cc-tags">${[[nA, sel], [nC, cliC]].map(([nome, x]) => `<div><span class="cc-tags-n">${nome}</span>${marcasHtml("Hashtags", x.hashtags)}${marcasHtml("Menções", x.mencoes)}</div>`).join("")}</div>
          <p class="note">Usos no período e engajamento das publicações com cada marcação em relação à média do perfil. Menções costumam indicar parcerias, atletas e influenciadores.</p>
        </div>
      </div>
      <h4 class="sl-sub" style="margin-top:8px">Melhores publicações de ${nA}</h4>
      <div class="sl-mosaico">${top}</div>
      <p class="note">A Meta não libera o texto dos comentários de perfis de terceiros: por isso a análise usa as legendas e os números públicos de cada publicação.</p>
    </div>`;
}
function marcasHtml(titulo, lista){
  const l = (lista||[]).slice(0, 6);
  if(!l.length) return `<p class="note cc-tags-v">${titulo}: nenhuma no período.</p>`;
  return `<table class="an-tab cc-tab cc-tags-t"><thead><tr><th>${titulo}</th><th class="num">Usos</th><th class="num">Engaj. vs média</th></tr></thead><tbody>${l.map(m => `<tr><td>${esc(m.t)}</td><td class="num">${num(m.n)}</td><td class="num">${m.n >= 2 && m.idx!=null ? `<span class="${m.idx>=1.1?"pos":m.idx<=0.9?"neg":""}">${Math.abs(m.idx-1)<0.005?"":m.idx>=1?"+":"−"}${pct(Math.abs(m.idx-1),0)}</span>` : "—"}</td></tr>`).join("")}</tbody></table>`;
}
let abaConc = "geral";   // aba dos concorrentes: só nesta visita, sempre começa na Visão geral
const comp_ = v => v==null ? "—" : Number(v).toLocaleString("pt-BR",{notation:"compact", maximumFractionDigits:1});

function aplicarReais(D, real, cfg){
  D.reais = {};
  if(!real || !real.redes) return D;
  const tags = (cfg.hashtags||[]).map(normTag);
  for(const [rk, R] of Object.entries(real.redes)){
    if(!REDES[rk] || !R || !R.fotos) continue;
    const fotos = R.fotos; let ult = null;
    const seg = D.dias.map(dia => { if(fotos[dia] && fotos[dia].seg!=null) ult = +fotos[dia].seg; return ult; });
    const atual = (R.perfil && +R.perfil.seguidores) || ult || null;
    const posts = Object.values(R.posts||{}).filter(p => p && p.dia).map(p => {
      const leg = String(p.legenda||""), ln = norm(leg);
      const j = D.dias.indexOf(p.dia), segDia = j>=0 && seg[j]!=null ? seg[j] : atual;
      return {rede:rk, dia:p.dia, ds:new Date(p.dia + "T12:00:00Z").getUTCDay(), hora: p.hora!=null && p.hora!=="" ? +p.hora : null, tipo: TIPO_IG[p.tipo] || p.tipo || "Post", legenda: leg, tags: tags.filter(t => ln.includes(t)),
        curt:+p.curt||0, coment:+p.coment||0, compart:+p.compart||0, views: p.views!=null ? +p.views : null, seg: segDia, link: p.link, thumb: p.thumb || null, id: p.id};
    });
    D.redes[rk] = {perfil: cfg[REDES[rk].campo] || (R.perfil && R.perfil.username), seg, segReal: D.dias.map(dia => fotos[dia] && fotos[dia].seg!=null ? +fotos[dia].seg : null), posts, totalPosts: (R.perfil && +R.perfil.publicacoes) || posts.length, real:true};
    D.reais[rk] = R.coletadoEm;
  }
  // hashtags com dados reais: publicações recentes encontradas por dia e as de maior engajamento
  for(const [t, H] of Object.entries(real.hashtags||{})){
    if(!D.hashtags[t] || !H || !H.dias) continue;
    const vol = D.dias.map(dia => H.dias[dia] ? +H.dias[dia].recentes||0 : null);
    const eng = D.dias.map(dia => H.dias[dia] && +H.dias[dia].recentes ? (+H.dias[dia].engRecentes||0)/(+H.dias[dia].recentes) : null);
    const top = Object.values(H.posts||{}).map(p => ({perfil:"Publicação pública", rede:"instagram", dia:p.dia, legenda:String(p.legenda||""), eng:(+p.curt||0)+(+p.coment||0), link:p.link})).filter(p=>p.dia).sort((a,b)=>b.eng-a.eng).slice(0, 6);
    D.hashtags[t] = {vol, eng, top, real:true, coletadoEm:H.coletadoEm};
  }
  return D;
}

/* ---------- coleta automática: integração e script do Google ---------- */
const integ = {};
const novoToken = () => { const a = new Uint8Array(24); crypto.getRandomValues(a); return [...a].map(x=>x.toString(16).padStart(2,"0")).join(""); };
async function carregarInteg(pid){
  integ[pid] = {status:"carregando"};
  const r = await ctx.sb.from("integracoes").select("publisher_id,token,config").eq("publisher_id", pid).maybeSingle();
  integ[pid] = r.error ? {status:"erro", msg: /integracoes/.test(r.error.message||"") ? "Rode as migrações 005 e 007 no Supabase para ligar a coleta." : "Não foi possível carregar a integração agora."} : {status:"ok", row:r.data||null};
  return integ[pid];
}
async function gerarInteg(pid){
  const atual = integ[pid] && integ[pid].row;
  const r = await ctx.sb.from("integracoes").upsert({publisher_id:pid, token:(atual && atual.token) || novoToken(), config:(atual && atual.config) || {}, atualizado_em:new Date().toISOString()});
  if(r.error) throw r.error;
  await carregarInteg(pid);
}
function scriptMeta(pub, pid, token, handle, hora, tags, conc){
  const lit = v => JSON.stringify(String(v ?? ""));
  return `/**
 * SmarTree · Social Listening · coleta diária do Instagram (API oficial da Meta, Business Discovery)
 * Publisher: ${pub.nome} · perfil acompanhado: @${handle}
 *
 * Busca os dados públicos do perfil profissional @${handle} (seguidores, número de publicações e as
 * publicações recentes com curtidas e comentários) e envia para a SmarTree.
 *
 * Também consulta os concorrentes cadastrados (perfis profissionais e públicos), pela mesma API,
 * e, se o módulo Influenciadores estiver ativo, os influenciadores cadastrados na SmarTree.
 *
 * Funções (rode nesta ordem na primeira vez):
 *   salvarTokenMeta()   cole o token da Meta na linha indicada e rode uma vez
 *   coletarInstagram()  faz a coleta agora
 *   agendar()           cria a coleta automática todo dia às ${hora}h
 *
 * O token da Meta fica guardado só nas propriedades deste script. O código de integração abaixo
 * permite gravar dados só deste publisher. Não compartilhe.
 */
const CONFIG = {
  publisher: ${lit(pid)},
  instagram: ${lit(handle)},
  supabaseUrl: ${lit(ctx.sbUrl)},
  chavePublica: ${lit(ctx.sbKey)},
  codigoIntegracao: ${lit(token)},
  versaoApi: 'v23.0',          // versão da API da Meta; atualize se a Meta avisar que expirou
  paginas: 3,                  // até 3 x 50 publicações por coleta
  concorrentes: ${JSON.stringify((conc||[]).map(limparArroba).filter(Boolean))},   // perfis profissionais comparados na aba
  hashtags: ${JSON.stringify((tags||[]).map(t => String(t).replace(/^#/,"")))}   // busca por hashtag no Instagram (até 30 diferentes por semana)
};

function salvarTokenMeta() {
  const token = 'COLE_AQUI_O_TOKEN_DA_META';
  if (token.indexOf('COLE_AQUI') === 0) throw new Error('Cole o token da Meta na linha acima antes de rodar.');
  PropertiesService.getScriptProperties().setProperty('META_TOKEN', token.trim());
  descobrirConta();
}

/** Encontra a conta do Instagram da SmarTree ligada à página do Facebook do token. */
function descobrirConta() {
  const r = meta('me/accounts', 'name,instagram_business_account{id,username}', '&limit=50');
  const pagina = (r.data || []).filter(function (p) { return p.instagram_business_account; })[0];
  if (!pagina) throw new Error('Nenhuma página do Facebook com Instagram profissional ligado foi encontrada para este token. Confira o passo 2 do roteiro e as permissões do token.');
  PropertiesService.getScriptProperties().setProperty('IG_ID', pagina.instagram_business_account.id);
  Logger.log('Conta usada para consultar: @' + pagina.instagram_business_account.username + ' (página ' + pagina.name + ')');
}

function coletarInstagram() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('META_TOKEN')) throw new Error('Rode salvarTokenMeta() primeiro.');
  if (!props.getProperty('IG_ID')) descobrirConta();
  const r = buscarPerfil(CONFIG.instagram);
  const hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
  rpc('social_importar', { p_publisher: CONFIG.publisher, p_token: CONFIG.codigoIntegracao, p_rede: 'instagram', p_dia: hoje, p_perfil: r.perfil, p_posts: r.posts });
  Logger.log('@' + r.perfil.username + ': ' + r.perfil.seguidores + ' seguidores, ' + r.posts.length + ' publicações enviadas.');
  (CONFIG.concorrentes || []).forEach(function (c) {
    try {
      const rc = buscarPerfil(c);
      rpc('social_concorrente', { p_publisher: CONFIG.publisher, p_token: CONFIG.codigoIntegracao, p_handle: c, p_dia: hoje, p_perfil: rc.perfil, p_posts: rc.posts });
      Logger.log('Concorrente @' + rc.perfil.username + ': ' + rc.perfil.seguidores + ' seguidores, ' + rc.posts.length + ' publicações enviadas.');
    } catch (e) { Logger.log('Concorrente @' + c + ' não coletado: ' + e.message); }
  });
  if (CONFIG.hashtags.length) {
    try { coletarHashtags(); }
    catch (e) { Logger.log('Hashtags não coletadas: ' + e.message); }
  }
  try { coletarInfluenciadores(); }
  catch (e) { Logger.log('Influenciadores não coletados: ' + e.message); }
}

/** Módulo Influenciadores: pede à SmarTree a lista de @ ativos e envia as publicações recentes de cada um (legenda completa). */
function coletarInfluenciadores() {
  let lista;
  try { lista = rpc('influ_lista', { p_publisher: CONFIG.publisher, p_token: CONFIG.codigoIntegracao }); }
  catch (e) { if (/influ_lista|404|PGRST202/.test(e.message)) return; throw e; }   // módulo ainda não instalado no banco
  (lista || []).forEach(function (h) {
    try {
      const r = buscarPerfil(h, 1, 2200);
      rpc('influ_importar', { p_publisher: CONFIG.publisher, p_token: CONFIG.codigoIntegracao, p_handle: h, p_perfil: r.perfil, p_posts: r.posts, p_erro: null });
      Logger.log('Influenciador @' + r.perfil.username + ': ' + r.posts.length + ' publicações enviadas.');
    } catch (e) {
      Logger.log('Influenciador @' + h + ' não coletado: ' + e.message);
      try { rpc('influ_importar', { p_publisher: CONFIG.publisher, p_token: CONFIG.codigoIntegracao, p_handle: h, p_perfil: null, p_posts: [], p_erro: String(e.message).slice(0, 300) }); } catch (e2) {}
    }
  });
}

/** Guarda as mudanças de bio e link de cada perfil (últimas 15) e envia junto com o perfil. */
function historicoBio(handle, perfil) {
  const props = PropertiesService.getScriptProperties(), chave = 'BIO_' + String(handle).toLowerCase();
  let h = [];
  try { h = JSON.parse(props.getProperty(chave) || '[]'); } catch (e) { h = []; }
  const ult = h.length ? h[h.length - 1] : null, hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
  if (!ult || ult.bio !== perfil.bio || ult.site !== perfil.site) h.push({ dia: hoje, bio: perfil.bio, site: perfil.site });
  h = h.slice(-15);
  props.setProperty(chave, JSON.stringify(h));
  perfil.bioHist = h;
  return perfil;
}

/** Perfil profissional e público pelo @: seguidores, total de publicações e publicações recentes (com data e hora). */
function buscarPerfil(handle, paginas, tamLegenda) {
  const igId = PropertiesService.getScriptProperties().getProperty('IG_ID');
  const campos = 'id,caption,like_count,comments_count,view_count,media_type,media_product_type,timestamp,permalink,media_url,thumbnail_url';
  let perfil = null, posts = [], depois = '';
  for (let p = 0; p < (paginas || CONFIG.paginas); p++) {
    const media = 'media' + (depois ? '.after(' + depois + ')' : '') + '.limit(50){' + campos + '}';
    const r = meta(igId, 'business_discovery.username(' + handle + '){username,name,biography,website,followers_count,media_count,' + media + '}', '');
    const bd = r.business_discovery;
    if (!bd) throw new Error('A Meta não devolveu dados de @' + handle + '. O perfil precisa ser profissional (comercial ou criador) e público.');
    if (!perfil) perfil = historicoBio(handle, { username: bd.username, nome: bd.name || '', seguidores: bd.followers_count, publicacoes: bd.media_count, bio: bd.biography || '', site: bd.website || '' });
    const lista = (bd.media && bd.media.data) || [];
    lista.forEach(function (m) {
      const quando = new Date(m.timestamp);
      posts.push({
        id: m.id, dia: Utilities.formatDate(quando, 'America/Sao_Paulo', 'yyyy-MM-dd'), hora: Number(Utilities.formatDate(quando, 'America/Sao_Paulo', 'H')),
        tipo: m.media_product_type === 'REELS' ? 'REELS' : m.media_type, legenda: String(m.caption || '').slice(0, tamLegenda || 400),
        curt: m.like_count == null ? null : m.like_count, coment: m.comments_count == null ? null : m.comments_count, views: m.view_count == null ? null : m.view_count, link: m.permalink,
        thumb: m.thumbnail_url || m.media_url || null
      });
    });
    depois = bd.media && bd.media.paging && bd.media.paging.cursors && bd.media.paging.cursors.after;
    if (!depois || !lista.length) break;
  }
  return { perfil: perfil, posts: posts };
}

function rpc(funcao, dados) {
  const resp = UrlFetchApp.fetch(CONFIG.supabaseUrl + '/rest/v1/rpc/' + funcao, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: CONFIG.chavePublica, Authorization: 'Bearer ' + CONFIG.chavePublica },
    payload: JSON.stringify(dados)
  });
  if (resp.getResponseCode() >= 300) throw new Error('A SmarTree recusou os dados (' + resp.getResponseCode() + '): ' + resp.getContentText().slice(0, 300));
  return JSON.parse(resp.getContentText() || '{}');
}

/** Busca as publicações recentes e as mais populares de cada hashtag (API de busca por hashtag da Meta). */
function coletarHashtags() {
  const props = PropertiesService.getScriptProperties(), igId = props.getProperty('IG_ID');
  const campos = 'id,caption,like_count,comments_count,media_type,timestamp,permalink';
  const envio = {};
  CONFIG.hashtags.forEach(function (tag) {
    const chave = 'TAG_' + tag.toLowerCase();
    let tagId = props.getProperty(chave);
    if (!tagId) {
      const r = meta('ig_hashtag_search', 'id', '&user_id=' + igId + '&q=' + encodeURIComponent(tag));
      tagId = r.data && r.data[0] && r.data[0].id;
      if (!tagId) { Logger.log('#' + tag + ': hashtag não encontrada.'); return; }
      props.setProperty(chave, tagId);
    }
    const recentes = (meta(tagId + '/recent_media', campos, '&user_id=' + igId + '&limit=50').data) || [];
    const populares = (meta(tagId + '/top_media', campos, '&user_id=' + igId + '&limit=50').data) || [];
    const mapa = {};
    recentes.concat(populares).forEach(function (m) {
      mapa[m.id] = { id: m.id, dia: Utilities.formatDate(new Date(m.timestamp), 'America/Sao_Paulo', 'yyyy-MM-dd'), legenda: String(m.caption || '').slice(0, 300),
        curt: m.like_count == null ? null : m.like_count, coment: m.comments_count == null ? null : m.comments_count, link: m.permalink };
    });
    const engRecentes = recentes.reduce(function (s, m) { return s + (m.like_count || 0) + (m.comments_count || 0); }, 0);
    envio['#' + tag.toLowerCase()] = { recentes: recentes.length, engRecentes: engRecentes, posts: Object.keys(mapa).map(function (k) { return mapa[k]; }) };
    Logger.log('#' + tag + ': ' + recentes.length + ' recentes, ' + populares.length + ' populares.');
  });
  if (!Object.keys(envio).length) return;
  const hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
  const resp = UrlFetchApp.fetch(CONFIG.supabaseUrl + '/rest/v1/rpc/social_hashtags', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: CONFIG.chavePublica, Authorization: 'Bearer ' + CONFIG.chavePublica },
    payload: JSON.stringify({ p_publisher: CONFIG.publisher, p_token: CONFIG.codigoIntegracao, p_dia: hoje, p_tags: envio })
  });
  if (resp.getResponseCode() >= 300) throw new Error('A SmarTree recusou as hashtags (' + resp.getResponseCode() + '): ' + resp.getContentText().slice(0, 300));
}

function meta(caminho, campos, extra) {
  const token = PropertiesService.getScriptProperties().getProperty('META_TOKEN');
  const url = 'https://graph.facebook.com/' + CONFIG.versaoApi + '/' + caminho + '?fields=' + encodeURIComponent(campos) + (extra || '') + '&access_token=' + encodeURIComponent(token);
  const resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  const j = JSON.parse(resp.getContentText() || '{}');
  if (j.error) {
    if (j.error.code === 190) throw new Error('O token da Meta expirou ou foi revogado. Gere um novo (passos 4 e 5 do roteiro) e rode salvarTokenMeta() de novo.');
    if ((j.error.code === 10 || j.error.code === 200) && caminho.indexOf('hashtag') < 0 && caminho.indexOf('_media') < 0) throw new Error('A Meta recusou por falta de permissão no token (' + j.error.message + '). Gere o token de novo com instagram_basic, instagram_manage_insights, pages_show_list, pages_read_engagement e business_management (e ads_read se a página foi ligada pelo Meta Business), estenda e rode salvarTokenMeta.');
    throw new Error('Erro da Meta (' + j.error.code + '): ' + j.error.message);
  }
  return j;
}

/** Rode uma vez para criar a coleta automática (todo dia às ${hora}h). */
function agendar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('coletarInstagram').timeBased().everyDays(1).atHour(${hora}).create();
}
`;
}

/* miniatura da publicação: imagem do Instagram (o endereço da Meta expira em alguns dias e é renovado a cada coleta) */
const thumbHtml = p => {
  const ok = p.thumb && /^(https:\/\/|data:image\/svg\+xml)/.test(p.thumb);
  const ph = `<span class="sl-thumb sl-ph" style="--c:${REDES[p.rede].cor}">${esc(String(p.tipo||"").slice(0,1))}</span>`;
  const img = ok ? `<img class="sl-thumb" src="${esc(p.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'sl-thumb sl-ph',textContent:'${esc(String(p.tipo||"").slice(0,1))}'}))">` : ph;
  return p.link && /^https:\/\//.test(p.link) ? `<a href="${esc(p.link)}" target="_blank" rel="noopener" aria-label="Abrir publicação">${img}</a>` : img;
};

/* ---------- nuvem de palavras das legendas ---------- */
const PARADAS = new Set(("a o e é de da do das dos em no na nos nas um uma uns umas para pra pro por com sem que se ao aos à às ou mas mais menos como quando onde qual quais quem "+
  "seu sua seus suas meu minha nosso nossa voce voces vc ele ela eles elas eu nos isso isto esse essa este esta aquele aquela aqui ali la ja nao sim tambem ate sobre entre depois antes "+
  "muito muita muitos muitas todo toda todos todas cada outro outra so sao ser foi era tem ter vai vao ha esta estao fazer faz feito pode podem tudo nada bem bom boa dia hoje agora "+
  "ontem amanha semana link bio aqui vem veja confira clique acesse saiba siga marque comenta comente compartilhe the and for you with your this that are www com br http https").split(/\s+/));
function nuvem(posts, max){
  const conta = new Map();
  for(const p of posts){
    const txt = String(p.legenda||"").toLowerCase().replace(/https?:\/\/\S+/g," ").replace(/[@#][\p{L}\p{N}_.]+/gu," ");
    const vistas = new Map();
    for(const orig of txt.split(/[^\p{L}\p{N}]+/u)){ const w = norm(orig); if(w.length >= 4 && !/^\d+$/.test(w) && !PARADAS.has(w) && !vistas.has(w)) vistas.set(w, orig); }
    for(const [w, orig] of vistas){ const c = conta.get(w) || {n:0, forma:orig}; c.n++; conta.set(w, c); }
  }
  return [...conta.entries()].filter(([,c]) => c.n >= 2).sort((a,b)=>b[1].n-a[1].n || a[0].localeCompare(b[0])).slice(0, max).map(([,c])=>({w:c.forma, n:c.n}));
}

/* ---------- cálculos ---------- */
const engPost = p => p.curt + p.coment + p.compart;
const taxaPost = p => p.seg ? engPost(p)/p.seg : 0;
function resumoRede(D, rk, j0, j1){
  const r = D.redes[rk]; if(!r) return null;
  const ini = D.dias[j0], fim = D.dias[j1], posts = r.posts.filter(p => p.dia >= ini && p.dia <= fim);
  let seg = null, segIni = null; for(let j=j0;j<=j1;j++){ const v = r.seg[j]; if(v!=null){ if(segIni==null) segIni = v; seg = v; } }
  const eng = posts.reduce((s,p)=>s+engPost(p),0), taxa = posts.length ? posts.reduce((s,p)=>s+taxaPost(p),0)/posts.length : null;
  const temHist = segIni!=null && seg!=null && (r.segReal || r.seg).slice(j0, j1+1).filter(v=>v!=null).length > 1;
  return {rk, perfil:r.perfil, real: !!r.real, seg, ganho: temHist ? seg - segIni : null, cresc: temHist && segIni ? seg/segIni - 1 : null, posts, nPosts: posts.length, totalPosts: r.totalPosts, eng, engMedio: posts.length ? eng/posts.length : null, taxa,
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
    <div class="panel section"><h3>Concorrentes no Instagram</h3>
      <p class="note">Até ${MAX_CONC} perfis profissionais e públicos para comparar com ${esc(d.nome)}: seguidores, frequência, engajamento e formatos. Depois de alterar, copie o script da coleta de novo.</p>
      <div class="sl-tags">${(c.concorrentes||[]).length ? c.concorrentes.map((t,i)=>`<span class="chip accent sl-tag">@${esc(limparArroba(t))}${ro?"":`<button class="sl-x" data-slrmc="${i}" aria-label="Remover @${esc(limparArroba(t))}">×</button>`}</span>`).join("") : `<span class="note">Nenhum concorrente cadastrado.</span>`}</div>
      ${ro || (c.concorrentes||[]).length >= MAX_CONC ? "" : `<div class="sl-add"><input type="text" id="sl-novoc" placeholder="@perfil (separe vários por vírgula)"><button class="btn sm" id="sl-addc">Adicionar</button></div>`}
    </div>
    <div class="panel section"><h3>Hashtags monitoradas</h3>
      <p class="note">As hashtags ficam guardadas, mas o quadro de hashtags está fora da aba: a busca por hashtag do Instagram depende da aprovação do recurso "Instagram Public Content Access" pela Meta.</p>
      <div class="sl-tags">${tags.length ? tags.map((t,i)=>`<span class="chip accent sl-tag">${esc(normTag(t))}${ro?"":`<button class="sl-x" data-slrm="${i}" aria-label="Remover ${esc(normTag(t))}">×</button>`}</span>`).join("") : `<span class="note">Nenhuma hashtag cadastrada.</span>`}</div>
      ${ro?"":`<div class="sl-add"><input type="text" id="sl-nova" placeholder="#hashtag (separe várias por vírgula)" value="${esc(st.novaTag)}"><button class="btn sm" id="sl-addtag">Adicionar</button></div>`}
    </div>
    ${painelColeta(d, ro)}
    </div></div>`;
  box.querySelectorAll("[data-sl]").forEach(el => el.oninput = () => { const s = d.social = {...SOCIAL_PADRAO(), ...(d.social||{})}; s[el.dataset.sl] = el.value.trim(); ctx.sujo(); });
  const add = () => { const el = document.getElementById("sl-nova"); const novas = el.value.split(/[,\s]+/).map(normTag).filter(t=>t.length>1);
    if(!novas.length) return; const s = d.social = {...SOCIAL_PADRAO(), ...(d.social||{})}; s.hashtags = [...new Set([...(s.hashtags||[]).map(normTag), ...novas])]; st.novaTag = ""; ctx.sujo(); renderConfig(box); };
  const b = document.getElementById("sl-addtag"); if(b) b.onclick = add;
  const addC = () => { const el = document.getElementById("sl-novoc"); const novos = el.value.split(/[,\s]+/).map(limparArroba).filter(Boolean);
    if(!novos.length) return; const s = d.social = {...SOCIAL_PADRAO(), ...(d.social||{})}; s.concorrentes = [...new Set([...(s.concorrentes||[]).map(limparArroba), ...novos])].slice(0, MAX_CONC); ctx.sujo(); renderConfig(box); };
  const bc = document.getElementById("sl-addc"); if(bc) bc.onclick = addC;
  const nc = document.getElementById("sl-novoc"); if(nc) nc.onkeydown = e => { if(e.key==="Enter"){ e.preventDefault(); addC(); } };
  box.querySelectorAll("[data-slrmc]").forEach(el => el.onclick = () => { d.social.concorrentes.splice(+el.dataset.slrmc, 1); ctx.sujo(); renderConfig(box); });
  const n = document.getElementById("sl-nova"); if(n){ n.onkeydown = e => { if(e.key==="Enter"){ e.preventDefault(); add(); } }; n.oninput = () => { st.novaTag = n.value; }; }
  box.querySelectorAll("[data-slrm]").forEach(el => el.onclick = () => { const s = d.social; s.hashtags.splice(+el.dataset.slrm, 1); ctx.sujo(); renderConfig(box); });
  const pid = ctx.pubId();
  const g = document.getElementById("sl-gerar"); if(g) g.onclick = async () => { g.disabled = true; try{ await gerarInteg(pid); }catch(e){ integ[pid] = {status:"erro", msg:"Não foi possível gerar o código agora. Só administradores configuram a coleta."}; } renderConfig(box); };
  const cp = document.getElementById("sl-copiar"); if(cp) cp.onclick = async () => { const t = document.getElementById("sl-code").textContent;
    try{ await navigator.clipboard.writeText(t); cp.textContent = "Copiado"; }catch(e){ const r = document.createRange(); r.selectNodeContents(document.getElementById("sl-code")); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); cp.textContent = "Selecionado: use Ctrl+C"; } };
}
function painelColeta(d, ro){
  const pid = ctx.pubId(), pub = ctx.pub();
  if(!pub || ro) return "";
  if(!integ[pid]){ carregarInteg(pid).then(() => { if(st.modo==="config" && st.box && document.body.contains(st.box)) renderConfig(st.box); }); }
  if(!reais[pid]){ carregarReais(pid).then(() => { if(st.modo==="config" && st.box && document.body.contains(st.box)) renderConfig(st.box); }); }
  const g = integ[pid], R = reais[pid] && reais[pid].dados && reais[pid].dados.redes, ig = R && R.instagram;
  const handle = limparArroba((pub.social||{}).instagram);
  const status = rk => R && R[rk] ? `<span class="chip ok">Dados reais</span><span class="note">última coleta ${new Date(R[rk].coletadoEm).toLocaleString("pt-BR",{dateStyle:"short", timeStyle:"short"})}</span>` : `<span class="chip warn">Dados de exemplo</span>`;
  let corpo;
  if(!g || g.status==="carregando") corpo = `<p class="note">Carregando…</p>`;
  else if(g.status==="erro") corpo = `<div class="status bad">${esc(g.msg)}</div>`;
  else if(!handle) corpo = `<p class="note">Informe o @ do Instagram acima e salve o publisher para gerar o script da coleta.</p>`;
  else if(!g.row) corpo = `<button class="btn primary" id="sl-gerar">Gerar código de integração e script</button>`;
  else corpo = `<details class="howto" ${ig?"":"open"}><summary>Roteiro: ligar a coleta do Instagram (uma vez)</summary><ol class="passos">
      <li><b>Instagram da SmarTree:</b> crie o perfil e mude para conta profissional (Configurações › Tipo de conta e ferramentas › Mudar para conta profissional › Empresa).</li>
      <li><b>Página do Facebook da SmarTree:</b> crie a página e ligue o Instagram a ela (na página: Configurações › Contas vinculadas › Instagram).</li>
      <li><b>App da Meta:</b> em developers.facebook.com › Meus apps › Criar app, crie um app da SmarTree e adicione o produto <b>Instagram</b> (API com login do Facebook). O app pode ficar em modo de desenvolvimento: a consulta é feita pela conta da própria SmarTree.</li>
      <li><b>Token:</b> no Explorador da Graph API (developers.facebook.com/tools/explorer), escolha o app, peça um token de usuário com as permissões <b>instagram_basic</b>, <b>instagram_manage_insights</b>, <b>pages_show_list</b>, <b>pages_read_engagement</b> e <b>business_management</b> (se a página foi ligada pelo Meta Business, inclua também <b>ads_read</b>), e autorize a página e o Instagram da SmarTree.</li>
      <li><b>Token de longa duração:</b> no Depurador de token de acesso (developers.facebook.com/tools/debug/accesstoken), cole o token e clique em <b>Estender token de acesso</b>. Ele vale cerca de 60 dias.</li>
      <li><b>Script:</b> em script.google.com › Novo projeto, cole o script abaixo, coloque o token na função <b>salvarTokenMeta</b> e rode-a. Depois rode <b>coletarInstagram</b> (autorize o acesso) e confira aqui o status "Dados reais". Por fim, rode <b>agendar</b>.</li>
            <li>Quando o token vencer, a coleta para e o script avisa: gere outro (passos 4 e 5) e rode salvarTokenMeta de novo.</li></ol></details>
    <div class="codehead"><b>Código.gs</b><button class="btn sm" id="sl-copiar">Copiar script</button></div>
    <pre class="code" id="sl-code">${esc(scriptMeta(pub, pid, g.row.token, handle, 6, [], (d.social||{}).concorrentes))}</pre>
    <p class="note">O script contém o código de integração deste publisher (o mesmo de outras coletas dele). Se ele vazar, gere um novo código e troque os scripts.</p>`;
  return `<div class="panel section"><h3>Fonte dos dados</h3>
    <div class="sl-fontes"><div><b>Instagram</b> ${status("instagram")}</div><div><b>Facebook</b> ${status("facebook")}</div><div><b>TikTok</b> ${status("tiktok")}</div></div>
    <h3 class="sl-sub">Coleta do Instagram (API oficial da Meta)</h3>
    <p class="note">Só com o @ de um perfil profissional e público, a Meta devolve seguidores, número de publicações e as publicações recentes com curtidas e comentários. O histórico de seguidores começa no dia da primeira coleta. Facebook e TikTok continuam com dados de exemplo até a fonte deles ser definida.</p>
    ${corpo}</div>`;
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
  if(!reais[pid] || reais[pid].status==="carregando"){ if(!reais[pid]) carregarReais(pid).then(() => { if(ctx.pubId()===pid && st.modo==="social") render(box); }); box.innerHTML = `<div class="an">${head}<div class="panel empty">Carregando…</div></div>`; return; }
  const D = aplicarReais(gerarExemplo(cfg), reais[pid].dados, cfg), P = prefs(pid), salvar = () => { lsSet("sl:"+pid, JSON.stringify(P)); render(box); };
  const n = Math.min(D.dias.length, +P.periodo||30), j1 = D.dias.length-1, j0 = j1-n+1, a0 = j0-n, a1 = j0-1;
  if(P.rede!=="todas" && !ativas.includes(P.rede)) P.rede = "todas";
  const redesSel = P.rede==="todas" ? ativas : [P.rede];
  const so1 = ativas.length === 1;   // uma rede só: a origem fica implícita e as colunas de rede somem
  const res = Object.fromEntries(ativas.map(rk => [rk, resumoRede(D, rk, j0, j1)]));
  const resAnt = a0 >= 0 ? Object.fromEntries(ativas.map(rk => [rk, resumoRede(D, rk, a0, a1)])) : {};
  const tot = redesSel.reduce((s,rk)=>({seg:s.seg+(res[rk].seg||0), ganho: s.ganho==null || res[rk].ganho==null ? null : s.ganho+res[rk].ganho, posts:s.posts+res[rk].nPosts, eng:s.eng+res[rk].eng}), {seg:0, ganho:0, posts:0, eng:0});
  const totAnt = redesSel.every(rk=>resAnt[rk]) ? redesSel.reduce((s,rk)=>({posts:s.posts+resAnt[rk].nPosts, eng:s.eng+resAnt[rk].eng}), {posts:0, eng:0}) : null;
  const delta = (a, b) => a && b!=null ? `<span class="an-delta ${b/a-1>=0?"up":"down"}">${var_(b/a-1)} vs período anterior</span>` : "";

  const opt = (v,t) => `<option value="${v}"${P.periodo===v?" selected":""}>${t}</option>`;
  const filtros = `<div class="panel an-filtros">
    <label>Período<select class="in" data-slp="periodo">${opt("7","Últimos 7 dias")}${opt("30","Últimos 30 dias")}${opt("60","Últimos 60 dias")}</select></label>
    ${so1 ? `<div class="an-disp"><span class="an-rot">Rede</span><span class="sl-rede-logo">${ativas[0]==="instagram" ? `<img src="assets/instagram.png" alt="Instagram" width="32" height="32">` : `<i class="sl-dot" style="background:${REDES[ativas[0]].cor}"></i>${REDES[ativas[0]].nome}`}</span></div>` : `<div class="an-disp"><span class="an-rot">Rede</span><div class="an-dsem" role="group" aria-label="Rede">${[["todas","Todas"], ...ativas.map(rk=>[rk, REDES[rk].nome])].map(([k,t])=>`<button class="btn sm" data-slrede="${k}" aria-pressed="${k===P.rede}">${k!=="todas"?`<i class="sl-dot" style="background:${REDES[k].cor}"></i>`:""}${t}</button>`).join("")}</div></div>`}
    <span class="note">${fmtD(D.dias[j0])} a ${fmtD(D.dias[j1])} · ${n} dias</span></div>`;
  const comReais = ativas.filter(rk => D.reais[rk]), exemplo = ativas.filter(rk => !D.reais[rk]);
  const aviso = !comReais.length ? `<div class="sysmsg sl-aviso"><b>Protótipo com dados de exemplo.</b> Os números abaixo são simulados a partir dos perfis cadastrados, para validar a interface. A coleta real entra quando a fonte de dados for ligada.</div>`
    : !exemplo.length ? ""
    : `<div class="sysmsg sl-aviso ${exemplo.length?"":"ok"}"><b>${comReais.map(rk=>REDES[rk].nome).join(", ")}: dados reais</b> (última coleta ${new Date(D.reais[comReais[0]]).toLocaleString("pt-BR",{dateStyle:"short", timeStyle:"short"})}).${exemplo.length ? ` ${exemplo.map(rk=>REDES[rk].nome).join(" e ")}: <b>dados de exemplo</b>, até a fonte ser ligada.` : ""}</div>`;

  const card = (k, v, d) => `<div class="card"><span class="k">${k}</span><span class="v">${v}</span>${d||""}</div>`;
  // uma rede só: os números do perfil entram nos cards e a tabela "Desempenho do perfil" sai
  const r1 = so1 ? res[ativas[0]] : null;
  const segIni = tot.ganho!=null ? tot.seg - tot.ganho : null;
  const kpis = `<div class="cards an-kpis">
    ${card("Seguidores", comp(tot.seg), (tot.ganho==null ? `<span class="note">o crescimento aparece a partir da 2ª coleta</span>` : `<span class="an-delta ${tot.ganho>=0?"up":"down"}">${tot.ganho>=0?"+":""}${num(tot.ganho)} no período${segIni ? ` (${var_(tot.ganho/segIni)})` : ""}</span>`) + (r1 ? `<span class="note"><a href="${esc(linkPerfil(r1.rk, r1.perfil))}" target="_blank" rel="noopener">${esc(nomePerfil(r1.rk, r1.perfil))}</a></span>` : ""))}
    ${card("Publicações no período", num(tot.posts), (totAnt ? delta(totAnt.posts, tot.posts) : "") + (r1 && r1.totalPosts ? `<span class="note">${num(r1.totalPosts)} no total do perfil</span>` : ""))}
    ${card("Engajamento total", comp(tot.eng), (totAnt ? delta(totAnt.eng, tot.eng) : "") + (r1 ? `<span class="note">${num(r1.curt)} curtidas · ${num(r1.coment)} comentários</span>` : ""))}
    ${card("Engajamento por publicação", comp(tot.posts ? tot.eng/tot.posts : null), "")}
    ${card("Taxa de engajamento", pct(redesSel.length ? redesSel.reduce((s,rk)=>s+(res[rk].taxa||0)*res[rk].nPosts,0)/Math.max(1,tot.posts) : null, 2), `<span class="note">engajamento ÷ seguidores, por post</span>`)}
  </div>`;

  /* resumo por rede */
  const lin = ativas.map(rk => res[rk]);
  const melhor = f => { const v = lin.filter(x=>f(x)!=null); return v.length > 1 ? v.reduce((m,x)=>f(x)>f(m)?x:m) : null; };
  const bT = melhor(x=>x.taxa), bC = melhor(x=>x.cresc), bE = melhor(x=>x.engMedio);
  const frases = [bT && `<b>${REDES[bT.rk].nome}</b> tem a maior taxa de engajamento (${pct(bT.taxa,2)} por post)`, bC && `<b>${REDES[bC.rk].nome}</b> é a que mais cresce em seguidores (${var_(bC.cresc)} no período)`, bE && `cada publicação do <b>${REDES[bE.rk].nome}</b> gera em média ${comp(bE.engMedio)} interações`].filter(Boolean);
  const best = (x, b) => b && b.rk===x.rk ? " an-best" : "";
  const porRede = so1 ? "" : `<div class="panel section"><h3>${so1 ? "Desempenho do perfil" : "Desempenho por rede"}</h3>${frases.length ? `<p class="an-leitura">${frases.join("; ")}.</p>` : ""}
    <div class="tablebox"><table class="an-tab"><thead><tr>${so1?"":"<th>Rede</th>"}<th>Perfil</th><th class="num">Seguidores</th><th class="num">Crescimento</th><th class="num">Publicações (total)</th><th class="num">Publicações no período</th><th class="num">Curtidas</th><th class="num">Comentários</th><th class="num">Engajamento por post</th><th class="num">Taxa de engajamento</th></tr></thead><tbody>
    ${lin.map(x=>`<tr${x.rk===P.rede && !so1?' class="sel"':""}>${so1?"":`<td><button class="linkbtn" data-slrede="${x.rk}"><i class="sl-dot" style="background:${REDES[x.rk].cor}"></i>${REDES[x.rk].nome}</button></td>`}<td><a href="${esc(linkPerfil(x.rk, x.perfil))}" target="_blank" rel="noopener">${esc(nomePerfil(x.rk, x.perfil))}</a>${so1 && x.real ? "" : ` <span class="chip ${x.real?"ok":"warn"} sl-mini">${x.real?"real":"exemplo"}</span>`}</td><td class="num">${num(x.seg)}</td><td class="num${best(x,bC)}">${var_(x.cresc)}</td><td class="num">${num(x.totalPosts)}</td><td class="num">${num(x.nPosts)}</td><td class="num">${num(x.curt)}</td><td class="num">${num(x.coment)}</td><td class="num${best(x,bE)}">${num(x.engMedio)}</td><td class="num${best(x,bT)}">${pct(x.taxa,2)}</td></tr>`).join("")}
    </tbody></table></div>${so1 ? "" : `<p class="note">Em destaque, a melhor rede em cada indicador. Clique numa rede para filtrar a página.</p>`}</div>`;

  /* evolução de seguidores: só com histórico suficiente (14 dias de coleta no período) */
  const MIN_HIST = 14;
  const histSeg = redesSel.map(rk => { const r = D.redes[rk], fonte = r.segReal || r.seg, vals = fonte.slice(j0, j1+1); return {rk, vals, n: vals.filter(v=>v!=null).length}; });
  const comHist = histSeg.filter(h => h.n >= MIN_HIST);
  const leiSeg = comHist.map(h => { const v = h.vals.filter(x=>x!=null), g = v[v.length-1] - v[0], dias = h.n; return `${so1 ? "" : `<b>${REDES[h.rk].nome}</b>: `}${g>=0?"+":""}${num(g)} seguidores (${var_(v[0] ? g/v[0] : null)}) em ${dias} dias de coleta, média de ${g>=0?"+":""}${num(g/Math.max(1,dias-1))} por dia`; });
  const segHtml = comHist.length ? `<div class="panel section"><h3>Evolução de seguidores</h3><p class="an-leitura">${leiSeg.join("; ")}.</p>
      <div class="sl-segs">${comHist.map(h=>`<div>${comHist.length>1?`<h4 class="sl-sub"><i class="sl-dot" style="background:${REDES[h.rk].cor}"></i>${REDES[h.rk].nome}</h4>`:""}<div class="an-chart sl-segch"><canvas id="sl-ch-seg-${h.rk}" aria-label="Seguidores por dia${comHist.length>1?" no "+REDES[h.rk].nome:""}"></canvas></div></div>`).join("")}</div></div>`
    : `<div class="panel section sl-segvazio"><h3>Evolução de seguidores</h3><p class="note">O gráfico aparece quando houver ${MIN_HIST} dias de coleta diária no período. Hoje: ${Math.max(0, ...histSeg.map(h=>h.n))} ${Math.max(0, ...histSeg.map(h=>h.n))===1?"dia":"dias"}.</p></div>`;

  /* dia da semana: taxa média de engajamento por dia, por rede */
  const semRede = rk => { const ps = res[rk].posts, m = {}, c = {}; for(const p of ps){ m[p.ds] = (m[p.ds]||0) + taxaPost(p); c[p.ds] = (c[p.ds]||0)+1; } const g = ps.length ? ps.reduce((s,p)=>s+taxaPost(p),0)/ps.length : 0; return ORDEM_SEM.map(ds => c[ds] ? {v:m[ds]/c[ds], d: g ? (m[ds]/c[ds])/g - 1 : null, n:c[ds]} : null); };
  const celula = x => { if(!x) return `<td class="num">—</td>`; const a = x.d==null ? 0 : Math.min(1, Math.abs(x.d)/0.3); const bg = (x.d||0)>=0 ? `rgb(46 125 79 / ${(a*0.55).toFixed(2)})` : `rgb(194 65 12 / ${(a*0.5).toFixed(2)})`; return `<td class="num an-heat" style="background:${bg}">${pct(x.v,2)}<small>${var_(x.d)} · ${x.n} posts</small></td>`; };
  const semana = () => `<div class="panel section"><h3>Melhor dia e horário para publicar</h3>
    <div class="tablebox"><table class="an-tab an-heattab"><thead><tr><th>${so1?"":"Rede"}</th>${ORDEM_SEM.map(ds=>`<th class="num">${DSEM_C[ds]}</th>`).join("")}</tr></thead><tbody>
    ${redesSel.map(rk=>`<tr><td class="sl-rede">${so1 ? "<b>Taxa média</b>" : `<i class="sl-dot" style="background:${REDES[rk].cor}"></i>${REDES[rk].nome}`}</td>${semRede(rk).map(celula).join("")}</tr>`).join("")}</tbody></table></div>
    <p class="note">Taxa média de engajamento das publicações feitas em cada dia da semana e a diferença para a média${so1?"":" da rede"}. Verde: acima; laranja: abaixo.</p>${horario}</div>`;

  /* top publicações */
  const todosPosts = redesSel.flatMap(rk => res[rk].posts);

  /* 1 · desempenho por formato */
  const grupos = {};
  for(const p of todosPosts){ const k = p.rede + "|" + p.tipo; const g = grupos[k] || (grupos[k] = {rede:p.rede, tipo:p.tipo, n:0, eng:0, taxa:0, curt:0, coment:0}); g.n++; g.eng += engPost(p); g.taxa += taxaPost(p); g.curt += p.curt; g.coment += p.coment; }
  const forms = Object.values(grupos).map(g => ({...g, engM: g.eng/g.n, taxaM: g.taxa/g.n, curtM: g.curt/g.n, comentM: g.coment/g.n})).sort((a,b)=>b.taxaM-a.taxaM);
  const taxaGeral = todosPosts.length ? todosPosts.reduce((s,p)=>s+taxaPost(p),0)/todosPosts.length : null;
  const fConf = forms.filter(f => f.n >= 3), fBest = fConf[0], fPior = fConf.length > 1 ? fConf[fConf.length-1] : null;
  const nomeF = f => f.tipo + (redesSel.length > 1 ? " (" + REDES[f.rede].nome + ")" : "");
  const cardsF = forms.slice(0, 6).map(f => `<div class="card sl-fcard${fBest && f===fBest ? " sl-fbest" : ""}"><span class="k">${so1?"":`<i class="sl-dot" style="background:${REDES[f.rede].cor}"></i>`}${esc(nomeF(f))}</span><span class="v">${pct(f.taxaM,2)}</span><span class="note">taxa de engajamento · ${num(f.n)} publicações · ${num(f.engM)} interações por post</span>${taxaGeral ? `<span class="an-delta ${f.taxaM>=taxaGeral?"up":"down"}">${var_(f.taxaM/taxaGeral-1)} vs média</span>` : ""}</div>`).join("");
  const formato = !forms.length ? "" : `<div class="panel section"><h3>Desempenho por formato</h3>
    <div class="cards an-kpis sl-fcards">${cardsF}</div>
    ${fBest && taxaGeral ? `<p class="an-leitura"><b>${esc(nomeF(fBest))}</b> é o formato com maior taxa de engajamento (${pct(fBest.taxaM,2)}, ${var_(fBest.taxaM/taxaGeral-1)} sobre a média)${fPior ? `; <b>${esc(nomeF(fPior))}</b> é o de menor (${pct(fPior.taxaM,2)})` : ""}.</p>` : ""}
    <div class="tablebox"><table class="an-tab"><thead><tr><th>Formato</th>${so1?"":"<th>Rede</th>"}<th class="num">Publicações</th><th class="num">% das publicações</th><th class="num">Engajamento médio</th><th class="num">Curtidas médias</th><th class="num">Comentários médios</th><th class="num">Taxa de engajamento</th></tr></thead><tbody>
    ${forms.map(f=>`<tr><td><b>${esc(f.tipo)}</b></td>${so1?"":`<td class="sl-rede"><i class="sl-dot" style="background:${REDES[f.rede].cor}"></i>${REDES[f.rede].nome}</td>`}<td class="num">${num(f.n)}</td><td class="num">${pct(f.n/todosPosts.length,0)}</td><td class="num">${num(f.engM)}</td><td class="num">${num(f.curtM)}</td><td class="num">${num(f.comentM)}</td><td class="num${fBest && f===fBest?" an-best":""}">${pct(f.taxaM,2)}</td></tr>`).join("")}
    </tbody></table></div><p class="note">Ordenado pela taxa de engajamento (engajamento ÷ seguidores). Formatos com menos de 3 publicações no período não entram na leitura.</p></div>`;

  /* 2 · melhor horário: dia da semana × faixa do dia */
  const comHora = todosPosts.filter(p => p.hora!=null);
  let horario = "", melhorH = null;
  if(comHora.length){
    const cel = {}; for(const p of comHora){ const k = faixaDe(p.hora) + "|" + p.ds; const c = cel[k] || (cel[k] = {n:0, t:0}); c.n++; c.t += taxaPost(p); }
    const mH = comHora.reduce((s,p)=>s+taxaPost(p),0)/comHora.length;
    const cands = Object.entries(cel).filter(([,c]) => c.n >= 2).map(([k,c]) => ({fx:+k.split("|")[0], ds:+k.split("|")[1], v:c.t/c.n, n:c.n})).sort((a,b)=>b.v-a.v);
    melhorH = cands[0];
    const celH = c => { if(!c) return `<td class="num">—</td>`; const v = c.t/c.n, d = mH ? v/mH-1 : 0, a = Math.min(1, Math.abs(d)/0.3); const bg = d>=0 ? `rgb(46 125 79 / ${(a*0.55).toFixed(2)})` : `rgb(194 65 12 / ${(a*0.5).toFixed(2)})`; return `<td class="num an-heat" style="background:${bg}">${pct(v,2)}<small>${var_(d)} · ${c.n} post${c.n>1?"s":""}</small></td>`; };
    horario = `<h3 class="sl-sub">Dia e horário</h3>
      ${melhorH ? `<p class="an-leitura">A melhor combinação é <b>${DSEM[melhorH.ds].toLowerCase()} ${MOMENTO[melhorH.fx]}</b> (${FAIXAS[melhorH.fx][1]}): ${pct(melhorH.v,2)} de taxa média, ${var_(melhorH.v/mH-1)} sobre a média, em ${melhorH.n} publicações.</p>` : ""}
      <div class="tablebox"><table class="an-tab an-heattab"><thead><tr><th>Faixa</th>${ORDEM_SEM.map(ds=>`<th class="num">${DSEM_C[ds]}</th>`).join("")}</tr></thead><tbody>
      ${FAIXAS.map((f,i)=>`<tr><td><b>${f[0]}</b> <span class="note">${f[1]}</span></td>${ORDEM_SEM.map(ds=>celH(cel[i+"|"+ds])).join("")}</tr>`).join("")}</tbody></table></div>
      <p class="note">Taxa média de engajamento das publicações por dia da semana e faixa de horário (horário de Brasília). Só combinações com 2 publicações ou mais entram na leitura.${comHora.length < todosPosts.length ? ` ${todosPosts.length-comHora.length} publicações coletadas antes do registro de horário ficaram de fora.` : ""}</p>`;
  } else if(todosPosts.length){
    horario = `<h3 class="sl-sub">Dia e horário</h3><p class="note">O horário das publicações passa a ser registrado na próxima coleta. Copie o script novo em Configurar publisher › Fonte dos dados.</p>`;
  }

  /* 9 · concorrentes (Instagram) */
  const concs = (cfg.concorrentes||[]).map(limparArroba).filter(Boolean);
  let concorrentes = "", conc = null;
  if(concs.length && (P.rede==="todas" || P.rede==="instagram")){
    const RC = (reais[pid] && reais[pid].dados && reais[pid].dados.concorrentes) || {};
    const ini = D.dias[j0], fim = D.dias[j1], semanas = n/7;
    const medir = (nome, perfil, postsBrutos, cliente, fotos) => {
      const ps = postsBrutos.filter(p => p.dia >= ini && p.dia <= fim);
      const extra = medirExtra(ps, perfil, fotos, ini, fim);
      const seg = perfil && +perfil.seguidores || null;
      const eng = ps.reduce((s,p)=>s+(+p.curt||0)+(+p.coment||0)+(+p.compart||0),0);
      const tipos = {}; for(const p of ps){ const t = TIPO_IG[p.tipo] || p.tipo || "Post"; tipos[t] = (tipos[t]||0)+1; }
      const fav = Object.entries(tipos).sort((a,b)=>b[1]-a[1])[0];
      const melhor = [...ps].sort((a,b)=>((+b.curt||0)+(+b.coment||0))-((+a.curt||0)+(+a.coment||0)))[0];
      return {...extra, nome, cliente, seg, eng, ps, n:ps.length, porSemana: ps.length/semanas, engM: ps.length ? eng/ps.length : null, taxa: ps.length && seg ? eng/ps.length/seg : null, fav: fav ? `${fav[0]} (${pct(fav[1]/ps.length,0)})` : "—", melhor, ok:true};
    };
    const linhasC = [];
    const RI = (reais[pid] && reais[pid].dados && reais[pid].dados.redes && reais[pid].dados.redes.instagram) || {};
    if(res.instagram) linhasC.push(medir("@" + limparArroba(cfg.instagram), {...(RI.perfil||{}), seguidores: res.instagram.seg}, D.redes.instagram.posts, true, RI.fotos));
    for(const h of concs){ const C = RC[h.toLowerCase()]; linhasC.push(C ? medir("@" + h, C.perfil, Object.values(C.posts||{}), false, C.fotos) : {nome:"@" + h, ok:false}); }
    const okC = linhasC.filter(x => x.ok && x.taxa!=null).sort((a,b)=>b.taxa-a.taxa);
    const posCli = okC.findIndex(x => x.cliente);
    const lider = okC[0];
    const bestC = f => { const v = linhasC.filter(x=>x.ok && f(x)!=null); return v.length > 1 ? v.reduce((m,x)=>f(x)>f(m)?x:m) : null; };
    const bS = bestC(x=>x.seg), bF = bestC(x=>x.porSemana), bE = bestC(x=>x.engM), bT = bestC(x=>x.taxa);
    const hl = (x, b) => b && b===x ? " an-best" : "";
    const comDados = linhasC.filter(x => x.ok && x.n), totEng = comDados.reduce((s,x)=>s+x.eng,0);
    comDados.forEach(x => x.share = totEng ? x.eng/totEng : null);
    const cli = comDados.find(x => x.cliente), porShare = [...comDados].sort((a,b)=>b.eng-a.eng), posShare = porShare.findIndex(x => x.cliente);
    conc = {okC, posCli, lider, cli, posShare, n: comDados.length};
    const umaCasa = v => (v||0).toLocaleString("pt-BR",{maximumFractionDigits:1});
    const barras = (titulo, nota, lista, val, fmt) => { const mx = Math.max(...lista.map(val), 0) || 1; return `<div class="sl-barras"><h4>${titulo}</h4><p class="note">${nota}</p>${lista.map(x=>`<div class="sl-bar${x.cliente?" cli":""}"><span class="sl-bar-n" title="${esc(x.nome)}">${esc(x.nome)}</span><span class="sl-bar-t"><i style="width:${Math.max(1.5, Math.max(0, val(x))/mx*100).toFixed(1)}%"></i></span><span class="sl-bar-v">${fmt(val(x), x)}</span></div>`).join("")}</div>`; };
    const posicao = pts => {
      if(pts.length < 2) return "";
      const W = 1200, H = 440, L = 72, R = 28, T = 28, B = 52, med = arr => { const a = [...arr].sort((x,y)=>x-y), m = a.length>>1; return a.length%2 ? a[m] : (a[m-1]+a[m])/2; };
      const xMax = Math.max(...pts.map(x=>x.porSemana))*1.15 || 1, yMax = Math.max(...pts.map(x=>x.taxa))*1.2 || 1;
      const X = v => L + v/xMax*(W-L-R), Y = v => H-B - v/yMax*(H-T-B), mx = med(pts.map(x=>x.porSemana)), my = med(pts.map(x=>x.taxa));
      const ticks = [0,1,2,3,4].map(i => i/4);
      const grade = ticks.map(t => `<line x1="${L}" x2="${W-R}" y1="${Y(t*yMax)}" y2="${Y(t*yMax)}" class="g"/><text x="${L-8}" y="${Y(t*yMax)+4}" text-anchor="end" class="t">${(t*yMax*100).toLocaleString("pt-BR",{maximumFractionDigits:2})}%</text>`).join("")
        + ticks.map(t => `<text x="${X(t*xMax)}" y="${H-B+18}" text-anchor="middle" class="t">${(t*xMax).toLocaleString("pt-BR",{maximumFractionDigits:1})}</text>`).join("");
      const ordemDesenho = [...pts].sort((a,b)=>(a.cliente?1:0)-(b.cliente?1:0));
      // rótulos: afasta os que ficariam um sobre o outro
      const pos = pts.map(x => { const cx = X(x.porSemana), cy = Y(x.taxa), dir = cx > (L+W-R)/2, w = x.nome.length*8; return {x, cx, cy, dir, ly: cy+4, x0: dir ? cx-13-w : cx+13, x1: dir ? cx-13 : cx+13+w}; }).sort((a,b)=>a.cy-b.cy);
      pos.forEach((a,i) => { for(let k=0;k<i;k++){ const b = pos[k]; if(a.x0 < b.x1 && b.x0 < a.x1 && Math.abs(a.ly-b.ly) < 16) a.ly = b.ly + 16; } });
      const lyDe = new Map(pos.map(o => [o.x, o.ly]));
      const pontos = ordemDesenho.map(x => { const cx = X(x.porSemana), cy = Y(x.taxa), dir = cx > (L+W-R)/2; return `<g class="p${x.cliente?" cli":""}"><title>${esc(x.nome)}: ${umaCasa(x.porSemana)} posts por semana · taxa ${pct(x.taxa,2)}</title><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${x.cliente?8:6}"/><text x="${(cx + (dir?-13:13)).toFixed(1)}" y="${lyDe.get(x).toFixed(1)}" text-anchor="${dir?"end":"start"}">${esc(x.nome)}</text></g>`; }).join("");
      return `<h4 class="sl-sub">Frequência × engajamento</h4>
      <p class="note">Cada ponto é um perfil. Para a direita, publica mais; para cima, engaja mais por seguidor. As linhas tracejadas marcam a mediana do grupo.</p>
      <div class="sl-pos"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Posts por semana e taxa de engajamento de cada perfil">${grade}
        <line x1="${X(mx)}" x2="${X(mx)}" y1="${T}" y2="${H-B}" class="m"/><line x1="${L}" x2="${W-R}" y1="${Y(my)}" y2="${Y(my)}" class="m"/>
        <text x="${L+8}" y="${T+14}" class="q">publica pouco, engaja muito</text><text x="${W-R-8}" y="${T+14}" class="q" text-anchor="end">publica muito, engaja muito</text>
        <text x="${L+8}" y="${H-B-10}" class="q">publica pouco, engaja pouco</text><text x="${W-R-8}" y="${H-B-10}" class="q" text-anchor="end">publica muito, engaja pouco</text>
        ${pontos}
        <text x="${(L+W-R)/2}" y="${H-8}" text-anchor="middle" class="a">Posts por semana</text><text transform="translate(16 ${(T+H-B)/2}) rotate(-90)" text-anchor="middle" class="a">Taxa de engajamento</text></svg></div>`;
    };
    const comCres = comDados.filter(x => x.cres && x.cres.dias >= 7), maxDiasCres = Math.max(0, ...comDados.map(x => x.cres ? x.cres.dias : 0));
    const comViews = comDados.filter(x => x.views != null);
    const leituraC = [];
    if(cli && comDados.length > 1) leituraC.push(`<b>${esc(cli.nome)}</b> fica com <b>${pct(cli.share,0)}</b> de todo o engajamento do grupo, ${posShare===0 ? "a maior fatia" : `${posShare+1}º lugar entre ${comDados.length} perfis`}`);
    if(okC.length > 1 && posCli >= 0) leituraC.push(lider.cliente ? `e lidera em taxa de engajamento (${pct(lider.taxa,2)})` : `${leituraC.length ? "e está" : `<b>${esc(linhasC[0].nome)}</b> está`} em ${posCli+1}º em taxa de engajamento; quem lidera é <b>${esc(lider.nome)}</b> (${pct(lider.taxa,2)})`);
    concorrentes = `<div class="panel section"><h3>Comparação com concorrentes${so1?"":" · Instagram"}</h3>
      ${leituraC.length ? `<p class="an-leitura">${leituraC.join(" ")}.${bF ? ` Quem mais publica é <b>${esc(bF.nome)}</b>, com ${umaCasa(bF.porSemana)} posts por semana.` : ""}</p>` : ""}
      ${comDados.length > 1 ? `<div class="sl-barras-g">
        ${barras("Participação no engajamento", "Fatia de cada perfil na soma de curtidas, comentários e compartilhamentos do grupo no período.", porShare, x=>x.share||0, v=>pct(v,0))}
        ${barras("Taxa de engajamento", "Engajamento médio por publicação ÷ seguidores. Compara perfis de tamanhos diferentes.", [...comDados].filter(x=>x.taxa!=null).sort((a,b)=>b.taxa-a.taxa), x=>x.taxa||0, v=>pct(v,2))}
        ${comCres.length > 1 ? barras("Crescimento de seguidores", `Variação entre a primeira e a última coleta do período (${maxDiasCres} dias de coleta).`, [...comCres].sort((a,b)=>b.cres.pct-a.cres.pct), x=>x.cres.pct, (v,x)=>`${v>=0?"+":""}${pct(v,1)}<small> ${x.cres.ganho>=0?"+":"−"}${comp_(Math.abs(x.cres.ganho))}</small>`) : `<div class="sl-barras"><h4>Crescimento de seguidores</h4><p class="note">Aparece quando houver pelo menos 7 dias de coleta dos perfis no período. Hoje: ${maxDiasCres} ${maxDiasCres===1?"dia":"dias"}.</p></div>`}
        ${comViews.length ? barras("Visualizações por vídeo", "Média de visualizações dos vídeos e Reels do período. Entre parênteses, quantas vezes a base de seguidores.", [...comViews].sort((a,b)=>b.views-a.views), x=>x.views, (v,x)=>`${comp_(v)}<small> ${x.viewsRel!=null ? `(${x.viewsRel.toLocaleString("pt-BR",{maximumFractionDigits:2})}×)` : ""}</small>`) : `<div class="sl-barras"><h4>Visualizações por vídeo</h4><p class="note">Aparece depois da próxima coleta com o script atualizado (Configurar publisher › Social listening › Fonte dos dados).</p></div>`}
      </div>
      ${posicao(comDados.filter(x=>x.taxa!=null))}
      ${foraHtml(comDados)}
      ${bioHtml(linhasC.filter(x=>x.ok))}` : ""}
      <details class="sl-det"><summary>Ver todos os números</summary>
      <div class="tablebox"><table class="an-tab"><thead><tr><th>Perfil</th><th class="num">Seguidores</th><th class="num">Publicações no período</th><th class="num">Posts por semana</th><th class="num">Participação no engajamento</th><th class="num">Engajamento por post</th><th class="num">Taxa de engajamento</th><th>Formato mais usado</th><th>Publicação de maior engajamento</th></tr></thead><tbody>
      ${linhasC.map(x => !x.ok ? `<tr><td><a href="${esc(linkPerfil("instagram", x.nome))}" target="_blank" rel="noopener">${esc(x.nome)}</a></td><td colspan="8" class="note">Aguardando a primeira coleta (copie o script novo e rode coletarInstagram).</td></tr>` :
        `<tr${x.cliente?' class="sel"':""}><td><a href="${esc(linkPerfil("instagram", x.nome))}" target="_blank" rel="noopener">${esc(x.nome)}</a>${x.cliente?` <span class="chip accent sl-mini">cliente</span>`:""}</td><td class="num${hl(x,bS)}">${num(x.seg)}</td><td class="num">${num(x.n)}</td><td class="num${hl(x,bF)}">${umaCasa(x.porSemana)}</td><td class="num">${pct(x.share,0)}</td><td class="num${hl(x,bE)}">${num(x.engM)}</td><td class="num${hl(x,bT)}">${pct(x.taxa,2)}</td><td>${esc(x.fav)}</td>
        <td class="sl-leg">${x.melhor ? (x.melhor.link && /^https:\/\//.test(x.melhor.link) ? `<a href="${esc(x.melhor.link)}" target="_blank" rel="noopener">${esc(String(x.melhor.legenda||"(sem legenda)").slice(0,90))}</a>` : esc(String(x.melhor.legenda||"").slice(0,90))) + ` <span class="note">${num((+x.melhor.curt||0)+(+x.melhor.coment||0))}</span>` : "—"}</td></tr>`).join("")}
      </tbody></table></div><p class="note">Em destaque, o melhor em cada indicador.</p></details>
      <p class="note">Dados públicos dos perfis profissionais, no período escolhido.</p></div>`;
    conc.pontos = comDados.filter(x => x.taxa!=null);
    const cliC = linhasC.find(x => x.cliente && x.ok), rivais = linhasC.filter(x => !x.cliente && x.ok && x.n);
    if(cliC && cliC.n && rivais.length){
      // abas dentro do próprio quadro: Visão geral + uma aba por concorrente
      delete P.concAba;   // versões anteriores guardavam a aba; agora sempre abre na Visão geral
      const sel = rivais.find(r => r.nome === abaConc);
      const abas = `<div class="cc-abas" role="tablist" aria-label="Concorrentes"><button class="cc-aba" role="tab" data-slconc="geral" aria-selected="${!sel}">Visão geral</button>${rivais.map(r=>`<button class="cc-aba" role="tab" data-slconc="${esc(r.nome)}" aria-selected="${r===sel}">${esc(r.nome)}</button>`).join("")}</div>`;
      const i = concorrentes.indexOf("</h3>") + 5;
      concorrentes = sel ? `<div class="panel section cc"><h3>Comparação com concorrentes${so1?"":" · Instagram"}</h3>${abas}${detalheConcorrentes(cliC, sel, umaCasa)}</div>` : concorrentes.slice(0, i) + abas + concorrentes.slice(i);
    }
  }
  const ordens = {eng:["Engajamento", engPost], curt:["Curtidas", p=>p.curt], coment:["Comentários", p=>p.coment], taxa:["Taxa", taxaPost]};
  const ord = ordens[P.ordem] ? P.ordem : "eng";
  const piores = P.lado==="piores";
  const limiteNovo = D.dias[Math.max(0, j1-2)];   // posts dos últimos 2 dias ainda estão acumulando curtidas
  const baseLista = piores ? todosPosts.filter(p => p.dia < limiteNovo) : todosPosts;
  const top = [...baseLista].sort((a,b)=> piores ? ordens[ord][1](a)-ordens[ord][1](b) : ordens[ord][1](b)-ordens[ord][1](a)).slice(0, 10);
  const rotOrd = {eng:"interações", curt:"curtidas", coment:"comentários", taxa:"de taxa"};
  const mosaico = (p, i) => {
    const letra = esc(String(p.tipo||"").slice(0,1)), ok = p.thumb && /^(https:\/\/|data:image\/svg\+xml)/.test(p.thumb), lk = p.link && /^https:\/\//.test(p.link);
    const val = ord==="taxa" ? pct(taxaPost(p),2) : comp(ordens[ord][1](p));
    const corpo = `<span class="sl-mos-img"><span class="sl-mos-ph">${letra}</span>${ok ? `<img src="${esc(p.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}<span class="sl-mos-rank">${i+1}</span><span class="sl-mos-eng">${val} <small>${rotOrd[ord]}</small></span></span>
      <span class="sl-mos-cap"><b>${so1?"":`<i class="sl-dot" style="background:${REDES[p.rede].cor}"></i>`}${esc(p.tipo)}</b><span>${fmtDc(p.dia)} · ${DSEM_C[p.ds]}${p.hora!=null?` · ${p.hora}h`:""}</span></span>
      <span class="sl-mos-leg">${esc(String(p.legenda||"(sem legenda)").slice(0,90))}</span>`;
    return lk ? `<a class="sl-mos" href="${esc(p.link)}" target="_blank" rel="noopener" title="Abrir publicação">${corpo}</a>` : `<div class="sl-mos">${corpo}</div>`;
  };
  const tabTop = `<div class="panel section"><h3>${piores ? "Publicações com menos engajamento" : "Publicações com mais engajamento"}</h3>
    <div class="an-dsem" role="group" aria-label="Mostrar"><span class="an-rot">Mostrar</span><button class="btn sm" data-sllado="melhores" aria-pressed="${!piores}">Melhores</button><button class="btn sm" data-sllado="piores" aria-pressed="${piores}">Piores</button></div>
    ${piores ? `<p class="note">As 10 publicações com menor resultado no período, sem contar as dos últimos 2 dias, que ainda estão recebendo curtidas e comentários. Compare com as melhores para ver o que evitar: formato, horário, tema da legenda.</p>` : ""}
    <div class="an-dsem" role="group" aria-label="Ordenar por"><span class="an-rot">Ordenar</span>${Object.entries(ordens).map(([k,[t]])=>`<button class="btn sm" data-slordem="${k}" aria-pressed="${k===ord}">${t}</button>`).join("")}</div>
    <div class="sl-mosaico">${top.map((p,i)=>mosaico(p,i)).join("")}</div></div>`;

  /* hashtags */
  const tags = Object.keys(D.hashtags);
  if(P.tag && !tags.includes(P.tag)) P.tag = "";
  const tagSel = P.tag || tags[0];
  const somaJ = (arr, x0, x1) => arr.slice(x0, x1+1).reduce((s,v)=>s+(v||0),0);
  const tagsReais = tags.filter(t => D.hashtags[t].real);
  const linTags = tags.map(t => { const h = D.hashtags[t], vol = somaJ(h.vol, j0, j1), volA = a0>=0 ? somaJ(h.vol, a0, a1) : null, proprios = todosPosts.filter(p=>p.tags.includes(t));
    return {t, vol, var: volA ? vol/volA - 1 : null, eng: vol ? somaJ(h.eng.map((e,i)=>e*h.vol[i]), j0, j1)/vol : null, proprios: proprios.length, engProprio: proprios.length ? proprios.reduce((s,p)=>s+engPost(p),0)/proprios.length : null}; }).sort((a,b)=>b.vol-a.vol);
  const subindo = linTags.filter(x=>x.var!=null).sort((a,b)=>b.var-a.var)[0];
  const hashtags = !tags.length ? `<div class="panel section"><h3>Hashtags monitoradas</h3><p class="note">Nenhuma hashtag cadastrada. Cadastre em Configurar publisher › Hashtags monitoradas.</p></div>` : `<div class="panel section"><h3>Hashtags monitoradas ${tagsReais.length===tags.length ? `<span class="chip ok sl-mini">Instagram · dados reais</span>` : tagsReais.length ? `<span class="chip ok sl-mini">${tagsReais.length} com dados reais</span>` : `<span class="chip warn sl-mini">dados de exemplo</span>`}</h3>
    <p class="note">${tagsReais.length ? `Dados reais vêm da busca por hashtag do Instagram: "publicações" é a soma das publicações recentes encontradas a cada coleta diária (a Meta não informa o total de uso de uma hashtag), e a lista mostra as de maior engajamento. ${tagsReais.length<tags.length ? "As demais hashtags ainda estão com dados de exemplo." : ""}` : `Volume, engajamento e publicações de outros perfis com as hashtags ainda são simulados. Só a coluna "Posts do publisher com a hashtag" usa as publicações reais das redes já coletadas.`}</p>
    ${subindo ? `<p class="an-leitura">${subindo.var > 0 ? `<b>${esc(subindo.t)}</b> é a hashtag que mais cresce (${var_(subindo.var)} em publicações sobre o período anterior).` : `Nenhuma hashtag cresceu sobre o período anterior; a que menos caiu foi <b>${esc(subindo.t)}</b> (${var_(subindo.var)}).`} ${linTags[0] ? `<b>${esc(linTags[0].t)}</b> tem o maior volume: ${num(linTags[0].vol)} publicações no período.` : ""}</p>` : ""}
    <div class="tablebox"><table class="an-tab"><thead><tr><th>Hashtag</th><th class="num">Publicações no período</th><th class="num">vs período anterior</th><th class="num">Engajamento médio por post</th><th class="num">Posts do publisher com a hashtag</th><th class="num">Engajamento médio dos posts do publisher</th></tr></thead><tbody>
    ${linTags.map(x=>`<tr${x.t===tagSel?' class="sel"':""}><td><button class="linkbtn" data-sltag="${esc(x.t)}">${esc(x.t)}</button></td><td class="num">${num(x.vol)}</td><td class="num ${x.var>0.02?"pos":x.var<-0.02?"neg":""}">${var_(x.var)}</td><td class="num">${num(x.eng)}</td><td class="num">${num(x.proprios)}</td><td class="num">${num(x.engProprio)}</td></tr>`).join("")}
    </tbody></table></div>
    <h3 class="sl-sub">${esc(tagSel)}: publicações por dia</h3>
    <div class="an-chart"><canvas id="sl-ch-tag" aria-label="Publicações por dia com ${esc(tagSel)}"></canvas></div>
    <div class="tablebox"><table class="an-tab"><thead><tr><th>Publicações de maior alcance com ${esc(tagSel)}</th><th>Rede</th><th>Data</th><th class="num">Engajamento</th></tr></thead><tbody>
    ${D.hashtags[tagSel].top.map(p=>`<tr><td><b>${esc(p.perfil)}</b> <span class="sl-leg">${p.link && /^https:\/\//.test(p.link) ? `<a href="${esc(p.link)}" target="_blank" rel="noopener">${esc(p.legenda || "(sem legenda)")}</a>` : esc(p.legenda)}</span></td><td class="sl-rede"><i class="sl-dot" style="background:${REDES[p.rede].cor}"></i>${REDES[p.rede].nome}</td><td>${fmtD(p.dia)}</td><td class="num">${num(p.eng)}</td></tr>`).join("")}
    </tbody></table></div></div>`;

  /* nuvem de palavras: legendas das publicações de maior engajamento */
  const nTop = Math.min(30, Math.max(10, Math.round(todosPosts.length*0.2)));
  const melhores = [...todosPosts].sort((a,b)=>engPost(b)-engPost(a)).slice(0, nTop);
  const palavras = nuvem(melhores, 10);
  let nuvemHtml = "";
  if(palavras.length){
    const mx = palavras[0].n, mn = palavras[palavras.length-1].n;
    const tam = n => mx===mn ? 30 : Math.round(16 + (n-mn)/(mx-mn)*36);
    // maior no centro, as outras alternando dos lados
    const ordem = []; palavras.forEach((x,i) => i%2 ? ordem.push(x) : ordem.unshift(x));
    nuvemHtml = `<div class="panel section"><h3>O que as melhores legendas dizem</h3>
      <p class="note">As ${palavras.length} palavras que mais se repetem nas legendas das ${melhores.length} publicações de maior engajamento do período${P.rede!=="todas" ? " no " + REDES[P.rede].nome : ""}. O tamanho mostra em quantas dessas publicações a palavra aparece.</p>
      <div class="sl-nuvem" role="list">${ordem.map(x=>`<span role="listitem" class="sl-palavra" style="font-size:${tam(x.n)}px;opacity:${(0.55 + 0.45*(mx===mn?1:(x.n-mn)/(mx-mn))).toFixed(2)}" title="${esc(x.w)}: em ${x.n} de ${melhores.length} publicações">${esc(x.w)}</span>`).join("")}</div>
      <p class="sl-leg-nuvem">${palavras.map(x=>`<b>${esc(x.w)}</b> ${x.n}`).join(" · ")}</p></div>`;
  } else if(todosPosts.length) {
    nuvemHtml = `<div class="panel section"><h3>O que as melhores legendas dizem</h3><p class="note">Ainda não há palavras repetidas em pelo menos duas das melhores publicações do período.</p></div>`;
  }

  const resumo = [];
  if(tot.posts){
    const dPost = totAnt ? tot.posts - totAnt.posts : null;
    resumo.push(`O engajamento somou <b>${comp(tot.eng)} interações</b> em ${n} dias${totAnt && totAnt.eng ? `, <b class="${tot.eng>=totAnt.eng?"pos":"neg"}">${var_(tot.eng/totAnt.eng-1)}</b> sobre os ${n} dias anteriores` : ""}, com ${num(tot.posts)} publicaç${tot.posts>1?"ões":"ão"}${dPost ? ` (${dPost>0?"+":""}${num(dPost)} vs período anterior)` : ""}.`);
  } else resumo.push(`Nenhuma publicação nos últimos ${n} dias.`);
  if(fBest && taxaGeral) resumo.push(`<b>${esc(nomeF(fBest))}</b> é o formato que mais engaja (${var_(fBest.taxaM/taxaGeral-1)} sobre a média)${melhorH ? `, e o melhor momento para publicar é <b>${DSEM[melhorH.ds].toLowerCase()} ${MOMENTO[melhorH.fx]}</b>` : ""}.`);
  else if(melhorH) resumo.push(`O melhor momento para publicar é <b>${DSEM[melhorH.ds].toLowerCase()} ${MOMENTO[melhorH.fx]}</b> (${FAIXAS[melhorH.fx][1]}).`);
  if(conc && conc.cli && conc.n > 1) resumo.push(`Entre os ${conc.n} perfis comparados, <b>${esc(conc.cli.nome)}</b> fica com <b>${pct(conc.cli.share,0)}</b> do engajamento do grupo${conc.posCli>=0 && conc.okC.length>1 ? ` e é o ${conc.posCli+1}º em taxa de engajamento${conc.lider.cliente ? "" : ` (líder: <b>${esc(conc.lider.nome)}</b>)`}` : ""}.`);
  else if(tot.ganho!=null) resumo.push(`O perfil ${tot.ganho>=0?"ganhou":"perdeu"} <b>${num(Math.abs(tot.ganho))} seguidores</b> no período.`);
  const resumoHtml = `<div class="panel sl-resumo"><span class="sl-resumo-k">Resumo do período</span><ul>${resumo.map(t=>`<li>${t}</li>`).join("")}</ul></div>`;

  // seções: no menu lateral (visual 3) cada uma vira uma página; nos demais visuais aparecem todas, em sequência
  const sec = (k, html) => html ? `<div class="sl-sec" data-slsec="${k}">${html}</div>` : "";
  box.innerHTML = `<div class="an">${head}${aviso}${filtros}
    ${sec("overview", `${resumoHtml}${kpis}${porRede}${segHtml}
    <div class="panel section"><h3>Engajamento por dia</h3><div class="an-chart"><canvas id="sl-ch-eng" aria-label="Engajamento por dia"></canvas></div></div>
    ${formato}`)}
    ${sec("concorrentes", concorrentes || `<div class="panel empty">Nenhum concorrente cadastrado. Inclua até 5 perfis em Configurar publisher › Social listening.</div>`)}
    ${sec("performance", `${semana()}${nuvemHtml}`)}
    ${sec("publicacoes", tabTop)}</div>`;

  /* gráficos */
  const labels = D.dias.slice(j0, j1+1).map(fmtDc);
  if(false) grafico("sl-ch-seg", {type:"line", data:{labels, datasets: redesSel.map(rk => { const s = D.redes[rk].seg, b = s.slice(j0, j1+1).find(v=>v!=null); return {label:REDES[rk].nome, data:s.slice(j0, j1+1).map(v=>b ? v/b-1 : null), borderColor:REDES[rk].cor, backgroundColor:REDES[rk].cor, borderWidth:2, pointRadius:0, pointHoverRadius:4}; })},
    options:{plugins:{tooltip:{callbacks:{label: it => `${it.dataset.label}: ${var_(it.parsed.y)}`}}}, scales:{y:{ticks:{callback: v => (v*100).toLocaleString("pt-BR",{maximumFractionDigits:1})+"%"}}}}});
  grafico("sl-ch-eng", {type:"bar", data:{labels, datasets: redesSel.map(rk => ({label:REDES[rk].nome, data: D.dias.slice(j0, j1+1).map(dia => res[rk].posts.filter(p=>p.dia===dia).reduce((s,p)=>s+engPost(p),0)), backgroundColor:REDES[rk].cor, borderRadius:3, borderSkipped:"start"}))},
    options:{scales:{x:{stacked:true, grid:{display:false}}, y:{stacked:true, beginAtZero:true, grid:{color:cor("--line","#E1E9D5")}, ticks:{callback: v => Number(v).toLocaleString("pt-BR",{notation:"compact"})}}}, plugins:{legend:{display:!so1}, tooltip:{callbacks:{label: it => `${so1 ? "Engajamento" : it.dataset.label}: ${num(it.parsed.y)}`}}}}});
  const corCli = cor("--accent","#2E7D4F"), corOutro = cor("--muted","#8A9384"), corGrade = cor("--line","#E1E9D5");
  for(const h of comHist){ const pts = h.vals; grafico("sl-ch-seg-" + h.rk, {type:"line", data:{labels, datasets:[{label:"Seguidores", data:pts, borderColor:so1?corCli:REDES[h.rk].cor, backgroundColor:so1?corCli:REDES[h.rk].cor, borderWidth:2, pointRadius:0, pointHoverRadius:4, spanGaps:true, tension:0.2}]},
    options:{plugins:{legend:{display:false}, tooltip:{callbacks:{label: it => `Seguidores: ${num(it.parsed.y)}`}}}, scales:{y:{beginAtZero:false, grace:"5%", ticks:{callback: v => Number(v).toLocaleString("pt-BR",{notation:"compact", maximumFractionDigits:1})}}}}}); }
  if(false && tags.length){ const h = D.hashtags[tagSel]; grafico("sl-ch-tag", {type:"line", data:{labels, datasets:[{label:tagSel, data:h.vol.slice(j0, j1+1), borderColor:cor("--accent-strong","#1F6B45"), backgroundColor:cor("--accent-strong","#1F6B45"), borderWidth:2, pointRadius:0, pointHoverRadius:4}]}, options:{plugins:{legend:{display:false}}, scales:{y:{beginAtZero:true}}}}); }

  box.querySelectorAll("[data-slp]").forEach(el => el.onchange = () => { P[el.dataset.slp] = el.value; salvar(); });
  box.querySelectorAll("[data-slrede]").forEach(el => el.onclick = () => { P.rede = el.dataset.slrede; salvar(); });
  box.querySelectorAll("[data-sllado]").forEach(el => el.onclick = () => { P.lado = el.dataset.sllado; salvar(); });
  box.querySelectorAll("[data-slordem]").forEach(el => el.onclick = () => { P.ordem = el.dataset.slordem; salvar(); });
  box.querySelectorAll("[data-slconc]").forEach(el => el.onclick = () => { abaConc = el.dataset.slconc; const y = window.scrollY; salvar(); window.scrollTo(0, y); });
  box.querySelectorAll("[data-sltag]").forEach(el => el.onclick = () => { P.tag = el.dataset.sltag; salvar(); });
}

return {render, renderConfig, limpar: () => { limparGraficos(); st.novaTag = ""; }};
};
