/* SmarTree · Análise de receita por bloco de anúncio
   Lê a base diária (dia × bloco) exportada do GAM pela planilha, guarda no Supabase (tabela analise_bases)
   e mostra: indicadores, linha do tempo, comparação por dia da semana, desempenho dos blocos e
   sugestão de piso (regra de preço) por bloco. Usado por js/app.js quando o publisher tem o módulo "analise". */
window.SmarTreeAnalise = function(ctx){
"use strict";
const {esc, BRL, NUM, norm} = ctx;
const $ = s => document.querySelector(s);
const pct = (v, d=1) => v==null || !isFinite(v) ? "—" : (v*100).toLocaleString("pt-BR",{minimumFractionDigits:d, maximumFractionDigits:d}) + "%";
const var_ = v => v==null || !isFinite(v) ? "—" : Math.abs(v) < 0.0005 ? "0%" : (v>0?"+":"") + (v*100).toLocaleString("pt-BR",{maximumFractionDigits:1}) + "%";
const brl = v => v==null || !isFinite(v) ? "—" : BRL.format(v);
const num = v => v==null || !isFinite(v) ? "—" : NUM.format(v);
const lsGet = k => { try { return localStorage.getItem(k); } catch(e){ return null; } };
const lsSet = (k,v) => { try { localStorage.setItem(k,v); } catch(e){} };
const DSEM = ["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"];
const DSEM_C = ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
const ORDEM_SEM = [1,2,3,4,5,6,0];
const dataDe = iso => new Date(iso + "T12:00:00Z");
const isoDe = d => d.toISOString().slice(0,10);
const somaDias = (iso, n) => { const d = dataDe(iso); d.setUTCDate(d.getUTCDate()+n); return isoDe(d); };
const fmtD = iso => { const [y,m,d] = iso.split("-"); return `${d}/${m}/${y}`; };
const fmtDc = iso => { const [,m,d] = iso.split("-"); return `${d}/${m}`; };

/* critérios de desempenho dos blocos (exibidos na tela) */
const CRIT = {vaBaixa:0.50, vaAtencao:0.60, fillBaixo:0.50, impsRel:0.25, ecpmRel:0.50, quedaRec:-0.15, receitaPequena:0.02};
const ESTRAT = {
  conservadora:{nome:"Conservadora", q:0.15, rec:80, elev:3, txt:"protege o preenchimento; ganho menor e mais seguro"},
  equilibrada:{nome:"Equilibrada", q:0.30, rec:70, elev:5, txt:"ponto de partida recomendado para o primeiro teste"},
  agressiva:{nome:"Agressiva", q:0.45, rec:60, elev:8, txt:"busca mais receita por impressão; risco maior de perder preenchimento"}
};
const METRICAS = {
  receita:{nome:"Receita", fmt:brl, de:a=>a.r},
  imps:{nome:"Impressões", fmt:num, de:a=>a.i},
  ecpm:{nome:"eCPM", fmt:brl, de:a=>a.i ? a.r/a.i*1000 : null},
  va:{nome:"Viewability", fmt:v=>pct(v), de:a=>a.m ? a.v/a.m : null},
  fill:{nome:"Preenchimento", fmt:v=>pct(v), de:a=>a.q ? Math.min(1, a.i/a.q) : null}
};

/* ---------- estado ---------- */
const cache = {};           // pubId → {status, base, idx, erro}
const st = {imp:null, msg:"", confirmaApagar:false, charts:[]};
const prefs = pid => { try{ return {periodo:"90", blocos:[], metrica:"receita", dsem:1, estrat:"equilibrada", ...JSON.parse(lsGet("an:"+pid)||"{}")}; }catch(e){ return {periodo:"90", blocos:[], metrica:"receita", dsem:1, estrat:"equilibrada"}; } };
const salvarPrefs = (pid, p) => lsSet("an:"+pid, JSON.stringify(p));

/* ---------- leitura da planilha ---------- */
const PADROES = {
  data:[/^data$/, /^date$/, /^dia$/, /^data do relatorio$/],
  bloco:[/unidade de anuncio(?!.*\bid\b)/, /^ad unit(?!.*\bid\b)/, /ad unit(?!.*\bid\b)/, /^bloco/],
  imps:[/^total de impressoes$/, /^total impressions$/, /^impressoes totais$/, /^impressoes$/, /^impressions$/, /total de impressoes/, /total impressions/],
  receita:[/receita total de cpm/, /total cpm and cpc revenue/, /^receita total/, /^total revenue/, /^receita$/, /^revenue$/, /receita(?!.*(ecpm|media|medio|por mil))/, /revenue(?!.*(ecpm|average|per))/],
  req:[/total de solicitacoes de anuncio/, /^total ad requests$/, /solicitacoes de anuncio/, /ad requests/, /^solicitacoes$/, /^requests$/],
  unf:[/nao preenchid/, /unfilled/],
  fill:[/taxa de preenchimento/, /fill rate/, /preenchimento/],
  vapct:[/%.*visive/, /% viewable/, /taxa de visib/, /viewable impressions rate/, /viewability/, /visibilidade/],
  vis:[/impressoes visiveis/, /viewable impressions/],
  mens:[/impressoes mensuraveis/, /measurable impressions/],
  device:[/categoria d[eo] dispositivo/, /device category/, /^dispositivos?$/, /^devices?$/, /tipo de dispositivo/, /device type/, /dispositivo(?!.*\bid\b)/, /device(?!.*\bid\b)/],
  clk:[/^total de cliques$/, /^total clicks$/, /^cliques$/, /^clicks$/, /cliques(?!.*(taxa|ctr))/, /clicks(?!.*(rate|ctr))/]
};
const CAMPOS = [["data","Data"],["bloco","Bloco (unidade de anúncio)"],["imps","Impressões"],["receita","Receita"],["req","Solicitações de anúncio"],["unf","Impressões não preenchidas"],["fill","Taxa de preenchimento"],["vis","Impressões visíveis (Active View)"],["mens","Impressões mensuráveis (Active View)"],["vapct","% visíveis (Active View)"],["clk","Cliques"],["device","Categoria do dispositivo"]];
function detectar(h){
  const n = h.map(norm), usados = new Set(), cols = {};
  const pctLike = x => /%|taxa|rate|porcent|percent/.test(x);
  const ok = (k, x) => {
    if(k==="imps") return !/visive|mensur|nao preench|unfilled|viewable|measurable|elegive|eligible|%|taxa|rate/.test(x);
    if(k==="vis" || k==="mens") return !pctLike(x) && !/distrib|tempo|time/.test(x);
    if(k==="vapct") return pctLike(x) || /viewability|visibilidade/.test(x);
    if(k==="req") return !pctLike(x);
    if(k==="unf") return !pctLike(x);
    return true;
  };
  for(const k of ["data","bloco","device","vapct","vis","mens","imps","receita","fill","unf","req","clk"]){
    cols[k] = -1;
    for(const p of PADROES[k]){ const i = n.findIndex((x,j) => !usados.has(j) && p.test(x) && ok(k,x)); if(i>=0){ cols[k] = i; usados.add(i); break; } }
  }
  return cols;
}
const inteiro = s => { let t = String(s??"").trim(); if(!t || t==="-") return null; t = t.replace(/[.,]\d{1,2}$/,""); const d = t.replace(/[^\d]/g,""); return d ? parseInt(d,10) : null; };
function decimal(s){
  let t = String(s??"").replace(/[^\d,.\-]/g,""); if(!t || t==="-") return null;
  const c = (t.match(/,/g)||[]).length, p = (t.match(/\./g)||[]).length;
  if(c && p){ if(t.lastIndexOf(",") > t.lastIndexOf(".")) t = t.replace(/\./g,"").replace(",","."); else t = t.replace(/,/g,""); }
  else if(c){ t = c===1 ? t.replace(",",".") : t.replace(/,/g,""); }
  else if(p>1){ t = t.replace(/\./g,""); }
  const v = parseFloat(t); return isFinite(v) ? v : null;
}
const porcent = s => { const v = decimal(s); if(v==null) return null; return (/%/.test(String(s)) || v > 1.0001) ? v/100 : v; };
const MESES = {jan:1,fev:2,feb:2,mar:3,abr:4,apr:4,mai:5,may:5,jun:6,jul:7,ago:8,aug:8,set:9,sep:9,out:10,oct:10,nov:11,dez:12,dec:12};
function preparaDatas(vals){
  let dmy = 0, mdy = 0;
  for(const v of vals){ const m = String(v).trim().match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/); if(m){ if(+m[1]>12) dmy++; if(+m[2]>12) mdy++; } }
  const usaMdy = mdy > dmy;
  return v => {
    const s = String(v??"").trim(); if(!s) return null;
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); let y, mo, d;
    if(m){ y=+m[1]; mo=+m[2]; d=+m[3]; }
    else if((m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/))){ [d, mo] = usaMdy ? [+m[2], +m[1]] : [+m[1], +m[2]]; y = +m[3]; if(y<100) y += 2000; }
    else if((m = norm(s).match(/(\d{1,2})\s*(?:de\s+)?([a-z]{3})[a-z]*\.?\s*(?:de\s+)?(\d{4})/)) && MESES[m[2]]){ d=+m[1]; mo=MESES[m[2]]; y=+m[3]; }
    else if((m = norm(s).match(/([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/)) && MESES[m[1]]){ mo=MESES[m[1]]; d=+m[2]; y=+m[3]; }
    else if(/^\d{5}$/.test(s)){ const dt = new Date(Date.UTC(1899,11,30) + (+s)*86400000); return isoDe(dt); }
    else return null;
    if(!(y>2000 && mo>=1 && mo<=12 && d>=1 && d<=31)) return null;
    return `${y}-${String(mo).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
  };
}
async function lerPlanilha(file){
  const rows = await ctx.lerArquivo(file);
  for(let i=0;i<Math.min(rows.length,40);i++){
    const c = detectar(rows[i]);
    if(c.data>=0 && c.bloco>=0 && (c.imps>=0 || c.receita>=0)) return {arquivo:file.name, header:rows[i], rows:rows.slice(i+1), cols:c, modo:"somar"};
  }
  return {arquivo:file.name, erro:"Não encontrei as colunas de Data, Unidade de anúncio e Impressões ou Receita. Confira o relatório (veja \"Como gerar o relatório no GAM\")."};
}
/* converte as linhas da planilha em registros dia × bloco */
/* categoria do dispositivo do GAM → desktop, mobile, tablet, ctv ou outro */
function normDisp(v){
  const t = norm(v); if(!t || /^\(?(not set|nao definido|desconhecid|unknown|-)/.test(t)) return null;
  if(/desktop|computador|pc\b/.test(t)) return "desktop";
  if(/tablet/.test(t)) return "tablet";
  if(/smart ?phone|celular|mobile|telefone|movel|feature phone/.test(t)) return "mobile";
  if(/tv|connected|conectad/.test(t)) return "ctv";
  return "outro";
}
function converter(I){
  const c = I.cols, pd = preparaDatas(I.rows.slice(0,400).map(r=>r[c.data]));
  const acc = new Map(); let ign = 0;
  for(const r of I.rows){
    const dia = pd(r[c.data]), bloco = String(r[c.bloco]??"").trim();
    if(!dia || !bloco || /^(total|totais|totals?)$/i.test(norm(bloco))){ ign++; continue; }
    const dv = c.device>=0 ? normDisp(r[c.device]) : null;
    const k = dia + "\u0001" + bloco + "\u0001" + (dv||"");
    const o = acc.get(k) || {d:dia, b:bloco, dv, i:0, r:0, q:null, v:null, m:null, c:null};
    const imps = c.imps>=0 ? (inteiro(r[c.imps])||0) : 0; o.i += imps;
    if(c.receita>=0) o.r += decimal(r[c.receita])||0;
    const add = (f, v) => { if(v!=null) o[f] = (o[f]||0) + v; };
    if(c.req>=0) add("q", inteiro(r[c.req]));
    else if(c.unf>=0){ const u = inteiro(r[c.unf]); if(u!=null) add("q", u + imps); }
    else if(c.fill>=0){ const f = porcent(r[c.fill]); if(f) add("q", imps/f); }
    if(c.vis>=0 && c.mens>=0){ add("v", inteiro(r[c.vis])); add("m", inteiro(r[c.mens])); }
    else if(c.vapct>=0){ const p = porcent(r[c.vapct]); if(p!=null){ add("v", p*imps); add("m", imps); } }
    else if(c.vis>=0){ add("v", inteiro(r[c.vis])); add("m", imps); }
    if(c.clk>=0) add("c", inteiro(r[c.clk]));
    acc.set(k, o);
  }
  return {regs:[...acc.values()], ignoradas:ign};
}
/* base guardada (v2): {v:2, linhas:[[dia, bloco, imps, receita, solicitações, visíveis, mensuráveis, cliques, dispositivo?]], arquivos:[...]}
   a v1 guardava o índice do bloco em vez do nome, com a lista em "blocos" */
const linhasComNome = base => !base || !base.linhas ? [] : base.v===2 ? base.linhas : base.linhas.map(l => [l[0], typeof l[1]==="number" ? base.blocos[l[1]] : l[1], ...l.slice(2)]);
function mesclar(base, regs, substituir, arquivo){
  const mapa = new Map();
  // um dia de um bloco vindo na importação substitui por completo o que havia dele (com ou sem dispositivo)
  const novos = new Set(regs.map(o => o.d+"\u0001"+o.b));
  if(base && !substituir) for(const l of linhasComNome(base)){ if(novos.has(l[0]+"\u0001"+l[1])) continue; mapa.set(l[0]+"\u0001"+l[1]+"\u0001"+(l[8]||""), {d:l[0], b:l[1], i:l[2], r:l[3], q:l[4], v:l[5], m:l[6], c:l[7], dv:l[8]||null}); }
  for(const o of regs) mapa.set(o.d+"\u0001"+o.b+"\u0001"+(o.dv||""), o);
  const r2 = v => v==null ? null : Math.round(v*100)/100, rd = v => v==null ? null : Math.round(v);
  const linhas = [...mapa.values()].sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:a.b<b.b?-1:a.b>b.b?1:0).map(o => { const l = [o.d, o.b, Math.round(o.i||0), r2(o.r||0), rd(o.q), rd(o.v), rd(o.m), rd(o.c)]; if(o.dv) l.push(o.dv); return l; });
  const arquivos = [...((base && !substituir && base.arquivos) || []), {nome:arquivo, em:new Date().toISOString(), registros:regs.length}].slice(-20);
  return {v:2, linhas, arquivos};
}

/* ---------- índice para cálculo ---------- */
const DISP = {desktop:"Desktop", mobile:"Mobile", tablet:"Tablet", ctv:"TV conectada", outro:"Outros"};
function indexar(base, disp){
  const LT = linhasComNome(base); if(!LT.length) return null;
  let ini = LT[0][0], fim = ini; for(const l of LT){ if(l[0]<ini) ini = l[0]; if(l[0]>fim) fim = l[0]; }
  const L = disp && disp!=="todos" ? LT.filter(l => l[8]===disp) : LT; if(!L.length) return null;
  const disps = [...new Set(LT.map(l=>l[8]).filter(Boolean))].sort((a,b)=>Object.keys(DISP).indexOf(a)-Object.keys(DISP).indexOf(b));
  const blocos = [...new Set(L.map(l=>l[1]))].sort((a,b)=>a.localeCompare(b,"pt-BR")), bi = Object.fromEntries(blocos.map((b,i)=>[b,i]));
  const dias = []; for(let d = ini; d <= fim; d = somaDias(d,1)) dias.push(d);
  const pos = Object.fromEntries(dias.map((d,i)=>[d,i]));
  const B = blocos.length, M = blocos.map(() => new Array(dias.length).fill(null));
  const soma = (x, k, v) => { if(v!=null) x[k] = (x[k]||0) + v; };
  for(const l of L){ const i = pos[l[0]]; if(i==null) continue; const row = M[bi[l[1]]];
    const o = row[i] || (row[i] = {i:0, r:0, q:null, v:null, m:null, c:null}); o.i += l[2]||0; o.r += l[3]||0; soma(o,"q",l[4]); soma(o,"v",l[5]); soma(o,"m",l[6]); soma(o,"c",l[7]); }
  const temDia = dias.map((_,j) => M.some(b => b[j]));
  const raiz = comumInicio(blocos);
  const nomes = blocos.map(b => nomeCurto(b, raiz));
  return {dias, pos, M, B, temDia, nomes, blocos, disps, L:LT, temQ:L.some(l=>l[4]!=null), temV:L.some(l=>l[6]!=null), dsem:dias.map(d=>dataDe(d).getUTCDay())};
}
const partes = b => String(b).split(/\s*(?:»|>|\/|\|)\s*/).filter(Boolean);
function comumInicio(bl){ if(bl.length<2) return 0; const ps = bl.map(partes); let k = 0; while(ps.every(p => p.length > k+1 && norm(p[k])===norm(ps[0][k]))) k++; return k; }
const nomeCurto = (b, k) => partes(b).slice(k).join(" › ") || b;
function agg(X, blocos, j0, j1){
  const a = {i:0, r:0, q:0, v:0, m:0, c:0, dias:0, qok:false, vok:false};
  for(let j=j0;j<=j1;j++){ let tem = false;
    for(const b of blocos){ const o = X.M[b][j]; if(!o) continue; tem = true; a.i += o.i; a.r += o.r; if(o.q!=null){ a.q += o.q; a.qok = true; } if(o.m!=null){ a.v += o.v||0; a.m += o.m; a.vok = true; } if(o.c!=null) a.c += o.c; }
    if(tem) a.dias++; }
  if(!a.qok) a.q = 0; if(!a.vok){ a.v = 0; a.m = 0; }
  return a;
}
const somaAgg = (x, y) => ({i:x.i+y.i, r:x.r+y.r, q:x.q+y.q, v:x.v+y.v, m:x.m+y.m, c:x.c+y.c, dias:x.dias+y.dias, qok:x.qok||y.qok, vok:x.vok||y.vok});
const serieDia = (X, blocos, j0, j1, met) => { const out = []; for(let j=j0;j<=j1;j++){ const a = agg(X, blocos, j, j); out.push(a.dias ? METRICAS[met].de(a) : null); } return out; };
function regressao(ys){ const p = ys.map((y,x)=>[x,y]).filter(([,y])=>y!=null && isFinite(y)); const n = p.length; if(n<3) return null;
  const mx = p.reduce((s,[x])=>s+x,0)/n, my = p.reduce((s,[,y])=>s+y,0)/n; let sxy=0, sxx=0; for(const [x,y] of p){ sxy += (x-mx)*(y-my); sxx += (x-mx)**2; }
  return sxx ? {slope:sxy/sxx, media:my} : null; }
const quantil = (arr, q) => { const a = arr.filter(v=>v!=null && isFinite(v)).sort((x,y)=>x-y); if(!a.length) return null; const p = (a.length-1)*Math.max(0,Math.min(1,q)), lo = Math.floor(p), hi = Math.ceil(p); return a[lo] + (a[hi]-a[lo])*(p-lo); };
const mediana = arr => quantil(arr, 0.5);

/* janela do período escolhido */
const MAX_PERS = 365;   // período personalizado: no máximo 365 dias (12 meses)
function janela(X, P){
  const ult = X.dias.length-1;
  if(P.periodo==="pers"){
    const idx = iso => iso < X.dias[0] ? 0 : iso > X.dias[ult] ? ult : X.pos[iso];
    let j1 = idx(P.fim || X.dias[ult]), j0 = idx(P.ini || X.dias[Math.max(0, ult-29)]), ajuste = "";
    if(j0 > j1) [j0, j1] = [j1, j0];
    if(j1 - j0 + 1 > MAX_PERS){ j0 = j1 - MAX_PERS + 1; ajuste = `O período personalizado vai até ${MAX_PERS} dias: considerado de ${fmtD(X.dias[j0])} a ${fmtD(X.dias[j1])}.`; }
    const n = j1 - j0 + 1, p1 = j0 - 1, p0 = p1 - n + 1;
    return {j0, j1, n, ant: p0 >= 0 ? {j0:p0, j1:p1} : null, ajuste};
  }
  const j1 = ult, n = P.periodo==="tudo" ? X.dias.length : Math.min(X.dias.length, +P.periodo||90);
  const j0 = j1 - n + 1, p1 = j0 - 1, p0 = p1 - n + 1;
  return {j0, j1, n, ant: p0 >= 0 ? {j0:p0, j1:p1} : null};
}

/* ---------- desempenho dos blocos ---------- */
function desempenho(X, w){
  const tot = agg(X, [...Array(X.B).keys()], w.j0, w.j1);
  const linhas = [];
  for(let b=0;b<X.B;b++){
    const a = agg(X, [b], w.j0, w.j1); if(!a.dias) continue;
    const ecpm = a.i ? a.r/a.i*1000 : null, va = a.m ? a.v/a.m : null, fill = a.q ? Math.min(1,a.i/a.q) : null;
    const u4 = agg(X, [b], Math.max(w.j0, w.j1-27), w.j1), p4 = w.j1-55 >= 0 ? agg(X, [b], Math.max(0,w.j1-55), w.j1-28) : null;
    const tend = p4 && p4.dias >= 14 && p4.r > 0 && u4.dias >= 14 ? (u4.r/u4.dias)/(p4.r/p4.dias) - 1 : null;
    linhas.push({b, nome:X.nomes[b], a, ecpm, va, fill, tend, shareR: tot.r ? a.r/tot.r : 0, shareI: tot.i ? a.i/tot.i : 0});
  }
  const n = linhas.length || 1, medEcpm = mediana(linhas.map(l=>l.ecpm));
  for(const l of linhas){
    const m = [];
    if(l.va!=null && l.va < CRIT.vaBaixa) m.push({t:`Viewability baixa (${pct(l.va,0)})`, g:2});
    else if(l.va!=null && l.va < CRIT.vaAtencao) m.push({t:`Viewability abaixo de ${pct(CRIT.vaAtencao,0)}`, g:1});
    if(l.fill!=null && l.fill < CRIT.fillBaixo) m.push({t:`Preenchimento baixo (${pct(l.fill,0)})`, g:2});
    if(l.shareI < CRIT.impsRel/n) m.push({t:"Poucas impressões", g:1});
    if(medEcpm && l.ecpm!=null && l.ecpm < CRIT.ecpmRel*medEcpm) m.push({t:`eCPM baixo (${brl(l.ecpm)})`, g:1});
    if(l.tend!=null && l.tend < CRIT.quedaRec) m.push({t:`Receita em queda (${var_(l.tend)})`, g:1});
    const peso = m.reduce((s,x)=>s+x.g,0);
    l.motivos = m;
    l.status = peso >= 3 && l.shareR < CRIT.receitaPequena ? "descarte" : peso >= 2 ? "otimizar" : peso >= 1 ? "atencao" : "manter";
  }
  const ordem = {manter:0, atencao:1, otimizar:2, descarte:3};
  linhas.sort((x,y)=>ordem[x.status]-ordem[y.status] || y.a.r-x.a.r);
  return {linhas, tot, medEcpm};
}
const STATUS = {manter:["ok","Manter"], atencao:["","Acompanhar"], otimizar:["warn","Otimizar"], descarte:["bad","Avaliar descarte"]};

/* ---------- previsão e piso sugerido ---------- */
function previsao(X, b){
  // próximos 7 dias: média ponderada dos últimos 6 dias iguais da semana (mais peso para os recentes) × tendência das últimas 8 semanas
  const j1 = X.dias.length-1, out = [];
  const semanal = []; for(let k=7;k>=0;k--){ const e = j1-k*7, s = e-6; if(s<0) continue; semanal.push(agg(X,[b],s,e).r); }
  const rg = regressao(semanal); let fator = rg && rg.media ? 1 + rg.slope/rg.media : 1; fator = Math.max(0.85, Math.min(1.15, fator));
  for(let h=1;h<=7;h++){
    const dia = somaDias(X.dias[j1], h), ds = dataDe(dia).getUTCDay();
    let si=0, sr=0, sp=0, n=0;
    for(let j=j1, k=0; j>=0 && k<6; j--){ if(X.dsem[j]!==ds) continue; const o = X.M[b][j]; k++; if(!o) continue; const p = 6-n; si += o.i*p; sr += o.r*p; sp += p; n++; }
    out.push({dia, ds, i: sp ? si/sp*fator : 0, r: sp ? sr/sp*fator : 0});
  }
  return {dias:out, i:out.reduce((s,x)=>s+x.i,0), r:out.reduce((s,x)=>s+x.r,0), fator};
}
function piso(X, b, estrat, va){
  const j1 = X.dias.length-1, j0 = Math.max(0, j1-55), ecpms = [];
  for(let j=j0;j<=j1;j++){ const o = X.M[b][j]; if(o && o.i >= 100 && o.r > 0) ecpms.push(o.r/o.i*1000); }
  if(ecpms.length < 14) return {insuf:true, n:ecpms.length};
  const q = ESTRAT[estrat].q, pv = previsao(X, b), ecpmPrev = pv.i ? pv.r/pv.i*1000 : mediana(ecpms);
  let p = quantil(ecpms, q); const ajusteVA = va!=null && va < CRIT.vaBaixa;
  if(ajusteVA) p *= 0.9;
  p = Math.min(p, 0.85*ecpmPrev);
  const arred = v => Math.max(0.05, Math.round(v*20)/20);
  return {piso:arred(p), min:arred(Math.min(p, quantil(ecpms, Math.max(0,q-0.1)))), max:arred(Math.min(0.9*ecpmPrev, quantil(ecpms, q+0.1))), ecpm4:mediana(ecpms.slice(-28)), ecpmPrev, abaixo:ecpms.filter(v=>v<p).length/ecpms.length, prev:pv, ajusteVA, n:ecpms.length};
}

/* impacto estimado do piso, refazendo as últimas 8 semanas dia a dia com duas premissas:
   rec: % das impressões de um dia com eCPM abaixo do piso que passam a ser compradas pelo valor do piso (o resto deixa de ser vendido);
   elev: aumento do eCPM nos dias em que o preço já fica acima do piso (compradores reduzem menos o lance quando há piso). */
function impacto(X, b, F, rec, elev){
  const j1 = X.dias.length-1, j0 = Math.max(0, j1-55); let base = 0, novo = 0, imps = 0, perdidas = 0;
  for(let j=j0;j<=j1;j++){ const o = X.M[b][j]; if(!o || !o.i) continue; const e = o.r/o.i*1000; base += o.r; imps += o.i;
    if(e >= F) novo += o.r*(1+elev/100); else { novo += o.i*(rec/100)*F/1000; perdidas += o.i*(1-rec/100); } }
  return base ? {g: novo/base - 1, perdas: imps ? perdidas/imps : 0} : {g:0, perdas:0};
}
const premissas = (P, e) => ({rec: +((P.prem||{})[e]||{}).rec || ESTRAT[e].rec, elev: ((P.prem||{})[e]||{}).elev!=null ? +P.prem[e].elev : ESTRAT[e].elev});
function cenario(X, linhas, e, P){
  const pr = premissas(P, e); let sem = 0, com = 0, imps = 0, perdidas = 0;
  const itens = linhas.map(l => { const p = piso(X, l.b, e, l.va); if(p.insuf) return {l, p};
    const im = impacto(X, l.b, p.piso, pr.rec, pr.elev), com7 = p.prev.r*(1+im.g);
    sem += p.prev.r; com += com7; imps += p.prev.i; perdidas += p.prev.i*im.perdas;
    return {l, p, im, com7}; });
  return {itens, sem, com, g: sem ? com/sem - 1 : 0, perdas: imps ? perdidas/imps : 0, pr};
}

/* ---------- dados no Supabase ---------- */
async function carregar(pid, forcar){
  if(!pid) return null;
  if(cache[pid] && !forcar && cache[pid].status!=="erro") return cache[pid];
  cache[pid] = {status:"carregando"};
  if(!ctx.sb){ cache[pid] = {status:"vazio"}; return cache[pid]; }
  const r = await ctx.sb.from("analise_bases").select("dados,atualizado_em").eq("publisher_id", pid).maybeSingle();
  if(r.error){ cache[pid] = {status:"erro", erro: /analise_bases/.test(r.error.message||"") ? "A tabela da análise ainda não existe no banco. Rode a migração supabase/migracoes/004_analise.sql no Supabase." : "Não foi possível carregar a base agora."}; return cache[pid]; }
  const base = r.data && r.data.dados;
  cache[pid] = base && base.linhas && base.linhas.length ? {status:"ok", base, em:r.data.atualizado_em, X:indexar(base)} : {status:"vazio"};
  return cache[pid];
}
async function gravar(pid, base){
  const r = await ctx.sb.from("analise_bases").upsert({publisher_id:pid, dados:base, atualizado_em:new Date().toISOString()});
  if(r.error) throw r.error;
  cache[pid] = {status:"ok", base, em:new Date().toISOString(), X:indexar(base)};
}
async function apagar(pid){ const r = await ctx.sb.from("analise_bases").delete().eq("publisher_id", pid); if(r.error) throw r.error; cache[pid] = {status:"vazio"}; }

/* ---------- gráficos ---------- */
function cor(nome, alt){ const v = getComputedStyle(document.documentElement).getPropertyValue(nome).trim(); return v || alt; }
function limparGraficos(){ for(const c of st.charts) try{ c.destroy(); }catch(e){} st.charts = []; }
function grafico(id, cfg){
  const el = document.getElementById(id); if(!el || !window.Chart) return;
  const ink = cor("--muted","#5E6857"), grid = cor("--line","#E1E9D5");
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily; Chart.defaults.color = ink;
  cfg.options = Object.assign({responsive:true, maintainAspectRatio:false, animation:false, interaction:{mode:"index", intersect:false},
    plugins:{legend:{position:"top", align:"start", labels:{boxWidth:12, boxHeight:12, usePointStyle:true}}, tooltip:{padding:10}},
    scales:{x:{grid:{display:false}, ticks:{maxRotation:0, autoSkip:true, autoSkipPadding:16}}, y:{grid:{color:grid}, border:{display:false}, beginAtZero:true}}}, cfg.options||{});
  st.charts.push(new Chart(el, cfg));
}
const fmtEixo = met => v => met==="receita"||met==="ecpm" ? "R$ " + Number(v).toLocaleString("pt-BR",{maximumFractionDigits: met==="ecpm"?2:0}) : met==="imps" ? Number(v).toLocaleString("pt-BR",{notation:"compact"}) : (v*100).toFixed(0)+"%";


/* ---------- atualização automática: e-mail do GAM → planilha Google → base ---------- */
const AUTO_PAD = {relatorio:"", frequencia:"diaria", hora:7, planilhaUrl:"", aba:"base_analise"};
const integ = {};   // pubId → {status, row, msg, novoToken}
async function carregarInteg(pid){
  integ[pid] = {status:"carregando"};
  const r = await ctx.sb.from("integracoes").select("publisher_id,token,config,atualizado_em").eq("publisher_id", pid).maybeSingle();
  integ[pid] = r.error ? {status:"erro", msg: /integracoes/.test(r.error.message||"") ? "Rode a migração supabase/migracoes/005_analise_automatica.sql no Supabase para ligar a atualização automática." : "Não foi possível carregar a integração agora."}
    : {status:"ok", row: r.data || null, cfg: {...AUTO_PAD, ...((r.data && r.data.config) || {})}};
  return integ[pid];
}
const novoToken = () => { const a = new Uint8Array(24); crypto.getRandomValues(a); return [...a].map(x=>x.toString(16).padStart(2,"0")).join(""); };
async function salvarInteg(pid, token, cfg){
  const r = await ctx.sb.from("integracoes").upsert({publisher_id:pid, token, config:cfg, atualizado_em:new Date().toISOString()});
  if(r.error) throw r.error;
  await carregarInteg(pid);
}
function scriptGAS(pub, pid, token, cfg){
  const h = Math.min(23, Math.max(0, parseInt(cfg.hora,10)||7));
  const gat = cfg.frequencia==="semanal" ? `ScriptApp.newTrigger('atualizarBase').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(${h}).create();`
    : `ScriptApp.newTrigger('atualizarBase').timeBased().everyDays(1).atHour(${h}).create();`;
  const freq = cfg.frequencia==="semanal" ? "toda segunda-feira" : "todo dia";
  const lit = v => JSON.stringify(String(v ?? ""));
  const padroes = "{" + Object.entries(PADROES).map(([k, rs]) => `${k}:[${rs.map(r=>r.toString()).join(", ")}]`).join(",\n  ") + "}";
  return `/**
 * SmarTree · Análise de receita · atualização automática da base (via e-mail do GAM)
 * Publisher: ${pub.nome}
 *
 * O Google Ad Manager envia por e-mail o relatório agendado "${cfg.relatorio || "NOME DO RELATÓRIO"}" (CSV).
 * Este script procura o e-mail mais recente no Gmail, lê o anexo, junta os dados na aba
 * "${cfg.aba}" desta planilha (histórico por dia e bloco) e envia as linhas para a SmarTree.
 * Não usa Google Cloud nem a API do Ad Manager.
 *
 * Funções:
 *   atualizarBase()          lê o e-mail mais recente, atualiza a planilha e a SmarTree
 *   enviarPlanilhaCompleta() reenvia todo o histórico da aba para a SmarTree
 *   agendar()                cria a execução automática (${freq}, às ${h}h)
 *
 * O código de integração abaixo permite gravar dados só deste publisher. Não compartilhe.
 */
const CONFIG = {
  publisher: ${lit(pid)},
  relatorio: ${lit(cfg.relatorio || "NOME DO RELATÓRIO NO GAM")},
  aba: ${lit(cfg.aba || "base_analise")},
  supabaseUrl: ${lit(ctx.sbUrl)},
  chavePublica: ${lit(ctx.sbKey)},
  codigoIntegracao: ${lit(token)}
};
const BUSCA = 'has:attachment newer_than:45d subject:"' + CONFIG.relatorio.replace(/"/g, '') + '"';
const CABECALHO = ['Data', 'Bloco', 'Impressões', 'Receita', 'Solicitações', 'Visíveis (Active View)', 'Mensuráveis (Active View)', 'Cliques', 'Dispositivo'];

function atualizarBase() {
  const conversas = GmailApp.search(BUSCA, 0, 10);
  let msg = null;
  conversas.forEach(function (c) {
    c.getMessages().forEach(function (m) {
      if (m.getAttachments().length && (!msg || m.getDate() > msg.getDate())) msg = m;
    });
  });
  if (!msg) throw new Error('Nenhum e-mail do relatório "' + CONFIG.relatorio + '" com anexo nos últimos 45 dias. Confira o agendamento no GAM e o nome do relatório.');

  const anexos = msg.getAttachments();
  const arquivo = anexos.filter(function (a) { return /\\.(csv|tsv|txt|zip|gz)$/i.test(a.getName()); })[0] || anexos[0];
  let blob = arquivo.copyBlob();
  if (/\\.gz$/i.test(arquivo.getName())) blob = Utilities.ungzip(blob.setContentType('application/x-gzip'));
  if (/\\.zip$/i.test(arquivo.getName())) blob = Utilities.unzip(blob)[0];
  const texto = blob.getDataAsString('UTF-8').replace(/^\\uFEFF/, '');
  const primeira = texto.split('\\n')[0];
  const sep = primeira.indexOf('\\t') >= 0 ? '\\t' : (primeira.split(';').length > primeira.split(',').length ? ';' : ',');
  const linhas = Utilities.parseCsv(texto, sep);

  let I = null;
  for (let i = 0; i < Math.min(linhas.length, 40); i++) {
    const c = detectar(linhas[i]);
    if (c.data >= 0 && c.bloco >= 0 && (c.imps >= 0 || c.receita >= 0)) { I = { rows: linhas.slice(i + 1), cols: c }; break; }
  }
  if (!I) throw new Error('O anexo "' + arquivo.getName() + '" não tem as colunas Data, Unidade de anúncio e Impressões ou Receita.');
  const regs = converter(I).regs;
  if (!regs.length) throw new Error('Nenhuma linha com data reconhecida no anexo "' + arquivo.getName() + '".');

  const total = gravarPlanilha(regs);
  const r = enviar(regs, 'E-mail do GAM: ' + arquivo.getName());
  registrar([new Date(), msg.getDate(), arquivo.getName(), regs.length, total, r.total]);
}

function gravarPlanilha(regs) {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  const aba = planilha.getSheetByName(CONFIG.aba) || planilha.insertSheet(CONFIG.aba);
  const mapa = {}, novos = {};
  regs.forEach(function (o) { novos[o.d + '|' + o.b] = true; });
  const atuais = aba.getLastRow() > 1 ? aba.getRange(2, 1, aba.getLastRow() - 1, CABECALHO.length).getValues() : [];
  // um dia de um bloco que veio no e-mail substitui por completo o que havia dele
  atuais.forEach(function (l) { const d = l[0] instanceof Date ? Utilities.formatDate(l[0], 'UTC', 'yyyy-MM-dd') : String(l[0]); if (d && l[1] && !novos[d + '|' + l[1]]) mapa[d + '|' + l[1] + '|' + (l[8] || '')] = [d].concat(l.slice(1)); });
  regs.forEach(function (o) { mapa[o.d + '|' + o.b + '|' + (o.dv || '')] = [o.d, o.b, Math.round(o.i), Math.round(o.r * 100) / 100, vazio(o.q), vazio(o.v), vazio(o.m), vazio(o.c), o.dv || '']; });
  const dados = Object.keys(mapa).sort().map(function (k) { return mapa[k]; });
  aba.clearContents();
  aba.getRange(1, 1, 1, CABECALHO.length).setValues([CABECALHO]).setFontWeight('bold');
  if (dados.length) {
    aba.getRange(2, 1, dados.length, CABECALHO.length).setValues(dados);
    aba.getRange(2, 1, dados.length, 1).setNumberFormat('@');
  }
  aba.setFrozenRows(1);
  return dados.length;
}
function vazio(v) { return v == null ? '' : Math.round(v); }

function enviar(regs, origem) {
  let resposta = null;
  for (let i = 0; i < regs.length; i += 4000) {
    const lote = regs.slice(i, i + 4000).map(function (o) {
      const l = [o.d, o.b, Math.round(o.i || 0), Math.round((o.r || 0) * 100) / 100, n(o.q), n(o.v), n(o.m), n(o.c)];
      if (o.dv) l.push(o.dv);
      return l;
    });
    const resp = UrlFetchApp.fetch(CONFIG.supabaseUrl + '/rest/v1/rpc/analise_importar', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { apikey: CONFIG.chavePublica, Authorization: 'Bearer ' + CONFIG.chavePublica },
      payload: JSON.stringify({ p_publisher: CONFIG.publisher, p_token: CONFIG.codigoIntegracao, p_linhas: lote, p_origem: origem })
    });
    if (resp.getResponseCode() >= 300) throw new Error('A SmarTree recusou os dados (' + resp.getResponseCode() + '): ' + resp.getContentText().slice(0, 300));
    resposta = JSON.parse(resp.getContentText());
  }
  return resposta || { total: 0 };
}
function n(v) { return v == null ? null : Math.round(v); }

function enviarPlanilhaCompleta() {
  const aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.aba);
  if (!aba || aba.getLastRow() < 2) throw new Error('A aba "' + CONFIG.aba + '" está vazia. Rode atualizarBase primeiro.');
  const regs = aba.getRange(2, 1, aba.getLastRow() - 1, CABECALHO.length).getValues().map(function (l) {
    const d = l[0] instanceof Date ? Utilities.formatDate(l[0], 'UTC', 'yyyy-MM-dd') : String(l[0]);
    const v = function (x) { return x === '' || x == null ? null : Number(x); };
    return { d: d, b: String(l[1]), i: Number(l[2]) || 0, r: Number(l[3]) || 0, q: v(l[4]), v: v(l[5]), m: v(l[6]), c: v(l[7]), dv: l[8] ? String(l[8]) : null };
  }).filter(function (o) { return /^\\d{4}-\\d{2}-\\d{2}$/.test(o.d) && o.b; });
  const r = enviar(regs, 'Planilha Google (histórico completo)');
  registrar([new Date(), '', 'histórico da aba ' + CONFIG.aba, regs.length, regs.length, r.total]);
}

function registrar(linha) {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  const controle = planilha.getSheetByName('controle') || planilha.insertSheet('controle');
  if (controle.getLastRow() === 0) controle.appendRow(['Atualizado em', 'E-mail do GAM recebido em', 'Arquivo', 'Linhas do arquivo', 'Linhas na planilha', 'Registros na SmarTree']);
  controle.appendRow(linha);
}

/** Rode uma vez para criar a atualização automática (${freq}, às ${h}h). */
function agendar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ${gat}
}

