/* SmarTree · módulo Serviços: ordens de serviço e orçamentos (primeiro cliente: RD Manutenção Predial)
   Subpáginas no menu lateral (html[data-svsec]): Nova OS, Lista de OS, Novo orçamento, Lista de orçamentos, Análises.
   Perfis: master/admin fazem tudo; técnico vê e gera OS e orçamentos (sem status, exclusão e análises).
   As mesmas regras valem no banco (migração 014_servicos.sql). Cópias por e-mail: FormSubmit, com o PDF anexado. */
window.SmarTreeServicos = function(ctx){
"use strict";
const {esc} = ctx;
const MESES = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
const MES3 = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
const CAMPOS = ["nome","solicitante","endereco","bairro","cidade","estado","telefone","email","problema","atendente","tecnico","dataServico","horario","atendimento","obs","dia","mes","validade"];
const FLAGS = ["garantia","contrato","execucao"];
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

// estado por cliente
const st = {};
const E = () => { const pid = ctx.pubId(); if(!st[pid]) st[pid] = {dados:{os:[], orc:[]}, carregado:false, carregando:false, cfg:null, nomes:{}, editando:{os:null, orc:null}, filtro:"todas", busca:"", confirma:null, ano:null, msg:null}; return st[pid]; };
let box = null, assin = {tecnico:null, contratante:null}, valorC = 0, tipo = "os";
const secao = () => { const s = document.documentElement.dataset.svsec || "nova-os"; return ((s === "analises" || s === "config") && !ehMaster()) ? "nova-os" : s; };

/* ---------- dados ---------- */
const deLinha = r => ({...(r.dados || {}), id: r.id, numero: r.numero, status: r.status, tipo: r.tipo, assinTecnico: r.assin_tecnico || "", assinContratante: r.assin_contratante || "", valorCentavos: +r.valor_centavos || 0, emailEnviado: !!r.email_enviado, criadoEm: r.criado_em, criadoPor: r.criado_por});
const paraLinha = (t, o) => { const dados = {}; CAMPOS.forEach(c => { dados[c] = o[c] ?? ""; }); FLAGS.forEach(f => { dados[f] = !!o[f]; }); dados.ano = o.ano; return {dados, assin_tecnico: t === "os" ? (o.assinTecnico || null) : null, assin_contratante: t === "os" ? (o.assinContratante || null) : null, valor_centavos: t === "orc" ? (o.valorCentavos || 0) : 0}; };
async function carregar(forcar){
  const e = E(), pid = ctx.pubId();
  if(!ctx.sb || e.carregando || (e.carregado && !forcar)) return;
  e.carregando = true;
  let r, c; try{ [r, c] = await Promise.all([ctx.sb.from("servicos").select("*").eq("publisher_id", pid).order("criado_em", {ascending:false}).limit(2000), ctx.sb.from("servicos_config").select("*").eq("publisher_id", pid)]); }catch(err){ r = {error: err}; }
  e.carregando = false; e.carregado = true;
  if(r.error){ e.erroCarga = true; }
  else { e.erroCarga = false; const linhas = (r.data || []).map(deLinha); e.dados.os = linhas.filter(x => x.tipo === "os"); e.dados.orc = linhas.filter(x => x.tipo === "orc"); }
  e.cfg = (c && !c.error && c.data && c.data[0]) || e.cfg || {};
  if(ehMaster() && ctx.sb && !e.nomesCarregados){ e.nomesCarregados = true; try{ const q = await ctx.sb.rpc("equipe_listar"); ((q.data && q.data.usuarios) || []).forEach(u => { e.nomes[u.id] = u.nome || u.email; }); }catch(err){} }
  if(box && ctx.pubId() === pid) render(box);
}
const proximo = t => E().dados[t].reduce((m, o) => Math.max(m, +o.numero || 0), 0) + 1;

/* ---------- tela ---------- */
function render(b){
  box = b; const e = E();
  if(!e.carregado) carregar();
  aplicaMenu();
  const s = secao();
  if(s === "analises" || s === "config") renderAnalises();
  else if(s.startsWith("lista")){ tipo = SECAO_TIPO[s]; renderLista(); }
  else { tipo = SECAO_TIPO[s] || "os"; renderForm(); }

}
const SECOES = [["nova-os","Nova OS"],["lista-os","Lista de OS"],["nova-orc","Novo orçamento"],["lista-orc","Orçamentos"],["analises","Análises"],["config","Configurações"]];
const navHtml = () => `<nav class="sv-nav" aria-label="Seções">${SECOES.filter(([k]) => !["analises","config"].includes(k) || ehMaster()).map(([k, n]) => `<button type="button" data-svnav="${k}" aria-current="${secao() === k ? "page" : "false"}">${n}</button>`).join("")}</nav>`;
function poeNav(){ const sv = box && box.querySelector(".sv"); if(sv && !sv.querySelector(".sv-nav")){ sv.insertAdjacentHTML("afterbegin", navHtml()); ligaNav(); } }
function ligaNav(){ box.querySelectorAll("[data-svnav]").forEach(b => b.onclick = () => { document.documentElement.dataset.svsec = b.dataset.svnav; window.scrollTo(0, 0); }); }
function aplicaMenu(){
  document.querySelectorAll('.ui3-subs[data-de="servicos"] [data-sec="analises"], .ui3-subs[data-de="servicos"] [data-sec="config"]').forEach(b => b.hidden = !ehMaster());
}
const rodape = () => (E().cfg && E().cfg.rodape) || "Rua Joaquim Roseira, 107 · Jd. Novo Taboão · CEP 05749-290 · Tel: (11) 98507-7434";
const cidadeDoc = () => (E().cfg && E().cfg.cidade) || "São Paulo";
const nomeCliente = () => (ctx.pub() || {}).nome || "Empresa";

function renderForm(){
  const e = E(), t = tipo, T = TIPOS[t], orc = t === "orc", edit = e.editando[t] ? e.dados[t].find(o => o.id === e.editando[t]) : null;
  box.innerHTML = `<div class="sv">
    ${e.erroCarga ? `<div class="status bad">Não foi possível carregar os dados do módulo.${ctx.admin() ? " Confira se a migração 014_servicos.sql foi rodada no Supabase." : ""}</div>` : ""}
    <form class="sv-folha" id="sv-form" novalidate autocomplete="off">
      <div class="sv-cab"><div><h1>${T.nome}</h1><p>${esc(nomeCliente())}</p></div>
        <div class="sv-num"><small>${T.numrot}</small><b id="sv-num">${fmtNum(t, edit ? edit.numero : proximo(t))}</b><br><span class="sv-st ${esc(edit ? edit.status : T.ini)}">${T.status[edit ? edit.status : T.ini]}</span></div></div>
      <div class="sv-bloco"><h2><i>1</i>Cliente e problema</h2><div class="sv-grade">
        ${campo("nome","Nome",4,true,'maxlength="120"')}${campo("solicitante","Solicitante",2,true,'maxlength="80"')}
        ${campo("endereco","Endereço",4,true,'maxlength="160"')}${campo("bairro","Bairro",2,false,'maxlength="80"')}
        ${campo("cidade","Cidade",3,false,'maxlength="80"')}
        <div class="sv-f c1"><label for="sv-estado">Estado</label><select id="sv-estado" class="in">${UFS.map(u => `<option>${u}</option>`).join("")}</select></div>
        ${campo("telefone","Telefone",2,true,'inputmode="tel" maxlength="16" placeholder="(11) 91234-5678"')}
        ${campo("email","E-mail do contratante",6,true,'type="email" maxlength="120" placeholder="Para enviar a cópia"')}
        <div class="sv-f c6"><label for="sv-problema">Descrição do problema <span class="ob">*</span></label><textarea id="sv-problema" class="in" rows="3" maxlength="500"></textarea><span class="sv-cont" data-cont="problema"></span></div>
      </div></div>
      <div class="sv-bloco"><h2><i>2</i>Agendamento</h2><div class="sv-grade">
        ${campo("atendente","Atendente",3,false,'maxlength="80"')}${campo("tecnico","Técnico responsável",3,true,'maxlength="80"')}
        ${campo("dataServico", orc ? "Data da visita" : "Data do serviço",3,true,'type="date"')}${campo("horario","Horário",3,false,'type="time"')}
      </div></div>
      <div class="sv-bloco"><h2><i>3</i>${orc ? "Proposta" : "Atendimento"}</h2><div class="sv-grade">
        <div class="sv-f c6"><span class="lb">Tipo</span><div class="sv-chk"><label><input type="checkbox" id="sv-garantia"> Garantia</label><label><input type="checkbox" id="sv-contrato"> Contrato</label>${orc ? "" : '<label><input type="checkbox" id="sv-execucao"> Em execução</label>'}</div></div>
        <div class="sv-f c6"><label for="sv-atendimento">${orc ? "Descrição do serviço proposto" : "Descrição do atendimento"}</label><textarea id="sv-atendimento" class="in" rows="7" maxlength="1000"></textarea><span class="sv-cont" data-cont="atendimento"></span></div>
        <div class="sv-f c6"><label for="sv-obs">Observações</label><textarea id="sv-obs" class="in" rows="4" maxlength="500"></textarea><span class="sv-cont" data-cont="obs"></span></div>
        ${orc ? `<div class="sv-f c3"><label for="sv-valor">Valor do orçamento <span class="ob">*</span></label><input id="sv-valor" class="in" inputmode="numeric" placeholder="R$ 0,00"></div>
        <div class="sv-f c3"><label for="sv-validade">Validade da proposta</label><select id="sv-validade" class="in"><option value="7">7 dias</option><option value="15">15 dias</option><option value="30">30 dias</option></select></div>` : ""}
      </div></div>
      <div class="sv-bloco"><div class="sv-data"><span>${esc(cidadeDoc())},</span><input id="sv-dia" class="in" inputmode="numeric" maxlength="2" aria-label="Dia"><span>de</span><select id="sv-mes" class="in" aria-label="Mês">${MESES.map((m, i) => `<option value="${i}">${m}</option>`).join("")}</select><span>de <b id="sv-ano"></b></span></div>
        ${orc ? "" : `<div class="sv-assin">${pad("tecnico","Técnico responsável")}${pad("contratante","Assinatura do contratante")}</div>`}</div>
      <div class="sv-acoes">
        <button type="button" class="btn" id="sv-b-branco">Em branco</button>
        <button type="button" class="btn" id="sv-b-pdf" ${edit ? "" : "hidden"}>Baixar PDF</button>
        <button type="button" class="btn" id="sv-b-email" ${edit ? "" : "hidden"}>${edit && edit.emailEnviado ? "Reenviar" : "Enviar"} ${orc ? "cópia por e-mail" : "cópias por e-mail"}</button>
        <button type="submit" class="btn primary" id="sv-b-salvar">${edit ? "Salvar alterações" : (orc ? "Salvar orçamento" : "Salvar ordem de serviço")}</button>
      </div>
      <div class="sv-rodape">${esc(rodape())}</div>
    </form>
    <div id="sv-msg">${e.msg ? `<div class="status ${e.msg[1]}">${esc(e.msg[0])}</div>` : ""}</div>
  </div>`;
  e.msg = null;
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
function botoes(){ const b = $f("b-email"); if(b){ b.disabled = !prontaEmail(); b.title = prontaEmail() ? "" : "Faltam as duas assinaturas"; } }

function ligaForm(){
  const e = E();
  ["problema","atendimento","obs"].forEach(id => $f(id).addEventListener("input", contadores));
  $f("telefone").addEventListener("input", ev => { const d = ev.target.value.replace(/\D/g, "").slice(0, 11); ev.target.value = d.length > 6 ? `(${d.slice(0,2)}) ${d.slice(2, d.length - 4)}-${d.slice(-4)}` : d.length > 2 ? `(${d.slice(0,2)}) ${d.slice(2)}` : d; });
  $f("dia").addEventListener("input", ev => { ev.target.value = ev.target.value.replace(/\D/g, "").slice(0, 2); });
  if($f("valor")) $f("valor").addEventListener("input", ev => { valorC = +ev.target.value.replace(/\D/g, "").slice(0, 11) || 0; ev.target.value = valorC ? brl(valorC) : ""; });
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
const msg = (txt, cls) => { const m = box.querySelector("#sv-msg"); if(m) m.innerHTML = `<div class="status ${cls}">${esc(txt)}</div>`; };
async function salvar(ev){
  ev.preventDefault();
  if(!valida()){ msg("Preencha os campos marcados em vermelho.", "bad"); return; }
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
    catch(err){ e.msg = [`${fmtNum(t, salvo.numero)} ${t === "os" ? "salva" : "salvo"}, mas o e-mail não foi enviado. Use o botão de enviar cópias.`, "bad"]; }
  } else if(salvo && !salvo.emailEnviado){
    const falta = !(e.cfg && e.cfg.email_empresa) ? (ehMaster() ? " O e-mail não foi enviado: cadastre o e-mail da empresa em Ordens e orçamentos › Configurações." : " O e-mail não foi enviado: o e-mail da empresa ainda não foi cadastrado.") : (t === "os" && !(salvo.assinTecnico && salvo.assinContratante)) ? " As cópias saem por e-mail assim que as duas assinaturas forem salvas." : "";
    e.msg = [e.msg[0].replace(/ (Agora é só enviar|Já dá para enviar|Colete as duas)[^.]*\./, "") + falta, e.msg[1]];
  }
  if(ctx.pubId() === pid && box) renderForm();
}

/* ---------- PDF ---------- */
function gerarPdf(t, o){
  const { jsPDF } = window.jspdf, pdf = new jsPDF({unit:"mm", format:"a4"}), W = 210, M = 15; let y = 18;
  const cor = (ctx.pub() || {}).marca && (ctx.pub().marca.cor || ctx.pub().marca.primaria) || "#1F5FBF";
  const rgb = (h => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h).trim()); const n = m ? parseInt(m[1], 16) : 0x1F5FBF; return [n >> 16, (n >> 8) & 255, n & 255]; })(cor);
  pdf.setTextColor(19,35,63); pdf.setFont("helvetica","bold"); pdf.setFontSize(15); pdf.text(nomeCliente().toUpperCase(), M, y - 1);
  pdf.setFont("helvetica","normal"); pdf.setFontSize(9.5); pdf.text(TIPOS[t].nome, M, y + 4);
  pdf.setFont("helvetica","bold"); pdf.setFontSize(15); pdf.setTextColor(...rgb); pdf.text(fmtNum(t, o.numero), W - M, y, {align:"right"});
  y += 9; pdf.setDrawColor(...rgb); pdf.setLineWidth(0.8); pdf.line(M, y, W - M, y); y += 7;
  const titulo = s => { pdf.setFont("helvetica","bold"); pdf.setFontSize(10.5); pdf.setTextColor(...rgb); pdf.text(s.toUpperCase(), M, y); y += 5.5; };
  const par = (r, v, x, w) => { pdf.setFont("helvetica","bold"); pdf.setFontSize(8); pdf.setTextColor(92,103,125); pdf.text(r, x, y); pdf.setFont("helvetica","normal"); pdf.setFontSize(10); pdf.setTextColor(19,35,63); const l = pdf.splitTextToSize(String(v || "—"), w); pdf.text(l, x, y + 4.5); return 4.5 + l.length * 4.4; };
  const linha = it => { let h = 0; it.forEach(([r, v, x, w]) => { h = Math.max(h, par(r, v, M + x, w)); }); y += h + 2.5; };
  const texto = (r, v) => { pdf.setFont("helvetica","bold"); pdf.setFontSize(8); pdf.setTextColor(92,103,125); pdf.text(r, M, y); pdf.setFont("helvetica","normal"); pdf.setFontSize(10); pdf.setTextColor(19,35,63); const l = pdf.splitTextToSize(String(v || "—"), W - 2*M); pdf.text(l, M, y + 4.5); y += 4.5 + l.length * 4.4 + 3; };
  titulo("1. Cliente e problema");
  linha([["Nome", o.nome, 0, 110], ["Solicitante", o.solicitante, 115, 65]]);
  linha([["Endereço", o.endereco, 0, 110], ["Bairro", o.bairro, 115, 65]]);
  linha([["Cidade", o.cidade, 0, 60], ["Estado", o.estado, 65, 20], ["Telefone", o.telefone, 90, 40], ["E-mail", o.email, 132, 48]]);
  texto("Descrição do problema", o.problema); y += 2;
  titulo("2. Agendamento");
  linha([["Atendente", o.atendente, 0, 55], ["Técnico responsável", o.tecnico, 60, 60], [t === "orc" ? "Data da visita" : "Data do serviço", fmtData(o.dataServico), 125, 30], ["Horário", o.horario, 160, 20]]); y += 2;
  titulo(t === "orc" ? "3. Proposta" : "3. Atendimento");
  linha([["Garantia", o.garantia ? "Sim" : "Não", 0, 30], ["Contrato", o.contrato ? "Sim" : "Não", 35, 30]].concat(t === "os" ? [["Em execução", o.execucao ? "Sim" : "Não", 70, 30]] : []));
  texto(t === "orc" ? "Descrição do serviço proposto" : "Descrição do atendimento", o.atendimento); texto("Observações", o.obs);
  if(t === "orc") linha([["Valor do orçamento", brl(+o.valorCentavos || 0), 0, 80], ["Validade da proposta", `${o.validade || 15} dias`, 90, 60]]);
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

