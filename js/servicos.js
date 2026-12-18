/* SmarTree · módulo Serviços: ordens de serviço e orçamentos (primeiro cliente: RD Manutenção Predial)
   Subpáginas no menu lateral (html[data-svsec]): Nova OS, Lista de OS, Novo orçamento, Lista de orçamentos, Análises.
   Perfis: master/admin fazem tudo; técnico vê e gera OS e orçamentos (sem status, exclusão e análises).
   As mesmas regras valem no banco (migração 014_servicos.sql). Cópias por e-mail: serviço próprio (email.smartree.com.br, Resend), com o PDF anexado. */
window.SmarTreeServicos = function(ctx){
"use strict";
const {esc} = ctx;
const MESES = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
const MES3 = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
const CAMPOS = ["condominioId","nome","solicitante","endereco","bairro","cidade","estado","telefone","email","problema","atendente","tecnico","dataServico","horario","atendimento","obs","dia","mes","validade"];
const FLAGS = ["garantia","contrato","avulso","execucao"];
const TIPOS = {
  os: {pre:"OS", nome:"Ordem de serviço", numrot:"Nº da OS", ini:"aberto", status:{aberto:"Aberto", resolvido:"Resolvido"}},
  orc: {pre:"ORC", nome:"Orçamento", numrot:"Nº do orçamento", ini:"enviado", status:{enviado:"Enviado", aprovado:"Aprovado", executado:"Executado"}}
};
const PLURAL = {aberto:"Abertas", resolvido:"Resolvidas", enviado:"Enviados", aprovado:"Aprovados", executado:"Executados"};
const SECAO_TIPO = {"nova-os":"os", "lista-os":"os", "nova-orc":"orc", "lista-orc":"orc"};
const hoje = () => { const d = new Date(); return {d, iso: `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`}; };
const fmtNum = (t, n) => TIPOS[t].pre + " " + String(n || 0).padStart(4, "0");
const fmtData = iso => { if(!iso) return "—"; const [a,m,d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}/${a}`; };
const brl = c => (c / 100).toLocaleString("pt-BR", {style:"currency", currency:"BRL"});
const abertura = o => { const d = new Date(o.criadoEm || Date.now()); return {ano: d.getFullYear(), mes: d.getMonth(), dia: d.getDate()}; };
const ehMaster = () => ["admin","master"].includes(ctx.perfil());
// white label: como a empresa chama os clientes (Configurações; migração 026)
const TERMOS = {condominio:["Condomínio","Condomínios","m"], cliente:["Cliente","Clientes","m"], unidade:["Unidade","Unidades","f"], loja:["Loja","Lojas","f"], empresa:["Empresa","Empresas","f"], imovel:["Imóvel","Imóveis","m"], obra:["Obra","Obras","f"]};
const termoChave = () => { const c = (E().cfg || {}).termo_cliente; return TERMOS[c] ? c : ctx.pubId() === "rd" ? "condominio" : "cliente"; };
const Tm = () => { const [S, P, g] = TERMOS[termoChave()], f = g === "f"; return {S, P, s: S.toLowerCase(), p: P.toLowerCase(), f, o: f ? "a" : "o", um: f ? "uma" : "um", novo: f ? "Nova" : "Novo", nenhum: f ? "Nenhuma" : "Nenhum"}; };

// estado por cliente
const st = {};
const E = () => { const pid = ctx.pubId(); if(!st[pid]) st[pid] = {dados:{os:[], orc:[]}, carregado:false, carregando:false, cfg:null, conds:[], semConds:false, editCond:null, buscaCond:"", confCond:null, nomes:{}, editando:{os:null, orc:null}, filtro:"todas", busca:"", confirma:null, ano:null, msg:null}; return st[pid]; };
let box = null, assin = {tecnico:null, contratante:null}, valorC = 0, tipo = "os";
const secao = () => { const s = document.documentElement.dataset.svsec || "nova-os"; return (["analises","config","condominios"].includes(s) && !ehMaster()) ? "nova-os" : s; };

/* ---------- dados ---------- */
const deLinha = r => ({...(r.dados || {}), id: r.id, numero: r.numero, status: r.status, tipo: r.tipo, assinTecnico: r.assin_tecnico || "", assinContratante: r.assin_contratante || "", valorCentavos: +r.valor_centavos || 0, emailEnviado: !!r.email_enviado, criadoEm: r.criado_em, criadoPor: r.criado_por});
const paraLinha = (t, o) => { const dados = {}; CAMPOS.forEach(c => { dados[c] = o[c] ?? ""; }); FLAGS.forEach(f => { dados[f] = !!o[f]; }); dados.ano = o.ano; return {dados, assin_tecnico: t === "os" ? (o.assinTecnico || null) : null, assin_contratante: t === "os" ? (o.assinContratante || null) : null, valor_centavos: t === "orc" || !o.contrato ? (o.valorCentavos || 0) : 0}; };
async function carregar(forcar){
  const e = E(), pid = ctx.pubId();
  if(!ctx.sb || e.carregando || (e.carregado && !forcar)) return;
  e.carregando = true;
  let r, c; try{ [r, c] = await Promise.all([ctx.sb.from("servicos").select("*").eq("publisher_id", pid).order("criado_em", {ascending:false}).limit(2000), ctx.sb.from("servicos_config").select("*").eq("publisher_id", pid)]); }catch(err){ r = {error: err}; }
  e.carregando = false; e.carregado = true;
  if(r.error){ e.erroCarga = true; }
  else { e.erroCarga = false; const linhas = (r.data || []).map(deLinha); e.dados.os = linhas.filter(x => x.tipo === "os"); e.dados.orc = linhas.filter(x => x.tipo === "orc"); }
  e.cfg = (c && !c.error && c.data && c.data[0]) || e.cfg || {};
  // condomínios cadastrados (migração 024); sem a tabela, a OS segue com o campo livre
  try{ const k = await ctx.sb.from("servicos_condominios").select("*").eq("publisher_id", pid).order("nome").limit(2000); e.semConds = !!k.error; e.conds = (!k.error && k.data) || []; }catch(err){ e.semConds = true; e.conds = []; }
  if(ehMaster() && ctx.sb && !e.nomesCarregados){ e.nomesCarregados = true; try{ const q = await ctx.sb.rpc("equipe_listar"); ((q.data && q.data.usuarios) || []).forEach(u => { e.nomes[u.id] = u.nome || u.email; }); }catch(err){} }
  if(box && ctx.pubId() === pid) render(box);
}
// logo da empresa (Configurar publisher) pronto para o PDF: imagem convertida em PNG
const marcaPub = () => (ctx.pub() || {}).marca || {};
const corMarca = () => { const c = marcaPub().cor || marcaPub().primaria; return /^#[0-9a-f]{6}$/i.test(c || "") ? c : "#1F5FBF"; };
const logoUrl = () => { const u = marcaPub().logoUrl; return /^https:\/\//.test(u || "") ? u : ""; };
function carregaLogo(){
  const e = E(), u = logoUrl();
  if(!u || e.logoDe === u) return; e.logoDe = u; e.logoPdf = null;
  const img = new Image(); img.crossOrigin = "anonymous";
  img.onload = () => { try{ const k = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); e.logoPdf = {data: c.toDataURL("image/png"), w: c.width, h: c.height}; }catch(err){ e.logoPdf = null; } };
  img.src = u;
}
const proximo = t => E().dados[t].reduce((m, o) => Math.max(m, +o.numero || 0), 0) + 1;

/* ---------- tela ---------- */
function render(b){
  box = b; const e = E();
  if(!e.carregado) carregar();
  carregaLogo();
  aplicaMenu();
  const s = secao();
  if(s === "condominios") renderConds();
  else if(s === "analises" || s === "config") renderAnalises();
  else if(s.startsWith("lista")){ tipo = SECAO_TIPO[s]; renderLista(); }
  else { tipo = SECAO_TIPO[s] || "os"; renderForm(); }

}
const SECOES = [["nova-os","Nova OS"],["lista-os","Lista de OS"],["nova-orc","Novo orçamento"],["lista-orc","Orçamentos"],["condominios","Condomínios"],["analises","Análises"],["config","Configurações"]];
const navHtml = () => `<nav class="sv-nav" aria-label="Seções">${SECOES.filter(([k]) => !["analises","config","condominios"].includes(k) || ehMaster()).map(([k, n]) => `<button type="button" data-svnav="${k}" aria-current="${secao() === k ? "page" : "false"}">${k === "condominios" ? Tm().P : n}</button>`).join("")}</nav>`;
function poeNavDeNovo(){ const n = box && box.querySelector(".sv-nav"); if(n) n.remove(); poeNav(); }
function poeNav(){ const sv = box && box.querySelector(".sv"); if(sv && !sv.querySelector(".sv-nav")){ sv.insertAdjacentHTML("afterbegin", navHtml()); ligaNav(); } }
function ligaNav(){ box.querySelectorAll("[data-svnav]").forEach(b => b.onclick = () => { document.documentElement.dataset.svsec = b.dataset.svnav; window.scrollTo(0, 0); }); }
function aplicaMenu(){
  document.querySelectorAll('.ui3-subs[data-de="servicos"] [data-sec="analises"], .ui3-subs[data-de="servicos"] [data-sec="config"], .ui3-subs[data-de="servicos"] [data-sec="condominios"]').forEach(b => b.hidden = !ehMaster());
  document.querySelectorAll('.ui3-subs[data-de="servicos"] [data-sec="condominios"]').forEach(b => { const n = b.querySelector("span") || b; if(n.textContent !== Tm().P) n.textContent = Tm().P; });
}
const rodape = () => (E().cfg && E().cfg.rodape) || (ctx.pubId() === "rd" ? "Rua Joaquim Roseira, 107 · Jd. Novo Taboão · CEP 05749-290 · Tel: (11) 98507-7434" : "");
const cidadeDoc = () => (E().cfg && E().cfg.cidade) || "São Paulo";
const nomeCliente = () => (ctx.pub() || {}).nome || "Empresa";

const CHIP = {aberto:"warn", resolvido:"ok", enviado:"accent", aprovado:"sv-apr", executado:"ok"};
const chip = (t, s) => `<span class="chip ${CHIP[s] || ""}">${TIPOS[t].status[s] || esc(s)}</span>`;
const erroCargaHtml = () => E().erroCarga ? `<div class="sv-aviso bad">Não foi possível carregar os dados do módulo.${ctx.admin() ? " Confira se a migração 014_servicos.sql foi rodada no Supabase." : ""}</div>` : "";
const secHead = (n, h, sub) => `<header class="sv-sec-h"><span class="sv-n">${n}</span><div><h3>${h}</h3>${sub ? `<p class="note">${sub}</p>` : ""}</div></header>`;

function renderForm(){
  const e = E(), t = tipo, T = TIPOS[t], orc = t === "orc", edit = e.editando[t] ? e.dados[t].find(o => o.id === e.editando[t]) : null;
  const st0 = edit ? edit.status : T.ini, ab = edit ? abertura(edit) : null;
  const titulo = edit ? `${fmtNum(t, edit.numero)} · ${esc(edit.nome || "")}` : (orc ? "Novo orçamento" : "Nova ordem de serviço");
  const sub = edit ? `${orc ? "Aberto" : "Aberta"} em ${String(ab.dia).padStart(2,"0")}/${String(ab.mes+1).padStart(2,"0")}/${ab.ano}${ehMaster() && edit.criadoPor && e.nomes[edit.criadoPor] ? ` por ${esc(e.nomes[edit.criadoPor])}` : ""}` : `Preencha os dados e salve. O número ${orc ? "do orçamento" : "da OS"} é gerado automaticamente.`;
  const emailTxt = edit ? (edit.emailEnviado ? "Enviada" + (orc ? "" : "s") : "Não enviada" + (orc ? "" : "s")) : "Sai ao salvar";
  box.innerHTML = `<div class="sv">
    ${erroCargaHtml()}
    <div class="result-head sv-head"><div class="sv-tit"><h2>${titulo}</h2><p class="note">${sub}</p></div>
      <div class="actions"><button type="button" class="btn" id="sv-b-branco">${edit ? (orc ? "Novo orçamento" : "Nova OS") : "Limpar"}</button>
        <button type="button" class="btn" id="sv-b-pdf" ${edit ? "" : "hidden"}>Baixar PDF</button>
        <button type="button" class="btn" id="sv-b-email" ${edit ? "" : "hidden"}>${edit && edit.emailEnviado ? "Reenviar" : "Enviar"} ${orc ? "cópia" : "cópias"}</button></div></div>
    <form class="sv-lay" id="sv-form" novalidate autocomplete="off">
    <div class="panel sv-folha">
      <section class="sv-bloco">${secHead(1, "Cliente e problema", orc ? "Quem pediu o orçamento e o que precisa ser feito." : "Quem pediu o serviço e o que aconteceu.")}<div class="sv-grade">
        <div class="sv-f c4 mfull"><label for="sv-nome">${Tm().S === "Cliente" ? "Cliente" : Tm().S + " / cliente"} <span class="ob">*</span></label><div class="sv-combo"><input id="sv-nome" class="in" maxlength="120" placeholder="${e.conds.length ? `Busque ${Tm().um} ${Tm().s} cadastrad${Tm().o} ou escreva o nome` : `Nome d${Tm().o} ${Tm().s}`}"${e.conds.length ? ' role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="sv-combo-lista"' : ""}><ul class="sv-combo-lista" id="sv-combo-lista" role="listbox" hidden></ul></div><input type="hidden" id="sv-condominioId"><span class="sv-condinfo" id="sv-condinfo"></span></div>${campo("solicitante","Solicitante",2,true,'maxlength="80"')}
        ${campo("endereco","Endereço",4,true,'maxlength="160"')}${campo("bairro","Bairro",2,false,'maxlength="80"')}
        ${campo("cidade","Cidade",3,false,'maxlength="80"')}
        <div class="sv-f c1"><label for="sv-estado">Estado</label><select id="sv-estado" class="in">${UFS.map(u => `<option>${u}</option>`).join("")}</select></div>
        ${campo("telefone","Telefone",2,true,'inputmode="tel" maxlength="16" placeholder="(11) 91234-5678"')}
        ${campo("email","E-mail do contratante",6,true,'type="email" maxlength="120" placeholder="Para enviar a cópia"')}
        <div class="sv-f c6"><label for="sv-problema">Descrição do problema <span class="ob">*</span></label><textarea id="sv-problema" class="in" rows="3" maxlength="500"></textarea><span class="sv-cont" data-cont="problema"></span></div>
      </div></section>
      <section class="sv-bloco">${secHead(2, "Agendamento")}<div class="sv-grade">
        ${campo("atendente","Atendente",3,false,'maxlength="80"')}${campo("tecnico","Técnico responsável",3,true,'maxlength="80"')}
        ${campo("dataServico", orc ? "Data da visita" : "Data do serviço",3,true,'type="date"')}${campo("horario","Horário",3,false,'type="time"')}
      </div></section>
      <section class="sv-bloco">${secHead(3, orc ? "Proposta" : "Atendimento")}<div class="sv-grade">
        ${orc ? "" : '<div class="sv-f c6"><span class="lb">Tipo</span><div class="sv-chk"><label><input type="checkbox" id="sv-garantia"> Garantia</label><label><input type="checkbox" id="sv-contrato"> Contrato</label><label><input type="checkbox" id="sv-avulso"> Avulso</label><label><input type="checkbox" id="sv-execucao"> Em execução</label></div></div>'}
        <div class="sv-f c6"><label for="sv-atendimento">${orc ? "Descrição do serviço proposto" : "Descrição do atendimento"}</label><textarea id="sv-atendimento" class="in" rows="7" maxlength="1000"></textarea><span class="sv-cont" data-cont="atendimento"></span></div>
        <div class="sv-f c6"><label for="sv-obs">Observações</label><textarea id="sv-obs" class="in" rows="4" maxlength="500"></textarea><span class="sv-cont" data-cont="obs"></span></div>
        ${orc ? "" : `<div class="sv-f c3" id="sv-valorbox"><label for="sv-valor">Valor do serviço (avulso)</label><input id="sv-valor" class="in" inputmode="numeric" placeholder="R$ 0,00"><span class="sv-condinfo">Entra na receita do mês. Em contrato, o valor já está no contrato.</span></div>`}
        ${orc ? `<div class="sv-f c3"><label for="sv-valor">Valor do orçamento <span class="ob">*</span></label><input id="sv-valor" class="in" inputmode="numeric" placeholder="R$ 0,00"></div>
        <div class="sv-f c3"><label for="sv-validade">Validade da proposta</label><select id="sv-validade" class="in"><option value="7">7 dias</option><option value="15">15 dias</option><option value="30">30 dias</option></select></div>` : ""}
      </div></section>
      <section class="sv-bloco">${secHead(4, orc ? "Data do documento" : "Data e assinaturas", orc ? "" : "O técnico e o contratante assinam com o dedo na tela.")}
        <div class="sv-data"><span>${esc(cidadeDoc())},</span><input id="sv-dia" class="in" inputmode="numeric" maxlength="2" aria-label="Dia"><span>de</span><select id="sv-mes" class="in" aria-label="Mês">${MESES.map((m, i) => `<option value="${i}">${m}</option>`).join("")}</select><span>de <b id="sv-ano"></b></span></div>
        ${orc ? "" : `<div class="sv-assin">${pad("tecnico","Técnico responsável")}${pad("contratante","Assinatura do contratante")}</div>`}</section>
    </div>
    <aside class="panel sv-lado">
      <div class="sv-lado-k">${T.numrot}</div>
      <div class="sv-lado-num"><b id="sv-num">${fmtNum(t, edit ? edit.numero : proximo(t))}</b>${chip(t, st0)}</div>
      <dl class="sv-dl">
        ${orc ? `<div><dt>Valor</dt><dd id="sv-r-valor">—</dd></div>` : `<div><dt>Assinaturas</dt><dd id="sv-r-assin">0 de 2</dd></div>`}
        <div><dt>${orc ? "Cópia por e-mail" : "Cópias por e-mail"}</dt><dd>${emailTxt}</dd></div>
      </dl>
      <button type="submit" class="btn primary sv-salvar" id="sv-b-salvar">${edit ? "Salvar alterações" : (orc ? "Salvar orçamento" : "Salvar ordem de serviço")}</button>
      <div id="sv-msg">${e.msg ? `<div class="sv-aviso ${e.msg[1]}">${esc(e.msg[0])}${e.condNovo ? ` ${esc(e.condNovo)} foi cadastrad${Tm().o} em ${Tm().P}.` : ""}${e.condFalhou ? ` Não foi possível cadastrar ${esc(e.condFalhou)} em ${Tm().P} (sem permissão). Peça ao Master para cadastrar.` : ""}</div>` : ""}</div>
      <p class="note">${orc ? "Ao salvar, o PDF vai por e-mail para a empresa e para o contratante." : "Com as duas assinaturas, o PDF vai por e-mail para a empresa e para o contratante ao salvar."}</p>
      <div class="sv-rod"><span>Rodapé do documento</span>${esc(rodape())}</div>
    </aside>
    </form>
  </div>`;
  e.msg = null; e.condNovo = null; e.condFalhou = null;
  preenche(edit);
  ligaForm(); poeNav();
}
const campo = (id, rot, col, ob, attrs) => `<div class="sv-f c${col}${col < 6 && col > 1 ? " mfull" : ""}"><label for="sv-${id}">${rot}${ob ? ' <span class="ob">*</span>' : ""}</label><input id="sv-${id}" class="in" ${attrs}></div>`;
const pad = (k, rot) => `<div class="sv-pad" data-pad="${k}"><div class="sv-tela"><span class="sv-base"></span><span class="sv-dica">Assine com o dedo aqui</span><canvas></canvas></div><div class="sv-rot"><span>${rot}</span><button type="button" class="sv-lnk" data-limpar="${k}">Limpar</button></div></div>`;
const $f = id => box.querySelector("#sv-" + id);

function preenche(o){
  const h = hoje();
  if(o){ CAMPOS.forEach(c => { const el = $f(c); if(el && o[c] != null && o[c] !== "") el.value = o[c]; }); FLAGS.forEach(f => { const el = $f(f); if(el) el.checked = !!o[f]; }); }
  if(!o || !o.dataServico) $f("dataServico").value = h.iso;
  if(!o || !o.dia) $f("dia").value = String(h.d.getDate()).padStart(2, "0");
  if(!o || o.mes === "" || o.mes == null) $f("mes").value = String(h.d.getMonth());
  if(!o || !o.estado) $f("estado").value = "SP";
  if(!o || !o.cidade) $f("cidade").value = cidadeDoc();
  if($f("validade") && (!o || !o.validade)) $f("validade").value = "15";
  box.querySelector("#sv-ano").textContent = (o && o.ano) || h.d.getFullYear();
  valorC = o ? (+o.valorCentavos || 0) : 0; if($f("valor")) $f("valor").value = valorC ? brl(valorC) : "";
  assin = {tecnico: o && o.assinTecnico || null, contratante: o && o.assinContratante || null};
  contadores();
}
function contadores(){ box.querySelectorAll("[data-cont]").forEach(s => { const t = $f(s.dataset.cont), n = t.value.length, max = +t.maxLength; s.textContent = `${n} de ${max} caracteres`; s.classList.toggle("limite", n >= max * 0.9); }); }
const prontaEmail = () => { const e = E(); return !!e.editando[tipo] && (tipo === "orc" || !!(assin.tecnico && assin.contratante)); };
function botoes(){
  const b = $f("b-email"); if(b){ b.disabled = !prontaEmail(); b.title = prontaEmail() ? "" : "Faltam as duas assinaturas"; }
  const ra = $f("r-assin"); if(ra){ const n = (assin.tecnico ? 1 : 0) + (assin.contratante ? 1 : 0); ra.textContent = `${n} de 2`; ra.className = n === 2 ? "ok" : ""; }
  const rv = $f("r-valor"); if(rv) rv.textContent = valorC ? brl(valorC) : "—";
}

function ligaForm(){
  const e = E();
  ["problema","atendimento","obs"].forEach(id => $f(id).addEventListener("input", contadores));
  // condomínio cadastrado: ao escolher, preenche os dados; nome novo = cliente avulso, campos livres
  const nomeEl = $f("nome"), acharCond = v => e.conds.find(k => k.ativo !== false && k.nome.trim().toLowerCase() === String(v || "").trim().toLowerCase());
  const infoCond = () => {
    const k = $f("condominioId").value && e.conds.find(x => x.id === $f("condominioId").value), info = $f("condinfo");
    if(!info) return;
    // só avisa quando o cliente não está cadastrado (avulso); cadastrado não mostra nada
    info.className = "sv-condinfo" + (!k && nomeEl.value.trim() ? " av" : "");
    info.textContent = !k && nomeEl.value.trim() && e.conds.length ? "Cliente não cadastrado: preencha os dados manualmente" : "";
  };
  const aplicaCond = () => {
    const k = acharCond(nomeEl.value);
    if(k && $f("condominioId").value !== k.id){
      $f("condominioId").value = k.id; nomeEl.value = k.nome;
      [["solicitante","contato"],["email","email"],["endereco","endereco"],["bairro","bairro"],["cidade","cidade"],["telefone","telefone"]].forEach(([c, d]) => { if(k[d]) $f(c).value = k[d]; });
      if(k.estado) $f("estado").value = k.estado;
      if($f("contrato")) $f("contrato").checked = !!k.contrato; if($f("avulso")) $f("avulso").checked = !k.contrato; if(e.mostraValor) e.mostraValor();
      botoes();
    } else if(!k && $f("condominioId").value){
      // saiu de um condomínio cadastrado: limpa só o que veio dele e não foi mexido
      const ant = e.conds.find(x => x.id === $f("condominioId").value); $f("condominioId").value = "";
      if(ant){ [["solicitante","contato"],["email","email"],["endereco","endereco"],["bairro","bairro"],["telefone","telefone"]].forEach(([c, d]) => { if(ant[d] && $f(c).value === ant[d]) $f(c).value = ""; });
        if(ant.contrato && $f("contrato")) $f("contrato").checked = false; if(!ant.contrato && $f("avulso")) $f("avulso").checked = false; if(e.mostraValor) e.mostraValor(); botoes(); }
    }
    infoCond();
  };
  nomeEl.addEventListener("change", aplicaCond); infoCond();
  // lista de seleção própria (no lugar da sugestão do navegador)
  const lista = box.querySelector("#sv-combo-lista"), ativos = () => e.conds.filter(k => k.ativo !== false);
  const semAc = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  let opcoes = [], marcado = -1;
  const fechar = () => { lista.hidden = true; nomeEl.setAttribute("aria-expanded", "false"); nomeEl.removeAttribute("aria-activedescendant"); marcado = -1; };
  const marcar = i => { marcado = i; lista.querySelectorAll("[role=option]").forEach((li, j) => li.setAttribute("aria-selected", j === i)); const li = lista.children[i]; if(li){ nomeEl.setAttribute("aria-activedescendant", li.id); li.scrollIntoView({block:"nearest"}); } };
  const abrir = () => {
    if(!e.conds.length) return;
    const q = semAc(nomeEl.value.trim());
    opcoes = ativos().filter(k => !q || semAc([k.nome, k.bairro, k.contato].join(" ")).includes(q)).slice(0, 50);
    const exato = q && ativos().some(k => semAc(k.nome) === q);
    lista.innerHTML = (q && !opcoes.length ? `<li class="sv-op-vazio">${Tm().nenhum} ${Tm().s} cadastrad${Tm().o} com esse nome.</li>` : "") + opcoes.map((k, i) => `<li role="option" id="sv-op-${i}" data-i="${i}" aria-selected="false"><span class="sv-op-n">${esc(k.nome)}</span><span class="sv-op-d">${esc([k.contato, k.bairro || k.cidade].filter(Boolean).join(" · ") || "Sem contato cadastrado")}</span><span class="chip ${k.contrato ? "ok" : ""}">${k.contrato ? "Contrato" : "Avulso"}</span></li>`).join("")
      + (q && !exato ? `<li class="sv-op-av${opcoes.length ? "" : " so"}" role="option" id="sv-op-av" data-i="-2" aria-selected="false">Usar “${esc(nomeEl.value.trim())}” como cliente avulso</li>` : "");
    lista.hidden = !lista.children.length; nomeEl.setAttribute("aria-expanded", String(!lista.hidden)); marcado = -1;
  };
  const escolher = i => {
    if(i >= 0 && opcoes[i]){ nomeEl.value = opcoes[i].nome; aplicaCond(); }
    else { aplicaCond(); }
    fechar();
  };
  nomeEl.addEventListener("input", () => { aplicaCond(); abrir(); });
  nomeEl.addEventListener("focus", abrir);
  nomeEl.addEventListener("click", abrir);
  nomeEl.addEventListener("keydown", ev => {
    const n = lista.children.length, itens = [...lista.querySelectorAll("[role=option]")];
    if(ev.key === "ArrowDown"){ ev.preventDefault(); if(lista.hidden) abrir(); marcar(Math.min(itens.length - 1, marcado + 1)); }
    else if(ev.key === "ArrowUp"){ ev.preventDefault(); marcar(Math.max(0, marcado - 1)); }
    else if(ev.key === "Enter" && !lista.hidden && marcado >= 0 && n){ ev.preventDefault(); escolher(+itens[marcado].dataset.i); }
    else if(ev.key === "Escape" || ev.key === "Tab") fechar();
  });
  lista.addEventListener("mousedown", ev => ev.preventDefault());
  lista.addEventListener("click", ev => { const li = ev.target.closest("[role=option]"); if(li) escolher(+li.dataset.i); });
  nomeEl.addEventListener("blur", () => setTimeout(fechar, 120));
  const vb = box.querySelector("#sv-valorbox"), cc = $f("contrato"), ca = $f("avulso");
  const mostraValor = () => { if(vb && cc) vb.hidden = cc.checked; };
  // contrato e avulso: um ou outro
  if(cc) cc.addEventListener("change", () => { if(cc.checked && ca) ca.checked = false; mostraValor(); });
  if(ca) ca.addEventListener("change", () => { if(ca.checked && cc) cc.checked = false; mostraValor(); });
  mostraValor(); e.mostraValor = mostraValor;
  $f("telefone").addEventListener("input", ev => { const d = ev.target.value.replace(/\D/g, "").slice(0, 11); ev.target.value = d.length > 6 ? `(${d.slice(0,2)}) ${d.slice(2, d.length - 4)}-${d.slice(-4)}` : d.length > 2 ? `(${d.slice(0,2)}) ${d.slice(2)}` : d; });
  $f("dia").addEventListener("input", ev => { ev.target.value = ev.target.value.replace(/\D/g, "").slice(0, 2); });
  if($f("valor")) $f("valor").addEventListener("input", ev => { valorC = +ev.target.value.replace(/\D/g, "").slice(0, 11) || 0; ev.target.value = valorC ? brl(valorC) : ""; botoes(); });
  box.querySelectorAll(".sv-pad").forEach(ligaPad);
  $f("b-branco").onclick = () => { e.editando[tipo] = null; renderForm(); };
  $f("b-pdf").onclick = baixarPdf;
  $f("b-email").onclick = enviarEmail;
  $f("form").addEventListener("submit", salvar);
  botoes();
}
function ligaPad(p){
  const nome = p.dataset.pad, cv = p.querySelector("canvas"), c2 = cv.getContext("2d");
  let des = false, ult = null;
  const prep = () => { c2.lineWidth = 2.4; c2.lineCap = "round"; c2.lineJoin = "round"; c2.strokeStyle = "#14213D"; c2.fillStyle = "#14213D"; };
  const marca = on => { p.classList.toggle("feito", on); p.querySelector(".sv-dica").hidden = on; };
  const desenhaSalva = () => { if(!assin[nome]) return; const i = new Image(); i.onload = () => { const r = cv.getBoundingClientRect(); c2.drawImage(i, 0, 0, r.width, r.height); }; i.src = assin[nome]; };
  const ajusta = () => { const r = cv.getBoundingClientRect(); if(!r.width) return; const dpr = window.devicePixelRatio || 1; cv.width = r.width * dpr; cv.height = r.height * dpr; c2.setTransform(dpr,0,0,dpr,0,0); prep(); desenhaSalva(); };
  const pt = ev => { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
  cv.addEventListener("pointerdown", ev => { ev.preventDefault(); cv.setPointerCapture(ev.pointerId); des = true; ult = pt(ev); c2.beginPath(); c2.arc(ult[0], ult[1], 1.1, 0, Math.PI*2); c2.fill(); });
  cv.addEventListener("pointermove", ev => { if(!des) return; const q = pt(ev); c2.beginPath(); c2.moveTo(ult[0], ult[1]); c2.quadraticCurveTo(ult[0], ult[1], (ult[0]+q[0])/2, (ult[1]+q[1])/2); c2.lineTo(q[0], q[1]); c2.stroke(); ult = q; });
  const fim = () => { if(!des) return; des = false; assin[nome] = cv.toDataURL("image/png"); marca(true); botoes(); };
  cv.addEventListener("pointerup", fim); cv.addEventListener("pointercancel", fim);
  p.querySelector("[data-limpar]").onclick = () => { c2.clearRect(0, 0, cv.width, cv.height); assin[nome] = null; marca(false); botoes(); };
  marca(!!assin[nome]);
  new ResizeObserver(ajusta).observe(cv);
}
function lerForm(){
  const o = {}; CAMPOS.forEach(c => { const el = $f(c); o[c] = el ? el.value.trim() : ""; }); FLAGS.forEach(f => { const el = $f(f); o[f] = !!(el && el.checked); });
  o.ano = +box.querySelector("#sv-ano").textContent; o.assinTecnico = assin.tecnico || ""; o.assinContratante = assin.contratante || ""; o.valorCentavos = valorC;
  return o;
}
function valida(){
  let primeiro = null; box.querySelectorAll(".erro").forEach(x => x.classList.remove("erro"));
  ["nome","solicitante","endereco","telefone","email","problema","tecnico","dataServico"].concat(tipo === "orc" ? ["valor"] : []).forEach(id => {
    const el = $f(id); let ok = !!el.value.trim();
    if(id === "email") ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(el.value.trim());
    if(id === "telefone") ok = el.value.replace(/\D/g, "").length >= 10;
    if(id === "valor") ok = valorC > 0;
    if(!ok){ el.closest(".sv-f").classList.add("erro"); primeiro = primeiro || el; }
  });
  if(primeiro){ primeiro.focus(); primeiro.scrollIntoView({block:"center", behavior:"smooth"}); }
  return !primeiro;
}
const msg = (txt, cls) => { const m = box.querySelector("#sv-msg"); if(m) m.innerHTML = `<div class="sv-aviso ${cls}">${esc(txt)}</div>`; };
// cliente avulso (não cadastrado) entra sozinho em Condomínios ao salvar a OS ou o orçamento
async function cadastrarAvulso(){
  const e = E(), nome = ($f("nome").value || "").trim();
  if(e.semConds || $f("condominioId").value || nome.length < 2) return;
  if(e.conds.some(k => k.nome.trim().toLowerCase() === nome.toLowerCase())) return;
  const v = c => ($f(c) && $f(c).value || "").trim() || null;
  const d = {publisher_id: ctx.pubId(), nome, contato: v("solicitante"), telefone: v("telefone"), email: (v("email") || "").toLowerCase() || null, endereco: v("endereco"), bairro: v("bairro"), cidade: v("cidade"), estado: v("estado"), contrato: !!($f("contrato") && $f("contrato").checked), valor_centavos: 0};
  try{
    const r = await ctx.sb.from("servicos_condominios").insert(d).select().single();
    if(r.error || !r.data){ e.condFalhou = nome; console.warn("cadastro automático do cliente falhou", r.error); return; }
    e.conds = e.conds.concat([r.data]).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    $f("condominioId").value = r.data.id; e.condNovo = r.data.nome;
  }catch(err){}
}
async function salvar(ev){
  ev.preventDefault();
  if(!valida()){ msg("Preencha os campos marcados em vermelho.", "bad"); return; }
  await cadastrarAvulso();
  const e = E(), t = tipo, pid = ctx.pubId(), o = lerForm(), linha = paraLinha(t, o), b = $f("b-salvar"); b.disabled = true;
  try{
    if(e.editando[t]){
      const r = await ctx.sb.from("servicos").update(linha).eq("id", e.editando[t]).select().single();
      if(r.error) throw r.error;
      const i = e.dados[t].findIndex(x => x.id === e.editando[t]); e.dados[t][i] = deLinha(r.data);
      e.msg = [`${fmtNum(t, r.data.numero)} ${t === "os" ? "atualizada" : "atualizado"}.`, "ok"];
    } else {
      const r = await ctx.sb.from("servicos").insert({...linha, publisher_id: pid, tipo: t, numero: proximo(t), status: TIPOS[t].ini, criado_em: new Date().toISOString()}).select().single();
      if(r.error) throw r.error;
      const novo = deLinha(r.data); e.dados[t].unshift(novo); e.editando[t] = novo.id;
      e.msg = [t === "orc" ? `${fmtNum(t, novo.numero)} salvo como Enviado, aberto em ${fmtData(novo.criadoEm)}. Agora é só enviar a cópia por e-mail.` : `${fmtNum(t, novo.numero)} salva como Aberta. ${prontaEmail() ? "Já dá para enviar as cópias por e-mail." : "Colete as duas assinaturas para enviar as cópias por e-mail."}`, "ok"];
    }
  }catch(err){ b.disabled = false; msg("Não foi possível salvar agora." + (ctx.admin() && /relation|servicos/.test((err && err.message) || "") ? " Confira se a migração 014_servicos.sql foi rodada." : " Tente de novo."), "bad"); return; }
  const id = e.editando[t], salvo = e.dados[t].find(x => x.id === id);
  if(salvo && podeAuto(t, salvo)){
    b.textContent = "Enviando cópias…";
    try{ if(await disparar(t, salvo, id)) e.msg = [`${fmtNum(t, salvo.numero)} ${t === "os" ? "salva" : "salvo"} e cópia enviada por e-mail para ${e.cfg.email_empresa} e ${salvo.email}.`, "ok"]; }
    catch(err){ e.msg = [`${fmtNum(t, salvo.numero)} ${t === "os" ? "salva" : "salvo"}, mas o e-mail não foi enviado (${String((err && err.message) || "falha no envio").replace(/\.+$/, "")}). Use o botão de enviar cópias para tentar de novo.`, "bad"]; }
  } else if(salvo && !salvo.emailEnviado){
    const falta = !(e.cfg && e.cfg.email_empresa) ? (ehMaster() ? " O e-mail não foi enviado: cadastre o e-mail da empresa em Ordens e orçamentos › Configurações." : " O e-mail não foi enviado: o e-mail da empresa ainda não foi cadastrado.") : (t === "os" && !(salvo.assinTecnico && salvo.assinContratante)) ? " As cópias saem por e-mail assim que as duas assinaturas forem salvas." : "";
    e.msg = [e.msg[0].replace(/ (Agora é só enviar|Já dá para enviar|Colete as duas)[^.]*\./, "") + falta, e.msg[1]];
  }
  if(ctx.pubId() === pid && box) renderForm();
}

/* ---------- PDF ---------- */
function gerarPdf(t, o){
  const { jsPDF } = window.jspdf, pdf = new jsPDF({unit:"mm", format:"a4"}), W = 210, M = 15; let y = 18;
  const cor = corMarca(), lg = E().logoPdf;
  const rgb = (h => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h).trim()); const n = m ? parseInt(m[1], 16) : 0x1F5FBF; return [n >> 16, (n >> 8) & 255, n & 255]; })(cor);
  // logo da empresa no topo (white label); sem logo, só o nome
  let xt = M;
  if(lg){ try{ const h = 13, w = Math.min(42, h * lg.w / lg.h), hh = w * lg.h / lg.w; pdf.addImage(lg.data, "PNG", M, y - 9 + (h - hh) / 2, w, hh); xt = M + w + 4; }catch(err){ xt = M; } }
  pdf.setTextColor(19,35,63); pdf.setFont("helvetica","bold"); pdf.setFontSize(15); pdf.text(nomeCliente().toUpperCase(), xt, y - 1);
  pdf.setFont("helvetica","normal"); pdf.setFontSize(9.5); pdf.text(TIPOS[t].nome, xt, y + 4);
  pdf.setFont("helvetica","bold"); pdf.setFontSize(15); pdf.setTextColor(...rgb); pdf.text(fmtNum(t, o.numero), W - M, y, {align:"right"});
  y += 9; pdf.setDrawColor(...rgb); pdf.setLineWidth(0.8); pdf.line(M, y, W - M, y); y += 7;
  const titulo = s => { pdf.setFont("helvetica","bold"); pdf.setFontSize(10.5); pdf.setTextColor(...rgb); pdf.text(s.toUpperCase(), M, y); y += 5.5; };
  const par = (r, v, x, w) => { pdf.setFont("helvetica","bold"); pdf.setFontSize(8); pdf.setTextColor(92,103,125); pdf.text(r, x, y); pdf.setFont("helvetica","normal"); pdf.setFontSize(10); pdf.setTextColor(19,35,63); const l = pdf.splitTextToSize(String(v || "—"), w); pdf.text(l, x, y + 4.5); return 4.5 + l.length * 4.4; };
  const linha = it => { let h = 0; it.forEach(([r, v, x, w]) => { h = Math.max(h, par(r, v, M + x, w)); }); y += h + 2.5; };
  const texto = (r, v) => { pdf.setFont("helvetica","bold"); pdf.setFontSize(8); pdf.setTextColor(92,103,125); pdf.text(r, M, y); pdf.setFont("helvetica","normal"); pdf.setFontSize(10); pdf.setTextColor(19,35,63); const l = pdf.splitTextToSize(String(v || "—"), W - 2*M); pdf.text(l, M, y + 4.5); y += 4.5 + l.length * 4.4 + 3; };
  titulo("1. Cliente e problema");
  linha([[Tm().S, o.nome, 0, 110], ["Solicitante", o.solicitante, 115, 65]]);
  linha([["Endereço", o.endereco, 0, 110], ["Bairro", o.bairro, 115, 65]]);
  linha([["Cidade", o.cidade, 0, 60], ["Estado", o.estado, 65, 20], ["Telefone", o.telefone, 90, 40], ["E-mail", o.email, 132, 48]]);
  texto("Descrição do problema", o.problema); y += 2;
  titulo("2. Agendamento");
  linha([["Atendente", o.atendente, 0, 55], ["Técnico responsável", o.tecnico, 60, 60], [t === "orc" ? "Data da visita" : "Data do serviço", fmtData(o.dataServico), 125, 30], ["Horário", o.horario, 160, 20]]); y += 2;
  titulo(t === "orc" ? "3. Proposta" : "3. Atendimento");
  if(t === "os") linha([["Garantia", o.garantia ? "Sim" : "Não", 0, 30], ["Contrato", o.contrato ? "Sim" : "Não", 35, 30], ["Avulso", o.avulso ? "Sim" : "Não", 70, 30], ["Em execução", o.execucao ? "Sim" : "Não", 105, 30]]);
  texto(t === "orc" ? "Descrição do serviço proposto" : "Descrição do atendimento", o.atendimento); texto("Observações", o.obs);
  if(t === "orc") linha([["Valor do orçamento", brl(+o.valorCentavos || 0), 0, 80], ["Validade da proposta", `${o.validade || 15} dias`, 90, 60]]);
  else if(!o.contrato && +o.valorCentavos) linha([["Valor do serviço", brl(+o.valorCentavos), 0, 80]]);
  y = t === "orc" ? y + 6 : Math.max(y + 4, 205);
  pdf.setFont("helvetica","normal"); pdf.setFontSize(11); pdf.setTextColor(19,35,63);
  pdf.text(`${cidadeDoc()}, ${o.dia || "____"} de ${MESES[+o.mes] || "__________"} de ${o.ano}`, M, y); y += 8;
  if(t === "os"){
    const ass = (img, r, x) => { if(img) try{ pdf.addImage(img, "PNG", x, y, 80, 30); }catch(err){} pdf.setDrawColor(92,103,125); pdf.setLineWidth(0.3); pdf.line(x, y + 31, x + 80, y + 31); pdf.setFontSize(9); pdf.setTextColor(92,103,125); pdf.text(r, x + 40, y + 36, {align:"center"}); };
    ass(o.assinTecnico, "Técnico responsável" + (o.tecnico ? ` · ${o.tecnico}` : ""), M); ass(o.assinContratante, "Assinatura do contratante", W - M - 80);
  }
  pdf.setFontSize(8.5); pdf.setTextColor(92,103,125); pdf.text(rodape(), W/2, 287, {align:"center"});
  return pdf;
}
const docAtual = () => { const e = E(); return {...(e.dados[tipo].find(x => x.id === e.editando[tipo]) || {}), ...lerForm()}; };
const nomeArq = (t, o) => `${fmtNum(t, o.numero).replace(" ", "-")}-${(o.nome || "cliente").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w]+/g, "-")}.pdf`;
function baixarPdf(){
  if(!window.jspdf){ msg("Não foi possível gerar o PDF agora.", "bad"); return; }
  const o = docAtual(); gerarPdf(tipo, o).save(nomeArq(tipo, o));
}

/* ---------- e-mail: serviço da SmarTree (email.smartree.com.br, Resend) para a empresa e o contratante, com o PDF anexado ---------- */
const EMAIL_URL = "https://email.smartree.com.br";
// PDF assinado no armazenamento (bucket servicos-pdf, migração 015) e link válido por 1 ano para o e-mail.
// Se o bucket ainda não existir, segue sem link: o PDF continua indo como anexo.
async function linkPdf(t, o, blob){
  try{
    const caminho = `${ctx.pubId()}/${nomeArq(t, o)}`;
    const up = await ctx.sb.storage.from("servicos-pdf").upload(caminho, blob, {contentType: "application/pdf", upsert: true});
    if(up.error) return "";
    const r = await ctx.sb.storage.from("servicos-pdf").createSignedUrl(caminho, 60 * 60 * 24 * 365, {download: nomeArq(t, o)});
    return r.error ? "" : (r.data && r.data.signedUrl) || "";
  }catch(err){ return ""; }
}
const paraBase64 = blob => new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = () => falha(r.error); r.readAsDataURL(blob); });
// corpo do e-mail: o formulário inteiro, na ordem da tela, em tabela simples (lida bem em qualquer programa de e-mail)
function corpoEmail(t, o, link){
  const orc = t === "orc", v = x => (x === undefined || x === null || String(x).trim() === "") ? "—" : String(x), sn = b => b ? "Sim" : "Não";
  const ab = abertura(o), dataDoc = `${cidadeDoc()}, ${String(o.dia || ab.dia).padStart(2, "0")} de ${MESES[o.mes !== undefined && o.mes !== "" ? +o.mes : ab.mes]} de ${o.ano || ab.ano}`;
  const assinou = (img, quem) => img ? `Assinado${quem ? " por " + quem : ""} (assinatura no PDF)` : "Sem assinatura";
  const secoes = [
    ["Cliente e problema", [[Tm().S, o.nome], ["Solicitante", o.solicitante], ["Endereço", o.endereco], ["Bairro", o.bairro], ["Cidade", o.cidade], ["Estado", o.estado], ["Telefone", o.telefone], ["E-mail do contratante", o.email], ["Descrição do problema", o.problema]]],
    ["Agendamento", [["Atendente", o.atendente], ["Técnico responsável", o.tecnico], [orc ? "Data da visita" : "Data do serviço", fmtData(o.dataServico)], ["Horário", o.horario]]],
    [orc ? "Proposta" : "Atendimento", [...(orc ? [] : [["Garantia", sn(o.garantia)], ["Contrato", sn(o.contrato)], ["Avulso", sn(o.avulso)], ["Em execução", sn(o.execucao)]]),
      [orc ? "Descrição do serviço proposto" : "Descrição do atendimento", o.atendimento], ["Observações", o.obs],
      ...(orc ? [["Valor do orçamento", brl(o.valorCentavos || 0)], ["Validade da proposta", o.validade ? `${o.validade} dias` : ""]] : !o.contrato && +o.valorCentavos ? [["Valor do serviço", brl(+o.valorCentavos)]] : [])]],
    [orc ? "Data" : "Data e assinaturas", [["Data do documento", dataDoc], ...(orc ? [] : [["Assinatura do técnico", assinou(o.assinTecnico, o.tecnico)], ["Assinatura do contratante", assinou(o.assinContratante, "")]])]]
  ];
  const titulo = fmtNum(t, o.numero), empresa = nomeCliente();
  const linha = (k, x) => `<tr><td style="padding:8px 12px;border-bottom:1px solid #E3E6EB;color:#5B6472;width:38%;vertical-align:top;font-size:13px">${esc(k)}</td><td style="padding:8px 12px;border-bottom:1px solid #E3E6EB;font-size:14px;white-space:pre-line">${esc(v(x))}</td></tr>`;
  const html = `<div style="background:#F6F7F9;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#14181F">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #E3E6EB;border-radius:10px;border-collapse:separate">