/* ---------- leitura do relatório (mesmas regras da importação manual da SmarTree) ---------- */
const PADROES = ${padroes};
const MESES = ${JSON.stringify(MESES)};
function norm(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().trim(); }
function isoDe(d) { return d.toISOString().slice(0, 10); }
const detectar = ${detectar.toString()};
const inteiro = ${inteiro.toString()};
const decimal = ${decimal.toString()};
const porcent = ${porcent.toString()};
const preparaDatas = ${preparaDatas.toString()};
const normDisp = ${normDisp.toString()};
const converter = ${converter.toString()};
`;
}
function telaAuto(pid, pub, admin){
  if(!admin) return "";
  const g = integ[pid];
  if(!g){ carregarInteg(pid).then(() => { if(ctx.pubId()===pid) refazer(); }); return `<div class="panel section"><h3>Atualização automática do GAM</h3><p class="note">Carregando…</p></div>`; }
  if(g.status==="carregando") return `<div class="panel section"><h3>Atualização automática do GAM</h3><p class="note">Carregando…</p></div>`;
  if(g.status==="erro") return `<div class="panel section"><h3>Atualização automática do GAM</h3><div class="status bad">${esc(g.msg)}</div></div>`;
  const cfg = g.cfg, token = g.row && g.row.token, ult = cfg.ultimaAtualizacao;
  const temRel = !!cfg.relatorio, temPlan = !!cfg.planilhaUrl;
  const freqTxt = cfg.frequencia==="semanal" ? "toda segunda-feira" : "todo dia";
  const opt = (v,t) => `<option value="${v}"${cfg.frequencia===v?" selected":""}>${t}</option>`;
  return `<div class="panel section an-auto"><h3>Atualização automática do GAM</h3>
    <p class="note">Como na MarketUP: o GAM envia o relatório agendado por e-mail, um script do Google lê o anexo, guarda o histórico numa planilha do Drive e envia os dados para esta base. A análise se atualiza sozinha.</p>
    <div class="flow">
      <div class="st ${temRel?"on":""}"><b>1 · Relatório agendado no GAM</b><span>${temRel ? `"${esc(cfg.relatorio)}", por e-mail em CSV` : "Informe o nome do relatório"}</span></div>
      <div class="st ${temPlan?"on":""}"><b>2 · Planilha no Drive</b><span>${temPlan ? `Aba "${esc(cfg.aba)}", ${esc(freqTxt)} às ${esc(cfg.hora)}h` : "Cole o link da planilha"}</span></div>
      <div class="st ${ult?"on":""}"><b>3 · Base da análise</b><span>${ult ? `Última atualização automática: ${esc(new Date(ult).toLocaleString("pt-BR",{dateStyle:"short", timeStyle:"short"}))} (${num(cfg.ultimosRegistros)} registros)` : "Aguardando o primeiro envio do script"}</span></div>
    </div>
    <div class="fields">
      <label>Nome do relatório agendado no GAM<input type="text" data-anauto="relatorio" value="${esc(cfg.relatorio)}" placeholder="ex.: Base Oeste Esportes"><span class="hint">O script procura e-mails com esse nome no assunto.</span></label>
      <label>Frequência<select class="in" data-anauto="frequencia">${opt("diaria","Diária")}${opt("semanal","Semanal (segunda-feira)")}</select></label>
      <label>Horário do script (0 a 23h)<input type="number" min="0" max="23" data-anauto="hora" value="${esc(cfg.hora)}"></label>
      <label>Link da planilha Google<input type="text" data-anauto="planilhaUrl" value="${esc(cfg.planilhaUrl)}" placeholder="https://docs.google.com/spreadsheets/d/..."></label>
      <label>Aba do histórico<input type="text" data-anauto="aba" value="${esc(cfg.aba)}"></label>
    </div>
    <div class="an-acoes"><button class="btn primary" id="an-auto-salvar">${token ? "Salvar configuração" : "Salvar e gerar código de integração"}</button>
      ${token ? (g.confirmaNovo ? `<span class="note">O script atual para de funcionar até receber o novo código.</span><button class="btn sm danger" id="an-auto-novo-sim">Gerar novo código</button><button class="btn sm" id="an-auto-novo-nao">Cancelar</button>` : `<button class="btn sm" id="an-auto-novo">Gerar novo código</button>`) : ""}
      ${g.msg ? `<span class="status ${/^Não/.test(g.msg)?"bad":"ok"}">${esc(g.msg)}</span>` : ""}</div>
    ${token ? `<details class="howto" ${ult?"":"open"}><summary>Como ativar (uma vez)</summary><ol class="passos">
      <li>No Ad Manager, crie o relatório com as dimensões <b>Data</b>, <b>Unidade de anúncio</b> e <b>Categoria do dispositivo</b> e as métricas de impressões, receita, solicitações, Active View e cliques. Período: <b>últimos 7 dias</b>. Salve com um nome fixo, por exemplo "${esc(cfg.relatorio || "Base " + pub.nome)}", e informe esse nome acima.</li>
      <li>No mesmo relatório, use <b>Agendar</b>: frequência ${cfg.frequencia==="semanal"?"semanal":"diária"}, formato <b>CSV</b>, destinatário = o e-mail da conta Google que vai rodar o script.</li>
      <li>Crie a planilha Google "Análise ${esc(pub.nome)}" no Drive e abra <b>Extensões › Apps Script</b> de dentro dela.</li>
      <li>Cole o script abaixo em <b>Código.gs</b>, substituindo tudo, e salve.</li>
      <li>Quando o primeiro e-mail do GAM chegar, rode <b>atualizarBase</b>, autorize o acesso ao Gmail, às Planilhas e a serviços externos, e confira a aba "${esc(cfg.aba)}" e o passo 3 acima.</li>
      <li>Rode <b>agendar</b>: o script passa a rodar ${esc(freqTxt)} às ${esc(cfg.hora)}h. Programe para depois da chegada do e-mail do GAM. Cole o link da planilha acima e salve.</li>
      <li>O histórico de meses pode ser importado uma vez pela Base de dados (acima). Daí em diante, cada e-mail completa a base.</li></ol></details>
    <div class="codehead"><b>Código.gs</b><button class="btn sm" id="an-auto-copiar">Copiar script</button></div>
    <pre class="code" id="an-auto-code">${esc(scriptGAS(pub, pid, token, cfg))}</pre>
    <p class="note">O script contém o código de integração deste publisher: com ele é possível gravar dados só na base de ${esc(pub.nome)}. Se ele vazar, gere um novo código e troque o script.</p>` : ""}
  </div>`;
}
function ligarAuto(box, pid){
  const g = integ[pid]; if(!g || g.status!=="ok") return;
  box.querySelectorAll("[data-anauto]").forEach(el => el.onchange = () => { g.cfg[el.dataset.anauto] = el.dataset.anauto==="hora" ? Math.min(23, Math.max(0, parseInt(el.value,10)||0)) : el.value.trim(); g.sujo = true; });
  const salvar = async (token) => { const c = {...g.cfg}; try{ await salvarInteg(pid, token, c); integ[pid].msg = "Configuração salva."; }catch(e){ integ[pid].msg = "Não foi possível salvar agora. Só administradores configuram a integração."; integ[pid].cfg = c; } refazer(); };
  const on = (id, fn) => { const el = document.getElementById(id); if(el) el.onclick = fn; };
  on("an-auto-salvar", () => salvar((g.row && g.row.token) || novoToken()));
  on("an-auto-novo", () => { g.confirmaNovo = true; refazer(); });
  on("an-auto-novo-nao", () => { g.confirmaNovo = false; refazer(); });
  on("an-auto-novo-sim", () => salvar(novoToken()));
  on("an-auto-copiar", async () => { const t = document.getElementById("an-auto-code").textContent, b = document.getElementById("an-auto-copiar");
    try{ await navigator.clipboard.writeText(t); b.textContent = "Copiado"; }catch(e){ const r = document.createRange(); r.selectNodeContents(document.getElementById("an-auto-code")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = "Selecionado: use Ctrl+C"; } });
}

/* ---------- tela ---------- */
function telaImportacao(pid, c, admin){
  if(!admin) return "";
  const I = st.imp, temBase = c.status==="ok";
  const colSel = (k, rot) => `<label>${esc(rot)}<select class="in" data-ancol="${k}"><option value="-1">não usar</option>${I.header.map((h,i)=>`<option value="${i}"${I.cols[k]===i?" selected":""}>${esc(h||("Coluna "+(i+1)))}</option>`).join("")}</select></label>`;
  let prev = "";
  if(I && !I.erro){
    const cv = converter(I), dias = [...new Set(cv.regs.map(r=>r.d))].sort(), bl = new Set(cv.regs.map(r=>r.b));
    const rec = cv.regs.reduce((s,r)=>s+r.r,0), imps = cv.regs.reduce((s,r)=>s+r.i,0);
    const falta = [!(I.cols.req>=0 || I.cols.unf>=0 || I.cols.fill>=0) && "preenchimento", !(I.cols.vis>=0 || I.cols.vapct>=0) && "viewability", !(I.cols.receita>=0) && "receita"].filter(Boolean);
    prev = `<div class="an-imp">
      <div class="kv"><span>Arquivo: <b>${esc(I.arquivo)}</b></span><span><b>${num(cv.regs.length)}</b> registros dia × bloco</span><span><b>${bl.size}</b> blocos</span><span>${dias.length ? `De <b>${fmtD(dias[0])}</b> a <b>${fmtD(dias[dias.length-1])}</b>` : "<b>Nenhuma data reconhecida</b>"}</span><span>Impressões: <b>${num(imps)}</b></span><span>Receita: <b>${brl(rec)}</b></span>${cv.ignoradas?`<span class="note">${num(cv.ignoradas)} linhas ignoradas (totais ou sem data)</span>`:""}</div>
      ${falta.length ? `<p class="note" style="color:var(--warn)">O arquivo não tem ${esc(falta.join(" nem "))}. A análise funciona, mas essas colunas ficam em branco.</p>` : ""}
      <details class="howto"><summary>Colunas reconhecidas (ajuste se algo estiver errado)</summary><div class="fields an-cols">${CAMPOS.map(([k,r])=>colSel(k,r)).join("")}</div></details>
      <div class="an-acoes">${temBase ? `<label class="an-radio"><input type="radio" name="an-modo" value="somar" ${I.modo!=="substituir"?"checked":""}> Juntar com a base atual (dias repetidos são atualizados)</label><label class="an-radio"><input type="radio" name="an-modo" value="substituir" ${I.modo==="substituir"?"checked":""}> Substituir a base inteira</label>` : ""}
        <button class="btn primary" id="an-gravar" ${cv.regs.length && dias.length ? "" : "disabled"}>Salvar na base</button><button class="btn" id="an-cancelar">Cancelar</button></div></div>`;
  }
  const b = c.base;
  return `<div class="panel section an-base"><div class="an-basehead"><h3>Base de dados</h3>
      ${temBase ? `<span class="kv"><span class="chip ok">GAM</span><span>${fmtD(c.X.dias[0])} a ${fmtD(c.X.dias[c.X.dias.length-1])}</span><span><b>${c.X.B}</b> blocos</span><span><b>${num(b.linhas.length)}</b> registros</span><span>Atualizada em <b>${fmtD(String(c.em).slice(0,10))}</b></span></span>` : `<span class="note">Nenhuma base carregada.</span>`}
      <span class="an-basebtns"><label class="btn ${temBase?"":"primary"} sm" for="an-file" style="cursor:pointer">${temBase ? "Importar mais dados" : "Importar planilha do GAM (CSV ou Excel)"}</label><input type="file" id="an-file" accept=".csv,.tsv,.txt,.xlsx,.xls" hidden>
      ${temBase ? (st.confirmaApagar ? `<span class="note">Apagar toda a base?</span><button class="btn sm danger" id="an-apagar-sim">Apagar</button><button class="btn sm" id="an-apagar-nao">Manter</button>` : `<button class="btn sm" id="an-apagar">Apagar base</button>`) : ""}</span></div>
    ${I && I.erro ? `<div class="status bad">${esc(I.erro)}</div>` : ""}
    ${st.msg ? `<div class="status ${/^Não/.test(st.msg)?"bad":"ok"}">${esc(st.msg)}</div>` : ""}
    ${prev}
    <details class="howto"${temBase?"":" open"}><summary>Como gerar o relatório no GAM</summary><ol>
      <li>No Ad Manager, abra <b>Relatórios › Novo relatório</b>. Período: os últimos meses (quanto mais semanas, melhor a comparação por dia da semana).</li>
      <li><b>Dimensões:</b> Data, Unidade de anúncio e Categoria do dispositivo (para a análise por Desktop, Mobile e Tablet).</li>
      <li><b>Métricas:</b> Total de impressões, Receita total de CPM e CPC, Total de solicitações de anúncio (ou Total de impressões não preenchidas), Active View: impressões visíveis e impressões mensuráveis (ou % de impressões visíveis) e Total de cliques.</li>
      <li>Exporte em CSV ou Excel, ou use a planilha atualizada pelo script, e envie aqui. Novas importações completam a base: os dias repetidos são atualizados.</li>
    </ol><p class="note">Os nomes das colunas variam com o idioma do GAM; o sistema reconhece português e inglês e deixa ajustar manualmente.</p></details>
  </div>`;
}

/* configuração (dentro de Configurar publisher): base de dados e atualização automática */
function renderConfig(box){
  st.box = box; st.modo = "config";
  const pid = ctx.pubId(), pub = ctx.pub(), admin = ctx.admin();
  if(!pid || !pub || !admin){ box.innerHTML = ""; return; }
  const c = cache[pid];
  if(!c || c.status==="carregando"){ box.innerHTML = `<div class="panel section"><h3>Base de dados</h3><p class="note">Carregando…</p></div>`; if(!c) carregar(pid).then(() => { if(ctx.pubId()===pid) refazer(); }); return; }
  if(c.status==="erro"){ box.innerHTML = `<div class="panel section"><h3>Base de dados</h3><div class="status bad">${esc(c.erro)}</div></div>`; return; }
  box.innerHTML = `<div class="an">${telaImportacao(pid, c, admin)}${telaAuto(pid, pub, admin)}</div>`;
  ligar(box, pid, c);
}
function refazer(){ if(!st.box || !document.body.contains(st.box)) return; st.modo==="config" ? renderConfig(st.box) : render(st.box); }
function render(box){
  st.box = box; st.modo = "analise";
  const pid = ctx.pubId(), pub = ctx.pub(), admin = ctx.admin();
  limparGraficos();
  if(!pid || !pub){ box.innerHTML = `<div class="panel empty">Selecione um publisher.</div>`; return; }
  const c = cache[pid];
  if(!c || c.status==="carregando"){ box.innerHTML = `<div class="panel empty">Carregando a base de dados…</div>`; if(!c) carregar(pid).then(() => { if(ctx.pubId()===pid) render(box); }); return; }
  if(c.status==="erro"){ box.innerHTML = `<div class="panel empty">${esc(c.erro)} <button class="btn sm" id="an-retry">Tentar de novo</button></div>`; $("#an-retry").onclick = () => carregar(pid, true).then(()=>render(box)); return; }
  const head = `<div class="result-head"><h2>Análise de receita · ${esc(pub.nome)}</h2>${c.status==="ok" ? `<div class="actions"><button class="btn" id="an-xlsx">Exportar Excel</button></div>` : ""}</div>`;
  if(c.status!=="ok"){
    box.innerHTML = `<div class="an">${head}${admin ? `<div class="panel empty">A base de dados ainda não foi carregada. Importe o relatório do GAM e ligue a atualização automática em <b>Configurar publisher</b>. <button class="btn sm primary" data-view="publisher">Ir para a configuração</button></div>` : `<div class="panel empty">A base de dados ainda não foi carregada. Assim que a equipe SmarTree importar o relatório do GAM, a análise aparece aqui.</div>`}</div>`;
    return;
  }
  const XT = c.X, P = prefs(pid);
  // filtro de dispositivo: refaz o índice só com as linhas daquele dispositivo (mesma faixa de dias)
  if(!P.disp || (P.disp!=="todos" && !XT.disps.includes(P.disp))) P.disp = "todos";
  c.Xs = c.Xs || {};
  const X = P.disp==="todos" ? XT : (c.Xs[P.disp] || (c.Xs[P.disp] = indexar(c.base, P.disp)) || XT);
  // blocos escolhidos pelo nome (o índice muda de um dispositivo para outro); vazio = todos
  if(!Array.isArray(P.blocos)) P.blocos = P.bloco && P.bloco!=="__todos" ? [P.bloco] : [];
  delete P.bloco;
  const idxSel = P.blocos.map(n => X.blocos.indexOf(n)).filter(b => b >= 0);
  const todosSel = !idxSel.length || idxSel.length===X.B;
  const w = janela(X, P), todos = [...Array(X.B).keys()], sel = todosSel ? todos : idxSel;
  const nomesSel = todosSel ? null : new Set(idxSel.map(b => X.blocos[b]));
  const rotuloSel = todosSel ? "Todos os blocos" : idxSel.length===1 ? X.nomes[idxSel[0]] : `${idxSel.length} blocos selecionados`;
  const cur = agg(X, sel, w.j0, w.j1), ant = w.ant ? agg(X, sel, w.ant.j0, w.ant.j1) : null;
  const vsAnt = (f) => { if(!ant || ant.dias < w.n*0.5) return ""; const a = f(ant), b = f(cur); if(a==null || b==null || !a) return ""; const v = b/a-1; return `<span class="an-delta ${v>=0?"up":"down"}">${var_(v)} vs período anterior</span>`; };
  const card = (k, v, d) => `<div class="card"><span class="k">${k}</span><span class="v">${v}</span>${d||""}</div>`;
  // pílulas coloridas de preenchimento e viewability (vermelho, âmbar, verde)
  const pil = (v, a, b) => v==null ? "—" : `<span class="an-pil ${v<a?"bad":v<b?"warn":"ok"}">${pct(v,0)}</span>`;
  const pilFill = v => pil(v, 0.7, 0.85), pilVA = v => pil(v, CRIT.vaAtencao, 0.7);
  const kpis = `<div class="cards an-kpis">
    ${card("Receita", brl(cur.r), vsAnt(a=>a.r/a.dias))}
    ${card("Receita média por dia", brl(cur.dias ? cur.r/cur.dias : null), "")}
    ${card("Impressões", num(cur.i), vsAnt(a=>a.i/a.dias))}
    ${card("eCPM", brl(METRICAS.ecpm.de(cur)), vsAnt(METRICAS.ecpm.de))}
    ${card("Viewability", X.temV ? pct(METRICAS.va.de(cur)) : "—", X.temV ? vsAnt(METRICAS.va.de) : `<span class="note">sem Active View na base</span>`)}
    ${card("Preenchimento", X.temQ ? pct(METRICAS.fill.de(cur)) : "—", X.temQ ? vsAnt(METRICAS.fill.de) : `<span class="note">sem solicitações na base</span>`)}
  </div>`;
  /* desempenho por dispositivo (no período e bloco escolhidos, sempre com todos os dispositivos) */
  let porDisp = "";
  if(XT.disps.length){
    const ini = X.dias[w.j0], fim = X.dias[w.j1], acc = {};
    for(const l of XT.L){ if(l[0] < ini || l[0] > fim || (nomesSel && !nomesSel.has(l[1]))) continue; const k = l[8] || "nd";
      const a = acc[k] || (acc[k] = {i:0, r:0, q:0, v:0, m:0, c:0, dias:1, qok:false, vok:false}); a.i += l[2]||0; a.r += l[3]||0;
      if(l[4]!=null){ a.q += l[4]; a.qok = true; } if(l[6]!=null){ a.v += l[5]||0; a.m += l[6]; a.vok = true; } }
    const lin = Object.entries(acc).filter(([k])=>k!=="nd").map(([k,a]) => ({k, a, ecpm: METRICAS.ecpm.de(a), va: a.vok ? METRICAS.va.de(a) : null, fill: a.qok ? METRICAS.fill.de(a) : null})).sort((x,y)=>y.a.r-x.a.r);
    const totR = lin.reduce((s,x)=>s+x.a.r,0), totI = lin.reduce((s,x)=>s+x.a.i,0), ecpmMed = totI ? totR/totI*1000 : null;
    const melhor = (f) => { const v = lin.filter(x=>f(x)!=null); return v.length > 1 ? v.reduce((m,x)=> f(x) > f(m) ? x : m) : null; };
    const bE = melhor(x=>x.ecpm), bV = melhor(x=>x.va), bF = melhor(x=>x.fill);
    const frases = [];
    if(lin.length) frases.push(`<b>${DISP[lin[0].k]}</b> gera ${pct(totR ? lin[0].a.r/totR : 0, 0)} da receita`);
    if(bE) frases.push(`<b>${DISP[bE.k]}</b> tem o maior eCPM (${brl(bE.ecpm)}${ecpmMed ? `, ${var_(bE.ecpm/ecpmMed-1)} sobre a média` : ""})`);
    if(bV) frases.push(`a maior viewability é de <b>${DISP[bV.k]}</b> (${pct(bV.va,0)})`);
    if(bF) frases.push(`o maior preenchimento é de <b>${DISP[bF.k]}</b> (${pct(bF.fill,0)})`);
    const destaque = (x, b) => b && x.k===b.k ? " an-best" : "";
    porDisp = `<div class="panel section"><h3>Desempenho por dispositivo</h3>
      ${frases.length ? `<p class="an-leitura">${frases.join("; ")}.</p>` : ""}
      <div class="tablebox"><table class="an-tab"><thead><tr><th>Dispositivo</th><th class="num">Receita</th><th class="num">% da receita</th><th class="num">Impressões</th><th class="num">eCPM</th><th class="num">Viewability</th><th class="num">Preench.</th></tr></thead><tbody>
      ${lin.map(x=>`<tr${x.k===P.disp?' class="sel"':""}><td><button class="linkbtn" data-andisp="${x.k}">${DISP[x.k]}</button></td><td class="num">${brl(x.a.r)}</td><td class="num"><span class="an-share"><i style="width:${(totR ? x.a.r/totR*100 : 0).toFixed(1)}%"></i>${pct(totR ? x.a.r/totR : 0)}</span></td><td class="num">${num(x.a.i)}</td><td class="num${destaque(x,bE)}">${brl(x.ecpm)}</td><td class="num${destaque(x,bV)}">${pct(x.va,0)}</td><td class="num${destaque(x,bF)}">${pct(x.fill,0)}</td></tr>`).join("")}
      </tbody></table></div>
      ${acc.nd ? `<p class="note">${brl(acc.nd.r)} de receita no período vieram de importações sem a dimensão de dispositivo e não entram nesta tabela.</p>` : ""}
      <p class="note">Em destaque, o melhor dispositivo em cada indicador. Clique num dispositivo para filtrar todos os relatórios.</p></div>`;
  }
  const opt = (v, t, s) => `<option value="${esc(v)}"${String(s)===String(v)?" selected":""}>${esc(t)}</option>`;
  const ordemBlocos = todos.map(b=>({b, r:agg(X,[b],w.j0,w.j1).r})).sort((a,b)=>b.r-a.r);
  const filtros = `<div class="panel an-filtros">
    <label>Período<select class="in" data-anp="periodo">${opt("30","Últimos 30 dias",P.periodo)}${opt("60","Últimos 60 dias",P.periodo)}${opt("90","Últimos 90 dias",P.periodo)}${opt("180","Últimos 180 dias",P.periodo)}${opt("365","Últimos 12 meses",P.periodo)}${opt("tudo","Toda a base",P.periodo)}${opt("pers","Personalizado (até 12 meses)",P.periodo)}</select></label>
    ${P.periodo==="pers" ? `<label>De<input type="date" data-anp="ini" value="${X.dias[w.j0]}" min="${X.dias[0]}" max="${X.dias[X.dias.length-1]}"></label><label>Até<input type="date" data-anp="fim" value="${X.dias[w.j1]}" min="${X.dias[0]}" max="${X.dias[X.dias.length-1]}"></label>` : ""}
    <div class="an-msel-w"><span class="an-rot">Blocos de anúncio</span><details class="an-msel" id="an-msel"><summary class="in">${esc(rotuloSel)}</summary>
      <div class="an-msel-pop">
        <input type="search" class="in" id="an-msel-busca" placeholder="Buscar bloco (ex.: nome da seção)" aria-label="Buscar bloco">
        <div class="an-msel-acoes"><button type="button" class="linkbtn" id="an-msel-marcar">Marcar os da busca</button><button type="button" class="linkbtn" id="an-msel-limpar">Limpar</button><span class="note" id="an-msel-cont"></span></div>
        <div class="an-msel-lista">${ordemBlocos.map(o=>`<label class="an-msel-op" data-nome="${esc(norm(X.nomes[o.b]))}"><input type="checkbox" value="${esc(X.blocos[o.b])}" ${!todosSel && idxSel.includes(o.b) ? "checked" : ""}><span>${esc(X.nomes[o.b])}</span><span class="note">${brl(o.r)}</span></label>`).join("")}</div>
        <div class="an-msel-fim"><button type="button" class="btn sm" id="an-msel-todos">Todos os blocos</button><button type="button" class="btn sm primary" id="an-msel-aplicar">Aplicar</button></div>
      </div></details></div>
    ${XT.disps.length ? `<div class="an-disp"><span class="an-rot">Dispositivo</span><div class="an-dsem" role="group" aria-label="Dispositivo">${[["todos","Todos"], ...XT.disps.map(d=>[d, DISP[d]])].map(([k,t])=>`<button class="btn sm" data-andisp="${k}" aria-pressed="${k===P.disp}">${t}</button>`).join("")}</div></div>` : ""}
    ${w.ajuste ? `<span class="status bad" style="flex-basis:100%">${esc(w.ajuste)}</span>` : ""}
    <span class="note">${fmtD(X.dias[w.j0])} a ${fmtD(X.dias[w.j1])} · ${w.n} dias${todosSel ? ` · ${X.B} blocos` : ` · ${idxSel.length} de ${X.B} blocos`}${P.disp!=="todos" ? ` · ${esc(DISP[P.disp])}` : ""}</span>
  </div>`;
  /* cada gráfico tem a própria escolha de métrica: receita, preenchimento, viewability, eCPM (e impressões na linha do tempo) */
  const metOk = k => METRICAS[k] && (k!=="va"||X.temV) && (k!=="fill"||X.temQ);
  const chips = (attr, atual, lista) => `<div class="an-dsem" role="group" aria-label="Métrica"><span class="an-rot">Métrica</span>${lista.filter(([k])=>metOk(k)).map(([k,t])=>`<button class="btn sm" data-${attr}="${k}" aria-pressed="${k===atual}">${t}</button>`).join("")}</div>`;
  const MET4 = [["receita","Receita"],["fill","Preenchimento"],["va","Viewability"],["ecpm","eCPM"]];
  const metT = metOk(P.metrica) ? P.metrica : "receita", MT = METRICAS[metT];
  const met = metOk(P.metSem) && P.metSem!=="imps" ? P.metSem : (metOk(P.metrica) && P.metrica!=="imps" ? P.metrica : "receita"), M = METRICAS[met];
  const serieT = serieDia(X, sel, w.j0, w.j1, metT);

  /* dia da semana */
  const serie = serieDia(X, sel, w.j0, w.j1, met);
  const porDs = {}; for(const ds of ORDEM_SEM) porDs[ds] = [];
  for(let j=w.j0;j<=w.j1;j++) porDs[X.dsem[j]].push({dia:X.dias[j], v:serie[j-w.j0]});
  const taxa = met!=="receita" && met!=="imps";   // taxas e eCPM: resultado da soma dos dias, não média simples
  const resultadoDias = js => { if(!js.length) return null; if(!taxa){ const v = js.map(j=>serie[j-w.j0]).filter(x=>x!=null); return v.length ? v.reduce((a,b)=>a+b,0)/v.length : null; } let a = null; for(const j of js){ const x = agg(X, sel, j, j); if(x.dias) a = a ? somaAgg(a, x) : x; } return a ? M.de(a) : null; };
  const diasCom = ds => { const out = []; for(let j=w.j0;j<=w.j1;j++) if((ds==null || X.dsem[j]===ds) && serie[j-w.j0]!=null) out.push(j); return out; };
  const mediaGeral = resultadoDias(diasCom(null));
  const linhasSem = ORDEM_SEM.map(ds => {
    const vs = porDs[ds].filter(x=>x.v!=null), vals = vs.map(x=>x.v);
    const media = resultadoDias(diasCom(ds));
    const ult = vs[vs.length-1], ant4 = vals.slice(-5,-1), m4 = ant4.length ? ant4.reduce((a,b)=>a+b,0)/ant4.length : null;
    const rg = regressao(vals);
    return {ds, media, idx: mediaGeral ? media/mediaGeral - 1 : null, ult, vsM4: ult && m4 ? ult.v/m4 - 1 : null, tend: rg && rg.media ? rg.slope/rg.media : null, n:vals.length};
  });
  const melhor = linhasSem.filter(l=>l.media!=null).sort((a,b)=>b.media-a.media);
  const tabSem = `<div class="tablebox"><table class="an-tab"><thead><tr><th>Dia</th><th class="num">Média no período</th><th class="num">vs média de todos os dias</th><th class="num">Último</th><th class="num">Último vs 4 anteriores</th><th class="num">Tendência por semana</th></tr></thead><tbody>
    ${linhasSem.map(l=>`<tr${melhor.length>=2 && l.ds===melhor[0].ds?' class="sel"':""}><td>${DSEM[l.ds]}</td><td class="num">${M.fmt(l.media)}</td><td class="num ${l.idx>0.02?"pos":l.idx<-0.02?"neg":""}">${var_(l.idx)}</td><td class="num">${l.ult ? `${M.fmt(l.ult.v)} <span class="note">${fmtDc(l.ult.dia)}</span>` : "—"}</td><td class="num ${l.vsM4>0.02?"pos":l.vsM4<-0.02?"neg":""}">${var_(l.vsM4)}</td><td class="num ${l.tend>0.005?"pos":l.tend<-0.005?"neg":""}">${var_(l.tend)}</td></tr>`).join("")}
  </tbody></table></div>`;
  const leitura = melhor.length >= 2 ? `<p class="an-leitura">${esc(M.nome)} ${todosSel ? "de todos os blocos" : idxSel.length===1 ? "de "+esc(X.nomes[idxSel[0]]) : `dos ${idxSel.length} blocos selecionados`}${P.disp!=="todos" ? " no "+esc(DISP[P.disp]) : ""}: o dia mais forte é <b>${DSEM[melhor[0].ds].toLowerCase()}</b> (${var_(melhor[0].idx)} sobre a média) e o mais fraco é <b>${DSEM[melhor[melhor.length-1].ds].toLowerCase()}</b> (${var_(melhor[melhor.length-1].idx)}).</p>` : "";

  /* sazonalidade por bloco: métrica escolhida em cada dia da semana, comparada à do próprio bloco no período */
  const metH = ["receita","fill","va","ecpm"].includes(P.metHeat) && (P.metHeat!=="va"||X.temV) && (P.metHeat!=="fill"||X.temQ) ? P.metHeat : "receita";
  const MH = METRICAS[metH], escala = {receita:0.3, ecpm:0.2, va:0.1, fill:0.1}[metH];
  const noSel = new Set(sel);
  const topB = ordemBlocos.filter(o=>noSel.has(o.b) && agg(X,[o.b],w.j0,w.j1).dias).slice(0, 15).map(o=>o.b);
  const semBloco = bl => {
    // receita: média por dia; taxas e eCPM: calculados sobre a soma dos dias (ponderados pelo volume)
    const porDs = {}, n = {}; for(let j=w.j0;j<=w.j1;j++){ const a = agg(X, bl, j, j); if(!a.dias) continue; const ds = X.dsem[j]; porDs[ds] = porDs[ds] ? somaAgg(porDs[ds], a) : a; n[ds] = (n[ds]||0)+1; }
    const geral = agg(X, bl, w.j0, w.j1);
    const val = (a, dias) => metH==="receita" ? (dias ? a.r/dias : null) : MH.de(a);
    const ref = val(geral, geral.dias);
    return ORDEM_SEM.map(ds => { if(!porDs[ds]) return null; const v = val(porDs[ds], n[ds]); return {v, d: v!=null && ref ? v/ref - 1 : null}; });
  };
  const celula = c => { if(!c || c.v==null) return `<td class="num">—</td>`; const a = c.d==null ? 0 : Math.min(1, Math.abs(c.d)/escala); const bg = (c.d||0)>=0 ? `rgb(46 125 79 / ${(a*0.55).toFixed(2)})` : `rgb(194 65 12 / ${(a*0.5).toFixed(2)})`;
    return `<td class="num an-heat" style="background:${bg}">${MH.fmt(c.v)}<small>${var_(c.d)}</small></td>`; };
  const heatOpc = [["receita","Receita"],["fill","Preenchimento"],["va","Viewability"],["ecpm","eCPM"]].filter(([k]) => (k!=="va"||X.temV) && (k!=="fill"||X.temQ));
  const heat = `<div class="an-dsem" role="group" aria-label="Métrica da sazonalidade"><span class="an-rot">Métrica</span>${heatOpc.map(([k,t])=>`<button class="btn sm" data-anheat="${k}" aria-pressed="${k===metH}">${t}</button>`).join("")}</div>
    <div class="tablebox"><table class="an-tab an-heattab"><thead><tr><th>Bloco</th>${ORDEM_SEM.map(ds=>`<th class="num">${DSEM_C[ds]}</th>`).join("")}</tr></thead><tbody>
    <tr class="tot"><td>${todosSel ? "Todos os blocos" : "Blocos selecionados"}</td>${semBloco(sel).map(celula).join("")}</tr>
    ${topB.map(b=>`<tr><td>${esc(X.nomes[b])}</td>${semBloco([b]).map(celula).join("")}</tr>`).join("")}</tbody></table></div>
    <p class="note">${metH==="receita" ? "Receita média de cada dia da semana" : esc(MH.nome) + " de cada dia da semana"} e, abaixo, a diferença para ${metH==="receita" ? "a média diária" : "o resultado"} do próprio bloco no período. Verde: acima; laranja: abaixo. ${sel.length>15?`Mostrando os 15 blocos de maior receita${todosSel?"":" da seleção"}.`:""}</p>`;

  /* desempenho */
  const DT = desempenho(X, w), totSel = todosSel ? DT.tot : agg(X, sel, w.j0, w.j1);
  const D = todosSel ? DT : {...DT, tot: totSel, linhas: DT.linhas.filter(l=>noSel.has(l.b)).map(l=>({...l, shareR: totSel.r ? l.a.r/totSel.r : 0}))};
  const cont = k => D.linhas.filter(l=>l.status===k).length;
  const recDesc = D.linhas.filter(l=>l.status==="descarte").reduce((s,l)=>s+l.a.r,0);
  const tabDes = `<div class="tablebox"><table class="an-tab"><thead><tr><th>Bloco</th><th class="num">Receita</th><th class="num">% da receita</th><th class="num">Impressões</th><th class="num">eCPM</th><th class="num">Viewability</th><th class="num">Preench.</th><th class="num">Receita/dia: últ. 4 sem.</th><th>Situação</th></tr></thead><tbody>
    ${D.linhas.map(l=>`<tr><td><button class="linkbtn" data-anbloco="${esc(X.blocos[l.b])}">${esc(l.nome)}</button></td><td class="num">${brl(l.a.r)}</td><td class="num">${pct(l.shareR)}</td><td class="num">${num(l.a.i)}</td><td class="num">${brl(l.ecpm)}</td><td class="num">${pilVA(l.va)}</td><td class="num">${pilFill(l.fill)}</td><td class="num ${l.tend>0.02?"pos":l.tend<-0.02?"neg":""}">${var_(l.tend)}</td>
      <td><span class="chip ${STATUS[l.status][0]}">${STATUS[l.status][1]}</span>${l.motivos.length?`<span class="an-motivos">${l.motivos.map(m=>esc(m.t)).join(" · ")}</span>`:""}</td></tr>`).join("")}
  </tbody></table></div>`;
  const resumoDes = `<div class="kv"><span class="chip ok">Manter: ${cont("manter")}</span><span class="chip">Acompanhar: ${cont("atencao")}</span><span class="chip warn">Otimizar: ${cont("otimizar")}</span><span class="chip bad">Avaliar descarte: ${cont("descarte")}</span>${cont("descarte")?`<span class="note">Os blocos para avaliar descarte somam ${brl(recDesc)} (${pct(D.tot.r?recDesc/D.tot.r:0)} da receita ${todosSel ? "do período" : "da seleção"}).</span>`:""}</div>`;

  /* matriz de decisão: eCPM × viewability, bolha do tamanho das impressões */
  let matrizHtml = "";
  if(X.temV){
    const pts = D.linhas.filter(l => l.va!=null && l.ecpm!=null && l.a.i>0).sort((a,b)=>b.a.r-a.a.r).slice(0, 15);
    if(pts.length >= 3){
      const corteV = 0.7, corteE = mediana(pts.map(l=>l.ecpm));
      const QD = {est:["Estrelas","Proteger: manter a posição e o piso atual"], oti:["A otimizar","Pagam bem, mas são pouco vistos: carregar o anúncio quando ele aparece na tela (lazy load) e rever a posição"], vol:["Volume barato","Bem vistos e pagando pouco: testar formatos maiores ou um piso mais alto"], rem:["Candidatos a remover","Pouco vistos e baratos: avaliar retirar, pesam na página e no leilão"]};
      const qd = l => l.va>=corteV ? (l.ecpm>=corteE ? "est" : "vol") : (l.ecpm>=corteE ? "oti" : "rem");
      const W = 640, H = 340, ml = 58, mr = 14, mt = 14, mb = 44;
      const vMin = Math.max(0, Math.min(0.2, Math.floor(Math.min(...pts.map(l=>l.va))*10)/10));
      const eMax = Math.max(...pts.map(l=>l.ecpm))*1.15 || 1, passo = [0.5,1,2,2.5,5,10,20,25,50,100].find(p => eMax/p <= 6) || Math.ceil(eMax/5);
      const xs = v => ml + (v - vMin)/(1 - vMin)*(W-ml-mr), ys = e => mt + (1 - e/eMax)*(H-mt-mb), maxI = Math.max(...pts.map(l=>l.a.i));
      let g = `<rect class="an-qbg est" x="${xs(corteV)}" y="${mt}" width="${xs(1)-xs(corteV)}" height="${ys(corteE)-mt}"/><rect class="an-qbg rem" x="${ml}" y="${ys(corteE)}" width="${xs(corteV)-ml}" height="${H-mb-ys(corteE)}"/>`;
      for(let e=0; e<=eMax; e+=passo) g += `<line class="an-grid" x1="${ml}" x2="${W-mr}" y1="${ys(e)}" y2="${ys(e)}"/><text class="an-ax" x="${ml-8}" y="${ys(e)+4}" text-anchor="end">${brl(e).replace(/,00$/,"")}</text>`;
      for(let v=Math.ceil(vMin*10)/10; v<=1.0001; v+=0.1) g += `<text class="an-ax" x="${xs(v)}" y="${H-mb+18}" text-anchor="middle">${Math.round(v*100)}%</text>`;
      g += `<line class="an-corte" x1="${xs(corteV)}" x2="${xs(corteV)}" y1="${mt}" y2="${H-mb}"/><line class="an-corte" x1="${ml}" x2="${W-mr}" y1="${ys(corteE)}" y2="${ys(corteE)}"/>`;
      g += `<text class="an-ql est" x="${W-mr-6}" y="${mt+14}" text-anchor="end">ESTRELAS</text><text class="an-ql oti" x="${ml+6}" y="${mt+14}">A OTIMIZAR</text><text class="an-ql vol" x="${W-mr-6}" y="${ys(corteE)+16}" text-anchor="end">VOLUME BARATO</text><text class="an-ql rem" x="${ml+6}" y="${ys(corteE)+16}">CANDIDATOS A REMOVER</text>`;
      g += `<text class="an-axt" x="${(ml+W-mr)/2}" y="${H-6}" text-anchor="middle">Viewability (Active View) · cortes em 70% e na mediana do eCPM</text><text class="an-axt" x="14" y="${(mt+H-mb)/2}" text-anchor="middle" transform="rotate(-90 14 ${(mt+H-mb)/2})">eCPM</text>`;
      const grupos = {est:[], oti:[], vol:[], rem:[]};
      // menores por cima: desenha das maiores para as menores
      pts.map((l,k)=>({l,k})).sort((a,b)=>b.l.a.i-a.l.a.i).forEach(({l,k}) => { const r = 9 + Math.sqrt(l.a.i/maxI)*9;
        g += `<g class="an-bol ${qd(l)}" data-anbloco="${esc(X.blocos[l.b])}"><title>${esc(l.nome)}: eCPM ${brl(l.ecpm)}, viewability ${pct(l.va,0)}, ${num(l.a.i)} impressões</title><circle cx="${xs(l.va).toFixed(1)}" cy="${ys(l.ecpm).toFixed(1)}" r="${r.toFixed(1)}"/><text x="${xs(l.va).toFixed(1)}" y="${(ys(l.ecpm)+4).toFixed(1)}" text-anchor="middle">${k+1}</text></g>`; });
      pts.forEach((l,k) => grupos[qd(l)].push({l,k}));
      matrizHtml = `<div class="panel section"><div class="an-h"><div><h3>Matriz de decisão dos blocos</h3><p class="note">Cada bolha é um bloco: quanto paga (eCPM) por quanto é visto (viewability). O tamanho é o volume de impressões. Clique num bloco para filtrar os relatórios.</p></div></div>
        <div class="an-mat"><svg viewBox="0 0 ${W} ${H}" class="an-svg" role="img" aria-label="Matriz de eCPM por viewability dos blocos">${g}</svg>
        <div class="an-grupos">${Object.entries(grupos).filter(([,v])=>v.length).map(([k,v])=>`<div class="an-g ${k}"><b><i></i>${QD[k][0]} (${v.length})</b><span class="note">${QD[k][1]}</span><span class="an-gl">${v.map(({l,k:n})=>`<button class="linkbtn" data-anbloco="${esc(X.blocos[l.b])}"><em>${n+1}</em>${esc(l.nome)}</button> <small>${brl(l.ecpm)} · ${pct(l.va,0)}</small>`).join("<br>")}</span></div>`).join("")}</div></div>
        ${D.linhas.length > pts.length ? `<p class="note">Mostrando os ${pts.length} blocos de maior receita${todosSel ? "" : " da seleção"} com viewability medida.</p>` : ""}</div>`;
    }
  }

  /* regras de preço */
  const E = ESTRAT[P.estrat] ? P.estrat : "equilibrada";
  const CEN = Object.fromEntries(Object.keys(ESTRAT).map(k => [k, cenario(X, D.linhas, k, P)]));
  const cen = CEN[E], pisos = cen.itens, prevTot = cen.sem;
  const tabPiso = `<div class="tablebox"><table class="an-tab"><thead><tr><th>Bloco</th><th class="num">eCPM: últ. 4 sem. (mediana)</th><th class="num">eCPM previsto</th><th class="num">Piso sugerido</th><th class="num">Faixa para teste</th><th class="num">Dias abaixo do piso*</th><th class="num">Receita sem mudança: 7 dias</th><th class="num">Receita com o piso: 7 dias</th><th class="num">Variação</th><th>Observação</th></tr></thead><tbody>
    ${pisos.filter(({p}) => !p.insuf).map(x => { const {l,p} = x; return `<tr><td>${esc(l.nome)}</td><td class="num">${brl(p.ecpm4)}</td><td class="num">${brl(p.ecpmPrev)}</td><td class="num"><b>${brl(p.piso)}</b></td><td class="num">${brl(p.min)} a ${brl(p.max)}</td><td class="num">${pct(p.abaixo,0)}</td><td class="num">${brl(p.prev.r)}</td><td class="num">${brl(x.com7)}</td><td class="num ${x.im.g>0.001?"pos":x.im.g<-0.001?"neg":""}">${var_(x.im.g)}</td>
      <td class="note">${[l.status==="descarte" && "Avalie o descarte antes de definir piso", p.ajusteVA && "Piso reduzido em 10% pela viewability baixa", p.prev.fator>1.03 && "Tendência de alta", p.prev.fator<0.97 && "Tendência de queda"].filter(Boolean).join(" · ")}</td></tr>`; }).join("")}
  </tbody></table></div>`;

  /* receita deixada na mesa: solicitações não preenchidas × eCPM do próprio bloco */
  const META_OPC = [0.7, 0.85, 1], metaFill = META_OPC.includes(+P.metaFill) ? +P.metaFill : 0.85;
  let mesaHtml = "", mesa = null;
  if(X.temQ){
    const lm = sel.map(b => { const a = agg(X, [b], w.j0, w.j1); if(!a.qok || !a.i || !a.q) return null; const ecpm = a.r/a.i*1000, fill = a.i/a.q, extra = Math.max(0, metaFill*a.q - a.i); return {b, nome:X.nomes[b], a, ecpm, fill, extra, pot: extra*ecpm/1000}; }).filter(Boolean).sort((x,y)=>y.pot-x.pot);
    const potTot = lm.reduce((s,x)=>s+x.pot,0), naoPre = lm.reduce((s,x)=>s+Math.max(0,x.a.q-x.a.i),0), solic = lm.reduce((s,x)=>s+x.a.q,0), potMes = w.n ? potTot/w.n*30 : 0;
    const comPot = lm.filter(x=>x.pot>0), top2 = comPot.slice(0,2), share2 = potTot ? top2.reduce((s,x)=>s+x.pot,0)/potTot : 0;
    mesa = {potTot, potMes, top2, share2};
    const mx = comPot.length ? comPot[0].pot : 1;
    mesaHtml = `<div class="panel section"><h3>Receita deixada na mesa</h3>
      <div class="an-dsem" role="group" aria-label="Meta de preenchimento"><span class="an-rot">Se o preenchimento chegasse a</span>${META_OPC.map(m=>`<button class="btn sm" data-anmeta="${m}" aria-pressed="${m===metaFill}">${m===1?"100% (teto)":pct(m,0)}</button>`).join("")}</div>
      ${potTot > 0 ? `<p class="an-leitura">Com preenchimento de ${pct(metaFill,0)}, ${todosSel ? "os blocos" : "os blocos selecionados"} teriam rendido mais <b>${brl(potTot)}</b> no período, cerca de <b>${brl(potMes)} por mês</b>.${top2.length ? ` ${top2.map(x=>`<b>${esc(x.nome)}</b>`).join(" e ")} concentra${top2.length>1?"m":""} ${pct(share2,0)} desse potencial.` : ""}</p>` : `<p class="an-leitura">Todos os blocos já estão com preenchimento de ${pct(metaFill,0)} ou mais no período.</p>`}
      <div class="cards an-kpis">
        <div class="card"><span class="k">Solicitações não preenchidas</span><span class="v">${num(naoPre)}</span><span class="note">${pct(solic ? naoPre/solic : null,0)} das solicitações do período</span></div>
        <div class="card an-dest"><span class="k">Receita potencial no período</span><span class="v">${brl(potTot)}</span><span class="note">${w.n} dias, ao eCPM de cada bloco${cur.r ? ` · ${pct(potTot/cur.r,0)} sobre a receita` : ""}</span></div>
        <div class="card"><span class="k">Por mês</span><span class="v">${brl(potMes)}</span><span class="note">média do período × 30 dias</span></div>
        ${comPot.length ? `<div class="card"><span class="k">Onde está a maior oportunidade</span><span class="v an-v-txt" title="${esc(comPot[0].nome)}">${esc(comPot[0].nome)}</span><span class="note">${brl(comPot[0].pot)} · preenchimento de ${pct(comPot[0].fill,0)}</span></div>` : ""}
      </div>
      ${comPot.length ? `<div class="tablebox"><table class="an-tab an-mesa"><thead><tr><th>Bloco</th><th class="num">Solicitações</th><th class="num">Preench.</th><th class="num">eCPM</th><th>Potencial no período</th><th>O que fazer</th></tr></thead><tbody>
        ${comPot.slice(0,8).map(x=>`<tr><td><button class="linkbtn" data-anbloco="${esc(X.blocos[x.b])}">${esc(x.nome)}</button></td><td class="num">${num(x.a.q)}</td><td class="num">${pilFill(x.fill)}</td><td class="num">${brl(x.ecpm)}</td>
          <td><div class="an-pbar"><i style="width:${Math.max(2, x.pot/mx*100).toFixed(1)}%"></i><span>${brl(x.pot)}</span></div></td><td class="note">${x.fill<0.7 ? "Revisar o piso e abrir para mais demanda (Open Bidding)" : x.fill<0.85 ? "Testar um piso um pouco menor" : "Perto da meta: ajuste fino de piso"}</td></tr>`).join("")}
      </tbody></table></div>${comPot.length>8?`<p class="note">Mostrando os 8 blocos de maior potencial, de ${comPot.length}.</p>`:""}` : ""}
      <p class="note">Estimativa: impressões que faltam para o preenchimento chegar à meta, vendidas ao eCPM médio do próprio bloco no período. Na prática, a demanda extra costuma pagar menos que a média: use o número como o tamanho da oportunidade, não como receita garantida. Melhorar o preenchimento passa por mais demanda (Open Bidding, novos compradores) e por pisos ajustados.</p></div>`;
  }

  /* projeção do mês: acumulado até o último dia da base + média dos mesmos dias da semana nas últimas 4 semanas */
  const jU = X.dias.length-1, dU = X.dias[jU], mesU = dU.slice(0,7), [anoU, mU] = mesU.split("-").map(Number);
  const diasMes = new Date(Date.UTC(anoU, mU, 0)).getUTCDate(), diaU = +dU.slice(8);
  const jMes0 = X.pos[mesU + "-01"] ?? 0, mesParcial = X.pos[mesU + "-01"] == null;
  const recDia = j => { const a = agg(X, sel, j, j); return a.dias ? a.r : null; };
  const acumMes = []; { let s = 0; for(let d=1; d<=diaU; d++){ const j = X.pos[`${mesU}-${String(d).padStart(2,"0")}`]; if(j!=null) s += recDia(j)||0; acumMes.push(s); } }
  const mtd = acumMes[acumMes.length-1] || 0;
  const estDs = {}; for(const ds of ORDEM_SEM){ const v = []; for(let j=jU; j>=0 && v.length<4; j--) if(X.dsem[j]===ds){ const r = recDia(j); if(r!=null) v.push(r); } estDs[ds] = v.length ? v.reduce((a,b)=>a+b,0)/v.length : 0; }
  const festas = mU===12 && diaU < 24, fatorDia = d => mU===12 && d>=24 ? 0.85 : 1;   // fim de ano: queda típica a partir do dia 24
  const projAcum = [...acumMes]; { let s = mtd; for(let d=diaU+1; d<=diasMes; d++){ s += estDs[dataDe(`${mesU}-${String(d).padStart(2,"0")}`).getUTCDay()] * fatorDia(d); projAcum.push(s); } }
  const projMes = projAcum[projAcum.length-1], fechado = diaU === diasMes;
  const pmDate = new Date(Date.UTC(anoU, mU-2, 1)), mesP = isoDe(pmDate).slice(0,7), diasMesP = new Date(Date.UTC(anoU, mU-1, 0)).getUTCDate();
  const jP0 = X.pos[mesP + "-01"], jP1 = X.pos[`${mesP}-${String(diasMesP).padStart(2,"0")}`];
  const acumP = []; if(jP0!=null && jP1!=null){ let s = 0; for(let d=1; d<=diasMesP; d++){ const j = X.pos[`${mesP}-${String(d).padStart(2,"0")}`]; if(j!=null) s += recDia(j)||0; acumP.push(s); } }
  const totP = acumP.length ? acumP[acumP.length-1] : null, mtdP = acumP.length ? acumP[Math.min(diaU, acumP.length)-1] : null;
  const MESES_N = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
  const nomeMes = MESES_N[mU-1], nomeMesP = MESES_N[pmDate.getUTCMonth()];
  const dProj = totP ? projMes/totP - 1 : null, dMtd = mtdP ? mtd/mtdP - 1 : null;
  const metaMes = P.metas && +P.metas[mesU] > 0 ? +P.metas[mesU] : null;
  const cap = t => t[0].toUpperCase()+t.slice(1);
  const faltam = diasMes - diaU, ritmo = metaMes && !fechado && faltam && mtd < metaMes ? (metaMes - mtd)/faltam : null, mediaDia = diaU ? mtd/diaU : null;
  const difMeta = metaMes ? projMes - metaMes : null;
  let leitFech = fechado ? `${cap(nomeMes)} fechou em <b>${brl(mtd)}</b>` : `${cap(nomeMes)} deve fechar em <b>${brl(projMes)}</b>`;
  leitFech += dProj!=null ? `, <b class="${dProj>=0?"pos":"neg"}">${var_(dProj)}</b> sobre ${nomeMesP} (${brl(totP)}).` : ".";
  if(metaMes){
    leitFech += difMeta >= 0 ? ` No ritmo atual, ${fechado ? "a meta foi batida" : "a meta é batida"} com folga de <b class="pos">${brl(difMeta)}</b>.` : ` No ritmo atual, ${fechado ? "o mês ficou" : "o mês fecha"} <b class="neg">${brl(-difMeta)} abaixo da meta</b>${ritmo ? `: para chegar lá, a receita precisa ser de ${brl(ritmo)} por dia, contra ${brl(mediaDia)} de média até agora` : ""}.`;
    if(difMeta < 0 && !fechado && mesa && mesa.top2.length){ const v = mesa.top2.reduce((s,x)=>s+x.pot,0)/w.n*faltam;
      leitFech += ` Recuperar a receita deixada na mesa em ${mesa.top2.map(x=>`<b>${esc(x.nome)}</b>`).join(" e ")} renderia cerca de <b>${brl(v)}</b> até o fim do mês${v < -difMeta ? ": ajuda, mas não fecha a diferença sozinho. Vale buscar campanha direta para os últimos dias ou revisar a meta" : ", o suficiente para fechar a diferença"}.`; }
  } else if(!fechado && dMtd!=null) leitFech += ` Até o dia ${diaU}, a receita está ${var_(dMtd)} em relação ao mesmo ponto de ${nomeMesP}.`;
  const pR = metaMes ? Math.min(100, mtd/metaMes*100) : 0, pF = metaMes ? Math.min(100, projMes/metaMes*100) : 0;
  const projHtml = `<div class="panel section"><div class="an-h"><div><h3>Fechamento do mês · ${nomeMes}</h3><p class="note">${fechado ? "Mês completo na base." : `Projeção com o padrão de cada dia da semana nas últimas 4 semanas${festas ? " e a queda típica das festas a partir do dia 24" : ""}.`}</p></div>
      <label class="an-meta">Meta de ${nomeMes}<input class="in" id="an-meta-mes" inputmode="decimal" placeholder="R$ 0" value="${metaMes ? brl(metaMes) : ""}"></label></div>
    <p class="an-leitura">${leitFech}</p>
    <div class="cards an-kpis">
      <div class="card"><span class="k">Realizado até ${fmtDc(dU)}</span><span class="v">${brl(mtd)}</span>${metaMes ? `<span class="note">${pct(mtd/metaMes,0)} da meta · ${pct(diaU/diasMes,0)} do mês</span>` : dMtd!=null?`<span class="an-delta ${dMtd>=0?"up":"down"}">${var_(dMtd)} vs mesmo ponto de ${nomeMesP}</span>`:""}</div>
      <div class="card an-dest"><span class="k">${fechado ? "Total do mês" : "Projeção de fechamento"}</span><span class="v">${brl(projMes)}</span>${metaMes ? `<span class="an-delta ${difMeta>=0?"up":"down"}">${difMeta>=0?"acima":"abaixo"} da meta em ${brl(Math.abs(difMeta))}</span>` : dProj!=null?`<span class="an-delta ${dProj>=0?"up":"down"}">${var_(dProj)} vs ${nomeMesP}</span>`:""}</div>
      ${ritmo!=null ? `<div class="card"><span class="k">Ritmo necessário</span><span class="v">${brl(ritmo)}/dia</span><span class="note">média até agora: ${brl(mediaDia)}/dia</span></div>` : ""}
      <div class="card"><span class="k">${cap(nomeMesP)} (mês completo)</span><span class="v">${totP!=null ? brl(totP) : "—"}</span>${totP==null?`<span class="note">mês fora da base</span>`:""}</div>
      ${fechado || ritmo!=null ? "" : `<div class="card"><span class="k">Faltam ${faltam} dias</span><span class="v">${brl(projMes-mtd)}</span><span class="note">receita estimada até o fim do mês</span></div>`}
    </div>
    ${metaMes ? `<div class="an-prog" role="img" aria-label="Realizado ${pct(mtd/metaMes,0)} da meta; projeção ${pct(projMes/metaMes,0)}"><div><i style="width:${pR.toFixed(1)}%"></i>${fechado?"":`<b style="left:${pF.toFixed(1)}%"></b>`}</div><span class="note">Barra: realizado${fechado?"":" · marcador: projeção de fechamento"} · fim da barra: meta${projMes>metaMes?" (projeção acima da meta)":""}</span></div>` : `<p class="note">Defina a meta do mês para acompanhar o ritmo necessário e o progresso.</p>`}
    <div class="an-chart an-chart-sm"><canvas id="an-ch-proj" aria-label="Receita acumulada no mês"></canvas></div>
    <p class="note">${mesParcial ? "A base começa no meio do mês: o acumulado conta só os dias importados. " : ""}Considera os blocos e o dispositivo filtrados acima, independentemente do período escolhido. A meta fica salva neste navegador, para este publisher.</p></div>`;

  /* resumo do período */
  const resumo = [];
  { const rDia = cur.dias ? cur.r/cur.dias : null, rDiaA = ant && ant.dias >= w.n*0.5 ? ant.r/ant.dias : null, vr = rDia && rDiaA ? rDia/rDiaA - 1 : null;
    let motor = "";
    if(vr!=null && Math.abs(vr) >= 0.01 && sel.length > 1){
      const dl = sel.map(b => { const c1 = agg(X,[b],w.j0,w.j1), c0 = agg(X,[b],w.ant.j0,w.ant.j1); return {b, d: (c1.dias?c1.r/w.n:0) - (c0.dias?c0.r/w.n:0)}; }).sort((a,b)=> vr>=0 ? b.d-a.d : a.d-b.d)[0];
      if(dl && (vr>=0 ? dl.d>0 : dl.d<0)) motor = `, ${vr>=0 ? "puxada" : "pressionada"} por <b>${esc(X.nomes[dl.b])}</b> (${dl.d>=0?"+":"−"}${brl(Math.abs(dl.d))} por dia)`;
    }
    resumo.push(`A receita foi de <b>${brl(cur.r)}</b> em ${w.n} dias${vr!=null ? `, <b class="${vr>=0?"pos":"neg"}">${var_(vr)}</b> por dia sobre o período anterior` : ""}${motor}.`); }
  resumo.push(fechado ? `${nomeMes[0].toUpperCase()+nomeMes.slice(1)} fechou em <b>${brl(mtd)}</b>${dProj!=null ? ` (${var_(dProj)} sobre ${nomeMesP})` : ""}.` : `${nomeMes[0].toUpperCase()+nomeMes.slice(1)} deve fechar em <b>${brl(projMes)}</b>${dProj!=null ? `, <b class="${dProj>=0?"pos":"neg"}">${var_(dProj)}</b> sobre ${nomeMesP}` : ""}.`);
  if(metaMes) resumo[resumo.length-1] = resumo[resumo.length-1].replace(/\.$/, `, ${difMeta>=0 ? `<b class="pos">${brl(difMeta)} acima</b>` : `<b class="neg">${brl(-difMeta)} abaixo</b>`} da meta de ${brl(metaMes)}.`);
  if(mesa && mesa.potTot > 0) resumo.push(`Com preenchimento de ${pct(metaFill,0)}, haveria cerca de <b>${brl(mesa.potMes)} por mês</b> a mais${mesa.top2.length ? `, ${pct(mesa.share2,0)} disso em ${mesa.top2.map(x=>`<b>${esc(x.nome)}</b>`).join(" e ")}` : ""}.`);
  else if(cen && cen.com > prevTot) resumo.push(`A estratégia ${esc(ESTRAT[E].nome.toLowerCase())} de pisos pode render cerca de <b>${brl((cen.com-prevTot)/7*30)} por mês</b> a mais.`);
  const resumoHtml = `<div class="panel an-resumo"><span class="an-resumo-k">Resumo</span><ul>${resumo.map(t=>`<li>${t}</li>`).join("")}</ul></div>`;

  // seções: no menu lateral (visual 3) cada uma vira uma página; nos demais visuais aparecem todas, em sequência
  box.innerHTML = `<div class="an">${head}
    ${filtros}
    <div class="sl-sec" data-ansec="overview">
    ${resumoHtml}
    ${kpis}
    ${projHtml}
    </div>
    <div class="sl-sec" data-ansec="potencial">
    ${mesaHtml}
    </div>
    <div class="sl-sec" data-ansec="desempenho">
    ${porDisp}
    <div class="panel section"><h3>Linha do tempo · ${esc(MT.nome)}</h3>${chips("anmett", metT, [...MET4, ["imps","Impressões"]])}<div class="an-chart"><canvas id="an-ch-tempo" aria-label="${esc(MT.nome)} por dia"></canvas></div></div>
    </div>
    <div class="sl-sec" data-ansec="sazonalidade">
    <div class="panel section"><h3>Dia da semana: segunda com segunda, terça com terça</h3>${chips("anmets", met, MET4)}${leitura}
      ${tabSem}</div>
    <div class="panel section"><h3>Sazonalidade por bloco</h3>${heat}</div>
    </div>
    <div class="sl-sec" data-ansec="blocos">
    ${matrizHtml}
    <div class="panel section"><h3>Desempenho dos blocos${todosSel ? "" : " selecionados"}</h3>${resumoDes}${tabDes}${todosSel ? "" : `<p class="note">% da receita: participação dentro dos blocos selecionados. A situação de cada bloco continua comparada com todos os blocos do site.</p>`}
      <details class="howto"><summary>Critérios da situação</summary><ul class="an-crit">
        <li><b>Viewability</b> abaixo de ${pct(CRIT.vaBaixa,0)} pesa mais; abaixo de ${pct(CRIT.vaAtencao,0)} pede atenção. Compradores pagam menos por impressões pouco vistas.</li>
        <li><b>Preenchimento</b> abaixo de ${pct(CRIT.fillBaixo,0)}: o bloco gera solicitações que não viram receita.</li>
        <li><b>Poucas impressões:</b> menos de ${pct(CRIT.impsRel,0)} da participação média de um bloco. <b>eCPM baixo:</b> menos da metade da mediana dos blocos (${brl(D.medEcpm)}). <b>Queda:</b> receita diária das últimas 4 semanas ${pct(-CRIT.quedaRec,0)} abaixo das 4 anteriores.</li>
        <li><b>Avaliar descarte:</b> vários sinais juntos num bloco com menos de ${pct(CRIT.receitaPequena,0)} da receita. Tirar esses blocos concentra a demanda nos que sobram e ajuda o leilão a reconhecer o valor real das impressões.</li></ul></details></div>
    </div>
    <div class="sl-sec" data-ansec="pisos">
    <div class="panel section"><h3>Regras de preço sugeridas</h3>
      <div class="an-estrat" role="radiogroup" aria-label="Estratégia">${Object.entries(ESTRAT).map(([k,e])=>`<button class="btn sm" data-anestrat="${k}" aria-pressed="${k===E}">${e.nome} <span class="an-g">${var_(CEN[k].g)}</span></button>`).join("")}<span class="note">${esc(ESTRAT[E].txt)}.</span></div>
      <div class="cards an-kpis an-cen">
        <div class="card"><span class="k">Sem mudança · próximos 7 dias</span><span class="v">${brl(prevTot)}</span></div>
        <div class="card"><span class="k">Com a estratégia ${esc(ESTRAT[E].nome.toLowerCase())}</span><span class="v">${brl(cen.com)}</span></div>
        <div class="card"><span class="k">Crescimento estimado</span><span class="v ${cen.g>0.001?"pos":cen.g<-0.001?"neg":""}">${var_(cen.g)}</span><span class="note">${cen.com-prevTot>=0?"+":"−"}${brl(Math.abs(cen.com-prevTot))} em 7 dias · cerca de ${cen.com-prevTot>=0?"+":"−"}${brl(Math.abs(cen.com-prevTot)/7*30)} por mês</span></div>
        <div class="card"><span class="k">Impressões vendidas</span><span class="v">${var_(-cen.perdas)}</span><span class="note">impressões abaixo do piso que deixam de ser vendidas</span></div>
      </div>
      <details class="howto"><summary>Premissas da estimativa (${esc(ESTRAT[E].nome.toLowerCase())}): ${cen.pr.rec}% recompradas pelo piso · ${cen.pr.elev}% de aumento do eCPM</summary>
        <div class="fields"><label>Impressões abaixo do piso que passam a ser compradas pelo valor do piso (%)<input type="number" min="0" max="100" step="5" data-anprem="rec" value="${cen.pr.rec}"></label>
          <label>Aumento do eCPM nos dias em que o preço já fica acima do piso (%)<input type="number" min="0" max="50" step="1" data-anprem="elev" value="${cen.pr.elev}"></label></div>
        <p class="note">A estimativa refaz as últimas 8 semanas dia a dia: nos dias em que o eCPM do bloco ficou abaixo do piso, parte das impressões passa a ser comprada pelo piso e o resto deixa de ser vendido; nos outros dias, o eCPM sobe pela premissa de aumento. A variação de cada bloco é aplicada à previsão dos próximos 7 dias. São premissas iniciais: depois do primeiro teste A/B no GAM, ajuste os dois números com o resultado real.</p>
        <button class="btn sm" id="an-prem-padrao">Voltar às premissas padrão</button></details>
      ${tabPiso}
      ${pisos.some(x=>x.p.insuf) ? `<p class="note">${pisos.filter(x=>x.p.insuf).length} bloco(s) sem entrega suficiente nas últimas 8 semanas (mínimo de 14 dias) ficaram de fora.</p>` : ""}
      ${todosSel ? "" : `<p class="note">Estimativa calculada só com os ${idxSel.length} blocos selecionados.</p>`}
      <p class="note">*Dias abaixo do piso: em quantos dias das últimas 8 semanas o eCPM médio do bloco ficou abaixo do piso sugerido. A previsão usa os mesmos dias da semana das últimas 6 semanas (mais peso para os recentes) e a tendência das últimas 8 semanas. O piso vem da distribuição do eCPM diário de cada bloco, na mesma moeda e base de receita da planilha.</p>
      <p class="note">O relatório diário mostra o preço médio, não cada lance do leilão. Por isso o piso é um ponto de partida: aplique como regra de preço unificada no GAM em um teste A/B de duas semanas, importe os novos dados e compare receita e preenchimento antes de estender para todo o tráfego.</p></div>
    </div>
  </div>`;

  /* gráficos */
  const labels = X.dias.slice(w.j0, w.j1+1).map(fmtDc);
  const mm7 = serieT.map((_,i) => { const v = serieT.slice(Math.max(0,i-6), i+1).filter(x=>x!=null); return i>=6 && v.length>=4 ? v.reduce((a,b)=>a+b,0)/v.length : null; });
  const ac = cor("--accent","#2E7D4F"), acs = cor("--accent-strong","#1F6B45");
  const tick = {callback: fmtEixo(met)}, tip = {callbacks:{label: it => `${it.dataset.label}: ${M.fmt(it.parsed.y)}`}};
  const tickT = {callback: fmtEixo(metT)}, tipT = {callbacks:{label: it => `${it.dataset.label}: ${MT.fmt(it.parsed.y)}`}};
  grafico("an-ch-tempo", {type:"line", data:{labels, datasets:[
    {label:"Diário", data:serieT, borderColor:ac, backgroundColor:ac, borderWidth:1.5, pointRadius:0, pointHoverRadius:4, spanGaps:false},
    {label:"Média de 7 dias", data:mm7, borderColor:"#3B4B42", backgroundColor:"#3B4B42", borderWidth:2, borderDash:[5,4], pointRadius:0, pointHoverRadius:4}]},
    options:{plugins:{tooltip:tipT}, scales:{y:{ticks:tickT}}}});
  { const L = Array.from({length: Math.max(diasMes, acumP.length)}, (_,i) => String(i+1));
    const real = L.map((_,i) => i < acumMes.length ? acumMes[i] : null);
    const proj = fechado ? [] : L.map((_,i) => i >= acumMes.length-1 && i < projAcum.length ? projAcum[i] : null);
    const dsP = [{label:nomeMes[0].toUpperCase()+nomeMes.slice(1), data:real, borderColor:ac, backgroundColor:ac, borderWidth:2.5, pointRadius:0, pointHoverRadius:4}];
    if(!fechado) dsP.push({label:"Projeção", data:proj, borderColor:acs, backgroundColor:acs, borderWidth:2, borderDash:[6,5], pointRadius:0, pointHoverRadius:4});
    if(metaMes) dsP.push({label:"Meta", data:L.slice(0,diasMes).map(()=>metaMes), borderColor:cor("--bad","#B4313B"), backgroundColor:cor("--bad","#B4313B"), borderWidth:1.5, borderDash:[6,4], pointRadius:0, pointHoverRadius:0});
    if(acumP.length) dsP.push({label:nomeMesP[0].toUpperCase()+nomeMesP.slice(1), data:L.map((_,i)=>i<acumP.length?acumP[i]:null), borderColor:"#9AA39C", backgroundColor:"#9AA39C", borderWidth:1.5, pointRadius:0, pointHoverRadius:4});
    grafico("an-ch-proj", {type:"line", data:{labels:L, datasets:dsP}, options:{plugins:{tooltip:{callbacks:{title: it => `Dia ${it[0].label}`, label: it => `${it.dataset.label}: ${brl(it.parsed.y)}`}}}, scales:{x:{title:{display:true, text:"Dia do mês"}}, y:{beginAtZero:true, ticks:{callback: fmtEixo("receita")}}}}}); }
  const ps = porDs[+P.dsem] || [], ls = linhasSem.find(l=>l.ds===+P.dsem);
  if(false) grafico("an-ch-sem", {type:"line", data:{labels:ps.map(x=>fmtDc(x.dia)), datasets:[
    {label:DSEM[+P.dsem], data:ps.map(x=>x.v), borderColor:acs, backgroundColor:acs, borderWidth:2, pointRadius:4, pointHoverRadius:6},
    {label:`Média das ${DSEM[+P.dsem].toLowerCase()}s`, data:ps.map(()=>ls && ls.media), borderColor:"#8A968F", backgroundColor:"#8A968F", borderWidth:1.5, borderDash:[4,4], pointRadius:0}]},
    options:{plugins:{tooltip:tip}, scales:{y:{ticks:tick}}}});
  ligar(box, pid, c, {X, w, D, pisos, linhasSem, met, E, sel, P, cen});
}

function ligar(box, pid, c, dados){
  const on = (id, fn) => { const el = document.getElementById(id); if(el) el.onclick = fn; };
  ligarAuto(box, pid);
  const fi = $("#an-file"); if(fi) fi.onchange = async e => { const f = e.target.files[0]; e.target.value = ""; if(!f) return; st.msg = ""; st.imp = {arquivo:f.name, lendo:true}; try{ st.imp = await lerPlanilha(f); }catch(err){ st.imp = {arquivo:f.name, erro:"Não consegui ler o arquivo. Exporte em CSV ou Excel e tente de novo."}; } refazer(); };
  on("an-cancelar", () => { st.imp = null; refazer(); });
  on("an-gravar", async () => {
    const btn = $("#an-gravar"); btn.disabled = true; btn.textContent = "Salvando…";
    try{ const cv = converter(st.imp); const base = mesclar(c.status==="ok" ? c.base : null, cv.regs, st.imp.modo==="substituir", st.imp.arquivo);
      await gravar(pid, base); st.msg = `Base atualizada: ${num(cv.regs.length)} registros importados de ${st.imp.arquivo}.`; st.imp = null; }
    catch(err){ st.msg = "Não foi possível salvar a base. " + (/row-level|permission|policy/i.test(String(err && err.message)) ? "Só administradores importam dados." : /too large|payload/i.test(String(err && err.message)) ? "O arquivo é grande demais para uma importação; divida o período." : "Tente de novo."); }
    refazer();
  });
  on("an-apagar", () => { st.confirmaApagar = true; refazer(); });
  on("an-apagar-nao", () => { st.confirmaApagar = false; refazer(); });
  on("an-apagar-sim", async () => { try{ await apagar(pid); st.msg = "Base apagada."; }catch(e){ st.msg = "Não foi possível apagar a base agora."; } st.confirmaApagar = false; refazer(); });
  box.querySelectorAll("[data-ancol]").forEach(el => el.onchange = () => { st.imp.cols[el.dataset.ancol] = +el.value; refazer(); });
  box.querySelectorAll('input[name="an-modo"]').forEach(el => el.onchange = () => { st.imp.modo = el.value; });
  if(!dados) return;
  const P = dados.P, salvar = () => { salvarPrefs(pid, P); render(box); };
  box.querySelectorAll("[data-anp]").forEach(el => el.onchange = () => {
    const k = el.dataset.anp; if((k==="ini" || k==="fim") && !el.value) return;
    if(k==="periodo" && el.value==="pers" && !P.ini){ const X = dados.X; P.ini = X.dias[dados.w.j0]; P.fim = X.dias[dados.w.j1]; }
    P[k] = el.value;
    // ao mudar uma das datas, mantém o intervalo dentro do limite movendo a outra
    if((k==="ini" || k==="fim") && P.ini && P.fim){ const d = (dataDe(P.fim) - dataDe(P.ini))/86400000 + 1;
      if(d > MAX_PERS){ if(k==="ini") P.fim = somaDias(P.ini, MAX_PERS-1); else P.ini = somaDias(P.fim, -(MAX_PERS-1)); } }
    salvar(); });
  box.querySelectorAll("[data-andsem]").forEach(el => el.onclick = () => { P.dsem = +el.dataset.andsem; salvar(); });
  box.querySelectorAll("[data-anmett]").forEach(el => el.onclick = () => { P.metrica = el.dataset.anmett; salvar(); });
  box.querySelectorAll("[data-anmets]").forEach(el => el.onclick = () => { P.metSem = el.dataset.anmets; salvar(); });
  box.querySelectorAll("[data-anheat]").forEach(el => el.onclick = () => { P.metHeat = el.dataset.anheat; salvar(); });
  const mi = $("#an-meta-mes"); if(mi) mi.onchange = () => { const t = mi.value.replace(/[^\d,.]/g,""); const v = +(t.includes(",") ? t.replace(/\./g,"").replace(",",".") : t.replace(/\.(?=\d{3}(\D|$))/g,""));
    const mes = dados.X.dias[dados.X.dias.length-1].slice(0,7); P.metas = P.metas || {}; if(v > 0) P.metas[mes] = v; else delete P.metas[mes]; salvar(); };
  box.querySelectorAll("[data-anmeta]").forEach(el => el.onclick = () => { P.metaFill = +el.dataset.anmeta; salvar(); });
  box.querySelectorAll("[data-anprem]").forEach(el => el.onchange = () => { const v = Math.max(0, +el.value||0); P.prem = P.prem || {}; P.prem[dados.E] = {...premissas(P, dados.E), [el.dataset.anprem]: el.dataset.anprem==="rec" ? Math.min(100, v) : Math.min(50, v)}; salvar(); });
  on("an-prem-padrao", () => { if(P.prem) delete P.prem[dados.E]; salvar(); });
  box.querySelectorAll("[data-anestrat]").forEach(el => el.onclick = () => { P.estrat = el.dataset.anestrat; salvar(); });
  box.querySelectorAll("[data-andisp]").forEach(el => el.onclick = () => { P.disp = el.dataset.andisp; salvar(); });
  box.querySelectorAll("[data-anbloco]").forEach(el => el.onclick = () => { P.blocos = [el.dataset.anbloco]; salvarPrefs(pid, P); render(box); window.scrollTo({top:0, behavior:"smooth"}); });
  /* seleção de vários blocos: marca, busca e aplica de uma vez */
  const ms = $("#an-msel");
  if(ms){
    const ops = [...ms.querySelectorAll(".an-msel-op")], cks = () => ops.map(o => o.querySelector("input"));
    const conta = () => { const n = cks().filter(c=>c.checked).length; $("#an-msel-cont").textContent = n ? `${n} marcado${n>1?"s":""}` : "nenhum marcado = todos"; };
    const busca = $("#an-msel-busca");
    busca.oninput = () => { const q = norm(busca.value); ops.forEach(o => o.hidden = !!q && !o.dataset.nome.includes(q)); };
    ms.addEventListener("change", e => { if(e.target.type==="checkbox") conta(); });
    on("an-msel-marcar", () => { ops.filter(o=>!o.hidden).forEach(o => o.querySelector("input").checked = true); conta(); });
    on("an-msel-limpar", () => { cks().forEach(c => c.checked = false); conta(); });
    on("an-msel-todos", () => { P.blocos = []; salvar(); });
    on("an-msel-aplicar", () => { P.blocos = cks().filter(c=>c.checked).map(c=>c.value); salvar(); });
    ms.addEventListener("toggle", () => { if(ms.open){ conta(); busca.focus(); } });
    if(!st.mselFora){ st.mselFora = true; document.addEventListener("click", e => { const m = document.getElementById("an-msel"); if(m && m.open && !m.contains(e.target)) m.open = false; }); }
    ms.addEventListener("keydown", e => { if(e.key==="Escape"){ ms.open = false; ms.querySelector("summary").focus(); } if(e.key==="Enter" && e.target===busca){ e.preventDefault(); $("#an-msel-marcar").click(); } });
  }
  on("an-xlsx", () => exportar(ctx.pub(), dados).catch(() => { st.msg = "Não foi possível gerar o Excel agora."; render(box); }));
}

/* ---------- Excel ---------- */
async function exportar(pub, R){
  const {X, w, D, pisos, linhasSem, E} = R;
  const wb = new ExcelJS.Workbook(); wb.creator = "SmarTree";
  const acc = (cor("--accent","#2E7D4F").replace("#","").toUpperCase()), ink = "FF1A1A1A";
  const head = ws => { const r = ws.getRow(ws.lastRow ? ws.lastRow.number : 1); r.font = {bold:true, color:{argb:"FFFFFFFF"}}; r.fill = {type:"pattern", pattern:"solid", fgColor:{argb:"FF"+acc}}; r.alignment = {vertical:"middle"}; r.height = 20; };
  const MONEY = '"R$" #,##0.00', INT = '#,##0', PC = '0.0%';
  const cab = (ws, titulo) => { ws.addRow([titulo]).font = {bold:true, size:14, color:{argb:ink}}; ws.addRow([`${pub.nome} · ${fmtD(X.dias[w.j0])} a ${fmtD(X.dias[w.j1])}${R.P && R.P.disp!=="todos" ? " · " + DISP[R.P.disp] : ""}${R.sel && R.sel.length < X.B ? " · blocos: " + R.sel.map(b=>X.nomes[b]).join(", ") : ""}`]).font = {color:{argb:"FF5E6857"}}; ws.addRow([]); };
  const fmtCols = (ws, fmts) => fmts.forEach((f,i) => { if(f) ws.getColumn(i+1).numFmt = f; });

  const w1 = wb.addWorksheet("Blocos", {views:[{showGridLines:false, state:"frozen", ySplit:4}]}); cab(w1, "Desempenho dos blocos");
  w1.addRow(["Bloco","Receita","% da receita","Impressões","eCPM","Viewability","Preenchimento","Receita/dia últ. 4 sem. vs 4 anteriores","Situação","Motivos"]); head(w1);
  for(const l of D.linhas) w1.addRow([l.nome, l.a.r, l.shareR, l.a.i, l.ecpm, l.va, l.fill, l.tend, STATUS[l.status][1], l.motivos.map(m=>m.t).join(" · ")]);
  fmtCols(w1, [null, MONEY, PC, INT, MONEY, PC, PC, PC]); w1.columns.forEach((c,i)=>c.width = [42,16,13,16,12,13,15,22,18,60][i]);

  const w2 = wb.addWorksheet("Dia da semana", {views:[{showGridLines:false}]}); cab(w2, `Dia da semana · ${METRICAS[R.met].nome}`);
  w2.addRow(["Dia","Média no período","vs média de todos os dias","Último","Data do último","Último vs 4 anteriores","Tendência por semana"]); head(w2);
  const fm = R.met==="receita"||R.met==="ecpm" ? MONEY : R.met==="imps" ? INT : PC;
  for(const l of linhasSem) w2.addRow([DSEM[l.ds], l.media, l.idx, l.ult ? l.ult.v : null, l.ult ? fmtD(l.ult.dia) : "", l.vsM4, l.tend]);
  fmtCols(w2, [null, fm, PC, fm, null, PC, PC]); w2.columns.forEach((c,i)=>c.width = [14,18,22,16,14,22,20][i]);

  const w3 = wb.addWorksheet("Regras de preço", {views:[{showGridLines:false}]}); cab(w3, `Regras de preço sugeridas · estratégia ${ESTRAT[E].nome.toLowerCase()}`);
  w3.addRow(["Bloco","eCPM últ. 4 sem. (mediana)","eCPM previsto","Piso sugerido","Faixa de teste: mínimo","Faixa de teste: máximo","Dias abaixo do piso (8 sem.)","Receita sem mudança 7 dias","Receita com o piso 7 dias","Variação"]); head(w3);
  for(const x of pisos.filter(x=>!x.p.insuf)){ const {l,p} = x; w3.addRow([l.nome, p.ecpm4, p.ecpmPrev, p.piso, p.min, p.max, p.abaixo, p.prev.r, x.com7, x.im.g]); }
  const cenR = R.cen; w3.addRow(["Total", null, null, null, null, null, null, cenR.sem, cenR.com, cenR.g]).font = {bold:true};
  w3.addRow([`Premissas: ${cenR.pr.rec}% das impressões abaixo do piso compradas pelo piso; ${cenR.pr.elev}% de aumento do eCPM nos dias acima do piso. Impressões vendidas: ${var_(-cenR.perdas)}.`]).font = {italic:true, color:{argb:"FF5E6857"}};
  fmtCols(w3, [null, MONEY, MONEY, MONEY, MONEY, MONEY, PC, MONEY, MONEY, PC]); w3.columns.forEach((c,i)=>c.width = [42,22,15,15,20,20,22,22,22,12][i]);
  w3.addRow([]); w3.addRow(["Ponto de partida: aplique como regra de preço unificada no GAM em teste A/B por duas semanas e compare receita e preenchimento antes de estender."]).font = {italic:true, color:{argb:"FF5E6857"}};

  const w4 = wb.addWorksheet("Base diária", {views:[{showGridLines:false, state:"frozen", ySplit:4}]}); cab(w4, "Base diária por bloco");
  w4.addRow(["Data","Dia da semana","Bloco","Impressões","Receita","eCPM","Solicitações","Preenchimento","Visíveis","Mensuráveis","Viewability","Cliques"]); head(w4);
  const selX = new Set(R.sel || []); for(let j=w.j0;j<=w.j1;j++) for(let b=0;b<X.B;b++){ const o = X.M[b][j]; if(!o || (selX.size && !selX.has(b))) continue;
    w4.addRow([dataDe(X.dias[j]), DSEM[X.dsem[j]], X.nomes[b], o.i, o.r, o.i ? o.r/o.i*1000 : null, o.q, o.q ? Math.min(1,o.i/o.q) : null, o.v, o.m, o.m ? o.v/o.m : null, o.c]); }
  fmtCols(w4, ["dd/mm/yyyy", null, null, INT, MONEY, MONEY, INT, PC, INT, INT, PC, INT]); w4.columns.forEach((c,i)=>c.width = [12,14,42,14,14,10,14,14,14,14,12,10][i]);
  w4.autoFilter = {from:{row:4, column:1}, to:{row:4, column:12}};

  const buf = await wb.xlsx.writeBuffer();
  await ctx.salvar(`Analise de receita ${pub.nome} ${X.dias[w.j0]} a ${X.dias[w.j1]}.xlsx`, buf);
}

return {render, renderConfig, scriptGAS, carregar, recarregar: pid => carregar(pid, true), limpar: () => { st.imp = null; st.msg = ""; st.confirmaApagar = false; limparGraficos(); }};
};