/* ---------- e-mail: FormSubmit (para a empresa, com cópia para o contratante e o PDF anexado) ---------- */
// envia o PDF para a empresa, com cópia para o contratante; marca o documento como enviado
async function disparar(t, o, id){
  const e = E(), destino = e.cfg && e.cfg.email_empresa;
  if(!destino || !window.jspdf) return false;
  const fd = new FormData();
  fd.append("_subject", `${fmtNum(t, o.numero)} · ${nomeCliente()} · ${o.nome}`);
  fd.append("_template", "table"); fd.append("_captcha", "false"); fd.append("_cc", o.email);
  fd.append("Documento", `${TIPOS[t].nome} ${fmtNum(t, o.numero)}`); fd.append("Cliente", o.nome); fd.append("Endereço", [o.endereco, o.bairro, o.cidade].filter(Boolean).join(" · "));
  fd.append("Técnico", o.tecnico); fd.append("Data", fmtData(o.dataServico)); if(t === "orc") fd.append("Valor", brl(o.valorCentavos || 0));
  fd.append("attachment", new File([gerarPdf(t, o).output("blob")], nomeArq(t, o), {type:"application/pdf"}));
  await fetch("https://formsubmit.co/" + encodeURIComponent(destino), {method:"POST", mode:"no-cors", body: fd});
  const r = await ctx.sb.from("servicos").update({email_enviado: true, email_em: new Date().toISOString()}).eq("id", id).select().single();
  if(!r.error){ const i = e.dados[t].findIndex(x => x.id === id); if(i >= 0) e.dados[t][i] = deLinha(r.data); }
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
  catch(err){ msg("Não foi possível enviar agora. Tente de novo em alguns minutos.", "bad"); }
  b.disabled = false; b.textContent = t === "orc" ? "Reenviar cópia por e-mail" : "Reenviar cópias por e-mail"; botoes();
}

