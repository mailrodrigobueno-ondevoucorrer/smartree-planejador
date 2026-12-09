/* SmarTree · módulo UX (Validador de posições)
   O publisher arrasta formatos padrão de banner sobre a página e vê na hora se a posição segue as boas práticas:
   verde fica, vermelho volta com o motivo. O plano de posições é salvo por página (tabela ux_planos).
   "Analisar página" chama o serviço de captura (captura.smartree.com.br, Cloudflare Browser Rendering): ele abre a
   página real no computador e no celular, devolve a foto e onde ficam textos, fotos, menus e anúncios atuais.
   Sem análise, a tela mostra uma página de matéria de exemplo com a marca do cliente. */
window.SmarTreeUX = function(ctx){
"use strict";
const {esc} = ctx;
const FORMATOS = [
  {id:"970x250", nome:"Billboard", w:970, h:250}, {id:"728x90", nome:"Super banner", w:728, h:90},
  {id:"300x250", nome:"Retângulo médio", w:300, h:250}, {id:"336x280", nome:"Retângulo grande", w:336, h:280},
  {id:"300x600", nome:"Half page", w:300, h:600}, {id:"160x600", nome:"Arranha-céu", w:160, h:600},
  {id:"320x100", nome:"Banner mobile grande", w:320, h:100}, {id:"320x50", nome:"Banner mobile", w:320, h:50}
];
const fmtDe = id => FORMATOS.find(f => f.id === id);
const CAPTURA_URL = "https://captura.smartree.com.br";
const ROTULO = {menu:"do menu", titulo:"do título", texto:"do texto", imagem:"da imagem", formulario:"do formulário", rodape:"do rodapé", anuncio:"de um anúncio que já existe"};
const fmtQuando = iso => { try{ return new Date(iso).toLocaleString("pt-BR", {day:"2-digit", month:"2-digit", hour:"2-digit", minute:"2-digit"}); }catch(e){ return ""; } };
const PARAS = [
  "A feira de verão ocupou as quatro quadras do centro neste fim de semana e reuniu mais de 200 expositores, entre produtores locais, artesãos e food trucks.",
  "Segundo a associação comercial, o movimento nas lojas do entorno cresceu 35% em relação ao mesmo período do ano passado.",
  "A prefeitura fechou as ruas para carros das 8h às 22h e montou dois palcos com apresentações de música e teatro de rua.",
  "Moradores aprovaram a mudança. \"Dá para andar com as crianças sem pressa\", disse a professora Ana Lúcia, que levou a família no sábado.",
  "A próxima edição já tem data: a primeira semana de março, com a promessa de mais áreas de sombra e pontos de água gratuitos.",
  "Quem quiser expor pode se inscrever no site da associação até o fim do mês. As vagas são limitadas e a seleção prioriza produtores da região."
];
const INICIAL = () => ({desk:[{f:"970x250", zona:"topo"}, {f:"300x250", zona:"sb0"}, {f:"300x250", zona:"p3"}], cel:[{f:"320x50", zona:"topo"}, {f:"300x250", zona:"p2"}]});

// estado por publisher: páginas (url → posições), página atual, dispositivo, planos salvos
const st = {};
const E = () => { const pid = ctx.pubId(); if(!st[pid]) st[pid] = {pagina:"", disp:"desk", planos:{}, caps:{}, salvos:null, msg:"", sujo:false, analisando:false, mostrar:false}; return st[pid]; };
let box = null, k = 1, PW = 1360, arr = null, toastT = null, ro = null;

const limpaUrl = u => String(u||"").trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/[?#].*$/, "").replace(/\/+$/, "");
const paginaPadrao = () => { const d = limpaUrl((ctx.pub()||{}).dominio || "portalexemplo.com.br"); return d || "portalexemplo.com.br"; };
const plano = () => { const e = E(); if(!e.pagina) e.pagina = paginaPadrao(); if(!e.planos[e.pagina]) e.planos[e.pagina] = INICIAL(); return e.planos[e.pagina]; };

async function carregarSalvos(){
  const e = E(), pid = ctx.pubId();
  if(e.salvos || !ctx.sb) { if(!ctx.sb) e.salvos = []; return; }
  e.salvos = "carregando";
  let r; try{ r = await ctx.sb.from("ux_planos").select("id,publisher_id,pagina,posicoes,atualizado_em").eq("publisher_id", pid).order("atualizado_em", {ascending:false}); }catch(err){ r = {error:err}; }
  if(r.error){ e.salvos = []; e.semTabela = true; }
  else { e.salvos = r.data || []; e.salvos.forEach(s => { if(!e.planos[s.pagina]) e.planos[s.pagina] = {desk:(s.posicoes||{}).desk||[], cel:(s.posicoes||{}).cel||[]}; }); if(!e.pagina && e.salvos[0]) e.pagina = e.salvos[0].pagina; }
  if(box && ctx.pubId() === pid) render(box);
}

/* ---------- página de exemplo com a marca do cliente ---------- */
const zona = (id, nome, grupo, i) => `<div class="ux-z" data-z="${id}" data-nome="${nome}" data-grupo="${grupo}" data-i="${i}"></div>`;
function paginaHtml(){
  const cel = E().disp === "cel", nome = esc((ctx.pub()||{}).nome || "Portal Exemplo");
  PW = cel ? 375 : 1360;
  const artigo = PARAS.map((t, i) => `<p class="ux-t" data-c="do texto da matéria">${t}</p>` + (i < PARAS.length - 1 ? zona("p" + (i+1), `Entre parágrafos ${i+1} e ${i+2}`, "art", i+1) : "")).join("");
  const maisLidas = n => `<div class="ux-wid" data-c="da lista de mais lidas"><h4>Mais lidas</h4><ol>${["Nova linha de ônibus liga o centro à zona norte","Previsão: semana de calor e chuva à tarde","Mercado municipal abre aos domingos","Inscrições para o festival de inverno"].slice(0, n).map(x => `<li>${x}</li>`).join("")}</ol></div>`;
  const lado = cel ? zona("m-fim", "Fim da matéria", "art", 99) + `<div class="ux-lado">${maisLidas(3)}</div>`
    : `<div class="ux-lado">${zona("sb0", "Barra lateral · topo", "sb", 0)}${maisLidas(4)}${zona("sb1", "Barra lateral · meio", "sb", 2)}<div class="ux-wid ux-news" data-c="do formulário de newsletter"><b>Receba as notícias da cidade</b><br>Toda manhã no seu e-mail.<span>Quero receber</span></div>${zona("sb2", "Barra lateral · fim", "sb", 4)}</div>`;
  return `<div class="ux-pg${cel ? " cel" : ""}" style="width:${PW}px">
    <header class="ux-cab" data-c="do menu"><span class="ux-logo">${nome}</span><nav><span>Cidades</span><span>Esportes</span><span>Cultura</span>${cel ? "" : "<span>Economia</span><span>Opinião</span>"}</nav></header>
    <div class="ux-corpo">${zona("topo", "Topo da página", "topo", 0)}
      <div class="ux-grade"><article>
        <h3 data-c="do título">Feira de verão movimenta o centro e lota as ruas no fim de semana</h3>
        <p class="ux-chap" data-c="da linha fina">Evento reuniu 200 expositores e deve voltar em março, com mais sombra e água gratuita.</p>
        <p class="ux-meta" data-c="da assinatura">Por Redação · 8 dez 2026, 10h12</p>
        <div class="ux-foto" data-c="da foto"></div>${zona("foto", "Abaixo da foto", "art", 0)}${artigo}
      </article>${lado}</div>
      ${zona("rod", "Antes do rodapé", "rod", 0)}</div>
    <footer class="ux-rod" data-c="do rodapé">${nome} · Jornalismo local<br>Expediente · Anuncie · Política de privacidade</footer>
    ${cel ? "" : `<div class="ux-rail" data-livre="Lateral esquerda" style="left:0"></div><div class="ux-rail" data-livre="Lateral direita" style="right:0"></div>`}
  </div>`;
}

/* ---------- página real (foto + medidas devolvidas pela captura) ---------- */
const blobs = new Map();
function fotoUrl(cap){
  if(!cap.foto) return "";
  if(blobs.has(cap.foto)) return blobs.get(cap.foto);
  let u = cap.foto;
  try{ const [cab, b64] = cap.foto.split(","), bin = atob(b64), arr = new Uint8Array(bin.length); for(let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i); u = URL.createObjectURL(new Blob([arr], {type: (cab.match(/data:([^;]+)/)||[])[1] || "image/jpeg"})); }catch(e){}
  blobs.set(cap.foto, u); return u;
}
function paginaRealHtml(cap){
  PW = cap.w; const H = cap.h, foto = fotoUrl(cap);
  const zonas = (cap.zonas||[]).filter(z => z.y > 0 && z.y < H).sort((a, b) => a.y - b.y);
  const cortes = [0, ...zonas.map(z => z.y), H];
  let html = "";
  for(let i = 0; i < cortes.length - 1; i++){
    const y1 = cortes[i], y2 = cortes[i+1];
    const obs = (cap.els||[]).filter(o => o.y >= y1 && o.y < y2).map(o => `<i class="ux-ob ${esc(o.k)}" data-c="${ROTULO[o.k] || "do conteúdo"}" style="left:${o.x}px;top:${o.y - y1}px;width:${o.w}px;height:${o.h}px"></i>`).join("");
    html += `<div class="ux-faixa" style="height:${Math.max(0, y2 - y1)}px;background-image:url('${foto}');background-position:0 ${-y1}px;background-size:${PW}px ${H}px">${obs}</div>`;
    const z = zonas[i]; if(z) html += `<div class="ux-z ux-zr" data-z="${esc(z.id)}" data-nome="${esc(z.nome)}" data-grupo="${esc(z.grupo)}" data-i="${+z.i}" style="width:${z.w}px;margin-left:${z.x}px"></div>`;
  }
  const livres = (cap.livres||[]).map(l => `<div class="ux-rail" data-livre="${esc(l.nome)}" style="left:${l.x}px;top:${l.y}px;width:${l.w}px;height:${l.h}px"></div>`).join("");
  return `<div class="ux-pg ux-real${E().mostrar ? " mostrar" : ""}" style="width:${PW}px">${html}${livres}</div>`;
}
async function carregarCaptura(pagina){
  const e = E(), pid = ctx.pubId();
  if(e.caps[pagina] || !ctx.sb || !Array.isArray(e.salvos) || !e.salvos.some(s => s.pagina === pagina)) return;
  e.caps[pagina] = "carregando";
  let r; try{ r = await ctx.sb.from("ux_planos").select("capturas").eq("id", pid + "|" + pagina); }catch(err){ r = {error:err}; }
  const c = !r.error && r.data && r.data[0] && r.data[0].capturas;
  e.caps[pagina] = c && (c.desk || c.cel) ? c : null;
  if(box && ctx.pubId() === pid && e.pagina === pagina) render(box);
}
/* indicador de progresso estimado enquanto a análise roda (o serviço não informa o andamento real) */
const ETAPAS = [[0, "Abrindo a página no computador"], [7, "Carregando imagens e anúncios"], [13, "Medindo textos, fotos e menus"], [19, "Abrindo a página no celular"], [27, "Montando a análise"]];
let tProg = null;
function progresso(){
  clearInterval(tProg);
  const tic = () => {
    const e = E(); if(!e.analisando || !box){ clearInterval(tProg); return; }
    const seg = (Date.now() - e.analiseIni) / 1000;
    const pct = Math.min(95, 100 * (1 - Math.exp(-seg / 16)));
    const i = ETAPAS.reduce((a, [t], j) => seg >= t ? j : a, 0);
    const bi = box.querySelector("#ux-load-i"), et = box.querySelector("#ux-load-etapa"), sg = box.querySelector("#ux-load-seg");
    if(bi) bi.style.width = pct.toFixed(1) + "%";
    if(et) et.textContent = seg > 45 ? "Quase lá: algumas páginas demoram um pouco mais" : ETAPAS[i][1] + "…";
    if(sg) sg.textContent = Math.floor(seg) + " s";
    box.querySelectorAll(".ux-load-passos li").forEach(li => { const j = +li.dataset.i; li.className = j < i ? "feito" : j === i ? "atual" : ""; });
  };
  tic(); tProg = setInterval(tic, 250);
}
async function analisar(){
  const e = E(), pid = ctx.pubId(), pagina = e.pagina;
  if(window.SMARTREE_DEMO){ toast("No modo demonstração a análise de páginas reais fica desligada."); return; }
  if(e.analisando) return;
  let token = null; try{ const {data} = await ctx.sb.auth.getSession(); token = data && data.session && data.session.access_token; }catch(err){}
  if(!token){ e.msg = "Não foi possível analisar: entre de novo na plataforma."; render(box); return; }
  e.analisando = true; e.analiseIni = Date.now(); e.msg = ""; render(box); progresso();
  let resp = null, erro = "";
  try{
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 90000);
    const r = await fetch(CAPTURA_URL, {method:"POST", headers:{"Content-Type":"application/json", Authorization:"Bearer " + token}, body: JSON.stringify({url: pagina}), signal: ctl.signal});
    clearTimeout(tm);
    const j = await r.json().catch(() => ({}));
    if(r.ok && j.ok) resp = j; else erro = j.msg || "Não foi possível analisar a página agora.";
  }catch(err){ erro = err && err.name === "AbortError" ? "A página demorou demais para abrir. Tente de novo." : "O serviço de análise não respondeu. Confira se ele já foi configurado na Cloudflare."; }
  e.analisando = false; clearInterval(tProg);
  if(!resp){ e.msg = "Não foi possível analisar: " + erro.replace(/^Não foi possível analisar[^:]*:?\s*/i, ""); if(ctx.pubId() === pid) render(box); return; }
  const cap = {desk: resp.desk || null, cel: resp.cel || null};
  e.caps[pagina] = cap; e.planos[pagina] = {desk:[], cel:[]}; e.sujo = true;
  e.msg = "Página analisada. Arraste os formatos sobre ela.";
  if(ctx.pubId() === pid && e.pagina === pagina) render(box);
  salvar(true);
}

/* ---------- tela ---------- */
function render(b){
  box = b; const e = E();
  if(e.salvos == null) carregarSalvos();
  const p = plano(), cel = e.disp === "cel";
  if(e.caps[e.pagina] === undefined) carregarCaptura(e.pagina);
  const capT = e.caps[e.pagina] && e.caps[e.pagina] !== "carregando" ? e.caps[e.pagina] : null, cap = capT && capT[e.disp];
  const salvos = Array.isArray(e.salvos) ? e.salvos : [];
  box.innerHTML = `<div class="ux">
    <div class="panel ux-barra">
      <form class="ux-url" id="ux-form"><label for="ux-url" class="sr">Endereço da página</label><span>https://</span><input id="ux-url" class="in" value="${esc(e.pagina)}" autocomplete="off" spellcheck="false"><button class="btn" type="submit">Carregar</button></form>
      <span class="seg ux-seg" role="group" aria-label="Dispositivo"><button type="button" data-uxdisp="desk" aria-pressed="${!cel}">Computador</button><button type="button" data-uxdisp="cel" aria-pressed="${cel}">Celular</button></span>
      <button class="btn${capT ? "" : " primary"}" type="button" id="ux-analisar" ${e.analisando ? "disabled" : ""}>${e.analisando ? "Analisando…" : capT ? "Analisar de novo" : "Analisar página"}</button>
      <span class="ux-acoes"><button class="btn" type="button" id="ux-xlsx">Baixar Excel</button><button class="btn primary" type="button" id="ux-salvar">${e.sujo || !salvos.some(x => x.pagina === e.pagina) ? "Salvar plano" : "Plano salvo"}</button></span>
    </div>
    ${e.msg ? `<div class="status ${/^Não/.test(e.msg) ? "bad" : "ok"}">${esc(e.msg)}</div>` : ""}
    <div class="ux-mesa">
      <aside class="panel ux-fmts"><h3>Formatos padrão</h3><p class="note">Clique e arraste para a página.</p>
        <div class="ux-lista-f">${FORMATOS.map(f => { const s = Math.min(54/f.w, 40/f.h), off = f.w > (cel ? 343 : 1000); return `<div class="ux-fmt${off ? " off" : ""}" data-uxf="${f.id}" role="button" tabindex="0" aria-label="${f.nome} ${f.w} por ${f.h}"><span class="ux-mini"><i style="width:${Math.max(6, f.w*s)}px;height:${Math.max(4, f.h*s)}px"></i></span><span><b>${f.nome}</b><small>${f.w}×${f.h}${off ? " · não cabe" : ""}</small></span></div>`; }).join("")}</div></aside>
      <section class="ux-palco" aria-label="Página">
        ${e.analisando ? `<div class="ux-load" role="status" aria-live="polite"><div class="ux-load-card"><span class="ux-spin" aria-hidden="true"></span><b id="ux-load-etapa">${ETAPAS[0][1]}</b><span class="ux-load-sub">Analisando ${esc(e.pagina)}. Costuma levar de 15 a 40 segundos. A página aparece aqui assim que ficar pronta.</span><span class="ux-load-barra"><i id="ux-load-i"></i></span><span class="ux-load-seg" id="ux-load-seg">0 s</span><ol class="ux-load-passos">${ETAPAS.map(([, t], i) => `<li data-i="${i}">${t}</li>`).join("")}</ol></div></div>` : ""}
        <div class="ux-nav"><i></i><i></i><i></i><span>${esc(e.pagina)}</span></div>
        ${cap ? "" : `<div class="ux-faixa-aviso">${e.analisando ? "Analisando a página…" : e.caps[e.pagina] === "carregando" ? "Carregando a análise salva…" : `Página de exemplo. Clique em <b>Analisar página</b> para carregar ${esc(e.pagina)}.`}</div>`}
        <div class="ux-caixa${e.analisando ? " ux-carregando" : ""}" id="ux-caixa"><div class="ux-escala" id="ux-escala">${cap ? paginaRealHtml(cap) : paginaHtml()}</div></div>
        <p class="note ux-aviso">${cap ? `Analisada em ${esc(fmtQuando(cap.em))}. <label class="ux-mostra"><input type="checkbox" id="ux-mostrar" ${e.mostrar ? "checked" : ""}> Mostrar o que a análise encontrou</label>` : capT ? "A análise desta página não trouxe a versão para este dispositivo." : "Exemplo com a sua marca: as regras são as mesmas da página real."}</p>
      </section>
      <aside class="panel ux-plano"><h3>Plano de posições</h3><p class="note" id="ux-sub"></p>
        <ul class="ux-lista" id="ux-lista"></ul>
        <div class="ux-dens"><span>Área com anúncios</span><b id="ux-dens-v">0%</b></div>
        <div class="ux-trilho" title="Limite de 30%"><i id="ux-dens-b"></i></div>
        <div class="ux-leg"><span><i class="ok"></i>cabe</span><span><i class="bad"></i>não segue as boas práticas</span></div>
        <details class="ux-regras"><summary>Regras usadas</summary><ul>
          <li>Não cobrir texto, foto, menu, formulário ou rodapé.</li><li>Caber na largura da coluna ou da tela.</li>
          <li>Manter distância do menu, contra clique acidental.</li><li>Ao menos um parágrafo entre dois anúncios.</li>
          <li>No celular, topo com até 100px de altura.</li><li>Até 30% da página com anúncios (Better Ads).</li></ul></details>
        ${salvos.length ? `<div class="ux-salvos"><h4>Páginas salvas</h4>${salvos.map(s => `<button type="button" class="ux-pag${s.pagina===e.pagina ? " on" : ""}" data-uxpag="${esc(s.pagina)}"><span>${esc(s.pagina)}</span><small>${((s.posicoes||{}).desk||[]).length} no computador · ${((s.posicoes||{}).cel||[]).length} no celular</small></button>`).join("")}</div>` : ""}
        ${e.semTabela && ctx.admin() ? `<p class="note">Para salvar os planos, rode a migração 012_ux.sql no Supabase.</p>` : ""}
      </aside>
    </div></div>`;
  const pg = box.querySelector(".ux-pg");
  p[e.disp].forEach(o => devolve(o));
  if(ro) ro.disconnect(); ro = new ResizeObserver(ajusta); ro.observe(box.querySelector(".ux-palco"));
  ajusta(); resumo();
  liga();
}
function ajusta(){
  if(!box) return; const pg = box.querySelector(".ux-pg"), caixa = box.querySelector("#ux-caixa"); if(!pg || !caixa) return;
  k = Math.min(1, (caixa.parentElement.clientWidth - 24) / PW);
  const rod = pg.querySelector(".ux-rod"); if(rod) pg.querySelectorAll(".ux-rail").forEach(r => { r.style.height = (rod.offsetTop - r.offsetTop) + "px"; });
  box.querySelector("#ux-escala").style.transform = `scale(${k})`;
  caixa.style.width = PW*k + "px"; caixa.style.height = pg.offsetHeight*k + "px";
  const nav = box.querySelector(".ux-nav"); if(nav) nav.style.width = PW*k + "px";
}

/* ---------- regras ---------- */
const cruza = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const dentro = (a, b) => a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
const pgEl = () => box && box.querySelector(".ux-pg");
function densidade(extra){ const pg = pgEl(); let s = extra ? extra.w*extra.h : 0; pg.querySelectorAll(".ux-ad").forEach(a => s += a.dataset.w*a.dataset.h); pg.querySelectorAll(".ux-ob.anuncio").forEach(a => s += a.offsetWidth*a.offsetHeight); return s / (pg.offsetWidth * (pg.offsetHeight + (extra ? extra.h + 28 : 0))); }
function avaliaZona(z, f){
  const largura = z.offsetWidth, cel = E().disp === "cel";
  if(z.querySelector(".ux-ad")) return {ok:false, msg:"Já tem um anúncio aqui."};
  if(f.w > largura) return {ok:false, msg:`Mais largo que o espaço: ${f.w}px para ${largura}px disponíveis${cel ? " na tela do celular" : ""}.`};
  if(cel && z.dataset.z === "topo" && f.h > 100) return {ok:false, msg:"No celular, o topo aceita até 100px de altura para a notícia aparecer logo."};
  const g = z.dataset.grupo, i = +z.dataset.i;
  if([...pgEl().querySelectorAll(`.ux-z[data-grupo="${g}"]`)].some(o => o !== z && o.querySelector(".ux-ad") && Math.abs(+o.dataset.i - i) <= 1)) return {ok:false, msg:"Muito perto de outro anúncio: deixe ao menos um parágrafo entre eles."};
  const zr = z.getBoundingClientRect();
  const perto = [...pgEl().querySelectorAll(".ux-ob.anuncio")].some(a => { const ar = a.getBoundingClientRect(); return ar.left < zr.right && ar.right > zr.left && Math.min(Math.abs(ar.top - zr.top), Math.abs(ar.bottom - zr.top)) < 80*k; });
  if(perto) return {ok:false, msg:"Muito perto de um anúncio que já existe na página."};
  if(densidade(f) > 0.3) return {ok:false, msg:"Passaria de 30% da página com anúncios (padrão Better Ads)."};
  return {ok:true, msg:`Cabe aqui: ${z.dataset.nome.toLowerCase()}.`};
}
function avaliaLivre(r){
  const pg = pgEl();
  const c = [...pg.querySelectorAll("[data-c]")].find(el => cruza(r, el.getBoundingClientRect()));
  if(c) return {ok:false, msg:`Fica por cima ${c.dataset.c}.`};
  if([...pg.querySelectorAll(".ux-ad")].some(a => cruza(r, a.getBoundingClientRect()))) return {ok:false, msg:"Fica por cima de outro anúncio."};
  const area = [...pg.querySelectorAll("[data-livre]")].find(el => dentro(r, el.getBoundingClientRect()));
  if(!area){
    if(!dentro(r, pg.getBoundingClientRect())) return {ok:false, msg:"Sai para fora da página."};
    return {ok:false, msg: E().disp === "cel" ? "Sem espaço livre aqui. Solte sobre as linhas tracejadas." : "Não cabe neste espaço. Use as linhas tracejadas ou as laterais."};
  }
  const fimMenu = Math.max(-1e9, ...[...pg.querySelectorAll(".ux-cab, .ux-ob.menu")].map(m => m.getBoundingClientRect().bottom));
  if(r.top < fimMenu + 24*k) return {ok:false, msg:"Muito perto do menu: risco de clique acidental."};
  return {ok:true, msg:`Cabe aqui: ${area.dataset.livre.toLowerCase()}.`};
}

/* ---------- arrastar ---------- */
function criaAd(f){
  const a = document.createElement("div"); a.className = "ux-ad"; a.dataset.f = f.id; a.dataset.w = f.w; a.dataset.h = f.h;
  a.style.width = f.w + "px"; a.style.height = f.h + "px";
  a.innerHTML = `<b>${f.w}×${f.h}</b><small>${f.nome}</small><button class="ux-x" type="button" aria-label="Remover ${f.nome}">×</button>`;
  return a;
}
function devolve(o){
  const f = fmtDe(o.f), pg = pgEl(); if(!f || !pg) return; const a = criaAd(f);
  if(o.zona){ const z = pg.querySelector(`.ux-z[data-z="${o.zona}"]`); if(!z) return; z.appendChild(a); z.classList.add("cheia"); }
  else { a.classList.add("solto"); a.style.left = o.x + "px"; a.style.top = o.y + "px"; pg.appendChild(a); }
}
function comeca(ev, f, origem){
  ev.preventDefault();
  const v = document.createElement("div"); v.className = "ux-voando"; v.textContent = f.id.replace("x", "×");
  v.style.width = f.w*k + "px"; v.style.height = f.h*k + "px";
  const d = document.createElement("div"); d.className = "ux-dica";
  document.body.append(v, d);
  arr = {f, v, d, origem, ox: Math.min(f.w*k/2, 60), oy: Math.min(f.h*k/2, 30), zona:null, res:null};
  pgEl().classList.add("arrastando"); move(ev);
}
function limpaPrev(){ if(arr && arr.zona){ arr.zona.querySelector(".ux-fantasma")?.remove(); arr.zona = null; } }
function move(ev){
  if(!arr) return;
  const {f, v, d} = arr, x = ev.clientX - arr.ox, y = ev.clientY - arr.oy;
  v.style.left = x + "px"; v.style.top = y + "px";
  const r = {left:x, top:y, right:x + f.w*k, bottom:y + f.h*k};
  let z = null;
  if(arr.zona){ const zr = arr.zona.getBoundingClientRect(); if(ev.clientX >= zr.left - 10 && ev.clientX <= zr.right + 10 && Math.abs(ev.clientY - zr.top) <= 26) z = arr.zona; }
  if(!z){ let melhor = 22; pgEl().querySelectorAll(".ux-z").forEach(o => { if(o.querySelector(".ux-ad")) return; const zr = o.getBoundingClientRect(); if(ev.clientX < zr.left || ev.clientX > zr.right) return; const dist = Math.abs(ev.clientY - zr.top); if(dist < melhor){ melhor = dist; z = o; } }); }
  let res;
  if(z){
    res = avaliaZona(z, f);
    if(z !== arr.zona){ limpaPrev(); arr.zona = z; const fa = document.createElement("div"); fa.className = "ux-fantasma"; z.appendChild(fa); }
    const fa = z.querySelector(".ux-fantasma"); fa.className = "ux-fantasma" + (res.ok ? "" : " ruim");
    fa.style.width = f.w + "px"; fa.style.height = f.h + "px"; fa.textContent = res.ok ? "o conteúdo desce para abrir espaço" : "";
  } else { if(arr.zona) limpaPrev(); res = avaliaLivre(r); }
  arr.res = res; arr.r = r;
  v.classList.toggle("ruim", !res.ok); d.classList.toggle("ruim", !res.ok); d.textContent = res.msg;
  d.style.left = Math.min(ev.clientX + 16, innerWidth - 290) + "px";
  d.style.top = Math.min(ev.clientY + 22 + (z ? 0 : Math.max(0, r.bottom - ev.clientY)), innerHeight - 50) + "px";
}
function toast(msg){ let t = document.querySelector(".ux-toast"); if(!t){ t = document.createElement("div"); t.className = "ux-toast"; t.setAttribute("role","status"); document.body.appendChild(t); } t.textContent = msg; clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 3200); }
function solta(){
  if(!arr) return;
  const {f, v, d, res, origem} = arr, z = arr.zona, pg = pgEl();
  d.remove(); limpaPrev(); if(pg) pg.classList.remove("arrastando");
  if(res && res.ok && pg){
    const a = criaAd(f);
    if(z){ z.appendChild(a); z.classList.add("cheia"); }
    else { const pr = pg.getBoundingClientRect(); a.classList.add("solto"); a.style.left = Math.round((arr.r.left - pr.left)/k) + "px"; a.style.top = Math.round((arr.r.top - pr.top)/k) + "px"; pg.appendChild(a); }
    a.classList.add("pouso"); v.remove(); marcaSujo();
  } else {
    if(res) toast("Não encaixou: " + res.msg);
    if(origem) devolve(origem);
    v.classList.add("volta"); setTimeout(() => v.remove(), 300);
  }
  arr = null; ajusta(); guarda(); resumo();
}
function marcaSujo(){ const e = E(); e.sujo = true; e.msg = ""; const b = box && box.querySelector("#ux-salvar"); if(b) b.textContent = "Salvar plano"; const m = box && box.querySelector(".ux > .status"); if(m) m.remove(); }
function guarda(){ const pg = pgEl(); if(!pg) return; plano()[E().disp] = [...pg.querySelectorAll(".ux-ad")].map(a => { const z = a.closest(".ux-z"); return z ? {f:a.dataset.f, zona:z.dataset.z, nome:z.dataset.nome} : {f:a.dataset.f, x:parseInt(a.style.left), y:parseInt(a.style.top), nome: parseInt(a.style.left) < PW/2 ? "Lateral esquerda" : "Lateral direita"}; }); }
const ondeDe = a => { const z = a.closest(".ux-z"); return z ? z.dataset.nome : (parseInt(a.style.left) < PW/2 ? "Lateral esquerda" : "Lateral direita"); };
function resumo(){
  const pg = pgEl(); if(!pg) return; const ads = [...pg.querySelectorAll(".ux-ad")], e = E();
  box.querySelector("#ux-lista").innerHTML = ads.length ? ads.map((a, i) => `<li><b>${a.dataset.f.replace("x","×")}</b><span>${esc(ondeDe(a))}</span><button type="button" data-uxrm="${i}" aria-label="Remover">×</button></li>`).join("") : `<li class="vazio">Nenhum formato na página ainda.</li>`;
  const dd = densidade(null);
  box.querySelector("#ux-dens-v").textContent = (dd*100).toLocaleString("pt-BR", {maximumFractionDigits:1}) + "%";
  box.querySelector("#ux-dens-b").style.width = Math.min(100, dd*100) + "%";
  box.querySelector("#ux-sub").textContent = (e.disp === "cel" ? "Página no celular" : "Página no computador") + ` · ${ads.length} formato${ads.length === 1 ? "" : "s"}`;
}
function remove(a){ const z = a.closest(".ux-z"); a.remove(); if(z) z.classList.remove("cheia"); ajusta(); guarda(); resumo(); marcaSujo(); }

