/* SmarTree · visual 2 (mais sóbrio, com cara de produto)
   Liga por cliente: html.ui2, decidido em app.js › usaUI2(). Aqui só ajustes de apresentação
   feitos depois de cada renderização: ícones, notas de cálculo num balão (ⓘ), títulos mais secos,
   carimbo de atualização, rodapé e título da aba do navegador. Não muda nenhum número. */
(function(){
  const ICONES = {
    planejar: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8M8 17h5"/>',
    salvos: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/>',
    analise: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    social: '<path d="M21 12a9 9 0 1 1-4-7.5"/><path d="M21 4v5h-5"/><circle cx="12" cy="12" r="3"/>',
    equipe: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
    publisher: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    ux: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M14 9v12"/><path d="M6 13h5M6 16h5"/>',
    servicos: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
    influenciadores: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3 2.8-4.8 5.5-4.8s4.9 1.8 5.5 4.8"/><path d="M16.5 4.5l.9 1.9 2.1.3-1.5 1.5.4 2.1-1.9-1-1.9 1 .4-2.1-1.5-1.5 2.1-.3z"/>',
    report: '<path d="M4 4h16v16H4z"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
    usuarios: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    baixar: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    salvar: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>',
    slides: '<rect x="3" y="4" width="18" height="13" rx="1.5"/><path d="M12 17v4M8 21h8"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
    vazio: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 14h8"/>'
  };
  const svg = (k, cls) => `<svg class="${cls||"ui2-ic"}" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[k]}</svg>`;

  /* títulos mais secos (só a exibição; o código continua com os nomes originais) */
  const TITULOS = {
    "Receita deixada na mesa": "Receita não capturada",
    "O que as melhores legendas dizem": "Palavras frequentes nas melhores legendas",
    "Publicações com mais engajamento": "Melhores publicações",
    "Publicações com menos engajamento": "Publicações com menor resultado",
    "Melhor dia e horário para publicar": "Dia e horário",
    "Dia da semana: segunda com segunda, terça com terça": "Dia da semana",
    "Regras de preço sugeridas": "Pisos sugeridos",
    "Frequência × engajamento": "Frequência e engajamento"
  };
  const NOME_VIEW = {planejar:"Nova proposta", salvos:"Propostas salvas", analise:"Análise de receita", social:"Social listening", ux:"Validador de posições", servicos:"Ordens e orçamentos", influenciadores:"Influenciadores", report:"Campanhas", equipe:"Equipe", publisher:"Configurar publisher", usuarios:"Usuários"};
  const ativo = () => document.documentElement.classList.contains("ui2");

  function icones(){
    document.querySelectorAll("#tabs [data-view]").forEach(b => { if(!b.querySelector(".ui2-ic") && ICONES[b.dataset.view]) b.insertAdjacentHTML("afterbegin", svg(b.dataset.view)); });
    const acoes = {"btn-export":"baixar", "an-xlsx":"baixar", "btn-ppt":"slides", "btn-salvar":"salvar"};
    for(const [id, k] of Object.entries(acoes)){ const b = document.getElementById(id); if(b && !b.querySelector(".ui2-ic")) b.insertAdjacentHTML("afterbegin", svg(k)); }
  }
  function notas(raiz){
    // notas longas de rodapé de cada quadro viram um balão ⓘ ao lado do título
    raiz.querySelectorAll(".panel.section, #result").forEach(p => {
      if(p.dataset.ui2n || p.closest("#view-publisher, #view-usuarios, #view-equipe")) return;   // configuração mantém as instruções visíveis
      const titulo = p.querySelector(":scope > h3, :scope > .result-head h2");
      if(!titulo) return;
      const ns = [...p.querySelectorAll(":scope > p.note, :scope > details > p.note")].filter(n => n.textContent.trim().length > 90 && !n.closest(".howto"));
      if(!ns.length) return;
      p.dataset.ui2n = "1";
      const d = document.createElement("details"); d.className = "ui2-info";
      d.innerHTML = `<summary aria-label="Como calculamos" title="Como calculamos">${svg("info")}</summary><div class="ui2-pop"></div>`;
      const pop = d.querySelector(".ui2-pop"); ns.forEach(n => pop.appendChild(n));
      titulo.appendChild(d);
    });
  }
  function titulos(raiz){
    raiz.querySelectorAll("h3, h4").forEach(h => {
      const t = h.firstChild;
      if(t && t.nodeType === 3){ const novo = TITULOS[t.nodeValue.trim()]; if(novo) t.nodeValue = novo; }
    });
  }
  function vazios(raiz){
    raiz.querySelectorAll(".panel.empty").forEach(p => {
      if(p.dataset.ui2v) return; p.dataset.ui2v = "1";
      if(/^\s*Carregando/i.test(p.textContent)){ p.classList.add("ui2-skel"); p.innerHTML = `<span class="sk"></span><span class="sk"></span><span class="sk curto"></span><span class="sr">Carregando…</span>`; return; }
      p.insertAdjacentHTML("afterbegin", svg("vazio", "ui2-ic ui2-vazio"));
    });
  }
  function carimbo(){
    const E = window.SMARTREE_ESTADO || {}, pub = E.pub, alvo = document.querySelector("#result .result-head");
    let el = document.getElementById("ui2-stamp");
    const txt = (() => {
      if(!pub) return "";
      const fmt = iso => { try{ return new Date(iso).toLocaleString("pt-BR", {day:"2-digit", month:"2-digit", year:"numeric", hour:"2-digit", minute:"2-digit"}); }catch(e){ return ""; } };
      if(E.view==="planejar" && pub.inventario && pub.inventario.importadoEm) return `Inventário do GAM atualizado em ${fmt(pub.inventario.importadoEm)}`;
      return "";
    })();
    if(!txt || !alvo){ if(el) el.remove(); return; }
    if(!el || el.parentNode !== alvo){ if(el) el.remove(); el = document.createElement("span"); el.id = "ui2-stamp"; el.className = "ui2-stamp"; alvo.appendChild(el); }
    el.textContent = txt;
  }
  function rodape(){
    if(document.getElementById("ui2-foot")) return;
    const f = document.createElement("footer"); f.id = "ui2-foot"; f.className = "ui2-foot";
    f.innerHTML = `<div class="wrap"><span><b>SmarTree</b> · plataforma para publishers</span><nav><a href="https://smartree.com.br/#contato" target="_blank" rel="noopener">Ajuda</a><a href="https://smartree.com.br/privacidade.html" target="_blank" rel="noopener">Privacidade</a><a href="https://smartree.com.br/termos.html" target="_blank" rel="noopener">Termos</a></nav></div>`;
    document.body.appendChild(f);
  }
  /* visual 3: grupos no menu lateral e barra superior com o caminho da página */
  const SECOES_SL = [["overview","Overview"],["concorrentes","Concorrentes"],["performance","Performance"],["publicacoes","Análise de publicações"]];
  const SECOES_AN = [["overview","Overview"],["potencial","Potencial de receita"],["desempenho","Desempenho"],["sazonalidade","Sazonalidade"],["blocos","Desempenho por blocos"],["pisos","Regras de preço"]];
  const SECOES_SV = [["nova-os","Nova OS"],["lista-os","Lista de OS"],["nova-orc","Novo orçamento"],["lista-orc","Lista de orçamentos"],["condominios","Condomínios"],["analises","Análises"],["config","Configurações"]];
  const SECOES_RP = [["campanhas","Lista de campanhas"],["acessos","Acessos de clientes"],["config","Configuração"]];
  const SECOES_IN = [["visao","Visão geral"],["influ","Influenciadores"],["inscricoes","Inscrições"],["campanhas","Campanhas"],["vendas","Vendas por cupom"],["financeiro","Financeiro"]];
  // ícones dos subitens do menu
  const IC_SUB = {
    mais: '<path d="M12 5v14M5 12h14"/>',
    lista: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    docmais: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M12 18v-6M9 15h6"/>',
    docs: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
    predio: '<path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M2 21h20M8 7h4M8 11h4M8 15h4"/>',
    grafico: '<path d="M3 3v18h18M8 17v-5M13 17V8M18 17v-3"/>',
    cfg: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/>',
    painel: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
    alvo: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    tendencia: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
    calendario: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    blocos: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>',
    preco: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><path d="M7.5 7.5h.01"/>',
    rivais: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
    raio: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    imagem: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/>',
    pessoa: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    caixa: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/>',
    megafone: '<path d="M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1zM17 8a5 5 0 0 1 0 8"/>',
    carrinho: '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/>',
    dinheiro: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>'
  };
  const IC_DE = {"analise:overview":"painel","analise:potencial":"alvo","analise:desempenho":"tendencia","analise:sazonalidade":"calendario","analise:blocos":"blocos","analise:pisos":"preco",
    "social:overview":"painel","social:concorrentes":"rivais","social:performance":"raio","social:publicacoes":"imagem",
    "servicos:nova-os":"mais","servicos:lista-os":"lista","servicos:nova-orc":"docmais","servicos:lista-orc":"docs","servicos:condominios":"predio","servicos:analises":"grafico","servicos:config":"cfg",
    "influenciadores:visao":"painel","influenciadores:influ":"pessoa","influenciadores:inscricoes":"caixa","influenciadores:campanhas":"megafone","influenciadores:vendas":"carrinho","influenciadores:financeiro":"dinheiro", "report:campanhas":"megafone", "report:acessos":"pessoa", "report:config":"cfg"};
  const icSub = (v, k) => { const d = IC_SUB[IC_DE[v + ":" + k]]; return d ? `<svg class="ui3-sic" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>` : ""; };
  const SUBS = [["analise", "ansec", SECOES_AN], ["social", "slsec", SECOES_SL], ["servicos", "svsec", SECOES_SV], ["influenciadores", "insec", SECOES_IN], ["report", "rpsec", SECOES_RP]];
  const GRUPOS = [["Comercial", ["planejar","salvos"]], ["BI", ["analise"]], ["Social listening", ["social","influenciadores"]], ["UX", ["ux"]], ["Serviços", ["servicos"]], ["Report", ["report"]], ["Gestão", ["equipe","publisher","usuarios"]]];
  const GRUPO_DE = {}; GRUPOS.forEach(([g, vs]) => vs.forEach(v => GRUPO_DE[v] = g));
  function ui3(){
    const tabs = document.getElementById("tabs"), ligado = document.documentElement.classList.contains("ui3");
    if(tabs){
      GRUPOS.forEach(([g, vs]) => {
        let el = tabs.querySelector(`.ui3-grp[data-grp="${g}"]`);
        const primeiro = vs.map(v => tabs.querySelector(`[data-view="${v}"]`)).find(Boolean);
        if(!el && primeiro){ el = document.createElement("span"); el.className = "ui3-grp"; el.dataset.grp = g; el.setAttribute("role","presentation"); el.textContent = g; tabs.insertBefore(el, primeiro); }
        if(el) el.hidden = !ligado || vs.every(v => { const b = tabs.querySelector(`[data-view="${v}"]`); return !b || b.hidden; });
      });
    }
    // subpáginas no menu lateral: Social listening e Análise de receita
    const E = window.SMARTREE_ESTADO || {}, raiz = document.documentElement;
    for(const [view, chave, secoes] of SUBS){
      if(!raiz.dataset[chave]) raiz.dataset[chave] = secoes[0][0];
      const tab = tabs && tabs.querySelector(`[data-view="${view}"]`);
      if(!tab) continue;
      let sub = tabs.querySelector(`.ui3-subs[data-de="${view}"]`);
      if(!sub){ sub = document.createElement("div"); sub.className = "ui3-subs"; sub.dataset.de = view; sub.innerHTML = secoes.map(([k, n]) => `<button type="button" class="ui3-sub" data-sec="${k}">${icSub(view, k)}<span>${n}</span></button>`).join(""); tab.after(sub);
        sub.addEventListener("click", ev => { const b = ev.target.closest("[data-sec]"); if(!b) return; raiz.dataset[chave] = b.dataset.sec; const E2 = window.SMARTREE_ESTADO || {}; if(E2.view !== view) tab.click(); else ui3(); window.scrollTo(0, 0); }); }
      sub.hidden = !ligado || tab.hidden;
      sub.querySelectorAll(".ui3-sub").forEach(b => { const on = E.view === view && b.dataset.sec === raiz.dataset[chave]; b.setAttribute("aria-current", on ? "page" : "false"); });
    }
    let top = document.getElementById("ui3-top");
    if(!ligado){ if(top) top.remove(); return; }
    if(!top){ top = document.createElement("div"); top.id = "ui3-top"; top.className = "ui3-top"; top.innerHTML = `<div class="wrap"><nav class="ui3-trilha" aria-label="Você está em"></nav><a class="ui3-ajuda" href="https://smartree.com.br/#contato" target="_blank" rel="noopener">Ajuda</a></div>`; const h = document.querySelector("header.top"); h && h.after(top); }
    const t = top.querySelector(".ui3-trilha"), partes = [E.pub && E.pub.nome, GRUPO_DE[E.view], NOME_VIEW[E.view], (() => { const sb = SUBS.find(x => x[0] === E.view); return sb ? (sb[2].find(x => x[0] === raiz.dataset[sb[1]]) || [])[1] : null; })()].filter(Boolean).filter((x,i,a) => i===0 || String(x).toLowerCase() !== String(a[i-1]).toLowerCase());
    const esc = x => String(x).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
    const html = partes.map((x,i) => i === partes.length-1 ? `<b>${esc(x)}</b>` : `<span>${esc(x)}</span>`).join('<span class="ui3-sep" aria-hidden="true">/</span>');
    if(t.innerHTML !== html) t.innerHTML = html;
  }
  function tituloAba(){
    const E = window.SMARTREE_ESTADO || {};
    if(E.pub && NOME_VIEW[E.view] && !window.SMARTREE_APP) document.title = `${NOME_VIEW[E.view]} · ${E.pub.nome} · SmarTree`;
  }
  let agendado = false;
  function aplicar(){
    agendado = false;
    if(!ativo()) return;
    const main = document.querySelector("main") || document.body;
    obs.disconnect();
    try{ icones(); titulos(main); notas(main); vazios(main); rodape(); tituloAba(); ui3(); }
    finally{ obs.observe(document.body, {childList:true, subtree:true}); }
  }
  const obs = new MutationObserver(() => { if(!agendado && ativo()){ agendado = true; requestAnimationFrame(aplicar); } });
  const limparUI3 = () => { if(!document.documentElement.classList.contains("ui3")){ const t = document.getElementById("ui3-top"); if(t) t.remove(); document.querySelectorAll(".ui3-grp").forEach(g => g.hidden = true); } };
  const iniciar = () => { obs.observe(document.body, {childList:true, subtree:true}); new MutationObserver(() => { limparUI3(); if(ativo()) aplicar(); }).observe(document.documentElement, {attributes:true, attributeFilter:["class"]}); if(ativo()) aplicar(); };
  if(document.body) iniciar(); else document.addEventListener("DOMContentLoaded", iniciar);
  window.SmarTreeUI2 = {aplicar};
})();