/* ---------- listas ---------- */
function renderLista(){
  const e = E(), t = tipo, T = TIPOS[t], a = e.dados[t], mst = ehMaster();
  const q = e.busca.trim().toLowerCase();
  const vis = a.filter(o => (e.filtro === "todas" || o.status === e.filtro) && (!q || [o.nome, o.bairro, o.tecnico, o.solicitante, fmtNum(t, o.numero), o.cidade].join(" ").toLowerCase().includes(q))).sort((x, y) => (y.numero || 0) - (x.numero || 0));
  const kpis = Object.keys(T.status).map(k => `<div class="sv-kpi"><small>${PLURAL[k]}</small><b>${a.filter(o => o.status === k).length}</b></div>`).join("") + `<div class="sv-kpi"><small>Total</small><b>${a.length}</b></div>`;
  box.innerHTML = `<div class="sv">
    ${e.erroCarga ? `<div class="status bad">Não foi possível carregar os dados do módulo.${ctx.admin() ? " Confira se a migração 014_servicos.sql foi rodada no Supabase." : ""}</div>` : ""}
    <div class="sv-kpis" style="grid-template-columns:repeat(${Object.keys(T.status).length + 1},minmax(0,1fr))">${kpis}</div>
    <div class="sv-filtros"><input id="sv-busca" class="in" type="search" placeholder="Buscar por cliente, bairro, técnico ou nº" value="${esc(e.busca)}" aria-label="Buscar">
      <div class="seg" role="group" aria-label="Filtro de status">${[["todas", t === "os" ? "Todas" : "Todos"], ...Object.keys(T.status).map(k => [k, PLURAL[k]])].map(([k, n]) => `<button type="button" data-svfiltro="${k}" aria-pressed="${e.filtro === k}">${n}</button>`).join("")}</div></div>
    <div class="sv-lista">${!e.carregado ? `<div class="sv-vazio">Carregando…</div>` : !a.length ? `<div class="sv-vazio">${t === "os" ? "Nenhuma ordem de serviço ainda. Crie a primeira em Nova OS." : "Nenhum orçamento ainda. Crie o primeiro em Novo orçamento."}</div>` : !vis.length ? `<div class="sv-vazio">Nada encontrado com esse filtro.</div>` : vis.map(o => item(t, o, mst)).join("")}</div>
  </div>`;
  const busca = box.querySelector("#sv-busca");
  busca.addEventListener("input", () => { e.busca = busca.value; const pos = busca.selectionStart; renderLista(); const nb = box.querySelector("#sv-busca"); nb.focus(); nb.setSelectionRange(pos, pos); });
  box.querySelectorAll("[data-svfiltro]").forEach(b => b.onclick = () => { e.filtro = b.dataset.svfiltro; renderLista(); });
  box.querySelector(".sv-lista").onclick = acaoLista; poeNav();
}
function item(t, o, mst){
  const e = E(), T = TIPOS[t], s = o.status, ab = abertura(o);
  const acoes = t === "os" ? (s === "resolvido" ? [["aberto","Reabrir"]] : [["resolvido","Marcar resolvido"]])
    : (s === "enviado" ? [["aprovado","Marcar aprovado"]] : s === "aprovado" ? [["executado","Marcar executado"],["enviado","Voltar para enviado"]] : [["aprovado","Voltar para aprovado"]]);
  const cls = s === "resolvido" || s === "executado" ? " res" : s === "aprovado" ? " apr" : "";
  const info = t === "os" ? `${esc(fmtData(o.dataServico))}${o.horario ? " às " + esc(o.horario) : ""} · Técnico: ${esc(o.tecnico || "—")}${o.assinTecnico && o.assinContratante ? " · Assinada" : " · Sem assinaturas"}${o.emailEnviado ? " · Cópias enviadas" : ""}`
    : `Aberto em ${String(ab.dia).padStart(2,"0")}/${String(ab.mes+1).padStart(2,"0")}/${ab.ano} · Técnico: ${esc(o.tecnico || "—")}${o.emailEnviado ? " · Cópia enviada" : " · Cópia não enviada"}`;
  const quem = mst && o.criadoPor && e.nomes[o.criadoPor] ? `<p class="sv-quem">Criado por ${esc(e.nomes[o.criadoPor])}</p>` : "";
  return `<article class="sv-item${cls}"><div><h3><span>${esc(fmtNum(t, o.numero))}</span>${esc(o.nome)}</h3><p>${esc([o.endereco, o.bairro, o.cidade].filter(Boolean).join(" · "))}</p><p>${info}</p>${quem}</div>
    <div class="sv-dir"><span class="sv-st ${esc(s)}">${T.status[s] || esc(s)}</span>${t === "orc" ? `<span class="sv-valor">${brl(o.valorCentavos || 0)}</span>` : ""}</div>
    <div class="sv-bt"><button type="button" class="btn sm" data-svabrir="${esc(o.id)}">Abrir</button>
      ${mst ? acoes.map(([v, n], i) => `<button type="button" class="btn sm${i === 0 ? " sv-prim" : ""}" data-svstatus="${esc(o.id)}" data-v="${v}">${n}</button>`).join("") : ""}
      ${mst ? (e.confirma === o.id ? `<button type="button" class="btn sm sv-perigo conf" data-svexcluir="${esc(o.id)}" data-ok="1">Confirmar exclusão</button><button type="button" class="btn sm" data-svcancela="1">Cancelar</button>` : `<button type="button" class="btn sm sv-perigo" data-svexcluir="${esc(o.id)}">Excluir</button>`) : ""}</div></article>`;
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
const CORES = {os: [["Geradas","#1F5FBF"],["Resolvidas","#1F8A4C"],["Em aberto","#D98A1E"]], orc: [["Enviados","#1F5FBF"],["Aprovados","#6A4BC4"],["Executados","#1F8A4C"]]};
function porMes(t, ano){
  const m = Array.from({length: 12}, () => [0, 0, 0]);
  E().dados[t].forEach(o => { const a = abertura(o); if(a.ano !== ano) return; const s = o.status, r = m[a.mes];
    if(t === "os"){ r[0]++; if(s === "resolvido") r[1]++; else r[2]++; } else { r[0]++; if(s === "aprovado" || s === "executado") r[1]++; if(s === "executado") r[2]++; } });
  return m;
}
function renderAnalises(){
  const e = E(), anos = new Set([hoje().d.getFullYear()]);
  ["os","orc"].forEach(t => e.dados[t].forEach(o => anos.add(abertura(o).ano)));
  const ano = e.ano || hoje().d.getFullYear(), cfg = e.cfg || {};
  box.innerHTML = `<div class="sv">
    <div class="sv-antopo"><p class="note">Ordens de serviço e orçamentos por mês de abertura.</p><label>Ano <select id="sv-ano-sel" class="in">${[...anos].sort((a, b) => b - a).map(a => `<option${a === ano ? " selected" : ""}>${a}</option>`).join("")}</select></label></div>
    ${["os","orc"].map(t => `<div class="panel sv-painel"><h3>${t === "os" ? "Ordens de serviço" : "Orçamentos"}</h3><p class="note" id="sv-${t}-sub"></p><div class="sv-kpis2" id="sv-${t}-kpis"></div><div class="sv-leg">${CORES[t].map(([n, c]) => `<span><i style="background:${c}"></i>${n}</span>`).join("")}</div><div class="sv-fig" id="sv-${t}-fig"></div><details><summary>Ver os números por mês</summary><div class="tablebox" id="sv-${t}-tab"></div></details></div>`).join("")}
    <div class="panel sv-painel sv-cfg-painel"><h3>Configurações</h3><p class="note">Usadas nos documentos e no envio das cópias por e-mail. Só o Master vê esta tela.</p>
      <form id="sv-cfg" class="sv-grade">
        <div class="sv-f c3 mfull"><label for="sv-cfg-email">E-mail da empresa que recebe as cópias</label><input id="sv-cfg-email" class="in" type="email" maxlength="120" value="${esc(cfg.email_empresa || "")}" placeholder="contato@empresa.com.br"></div>
        <div class="sv-f c3 mfull"><label for="sv-cfg-cidade">Cidade da data nos documentos</label><input id="sv-cfg-cidade" class="in" maxlength="60" value="${esc(cfg.cidade || "São Paulo")}"></div>
        <div class="sv-f c6"><label for="sv-cfg-rodape">Rodapé dos documentos</label><input id="sv-cfg-rodape" class="in" maxlength="200" value="${esc(cfg.rodape || rodape())}"></div>
        <div class="sv-f c6"><p class="note">No primeiro envio, o serviço de e-mail (FormSubmit) manda uma mensagem de ativação para o e-mail da empresa. As cópias só começam a chegar depois que alguém clicar no link dessa mensagem.</p><div><button class="btn primary" type="submit">Salvar configurações</button></div></div>
      </form><div id="sv-cfg-msg"></div></div>
  </div>`;
  if(secao() === "config"){ box.querySelectorAll(".sv-antopo, .sv-painel:not(.sv-cfg-painel)").forEach(x => x.remove()); }
  else box.querySelector(".sv-cfg-painel").remove();
  const anoSel = box.querySelector("#sv-ano-sel"); if(anoSel) anoSel.onchange = ev => { e.ano = +ev.target.value; renderAnalises(); };
  if(secao() !== "config") for(const t of ["os","orc"]){
    const mat = porMes(t, ano), tot = mat.reduce((s, r) => r.map((v, j) => s[j] + v), [0,0,0]);
    const pct = (a, b) => b ? Math.round(a / b * 100) + "%" : "—";
    if(t === "os"){
      box.querySelector("#sv-os-sub").textContent = tot[0] ? `${tot[0]} OS geradas em ${ano}; ${pct(tot[1], tot[0])} já resolvidas.` : `Nenhuma OS gerada em ${ano} ainda.`;
      box.querySelector("#sv-os-kpis").innerHTML = `<div class="sv-kpi"><small>Geradas</small><b>${tot[0]}</b></div><div class="sv-kpi"><small>Resolvidas</small><b>${tot[1]}</b><span>${pct(tot[1], tot[0])} do total</span></div><div class="sv-kpi"><small>Em aberto</small><b>${tot[2]}</b></div>`;
    } else {
      const doAno = e.dados.orc.filter(o => abertura(o).ano === ano), soma = l => l.reduce((s, o) => s + (+o.valorCentavos || 0), 0);
      const valAp = soma(doAno.filter(o => ["aprovado","executado"].includes(o.status)));
      box.querySelector("#sv-orc-sub").textContent = tot[0] ? `${tot[0]} orçamentos em ${ano}; ${pct(tot[1], tot[0])} aprovados.` : `Nenhum orçamento em ${ano} ainda.`;
      box.querySelector("#sv-orc-kpis").innerHTML = `<div class="sv-kpi"><small>Enviados</small><b>${tot[0]}</b><span>${brl(soma(doAno))}</span></div><div class="sv-kpi"><small>Aprovados</small><b>${tot[1]}</b><span>${pct(tot[1], tot[0])} · ${brl(valAp)}</span></div><div class="sv-kpi"><small>Executados</small><b>${tot[2]}</b><span>${pct(tot[2], tot[1])} dos aprovados</span></div>`;
    }
    grafico(box.querySelector(`#sv-${t}-fig`), mat, CORES[t]);
    box.querySelector(`#sv-${t}-tab`).innerHTML = `<table><thead><tr><th>Mês</th>${CORES[t].map(([n]) => `<th class="num">${n}</th>`).join("")}</tr></thead><tbody>${mat.map((r, i) => `<tr><td>${MESES[i]}</td>${r.map(v => `<td class="num">${v}</td>`).join("")}</tr>`).join("")}<tr><td><b>Total</b></td>${tot.map(v => `<td class="num"><b>${v}</b></td>`).join("")}</tr></tbody></table>`;
  }
  if(secao() === "config") box.querySelector("#sv-cfg").onsubmit = async ev => {
    ev.preventDefault();
    const email = box.querySelector("#sv-cfg-email").value.trim(), cidade = box.querySelector("#sv-cfg-cidade").value.trim() || "São Paulo", rod = box.querySelector("#sv-cfg-rodape").value.trim();
    const out = box.querySelector("#sv-cfg-msg");
    if(email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)){ out.innerHTML = `<div class="status bad">Confira o e-mail da empresa.</div>`; return; }
    const linha = {publisher_id: ctx.pubId(), email_empresa: email || null, cidade, rodape: rod || null, atualizado_em: new Date().toISOString()};
    const r = await ctx.sb.from("servicos_config").upsert(linha, {onConflict: "publisher_id"});
    if(r.error){ out.innerHTML = `<div class="status bad">Não foi possível salvar agora.</div>`; return; }
    e.cfg = linha; out.innerHTML = `<div class="status ok">Configurações salvas.</div>`;
  };
  poeNav();
}
function grafico(el, mat, cores){
  const desenha = () => {
    const W = el.clientWidth, H = el.clientHeight; if(!W) return;
    const ml = 34, mr = 8, mt = 10, mb = 26, iw = W - ml - mr, ih = H - mt - mb;
    const max = Math.max(4, ...mat.flat()), passo = max <= 5 ? 1 : max <= 10 ? 2 : Math.ceil(max / 5 / 5) * 5, topo = Math.ceil(max / passo) * passo;
    const gw = iw / 12, bw = Math.max(3, Math.min(16, (gw - 8) / 3 - 2));
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico de barras por mês">`;
    for(let v = 0; v <= topo; v += passo){ const y = mt + ih - v / topo * ih; s += `<line x1="${ml}" x2="${W - mr}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${ml - 6}" y="${y + 4}" text-anchor="end">${v}</text>`; }
    mat.forEach((r, i) => {
      const gx = ml + i * gw + (gw - (bw * 3 + 4)) / 2;
      r.forEach((v, j) => { const h = v / topo * ih, x = gx + j * (bw + 2), y = mt + ih - h; if(v) s += `<path d="M${x},${mt + ih} V${y + Math.min(3, h)} q0,-3 3,-3 h${bw - 6} q3,0 3,3 V${mt + ih} Z" fill="${cores[j][1]}"/>`; });
      s += `<rect x="${ml + i * gw}" y="${mt}" width="${gw}" height="${ih}" fill="transparent" data-m="${i}"/>`;
      if(W >= 420 || i % 2 === 0) s += `<text x="${ml + i * gw + gw / 2}" y="${H - 8}" text-anchor="middle">${MES3[i]}</text>`;
    });
    el.innerHTML = s + `</svg><div class="sv-tip" hidden></div>`;
    const tip = el.querySelector(".sv-tip");
    el.querySelectorAll("[data-m]").forEach(rc => {
      const mostra = () => { const i = +rc.dataset.m; tip.innerHTML = `<b>${MESES[i]}</b><br>` + cores.map(([n], j) => `${n}: ${mat[i][j]}`).join("<br>"); tip.hidden = false; tip.style.left = Math.min(Math.max(0, ml + i * gw + gw / 2 - 60), W - 140) + "px"; tip.style.top = "4px"; rc.setAttribute("fill", "rgba(31,95,191,.06)"); };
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