async function salvar(comCaptura){
  const e = E(), pid = ctx.pubId(), p = plano(), pagina = e.pagina;
  if(!ctx.sb){ e.msg = "Não foi possível salvar agora."; render(box); return; }
  const linha = {id: pid + "|" + pagina, publisher_id: pid, pagina, posicoes: {desk:p.desk, cel:p.cel}, atualizado_em: new Date().toISOString()};
  const cap = e.caps[pagina];
  if(comCaptura === true && cap && typeof cap === "object") linha.capturas = cap;
  let r; try{ r = await ctx.sb.from("ux_planos").upsert(linha); }catch(err){ r = {error:err}; }
  if(r.error){
    const semColuna = linha.capturas && /capturas/i.test((r.error && r.error.message) || "");
    e.msg = linha.capturas ? "A análise aparece na tela, mas não foi salva." + (ctx.admin() ? (semColuna ? " Rode a migração 013_ux_capturas.sql no Supabase." : " Confira se as migrações 012 e 013 do UX foram rodadas no Supabase.") : "") : "Não foi possível salvar o plano agora." + (ctx.admin() ? " Confira se a migração 012_ux.sql foi rodada no Supabase." : "");
  } else {
    e.sujo = false; e.semTabela = false; e.msg = linha.capturas ? "Página analisada e salva. Arraste os formatos sobre ela." : "Plano salvo.";
    const {capturas, ...semCap} = linha; const lista = Array.isArray(e.salvos) ? e.salvos.filter(s => s.pagina !== pagina) : []; e.salvos = [semCap, ...lista];
  }
  if(ctx.pubId() === pid) render(box);
}
function exportar(){
  const e = E(), p = plano(), linhas = [["Página", "Dispositivo", "Formato", "Nome", "Posição"]];
  for(const disp of ["desk","cel"]) for(const o of p[disp]){ const f = fmtDe(o.f); const onde = o.nome ? o.nome : o.zona ? (({topo:"Topo da página", foto:"Abaixo da foto", sb0:"Barra lateral · topo", sb1:"Barra lateral · meio", sb2:"Barra lateral · fim", rod:"Antes do rodapé", "m-fim":"Fim da matéria"})[o.zona] || ("Entre parágrafos " + o.zona.slice(1) + " e " + (+o.zona.slice(1) + 1))) : (o.x < (disp === "cel" ? 188 : 680) ? "Lateral esquerda" : "Lateral direita"); linhas.push([e.pagina, disp === "cel" ? "Celular" : "Computador", f.id, f.nome, onde]); }
  if(!window.XLSX){ toast("Não foi possível gerar o Excel agora."); return; }
  const ws = XLSX.utils.aoa_to_sheet(linhas); ws["!cols"] = [{wch:50},{wch:12},{wch:10},{wch:22},{wch:26}];
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Plano de posições");
  XLSX.writeFile(wb, `plano-de-posicoes-${String((ctx.pub()||{}).nome||"site").toLowerCase().replace(/[^a-z0-9]+/g,"-")}.xlsx`);
}