<tr><td style="padding:22px 24px 6px">${logoUrl() ? `<img src="${esc(logoUrl())}" alt="${esc(empresa)}" style="display:block;max-height:44px;max-width:180px;margin-bottom:12px;border:0">` : ""}<div style="font-size:13px;color:#5B6472">${esc(empresa)} · ${esc(TIPOS[t].nome)}</div><div style="font-size:21px;font-weight:bold;margin-top:4px">${esc(titulo)}</div><div style="font-size:14px;color:#5B6472;margin-top:4px">${esc(o.nome || "")}</div></td></tr>
<tr><td style="padding:12px 24px 4px;font-size:14px">Segue a cópia ${orc ? "do orçamento" : "da ordem de serviço"}${orc ? "" : " assinada"}. O documento completo está no PDF anexo${link ? " e também no botão abaixo" : ""}.</td></tr>
${link ? `<tr><td style="padding:12px 24px"><a href="${esc(link)}" style="display:inline-block;background:${corMarca()};color:#fff;text-decoration:none;font-weight:bold;padding:11px 18px;border-radius:8px;font-size:14px">Baixar o PDF</a></td></tr>` : ""}
${secoes.map(([n, ls]) => `<tr><td style="padding:16px 24px 4px;font-size:12px;font-weight:bold;letter-spacing:.06em;text-transform:uppercase;color:${corMarca()}">${esc(n)}</td></tr><tr><td style="padding:0 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${ls.map(([k, x]) => linha(k, x)).join("")}</table></td></tr>`).join("")}
<tr><td style="padding:18px 24px 22px;font-size:12px;color:#5B6472;border-top:1px solid #E3E6EB">${esc(empresa)} · ${esc(rodape())}<br>Para responder, use o próprio e-mail: a resposta vai para ${esc(empresa)}.</td></tr>
</table></div>`;
  const texto = [`${empresa} · ${titulo}`, o.nome || "", link ? `PDF: ${link}` : "PDF anexo", "", ...secoes.flatMap(([n, ls]) => [n.toUpperCase(), ...ls.map(([k, x]) => `${k}: ${v(x)}`), ""]), `${empresa} · ${rodape()}`].join("\n");
  return {assunto: `${titulo} · ${empresa} · ${o.nome || ""}`.replace(/ · $/, ""), html, texto};
}
// envia a cópia (empresa + contratante) e marca o documento como enviado; erro vira exceção com mensagem clara
async function disparar(t, o, id){
  const e = E(), destino = e.cfg && e.cfg.email_empresa;
  if(!destino || !window.jspdf) return false;
  if(ctx.pubId() === "demo") throw new Error("Na demonstração o envio por e-mail fica desligado.");
  const blob = gerarPdf(t, o).output("blob"), link = await linkPdf(t, o, blob), c = corpoEmail(t, o, link);
  let token = null; try{ const {data} = await ctx.sb.auth.getSession(); token = data && data.session && data.session.access_token; }catch(err){}
  let r, j = {};
  try{
    r = await fetch(EMAIL_URL + "/servicos", {method: "POST", headers: {"content-type": "application/json", Authorization: "Bearer " + (token || "")},
      body: JSON.stringify({id, assunto: c.assunto, html: c.html, texto: c.texto, pdf: await paraBase64(blob), pdfNome: nomeArq(t, o), empresa: nomeCliente()})});
    j = await r.json().catch(() => ({}));
  }catch(err){ throw new Error("Sem conexão com o serviço de e-mail. Confira a internet e tente de novo."); }
  if(!r.ok) throw new Error(j.erro || "O serviço de e-mail não respondeu. Tente de novo.");
  const u = await ctx.sb.from("servicos").update({email_enviado: true, email_em: new Date().toISOString()}).eq("id", id).select().single();
  if(!u.error){ const i = e.dados[t].findIndex(x => x.id === id); if(i >= 0) e.dados[t][i] = deLinha(u.data); }
  return true;
}
// envio automático ao salvar: só na primeira vez, com o e-mail da empresa cadastrado e (na OS) as duas assinaturas
const podeAuto = (t, o) => !!(E().cfg && E().cfg.email_empresa) && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(o.email || "") && (t === "orc" || !!(o.assinTecnico && o.assinContratante)) && !o.emailEnviado;
async function enviarEmail(){
  const e = E(), t = tipo, o = docAtual(), destino = e.cfg && e.cfg.email_empresa;
  if(!destino){ msg(ehMaster() ? "Cadastre o e-mail da empresa em Ordens e orçamentos › Configurações antes de enviar as cópias." : "O e-mail da empresa ainda não foi cadastrado. Peça ao Master para cadastrar.", "bad"); return; }
  if(!window.jspdf){ msg("Não foi possível gerar o PDF agora.", "bad"); return; }
  const b = $f("b-email"); b.disabled = true; b.textContent = "Enviando…";
  try{ await disparar(t, o, e.editando[t]); msg(`Cópia de ${fmtNum(t, o.numero)} enviada para ${destino} e ${o.email}.`, "ok"); }
  catch(err){ msg("Não foi possível enviar: " + String((err && err.message) || "tente de novo em alguns minutos").replace(/\.+$/, "") + ".", "bad"); }
  b.disabled = false; b.textContent = t === "orc" ? "Reenviar cópia" : "Reenviar cópias"; botoes();
}

/* ---------- listas ---------- */
function renderLista(){
  const e = E(), t = tipo, T = TIPOS[t], a = e.dados[t], mst = ehMaster();
  const q = e.busca.trim().toLowerCase();
  const vis = a.filter(o => (e.filtro === "todas" || o.status === e.filtro) && (!q || [o.nome, o.bairro, o.tecnico, o.solicitante, fmtNum(t, o.numero), o.cidade].join(" ").toLowerCase().includes(q))).sort((x, y) => (y.numero || 0) - (x.numero || 0));
  const orc = t === "orc", tot = soma => brl(soma);
  const kpis = Object.keys(T.status).map(k => `<div class="card"><span class="k">${PLURAL[k]}</span><span class="v">${a.filter(o => o.status === k).length}</span></div>`).join("")
    + `<div class="card"><span class="k">${orc ? "Valor em orçamentos" : "Total"}</span><span class="v">${orc ? tot(a.reduce((s, o) => s + (+o.valorCentavos || 0), 0)) : a.length}</span></div>`;
  const vazio = txt => `<div class="sv-vazio">${txt}</div>`;
  const cab = orc ? ["Nº","Cliente","Aberto em","Técnico","Valor","E-mail","Status",""] : ["Nº","Cliente","Data do serviço","Técnico","Assinaturas","E-mail","Status",""];
  box.innerHTML = `<div class="sv">
    ${erroCargaHtml()}
    <div class="result-head sv-head"><div class="sv-tit"><h2>${orc ? "Orçamentos" : "Ordens de serviço"}</h2><p class="note">${a.length ? `${a.length} ${orc ? (a.length === 1 ? "orçamento" : "orçamentos") : (a.length === 1 ? "ordem de serviço" : "ordens de serviço")} · ${esc(nomeCliente())}` : esc(nomeCliente())}</p></div>
      <div class="actions"><button type="button" class="btn primary" id="sv-novo">${orc ? "Novo orçamento" : "Nova OS"}</button></div></div>
    <div class="cards">${kpis}</div>
    <div class="sv-filtros"><input id="sv-busca" class="in" type="search" placeholder="Buscar por cliente, bairro, técnico ou nº" value="${esc(e.busca)}" aria-label="Buscar">
      <div class="an-dsem" role="group" aria-label="Filtro de status">${[["todas", orc ? "Todos" : "Todas"], ...Object.keys(T.status).map(k => [k, PLURAL[k]])].map(([k, n]) => `<button type="button" class="btn sm" data-svfiltro="${k}" aria-pressed="${e.filtro === k}">${n}</button>`).join("")}</div></div>
    ${!e.carregado ? vazio("Carregando…") : !a.length ? vazio(orc ? "Nenhum orçamento ainda. Crie o primeiro em Novo orçamento." : "Nenhuma ordem de serviço ainda. Crie a primeira em Nova OS.") : !vis.length ? vazio("Nada encontrado com esse filtro.")
      : `<div class="tablebox sv-lista"><table class="sv-tab"><thead><tr>${cab.map((c, i) => `<th${i === 4 && orc ? ' class="num"' : ""}>${c}</th>`).join("")}</tr></thead><tbody>${vis.map(o => item(t, o, mst)).join("")}</tbody></table></div>`}
  </div>`;
  const busca = box.querySelector("#sv-busca");
  busca.addEventListener("input", () => { e.busca = busca.value; const pos = busca.selectionStart; renderLista(); const nb = box.querySelector("#sv-busca"); nb.focus(); nb.setSelectionRange(pos, pos); });
  box.querySelectorAll("[data-svfiltro]").forEach(b => b.onclick = () => { e.filtro = b.dataset.svfiltro; renderLista(); });
  box.querySelector("#sv-novo").onclick = () => { e.editando[t] = null; document.documentElement.dataset.svsec = orc ? "nova-orc" : "nova-os"; window.scrollTo(0, 0); };
  const l = box.querySelector(".sv-lista"); if(l) l.onclick = acaoLista; poeNav();
}
function item(t, o, mst){
  const e = E(), s = o.status, ab = abertura(o), orc = t === "orc";
  const acoes = !orc ? (s === "resolvido" ? [["aberto","Reabrir"]] : [["resolvido","Marcar resolvido"]])
    : (s === "enviado" ? [["aprovado","Marcar aprovado"]] : s === "aprovado" ? [["executado","Marcar executado"],["enviado","Voltar para enviado"]] : [["aprovado","Voltar para aprovado"]]);
  const quem = mst && o.criadoPor && e.nomes[o.criadoPor] ? ` · criado por ${esc(e.nomes[o.criadoPor])}` : "";
  const assinada = o.assinTecnico && o.assinContratante;
  const c3 = orc ? `${String(ab.dia).padStart(2,"0")}/${String(ab.mes+1).padStart(2,"0")}/${ab.ano}` : `${esc(fmtData(o.dataServico))}${o.horario ? `<small>${esc(o.horario)}</small>` : ""}`;
  const c5 = orc ? `<td class="num" data-l="Valor"><b>${brl(o.valorCentavos || 0)}</b></td>` : `<td data-l="Assinaturas"><span class="chip ${assinada ? "ok" : ""}">${assinada ? "Assinada" : "Pendente"}</span></td>`;
  return `<tr class="sv-item"><td data-l="Nº"><b class="sv-cod">${esc(fmtNum(t, o.numero))}</b></td>
    <td data-l="Cliente" class="sv-cli"><b>${esc(o.nome)}</b><small>${esc([o.endereco, o.bairro, o.cidade].filter(Boolean).join(" · "))}${quem}</small></td>
    <td data-l="${orc ? "Aberto em" : "Data do serviço"}">${c3}</td><td data-l="Técnico">${esc(o.tecnico || "—")}</td>${c5}
    <td data-l="E-mail"><span class="sv-mail${o.emailEnviado ? " ok" : ""}">${o.emailEnviado ? "Enviado" : "Não enviado"}</span></td>
    <td data-l="Status">${chip(t, s)}</td>
    <td class="sv-bt"><button type="button" class="btn sm" data-svabrir="${esc(o.id)}">Abrir</button>
      ${mst ? acoes.map(([v, n]) => `<button type="button" class="btn sm" data-svstatus="${esc(o.id)}" data-v="${v}">${n}</button>`).join("") : ""}
      ${mst ? (e.confirma === o.id ? `<button type="button" class="btn sm danger sv-conf" data-svexcluir="${esc(o.id)}" data-ok="1">Confirmar exclusão</button><button type="button" class="btn sm" data-svcancela="1">Cancelar</button>` : `<button type="button" class="btn sm sv-excluir" data-svexcluir="${esc(o.id)}" aria-label="Excluir ${esc(fmtNum(t, o.numero))}">Excluir</button>`) : ""}</td></tr>`;
}
async function acaoLista(ev){
  const b = ev.target.closest("button"); if(!b) return; const e = E(), t = tipo;
  if(b.dataset.svabrir){ e.editando[t] = b.dataset.svabrir; document.documentElement.dataset.svsec = t === "os" ? "nova-os" : "nova-orc"; render(box); window.scrollTo(0, 0); return; }
  if(b.dataset.svcancela){ e.confirma = null; renderLista(); return; }
  if(!ehMaster()) return;
  if(b.dataset.svstatus){ b.disabled = true; const r = await ctx.sb.from("servicos").update({status: b.dataset.v}).eq("id", b.dataset.svstatus).select().single(); if(!r.error){ const i = e.dados[t].findIndex(x => x.id === b.dataset.svstatus); e.dados[t][i] = deLinha(r.data); } renderLista(); return; }
  if(b.dataset.svexcluir){
    if(!b.dataset.ok){ e.confirma = b.dataset.svexcluir; renderLista(); return; }
    const id = b.dataset.svexcluir; e.confirma = null; b.disabled = true;
    const r = await ctx.sb.from("servicos").delete().eq("id", id);
    if(!r.error){ e.dados[t] = e.dados[t].filter(o => o.id !== id); if(e.editando[t] === id) e.editando[t] = null; }
    renderLista();
  }
}

/* ---------- análises (só master/admin) ---------- */
// receita do mês: contratos ativos + OS avulsas com valor + orçamentos executados
const CORES_REC = [["Contratos","#1F5FBF"],["OS avulsas","#D98A1E"],["Orçamentos executados","#1F8A4C"]];
const brlCurto = c => { const r = c / 100; return r >= 1e6 ? "R$ " + (r / 1e6).toLocaleString("pt-BR", {maximumFractionDigits: 1}) + " mi" : r >= 1e3 ? "R$ " + (r / 1e3).toLocaleString("pt-BR", {maximumFractionDigits: 1}) + " mil" : "R$ " + Math.round(r); };
function receitaMes(ano, mes){
  const e = E(), chave = ano * 12 + mes, h = hoje().d, atual = h.getFullYear() * 12 + h.getMonth();
  const doMes = o => { const a = abertura(o); return a.ano === ano && a.mes === mes; };
  const conts = chave > atual ? [] : e.conds.filter(k => k.ativo !== false && k.contrato && +k.valor_centavos > 0 && (() => { const d = new Date(k.criado_em || Date.now()); return d.getFullYear() * 12 + d.getMonth() <= chave; })());
  const av = e.dados.os.filter(o => doMes(o) && !o.contrato && +o.valorCentavos > 0);
  const ex = e.dados.orc.filter(o => doMes(o) && o.status === "executado"), ap = e.dados.orc.filter(o => doMes(o) && o.status === "aprovado");
  const soma = (l, f) => l.reduce((t, x) => t + (+f(x) || 0), 0);
  return {contratos: {n: conts.length, v: soma(conts, k => k.valor_centavos)}, avulsas: {n: av.length, v: soma(av, o => o.valorCentavos)}, executados: {n: ex.length, v: soma(ex, o => o.valorCentavos)}, aprovados: {n: ap.length, v: soma(ap, o => o.valorCentavos)},
    os: e.dados.os.filter(doMes).length, orc: e.dados.orc.filter(doMes).length};
}
const CORES = {os: [["Geradas","#1F5FBF"],["Resolvidas","#1F8A4C"],["Em aberto","#D98A1E"]], orc: [["Enviados","#1F5FBF"],["Aprovados","#6A4BC4"],["Executados","#1F8A4C"]]};
function porMes(t, ano){
  const m = Array.from({length: 12}, () => [0, 0, 0]);
  E().dados[t].forEach(o => { const a = abertura(o); if(a.ano !== ano) return; const s = o.status, r = m[a.mes];
    if(t === "os"){ r[0]++; if(s === "resolvido") r[1]++; else r[2]++; } else { r[0]++; if(s === "aprovado" || s === "executado") r[1]++; if(s === "executado") r[2]++; } });
  return m;
}
/* ---------- condomínios (só Master; migração 024) ---------- */
// clientes que aparecem nas OS e orçamentos mas ainda não estão no cadastro (ex.: OS feitas antes do cadastro existir)
function faltantes(){
  const e = E(), tem = new Set(e.conds.map(k => k.nome.trim().toLowerCase())), vistos = new Map();
  [...e.dados.os, ...e.dados.orc].sort((a, b) => String(b.criadoEm || "").localeCompare(String(a.criadoEm || ""))).forEach(o => {
    const n = String(o.nome || "").trim(), c = n.toLowerCase();
    if(n.length >= 2 && !tem.has(c) && !vistos.has(c)) vistos.set(c, o);
  });
  return [...vistos.values()];
}
function renderConds(){
  const e = E(), K = e.conds, ed = e.editCond === "novo" ? {} : e.editCond ? K.find(k => k.id === e.editCond) : null;
  const q = e.buscaCond.trim().toLowerCase(), vis = K.filter(k => !q || [k.nome, k.contato, k.bairro, k.cidade, k.email].join(" ").toLowerCase().includes(q));
  const contratos = K.filter(k => k.ativo !== false && k.contrato), mensal = contratos.reduce((a, k) => a + (+k.valor_centavos || 0), 0);
  const msg = e.msg ? `<div class="sv-aviso ${e.msg[1]}">${esc(e.msg[0])}</div>` : ""; e.msg = null;
  if(e.semConds){ box.innerHTML = `<div class="sv"><div class="result-head sv-head"><div class="sv-tit"><h2>${Tm().P}</h2></div></div><div class="sv-aviso bad">O cadastro de ${Tm().p} ainda não está ativo no banco.${ctx.admin() ? " Rode a migração 024_servicos_condominios.sql no Supabase." : " Fale com a SmarTree."}</div></div>`; poeNav(); return; }
  const form = ed ? `<form class="panel sv-folha sv-cfg" id="sv-kform" novalidate autocomplete="off">
      <section class="sv-bloco">${secHead(1, ed.id ? `Editar ${Tm().s}` : `${Tm().novo} ${Tm().s}`, `Esses dados preenchem a OS e o orçamento quando ${Tm().o} ${Tm().s} é escolhid${Tm().o}.`)}<div class="sv-grade">
        <div class="sv-f c4 mfull"><label for="sv-k-nome">Nome d${Tm().o} ${Tm().s} <span class="ob">*</span></label><input id="sv-k-nome" class="in" maxlength="120" value="${esc(ed.nome || "")}"></div>
        <div class="sv-f c2 mfull"><label for="sv-k-contato">${termoChave() === "condominio" ? "Contato (síndico ou zelador)" : "Contato"}</label><input id="sv-k-contato" class="in" maxlength="80" value="${esc(ed.contato || "")}"></div>
        <div class="sv-f c2 mfull"><label for="sv-k-telefone">Telefone</label><input id="sv-k-telefone" class="in" inputmode="tel" maxlength="16" value="${esc(ed.telefone || "")}" placeholder="(11) 91234-5678"></div>
        <div class="sv-f c4 mfull"><label for="sv-k-email">E-mail</label><input id="sv-k-email" class="in" type="email" maxlength="120" value="${esc(ed.email || "")}" placeholder="Recebe a cópia da OS"></div>
        <div class="sv-f c4 mfull"><label for="sv-k-endereco">Endereço</label><input id="sv-k-endereco" class="in" maxlength="160" value="${esc(ed.endereco || "")}"></div>
        <div class="sv-f c2 mfull"><label for="sv-k-bairro">Bairro</label><input id="sv-k-bairro" class="in" maxlength="80" value="${esc(ed.bairro || "")}"></div>
        <div class="sv-f c3 mfull"><label for="sv-k-cidade">Cidade</label><input id="sv-k-cidade" class="in" maxlength="80" value="${esc(ed.cidade || cidadeDoc())}"></div>
        <div class="sv-f c1"><label for="sv-k-estado">Estado</label><select id="sv-k-estado" class="in">${UFS.map(u => `<option${u === (ed.estado || "SP") ? " selected" : ""}>${u}</option>`).join("")}</select></div>
        <div class="sv-f c2 mfull"><span class="lb">Tipo de cliente</span><div class="sv-seg" role="group"><button type="button" data-ktipo="contrato" aria-pressed="${!!ed.contrato}">Contrato</button><button type="button" data-ktipo="avulso" aria-pressed="${!ed.contrato}">Avulso</button></div></div>
        <div class="sv-f c3 mfull" id="sv-k-valorbox"${ed.contrato ? "" : " hidden"}><label for="sv-k-valor">Valor do contrato (por mês)</label><input id="sv-k-valor" class="in" inputmode="numeric" value="${+ed.valor_centavos ? brl(+ed.valor_centavos) : ""}" placeholder="R$ 0,00"></div>
        <div class="sv-f c6"><label for="sv-k-obs">Observações</label><input id="sv-k-obs" class="in" maxlength="300" value="${esc(ed.obs || "")}" placeholder="Ex.: portaria 24h, falar com o zelador"></div>
        ${ed.id ? `<div class="sv-f c6"><label class="sv-chk1"><input type="checkbox" id="sv-k-ativo"${ed.ativo !== false ? " checked" : ""}> Ativo (aparece na busca da OS)</label></div>` : ""}
      </div></section>
      <div class="sv-cfg-acoes"><button class="btn primary" type="submit">${ed.id ? "Salvar alterações" : `Cadastrar ${Tm().s}`}</button><button class="btn" type="button" id="sv-k-canc">Cancelar</button>
        ${ed.id ? (e.confCond === ed.id ? `<button class="btn danger" type="button" id="sv-k-exc" data-ok="1">Confirmar exclusão</button>` : `<button class="btn sv-excluir" type="button" id="sv-k-exc">Excluir</button>`) : ""}<div id="sv-k-msg"></div></div>
    </form>` : "";
  box.innerHTML = `<div class="sv">
    <div class="result-head sv-head"><div class="sv-tit"><h2>${Tm().P}</h2><p class="note">Clientes cadastrados para preencher a OS e o orçamento automaticamente. Só o Master vê esta tela.</p></div>
      <div class="actions">${ed ? "" : `<button type="button" class="btn primary" id="sv-k-novo">${Tm().novo} ${Tm().s}</button>`}</div></div>
    ${msg}
    <div class="cards"><div class="card"><span class="k">Cadastrados</span><span class="v">${K.filter(k => k.ativo !== false).length}</span></div><div class="card"><span class="k">Com contrato</span><span class="v">${contratos.length}</span></div><div class="card"><span class="k">Contratos por mês</span><span class="v">${brl(mensal)}</span></div></div>
    ${(() => { const F = faltantes(); return F.length && !ed ? `<div class="sv-aviso sv-falta"><span>${F.length === 1 ? `1 ${Tm().s} das OS e orçamentos ainda não está cadastrad${Tm().o}` : `${F.length} ${Tm().p} das OS e orçamentos ainda não estão cadastrad${Tm().o}s`}: ${F.slice(0, 4).map(o => esc(o.nome)).join(", ")}${F.length > 4 ? "…" : ""}.</span><button type="button" class="btn sm primary" id="sv-k-importar">Cadastrar a partir das OS</button></div>` : ""; })()}
    ${form}
    <div class="panel section"><div class="sv-lista-h"><input id="sv-k-busca" class="in" type="search" placeholder="Buscar por nome, contato ou bairro" value="${esc(e.buscaCond)}" aria-label="Buscar ${Tm().s}"></div>
    ${!K.length ? `<p class="note sv-vazio">${Tm().nenhum} ${Tm().s} cadastrad${Tm().o} ainda. Cadastre os clientes de contrato e os avulsos que se repetem.</p>`
      : `<div class="tablebox"><table class="sv-tab"><thead><tr><th>${Tm().S}</th><th>Contato</th><th>Endereço</th><th>Tipo</th><th class="num">Contrato/mês</th><th></th></tr></thead><tbody>
      ${vis.map(k => `<tr${k.ativo === false ? ' class="sv-inativo"' : ""}><td data-l="${Tm().S}" class="sv-cli"><b>${esc(k.nome)}</b>${k.ativo === false ? "<small>Inativo</small>" : ""}</td>
        <td data-l="Contato">${esc(k.contato || "—")}${k.telefone || k.email ? `<small>${esc([k.telefone, k.email].filter(Boolean).join(" · "))}</small>` : ""}</td>
        <td data-l="Endereço">${esc(k.endereco || "—")}${k.bairro || k.cidade ? `<small>${esc([k.bairro, k.cidade].filter(Boolean).join(" · "))}</small>` : ""}</td>
        <td data-l="Tipo"><span class="chip ${k.contrato ? "ok" : ""}">${k.contrato ? "Contrato" : "Avulso"}</span></td>
        <td data-l="Contrato/mês" class="num">${k.contrato && +k.valor_centavos ? brl(+k.valor_centavos) : "—"}</td>
        <td class="sv-bt"><button type="button" class="btn sm" data-kedit="${esc(k.id)}">Editar</button></td></tr>`).join("") || `<tr><td colspan="6" class="note">${Tm().nenhum} ${Tm().s} encontrad${Tm().o}.</td></tr>`}
      </tbody></table></div>`}</div>
  </div>`;
  poeNav();
  const $ = sel => box.querySelector(sel);
  const im = $("#sv-k-importar"); if(im) im.onclick = async () => {
    im.disabled = true; im.textContent = "Cadastrando…";
    const linhas = faltantes().map(o => ({publisher_id: ctx.pubId(), nome: String(o.nome).trim().slice(0, 120), contato: o.solicitante || null, telefone: o.telefone || null, email: (o.email || "").toLowerCase() || null,
      endereco: o.endereco || null, bairro: o.bairro || null, cidade: o.cidade || null, estado: o.estado || null, contrato: !!o.contrato, valor_centavos: 0}));
    const r = await ctx.sb.from("servicos_condominios").insert(linhas).select();
    if(r.error){ e.msg = ["Não foi possível cadastrar agora. " + (r.error.message || ""), "bad"]; renderConds(); return; }
    e.conds = e.conds.concat(r.data || []).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    e.msg = [`${(r.data || []).length} ${(r.data || []).length === 1 ? Tm().s + " cadastrad" + Tm().o : Tm().p + " cadastrad" + Tm().o + "s"} com os dados da OS mais recente de cada um. Confira o tipo (contrato ou avulso) e o valor dos contratos.`, "ok"]; renderConds();
  };
  const nv = $("#sv-k-novo"); if(nv) nv.onclick = () => { e.editCond = "novo"; e.confCond = null; renderConds(); setTimeout(() => { const i = $("#sv-k-nome"); if(i) i.focus(); }, 30); };
  box.querySelectorAll("[data-kedit]").forEach(b => b.onclick = () => { e.editCond = b.dataset.kedit; e.confCond = null; renderConds(); window.scrollTo(0, 0); });
  const bu = $("#sv-k-busca"); if(bu) bu.oninput = () => { e.buscaCond = bu.value; const pos = bu.selectionStart; renderConds(); const n = $("#sv-k-busca"); n.focus(); try{ n.setSelectionRange(pos, pos); }catch(err){} };
  const f = $("#sv-kform"); if(!f) return;
  let contrato = !!ed.contrato, valor = +ed.valor_centavos || 0;
  f.querySelectorAll("[data-ktipo]").forEach(b => b.onclick = () => { contrato = b.dataset.ktipo === "contrato"; f.querySelectorAll("[data-ktipo]").forEach(x => x.setAttribute("aria-pressed", x === b)); $("#sv-k-valorbox").hidden = !contrato; });
  $("#sv-k-valor").oninput = ev => { valor = +ev.target.value.replace(/\D/g, "").slice(0, 11) || 0; ev.target.value = valor ? brl(valor) : ""; };
  $("#sv-k-telefone").oninput = ev => { const d = ev.target.value.replace(/\D/g, "").slice(0, 11); ev.target.value = d.length > 6 ? `(${d.slice(0,2)}) ${d.slice(2, d.length - 4)}-${d.slice(-4)}` : d.length > 2 ? `(${d.slice(0,2)}) ${d.slice(2)}` : d; };
  $("#sv-k-canc").onclick = () => { e.editCond = null; e.confCond = null; renderConds(); };
  const ex = $("#sv-k-exc"); if(ex) ex.onclick = async () => {
    if(!ex.dataset.ok){ e.confCond = ed.id; renderConds(); return; }
    const r = await ctx.sb.from("servicos_condominios").delete().eq("id", ed.id);
    if(r.error){ $("#sv-k-msg").innerHTML = `<div class="sv-aviso bad">Não foi possível excluir agora.</div>`; return; }
    e.conds = e.conds.filter(k => k.id !== ed.id); e.editCond = null; e.confCond = null; e.msg = [`${ed.nome} excluíd${Tm().o}. As OS antigas continuam com os dados que tinham.`, "ok"]; renderConds();
  };
  f.onsubmit = async ev => {
    ev.preventDefault();
    const v = id => ($("#sv-k-" + id).value || "").trim(), m = $("#sv-k-msg");
    const d = {nome: v("nome"), contato: v("contato") || null, telefone: v("telefone") || null, email: v("email").toLowerCase() || null, endereco: v("endereco") || null, bairro: v("bairro") || null, cidade: v("cidade") || null, estado: v("estado"), contrato, valor_centavos: contrato ? valor : 0, obs: v("obs") || null, atualizado_em: new Date().toISOString()};
    if($("#sv-k-ativo")) d.ativo = $("#sv-k-ativo").checked;
    const erro = d.nome.length < 2 ? `Informe o nome d${Tm().o} ${Tm().s}.` : d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email) ? "Confira o e-mail." : K.some(k => k.id !== ed.id && k.nome.trim().toLowerCase() === d.nome.toLowerCase()) ? `Já existe ${Tm().um} ${Tm().s} com esse nome.` : "";
    if(erro){ m.innerHTML = `<div class="sv-aviso bad">${esc(erro)}</div>`; return; }
    const bt = f.querySelector('button[type="submit"]'); bt.disabled = true;
    const r = ed.id ? await ctx.sb.from("servicos_condominios").update(d).eq("id", ed.id).select().single() : await ctx.sb.from("servicos_condominios").insert({...d, publisher_id: ctx.pubId()}).select().single();
    if(r.error){ bt.disabled = false; m.innerHTML = `<div class="sv-aviso bad">${/duplicate|unique/i.test(r.error.message || "") ? `Já existe ${Tm().um} ${Tm().s} com esse nome.` : "Não foi possível salvar agora."}</div>`; return; }
    e.conds = e.conds.filter(k => k.id !== r.data.id).concat([r.data]).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    e.editCond = null; e.msg = [ed.id ? `${Tm().S} atualizad${Tm().o}.` : `${d.nome} cadastrad${Tm().o}. Já aparece na busca da OS e do orçamento.`, "ok"]; renderConds();
  };
}
function renderAnalises(){
  const e = E(), anos = new Set([hoje().d.getFullYear()]);
  ["os","orc"].forEach(t => e.dados[t].forEach(o => anos.add(abertura(o).ano)));
  const ano = e.ano || hoje().d.getFullYear(), cfg = e.cfg || {};
  const cfgHtml = `<div class="result-head sv-head"><div class="sv-tit"><h2>Configurações</h2><p class="note">Usadas nos documentos e no envio das cópias por e-mail. Só o Master vê esta tela.</p></div></div>
    <form id="sv-cfg" class="panel sv-folha sv-cfg" novalidate>
      <section class="sv-bloco">${secHead(1, "E-mail da empresa", "Recebe uma cópia de cada OS e orçamento salvo, com o PDF anexado.")}<div class="sv-grade">
        <div class="sv-f c4 mfull"><label for="sv-cfg-email">E-mail que recebe as cópias</label><input id="sv-cfg-email" class="in" type="email" maxlength="120" value="${esc(cfg.email_empresa || "")}" placeholder="contato@empresa.com.br"></div>
        <div class="sv-f c6"><p class="note">As cópias saem do endereço documentos@envio.smartree.com.br com o nome da empresa. Quando o cliente responde, a resposta chega neste e-mail.</p></div></div></section>
      <section class="sv-bloco">${secHead(2, "Documentos", "Aparecem no PDF da OS e do orçamento.")}<div class="sv-grade">
        <div class="sv-f c2 mfull"><label for="sv-cfg-cidade">Cidade da data</label><input id="sv-cfg-cidade" class="in" maxlength="60" value="${esc(cfg.cidade || "São Paulo")}"></div>
        <div class="sv-f c6"><label for="sv-cfg-rodape">Rodapé (endereço e telefone)</label><input id="sv-cfg-rodape" class="in" maxlength="200" value="${esc(cfg.rodape || rodape())}"></div></div></section>
      <section class="sv-bloco">${secHead(3, "Seus clientes", "Como a empresa chama os clientes atendidos. Muda o menu, o cadastro, a OS e o PDF.")}<div class="sv-grade">
        <div class="sv-f c3 mfull"><label for="sv-cfg-termo">Chamar os clientes de</label><select id="sv-cfg-termo" class="in">${Object.entries(TERMOS).map(([k, [S]]) => `<option value="${k}"${k === termoChave() ? " selected" : ""}>${S}</option>`).join("")}</select></div></div></section>
      <div class="sv-cfg-acoes"><button class="btn primary" type="submit">Salvar configurações</button><div id="sv-cfg-msg"></div></div>
    </form>`;
  const anHtml = `<div class="result-head sv-head"><div class="sv-tit"><h2>Análises</h2><p class="note">Ordens de serviço e orçamentos por mês de abertura · ${esc(nomeCliente())}</p></div>
      <div class="actions"><label class="sv-anosel">Ano <select id="sv-ano-sel" class="in">${[...anos].sort((a, b) => b - a).map(a => `<option${a === ano ? " selected" : ""}>${a}</option>`).join("")}</select></label></div></div>
    ${(() => { const mesR = e.mesRec != null && (ano !== hoje().d.getFullYear() || e.mesRec <= hoje().d.getMonth()) ? e.mesRec : (ano === hoje().d.getFullYear() ? hoje().d.getMonth() : 11), R = receitaMes(ano, mesR), tot = R.contratos.v + R.avulsas.v + R.executados.v, vigente = ano === hoje().d.getFullYear() && mesR === hoje().d.getMonth();
      return `<div class="panel section sv-painel sv-rec"><div class="sv-rec-h"><div><h3>Receita do mês</h3><p class="note">Contratos ativos, OS avulsas com valor e orçamentos executados.${e.semConds ? " Rode a migração 024 para incluir os contratos." : ""}</p></div>
        <label class="sv-anosel">Mês <select id="sv-mes-rec" class="in">${MESES.map((m, i) => ano === hoje().d.getFullYear() && i > hoje().d.getMonth() ? "" : `<option value="${i}"${i === mesR ? " selected" : ""}>${m}</option>`).join("")}</select></label></div>
        <div class="cards sv-rec-cards"><div class="card sv-rec-tot"><span class="k">${vigente ? "Previsto para" : "Receita de"} ${MESES[mesR]}</span><span class="v">${brl(tot)}</span><span class="note">${R.os} ${R.os === 1 ? "OS gerada" : "OS geradas"} · ${R.orc} ${R.orc === 1 ? "orçamento feito" : "orçamentos feitos"}</span></div>
          <div class="card"><span class="k"><i class="sv-dot" style="background:${CORES_REC[0][1]}"></i>Contratos</span><span class="v">${brl(R.contratos.v)}</span><span class="note">${R.contratos.n} ${R.contratos.n === 1 ? "contrato ativo" : "contratos ativos"}</span></div>
          <div class="card"><span class="k"><i class="sv-dot" style="background:${CORES_REC[1][1]}"></i>OS avulsas</span><span class="v">${brl(R.avulsas.v)}</span><span class="note">${R.avulsas.n} ${R.avulsas.n === 1 ? "OS com valor" : "OS com valor"}</span></div>
          <div class="card"><span class="k"><i class="sv-dot" style="background:${CORES_REC[2][1]}"></i>Orçamentos executados</span><span class="v">${brl(R.executados.v)}</span><span class="note">${R.executados.n} ${R.executados.n === 1 ? "executado" : "executados"}${R.aprovados.n ? ` · ${brl(R.aprovados.v)} aprovados a executar` : ""}</span></div></div>
        <div class="sv-leg">${CORES_REC.map(([n, c]) => `<span><i style="background:${c}"></i>${n}</span>`).join("")}</div><div class="sv-fig sv-fig-rec" id="sv-rec-fig"></div>
        <p class="note">Contratos entram pelo valor mensal atual, a partir do mês em que foram cadastrados. OS avulsas e orçamentos entram no mês em que foram abertos.</p></div>`; })()}
    ${["os","orc"].map(t => `<div class="panel section sv-painel"><div><h3>${t === "os" ? "Ordens de serviço" : "Orçamentos"}</h3><p class="note" id="sv-${t}-sub"></p></div><div class="cards" id="sv-${t}-kpis"></div><div class="sv-leg">${CORES[t].map(([n, c]) => `<span><i style="background:${c}"></i>${n}</span>`).join("")}</div><div class="sv-fig" id="sv-${t}-fig"></div><details><summary>Ver os números por mês</summary><div class="tablebox" id="sv-${t}-tab"></div></details></div>`).join("")}`;
  box.innerHTML = `<div class="sv">${secao() === "config" ? cfgHtml : anHtml}</div>`;
  const anoSel = box.querySelector("#sv-ano-sel"); if(anoSel) anoSel.onchange = ev => { e.ano = +ev.target.value; e.mesRec = null; renderAnalises(); };
  const mesSel = box.querySelector("#sv-mes-rec"); if(mesSel) mesSel.onchange = ev => { e.mesRec = +ev.target.value; renderAnalises(); };
  const figRec = box.querySelector("#sv-rec-fig");
  if(figRec){ const mesR = +box.querySelector("#sv-mes-rec").value; grafico(figRec, Array.from({length: 12}, (_, m) => { const R = receitaMes(ano, m); return [R.contratos.v, R.avulsas.v, R.executados.v]; }), CORES_REC, {empilhar: true, fmt: brl, eixo: v => v ? brlCurto(v) : "0", rotulo: c => "R$ " + Math.round(c / 100).toLocaleString("pt-BR"), ml: 62, marcar: mesR}); }
  if(secao() !== "config") for(const t of ["os","orc"]){
    const mat = porMes(t, ano), tot = mat.reduce((s, r) => r.map((v, j) => s[j] + v), [0,0,0]);
    const pct = (a, b) => b ? Math.round(a / b * 100) + "%" : "—";
    if(t === "os"){
      box.querySelector("#sv-os-sub").textContent = tot[0] ? `${tot[0]} ${tot[0] === 1 ? "OS gerada" : "OS geradas"} em ${ano}; ${pct(tot[1], tot[0])} já ${tot[0] === 1 ? "resolvida" : "resolvidas"}.` : `Nenhuma OS gerada em ${ano} ainda.`;
      box.querySelector("#sv-os-kpis").innerHTML = `<div class="card"><span class="k">Geradas</span><span class="v">${tot[0]}</span></div><div class="card"><span class="k">Resolvidas</span><span class="v">${tot[1]}</span><span class="note">${pct(tot[1], tot[0])} do total</span></div><div class="card"><span class="k">Em aberto</span><span class="v">${tot[2]}</span></div>`;
    } else {
      const doAno = e.dados.orc.filter(o => abertura(o).ano === ano), soma = l => l.reduce((s, o) => s + (+o.valorCentavos || 0), 0);
      const valAp = soma(doAno.filter(o => ["aprovado","executado"].includes(o.status)));
      box.querySelector("#sv-orc-sub").textContent = tot[0] ? `${tot[0]} ${tot[0] === 1 ? "orçamento" : "orçamentos"} em ${ano}; ${pct(tot[1], tot[0])} ${tot[0] === 1 ? "aprovado" : "aprovados"}.` : `Nenhum orçamento em ${ano} ainda.`;
      box.querySelector("#sv-orc-kpis").innerHTML = `<div class="card"><span class="k">Enviados</span><span class="v">${tot[0]}</span><span class="note">${brl(soma(doAno))}</span></div><div class="card"><span class="k">Aprovados</span><span class="v">${tot[1]}</span><span class="note">${pct(tot[1], tot[0])} · ${brl(valAp)}</span></div><div class="card"><span class="k">Executados</span><span class="v">${tot[2]}</span><span class="note">${pct(tot[2], tot[1])} dos aprovados</span></div>`;
    }
    grafico(box.querySelector(`#sv-${t}-fig`), mat, CORES[t]);
    box.querySelector(`#sv-${t}-tab`).innerHTML = `<table class="an-tab"><thead><tr><th>Mês</th>${CORES[t].map(([n]) => `<th class="num">${n}</th>`).join("")}</tr></thead><tbody>${mat.map((r, i) => `<tr><td>${MESES[i]}</td>${r.map(v => `<td class="num">${v}</td>`).join("")}</tr>`).join("")}<tr><td><b>Total</b></td>${tot.map(v => `<td class="num"><b>${v}</b></td>`).join("")}</tr></tbody></table>`;
  }
  if(secao() === "config") box.querySelector("#sv-cfg").onsubmit = async ev => {
    ev.preventDefault();
    const email = box.querySelector("#sv-cfg-email").value.trim(), cidade = box.querySelector("#sv-cfg-cidade").value.trim() || "São Paulo", rod = box.querySelector("#sv-cfg-rodape").value.trim();
    const out = box.querySelector("#sv-cfg-msg");
    if(email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)){ out.innerHTML = `<div class="sv-aviso bad">Confira o e-mail da empresa.</div>`; return; }
    const linha = {publisher_id: ctx.pubId(), email_empresa: email || null, cidade, rodape: rod || null, termo_cliente: box.querySelector("#sv-cfg-termo").value, atualizado_em: new Date().toISOString()};
    let r = await ctx.sb.from("servicos_config").upsert(linha, {onConflict: "publisher_id"}), semTermo = false;
    if(r.error && /termo_cliente/.test(r.error.message || "")){ semTermo = true; const {termo_cliente, ...resto} = linha; r = await ctx.sb.from("servicos_config").upsert(resto, {onConflict: "publisher_id"}); }
    if(r.error){ out.innerHTML = `<div class="sv-aviso bad">Não foi possível salvar agora.</div>`; return; }
    e.cfg = {...e.cfg, ...linha, ...(semTermo ? {termo_cliente: (e.cfg || {}).termo_cliente} : {})}; aplicaMenu(); poeNavDeNovo();
    out.innerHTML = `<div class="sv-aviso ${semTermo ? "bad" : "ok"}">${semTermo ? "Salvo, menos o nome dos clientes: falta rodar a migração 026 no Supabase." : "Configurações salvas."}</div>`;
  };
  poeNav();
}
function grafico(el, mat, cores, op = {}){
  const fmt = op.fmt || (v => v), eixo = op.eixo || (v => v);
  const desenha = () => {
    const W = el.clientWidth, H = el.clientHeight; if(!W) return;
    const ml = op.ml || 34, mr = 8, mt = 10, mb = 26, iw = W - ml - mr, ih = H - mt - mb;
    const vals = op.empilhar ? mat.map(r => r.reduce((a, b) => a + b, 0)) : mat.flat();
    const max = Math.max(op.empilhar ? 1 : 4, ...vals) * (op.empilhar ? 1.15 : 1);
    const passo = op.empilhar ? (() => { const bruto = max / 4, p10 = Math.pow(10, Math.floor(Math.log10(bruto))); return [1, 2, 2.5, 5, 10].map(m => m * p10).find(x => x >= bruto); })() : max <= 5 ? 1 : max <= 10 ? 2 : Math.ceil(max / 5 / 5) * 5;
    const topo = Math.ceil(max / passo) * passo;
    const gw = iw / 12, bw = op.empilhar ? Math.max(6, Math.min(34, gw - 10)) : Math.max(3, Math.min(16, (gw - 8) / 3 - 2));
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico de barras por mês">`;
    for(let v = 0; v <= topo + 1e-9; v += passo){ const y = mt + ih - v / topo * ih; s += `<line x1="${ml}" x2="${W - mr}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${ml - 6}" y="${y + 4}" text-anchor="end">${eixo(v)}</text>`; }
    mat.forEach((r, i) => {
      if(op.empilhar){
        const x = ml + i * gw + (gw - bw) / 2; let base = mt + ih; const ultimo = r.reduce((u, v, j) => v ? j : u, -1);
        r.forEach((v, j) => { if(!v) return; const h = v / topo * ih, y = base - h, topoSeg = j === ultimo;
          s += topoSeg ? `<path d="M${x},${base} V${y + Math.min(4, h)} q0,-4 4,-4 h${bw - 8} q4,0 4,4 V${base} Z" fill="${cores[j][1]}"/>` : `<rect x="${x}" y="${y}" width="${bw}" height="${Math.max(0, h - 2)}" fill="${cores[j][1]}"/>`;
          base = y; });
        if(op.marcar === i) s += `<text x="${x + bw / 2}" y="${Math.max(mt + 10, base - 6)}" text-anchor="middle" class="sv-g-tot">${(op.rotulo || fmt)(r.reduce((a, b) => a + b, 0))}</text>`;
      } else {
      const gx = ml + i * gw + (gw - (bw * 3 + 4)) / 2;
      r.forEach((v, j) => { const h = v / topo * ih, x = gx + j * (bw + 2), y = mt + ih - h; if(v) s += `<path d="M${x},${mt + ih} V${y + Math.min(3, h)} q0,-3 3,-3 h${bw - 6} q3,0 3,3 V${mt + ih} Z" fill="${cores[j][1]}"/>`; });
      }
      s += `<rect x="${ml + i * gw}" y="${mt}" width="${gw}" height="${ih}" fill="transparent" data-m="${i}"/>`;
      if(W >= 420 || i % 2 === 0) s += `<text x="${ml + i * gw + gw / 2}" y="${H - 8}" text-anchor="middle">${MES3[i]}</text>`;
    });
    el.innerHTML = s + `</svg><div class="sv-tip" hidden></div>`;
    const tip = el.querySelector(".sv-tip");
    el.querySelectorAll("[data-m]").forEach(rc => {
      const mostra = () => { const i = +rc.dataset.m; tip.innerHTML = `<b>${MESES[i]}</b><br>` + cores.map(([n], j) => `${n}: ${fmt(mat[i][j])}`).join("<br>") + (op.empilhar ? `<br><b>Total: ${fmt(mat[i].reduce((a, b) => a + b, 0))}</b>` : ""); tip.hidden = false; tip.style.left = Math.min(Math.max(0, ml + i * gw + gw / 2 - 60), W - 140) + "px"; tip.style.top = "4px"; rc.setAttribute("fill", "rgba(31,95,191,.06)"); };
      rc.addEventListener("pointerenter", mostra); rc.addEventListener("click", mostra);
      rc.addEventListener("pointerleave", () => { tip.hidden = true; rc.setAttribute("fill", "transparent"); });
    });
  };
  new ResizeObserver(desenha).observe(el); desenha();
}

// troca de subpágina pelo menu lateral (ui3 muda html[data-svsec])
new MutationObserver(() => { if(box && box.isConnected && !box.closest("[hidden]")) render(box); }).observe(document.documentElement, {attributes: true, attributeFilter: ["data-svsec"]});

return {render, limpar: () => { box = null; }, recarregar: () => carregar(true)};
};