/* ---------- eventos ---------- */
function liga(){
  const e = E();
  box.querySelector("#ux-form").onsubmit = ev => { ev.preventDefault(); const u = limpaUrl(box.querySelector("#ux-url").value) || paginaPadrao(); if(u !== e.pagina){ e.pagina = u; e.msg = ""; if(!e.planos[u]){ e.planos[u] = {desk:[], cel:[]}; e.sujo = true; } } render(box); };
  box.querySelectorAll("[data-uxdisp]").forEach(b => b.onclick = () => { if(e.disp !== b.dataset.uxdisp){ e.disp = b.dataset.uxdisp; render(box); } });
  box.querySelectorAll("[data-uxpag]").forEach(b => b.onclick = () => { e.pagina = b.dataset.uxpag; e.sujo = false; e.msg = ""; render(box); });
  box.querySelector("#ux-salvar").onclick = () => salvar(false);
  box.querySelector("#ux-analisar").onclick = analisar;
  const mo = box.querySelector("#ux-mostrar"); if(mo) mo.onchange = () => { e.mostrar = mo.checked; const pg = pgEl(); if(pg) pg.classList.toggle("mostrar", e.mostrar); };
  box.querySelector("#ux-xlsx").onclick = exportar;
  box.querySelector("#ux-lista").onclick = ev => { const b = ev.target.closest("[data-uxrm]"); if(b){ const a = pgEl().querySelectorAll(".ux-ad")[+b.dataset.uxrm]; if(a) remove(a); } };
  box.querySelector(".ux-pg").addEventListener("click", ev => { const x = ev.target.closest(".ux-x"); if(x) remove(x.closest(".ux-ad")); });
}
let ouvindo = false;
function ouvir(){
  if(ouvindo) return; ouvindo = true;
  document.addEventListener("pointerdown", ev => {
    if(!box || !box.isConnected) return;
    const p = ev.target.closest(".ux-fmt"); if(p && box.contains(p)){ if(p.classList.contains("off")){ toast(`O ${p.dataset.uxf.replace("x","×")} não cabe na largura ${E().disp === "cel" ? "da tela do celular" : "do conteúdo"}.`); return; } comeca(ev, fmtDe(p.dataset.uxf), null); return; }
    if(ev.target.closest(".ux-x")) return;
    const a = ev.target.closest(".ux-ad"); if(!a || !box.contains(a)) return;
    const z = a.closest(".ux-z"), origem = {f:a.dataset.f, zona: z ? z.dataset.z : null, x: parseInt(a.style.left), y: parseInt(a.style.top)};
    a.remove(); if(z) z.classList.remove("cheia"); ajusta();
    comeca(ev, fmtDe(origem.f), origem);
  });
  document.addEventListener("pointermove", move);
  document.addEventListener("pointerup", solta);
  document.addEventListener("pointercancel", solta);
}
ouvir();

return {render, limpar: () => { box = null; }};
};
