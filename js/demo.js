/* SmarTree · modo demonstração
   Ativa em demo.smartree.com.br ou com ?demo=1 no endereço.
   Troca o banco (Supabase) por um banco em memória com o publisher fictício "Portal Exemplo",
   com os três módulos e dados simulados. Nada é lido nem gravado no banco real. */
(function(){
  const host = location.hostname.toLowerCase();
  const DEMO = /^demo\./.test(host) || new URLSearchParams(location.search).has("demo");
  if(!DEMO) return;
  window.SMARTREE_DEMO = true;

  /* ---------- números aleatórios repetíveis ---------- */
  let semente = 20261207;
  const rnd = () => { semente |= 0; semente = semente + 0x6D2B79F5 | 0; let t = Math.imul(semente ^ semente >>> 15, 1 | semente); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const ruido = a => 1 + (rnd()*2 - 1)*a;
  const isoDe = d => d.toISOString().slice(0,10);
  const hoje = new Date(); hoje.setUTCHours(12,0,0,0);
  const diaMenos = k => { const d = new Date(hoje); d.setUTCDate(d.getUTCDate() - k); return d; };

  /* ---------- Análise de receita: 365 dias até ontem, 10 blocos, 3 dispositivos ---------- */
  function gerarBI(){
    const raiz = "Portal Exemplo";
    // nome, impressões/dia, eCPM, preenchimento, viewability, tendência por 30 dias, só mobile?
    const BL = [
      ["Home › Topo 970x250", 150000, 5.4, 0.88, 0.72, 0.02],
      ["Home › Lateral 300x250", 120000, 3.2, 0.82, 0.58, 0.00],
      ["Matéria › Topo", 300000, 4.5, 0.90, 0.70, 0.03],
      ["Matéria › Meio 300x250", 240000, 3.7, 0.86, 0.64, 0.01],
      ["Matéria › Sticky mobile", 280000, 2.5, 0.93, 0.82, 0.04, true],
      ["Matéria › Intersticial", 55000, 8.6, 0.58, 0.90, 0.02, true],
      ["Matéria › Rodapé", 140000, 1.5, 0.52, 0.34, -0.12],
      ["Galeria › Topo", 65000, 3.0, 0.78, 0.61, 0.00],
      ["Galeria › Lateral", 22000, 1.1, 0.35, 0.30, -0.14],
      ["Vídeo › Outstream", 38000, 12.5, 0.46, 0.76, 0.05]
    ];
    const DS_IMP = [0.78, 1.08, 1.10, 1.06, 1.04, 0.97, 0.80], DS_ECPM = [0.94, 1.02, 1.04, 1.03, 1.02, 0.99, 0.95];
    const MES_ECPM = {1:0.82, 2:0.86, 3:0.95, 4:0.96, 5:0.98, 6:1.0, 7:0.97, 8:1.0, 9:1.02, 10:1.06, 11:1.18, 12:1.22};
    const DISP = [["mobile", 0.68, 0.92, 0], ["desktop", 0.27, 1.28, 0.08], ["tablet", 0.05, 1.0, 0.02]];
    const N = 365, linhas = [];
    for(let k = N; k >= 1; k--){
      const d = diaMenos(k), dia = isoDe(d), ds = d.getUTCDay(), mes = d.getUTCMonth()+1, t = (N - k)/30;
      // queda pontual de 2 dias (problema de tag) para o alerta da linha do tempo ficar realista
      const tropeco = (k === 41 || k === 40) ? 0.55 : 1;
      for(const b of BL){
        const [nome, imp, ecpm, fill, va, tend, soMobile] = b;
        const impDia = imp * DS_IMP[ds] * Math.pow(1 + tend, t) * ruido(0.07) * (nome.startsWith("Matéria") ? tropeco : 1);
        const ecpmDia = ecpm * DS_ECPM[ds] * (MES_ECPM[mes] || 1) * ruido(0.08);
        const fillDia = Math.min(0.99, fill * ruido(0.04));
        for(const [dv, parte, fe, fva] of DISP){
          if(soMobile && dv !== "mobile") continue;
          const i = Math.round(impDia * (soMobile ? 1 : parte) * ruido(0.05));
          if(i < 50) continue;
          const r = Math.round(i * ecpmDia * fe * ruido(0.05) / 1000 * 100) / 100;
          const q = Math.round(i / Math.min(0.99, fillDia * (dv === "desktop" ? 1.03 : 1)));
          const m = Math.round(i * 0.96), v = Math.round(m * Math.min(0.97, (va + fva) * ruido(0.05))), c = Math.round(i * 0.0016 * ruido(0.3));
          linhas.push([dia, `${raiz} » ${nome.replace(/ › /g, " » ")}`, i, r, q, v, m, c, dv]);
        }
      }
    }
    return {v:2, linhas, arquivos:[{nome:"demonstracao.csv", em:new Date().toISOString(), registros:linhas.length}]};
  }

  /* ---------- Social listening: Instagram do cliente e 4 concorrentes, 60 dias ---------- */
  const TEMAS = [["Esportes","#1F6FB2","#0B3D6B"],["Economia","#2E7D4F","#14452B"],["Política","#7A4E2D","#3F2815"],["Tecnologia","#5A2ED8","#2A1170"],["Cultura","#B4313B","#5E1219"],["Saúde","#0F8A8A","#064545"],["Cidades","#9A6414","#4E3208"]];
  const LEGENDAS = {
    Esportes:["Os bastidores da rodada que ninguém viu","Quem leva o clássico do fim de semana? Vote nos comentários","Os 5 gols mais bonitos da semana"],
    Economia:["O que muda no seu bolso com a nova taxa de juros","Dólar hoje: entenda a alta em 1 minuto","Como montar uma reserva de emergência"],
    "Política":["Resumo da semana em Brasília em 60 segundos","O que foi votado hoje e como isso afeta você","Entenda a nova proposta em 3 pontos"],
    Tecnologia:["Testamos o celular mais vendido do ano","5 recursos escondidos do seu celular","Inteligência artificial no dia a dia: o que já funciona"],
    Cultura:["A agenda cultural do fim de semana","Os filmes mais aguardados do mês","Show gratuito no centro: veja como chegar"],
    "Saúde":["Sono: quantas horas você precisa de verdade","Vacinação: calendário atualizado","3 hábitos simples para o coração"],
    Cidades:["Trânsito: as mudanças a partir de segunda","Chuva forte: veja as regiões em alerta","Novo parque abre neste sábado"]
  };
  const capa = (tema, tipo) => {
    const t = TEMAS.find(x => x[0]===tema) || TEMAS[0];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t[1]}"/><stop offset="1" stop-color="${t[2]}"/></linearGradient></defs><rect width="320" height="320" fill="url(#g)"/><circle cx="262" cy="58" r="90" fill="#fff" fill-opacity=".08"/><circle cx="40" cy="300" r="120" fill="#fff" fill-opacity=".06"/><text x="160" y="172" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="34" font-weight="700" fill="#fff">${t[0]}</text></svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  };
  // bio atual, site e (opcional) uma mudança recente: [bio, site, bioNova, há quantos dias, siteNovo]
  const BIOS = {
    portalexemplo: ["Notícias que importam, todo dia. Siga e ative as notificações.", "portalexemplo.com.br"],
    "diario.agora": ["O seu jornal no Instagram.", "diarioagora.com.br", "🎄 Especial de fim de ano: retrospectiva 2026 no link", 4, "diarioagora.com.br/retrospectiva"],
    "rede.noticias": ["Jornalismo independente.", "redenoticias.com.br"],
    "infoja": ["Informação rápida, sem enrolação.", "infoja.com", "Agora também no WhatsApp: entre no canal 👇", 11],
    "portal.mais": ["Mais notícia, mais você.", "portalmais.com.br"]
  };
  function gerarPerfil(user, seg0, segDia, postsDia, taxaBase, comCapa){
    const fotos = {}, posts = {}; let seg = seg0;
    for(let k = 60; k >= 0; k--){ seg += Math.round(segDia * ruido(0.6)); fotos[isoDe(diaMenos(k))] = {seg}; }
    let n = 0;
    for(let k = 60; k >= 1; k--){
      const d = diaMenos(k), dia = isoDe(d), ds = d.getUTCDay();
      const qtd = rnd() < postsDia % 1 ? Math.ceil(postsDia) : Math.floor(postsDia);
      for(let q = 0; q < qtd; q++){
        const tipo = rnd() < 0.4 ? "REELS" : rnd() < 0.55 ? "CAROUSEL_ALBUM" : "IMAGE";
        const hora = [7,9,12,13,18,19,20,21][Math.floor(rnd()*8)];
        const tema = TEMAS[Math.floor(rnd()*TEMAS.length)][0];
        // Reels e carrosséis engajam mais; noite e terça/quarta também
        const f = (tipo==="REELS" ? 1.35 : tipo==="CAROUSEL_ALBUM" ? 1.2 : 0.8) * (hora >= 18 ? 1.25 : hora <= 9 ? 0.85 : 1) * ([0.8,1.0,1.15,1.2,1.0,0.95,0.85][ds]) * (tema==="Esportes" ? 1.3 : tema==="Economia" ? 1.1 : 1);
        const eng = Math.round(seg * taxaBase * f * ruido(0.35));
        const coment = Math.round(eng * (0.04 + rnd()*0.05));
        const lista = LEGENDAS[tema], extras = ["#" + tema.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,""), rnd() < 0.3 ? "#urgente" : "", rnd() < 0.15 ? "@parceiro.oficial" : "", rnd() < 0.1 ? "@atleta.exemplo" : ""].filter(Boolean).join(" ");
        const legenda = lista[Math.floor(rnd()*lista.length)] + " #" + user.replace(/\./g,"") + " " + extras;
        const views = tipo === "REELS" ? Math.round(seg * (0.25 + rnd()*0.9) * f) : null;
        posts["p" + user + (n++)] = {dia, hora, tipo, legenda, curt: eng - coment, coment, compart: 0, views, link: null, thumb: comCapa ? capa(tema, tipo) : null};
      }
    }
    const bio = BIOS[user] || ["Notícias que importam, todo dia.", "portalexemplo.com.br"];
    const bioHist = [{dia: isoDe(diaMenos(30)), bio: bio[0], site: bio[1]}];
    if(bio[2]) bioHist.push({dia: isoDe(diaMenos(bio[3])), bio: bio[2], site: bio[4] || bio[1]});
    const atual = bioHist[bioHist.length-1];
    return {perfil:{username:user, seguidores:seg, publicacoes: 1800 + n, bio: atual.bio, site: atual.site, bioHist}, fotos, posts, coletadoEm:new Date().toISOString()};
  }
  function gerarSocial(){
    const cli = gerarPerfil("portalexemplo", 126000, 38, 1.4, 0.0062, true);
    const conc = {
      "diario.agora": gerarPerfil("diario.agora", 210000, 25, 2.6, 0.0031, false),
      "rede.noticias": gerarPerfil("rede.noticias", 88000, 30, 1.1, 0.0079, false),
      "infoja": gerarPerfil("infoja", 54000, 9, 0.6, 0.0045, false),
      "portal.mais": gerarPerfil("portal.mais", 160000, 12, 1.9, 0.0024, false)
    };
    return {redes:{instagram: cli}, concorrentes: conc};
  }

  /* ---------- publisher fictício ---------- */
  const UF_POP = {SP:21.9,MG:10.0,RJ:8.0,BA:6.9,PR:5.6,RS:5.3,PE:4.6,CE:4.3,PA:4.0,SC:3.7,GO:3.5,MA:3.3,AM:1.9,ES:1.9,PB:2.0,RN:1.6,MT:1.8,AL:1.6,PI:1.6,DF:1.4,MS:1.4,SE:1.1,RO:0.8,TO:0.7,AC:0.4,AP:0.4,RR:0.3};
  const FORMATOS = [
    {id:"display", nome:"Display padrão", cpm:12, mix:55, impPorPv:2, ativo:true, chaves:["300x250","728x90","970x250","topo","lateral","display"]},
    {id:"diferenciado", nome:"Formatos diferenciados", cpm:22, mix:35, impPorPv:0.6, ativo:true, chaves:["intersticial","sticky","rodape"]},
    {id:"video", nome:"Vídeo", cpm:30, mix:10, impPorPv:0.2, ativo:true, chaves:["video","outstream"]}
  ];
  const IMPS_DIA = {display:1150000, diferenciado:420000, video:38000};
  const porFormatoUF = {}; const totPop = Object.values(UF_POP).reduce((a,b)=>a+b,0);
  for(const f of FORMATOS){ porFormatoUF[f.id] = {}; for(const [uf, p] of Object.entries(UF_POP)) porFormatoUF[f.id][uf] = Math.round(IMPS_DIA[f.id] * p / totPop); }
  const PUB = {nome:"Portal Exemplo", dominio:"portalexemplo.com.br", modulos:["planejador","analise","social","ux"], modulo:"planejador",
    marca:{cor:"#1F5FAD", logoUrl:"", logoAsset:"", logoArquivo:""}, formatos:FORMATOS, segmentos:[], deducao:20, tetoOcupacao:30, premioGeo:0, premioSeg:0,
    cpmValidado:true, pageviewsMes:24000000, ignorar:[],
    inventario:{fonte:"gam", porFormatoUF, porFormatoUFSeg:null, importadoEm:new Date().toISOString(), dias:28, totalPeriodo:Math.round(Object.values(IMPS_DIA).reduce((a,b)=>a+b,0)*28), semRegiaoPct:0.03, arquivo:"demonstracao.csv"},
    social:{facebook:"", instagram:"@portalexemplo", tiktok:"", hashtags:[], concorrentes:["diario.agora","rede.noticias","infoja","portal.mais"]}};

  const USER = {id:"demo-user", email:"visitante@demo.smartree.com.br"};
  const agora = new Date().toISOString();

  /* ---------- Influenciadores (piloto): só com ?influ=1 no endereço ---------- */
  function gerarInflu(){
    const pid = "demo", hoje0 = isoDe(hoje), dia = k => isoDe(diaMenos(k));
    const inf = [
      ["Marina Costa","marina.costa.demo","MARINA10","10%",8,182000,"ativo"], ["Lucas Prado","lucas.prado.demo","LUCAS15","15%",10,96400,"ativo"],
      ["Bia Ramos","bia.ramos.demo","BIA10","10%",8,241500,"ativo"], ["Rafa Mendes","rafa.mendes.demo","RAFA10","10%",5,38900,"ativo"],
      ["Júlia Teles","julia.teles.demo","JULIA20","20%",10,512000,"ativo"], ["Diego Nunes","diego.nunes.demo","DIEGO10","10%",6,64300,"ativo"],
      ["Carol Vieira","carol.vieira.demo","CAROL10","10%",8,27800,"pausado"]
    ].map(([nome, ig, cupom, desc, com, seg, status], k) => ({id:"inf-" + k, publisher_id:pid, nome, instagram:ig, email: ig.split(".")[0] + "@exemplo.com.br", telefone:"(11) 9" + (8000 + k * 37) + "-" + (1000 + k * 211), cupom, desconto:desc, comissao_pct:com, status, obs:null, criado_em:agora, _seg:seg}));
    const camp = [
      {id:"camp-verao", nome:"Verão 2027", inicio:dia(20), fim:isoDe(new Date(hoje.getTime() + 10 * 864e5)), hashtags:["verao2027","modaexemplo"], mencao:"portalexemplo", exige_cupom:false, posts_minimos:2, participantes:["inf-0","inf-1","inf-2","inf-3","inf-4","inf-5"], briefing:"Dois posts no feed ou Reels com a coleção de verão, usando #verao2027 e marcando @portalexemplo. Citar o cupom na legenda."},
      {id:"camp-black", nome:"Black Friday", inicio:dia(52), fim:dia(24), hashtags:["blackexemplo"], mencao:null, exige_cupom:true, posts_minimos:1, participantes:["inf-0","inf-1","inf-2","inf-4"], briefing:"Um post com #blackexemplo e o cupom de cada influenciador na legenda."},
      {id:"camp-outono", nome:"Coleção Outono", inicio:isoDe(new Date(hoje.getTime() + 15 * 864e5)), fim:isoDe(new Date(hoje.getTime() + 45 * 864e5)), hashtags:["outonoexemplo"], mencao:"portalexemplo", exige_cupom:false, posts_minimos:1, participantes:["inf-0","inf-2","inf-4"], briefing:null}
    ].map(c => ({...c, publisher_id:pid, criado_em:agora}));
    const verao = {0:3, 1:2, 2:1, 3:0, 4:2, 5:1}, black = {0:1, 1:1, 2:0, 4:1};
    const temas = ["Look do dia", "Treino de hoje", "Receita rápida", "Bastidores", "Viagem de fim de semana", "Rotina da manhã", "Dica de estilo", "Unboxing"];
    const posts = [], perfis = [];
    inf.forEach((i, k) => {
      if(i.status === "ativo") perfis.push({publisher_id:pid, instagram:i.instagram, dados:{username:i.instagram, nome:i.nome, seguidores:i._seg, publicacoes:300 + k * 57}, erro: k === 3 ? null : null, coletado_em:agora});
      const base = Math.round(i._seg * 0.035), add = (d, leg, tipo) => posts.push({publisher_id:pid, instagram:i.instagram, post_id:i.instagram + "-" + posts.length, dia:dia(d), hora: 9 + Math.floor(rnd() * 12), tipo, legenda:leg,
        curt: Math.round(base * ruido(0.5)), coment: Math.round(base * 0.04 * ruido(0.6)), views:null, link:"https://www.instagram.com/" + i.instagram + "/", thumb:null, coletado_em:agora});
      if(i.status !== "ativo") return;
      for(let n = 0; n < 18; n++) add(2 + Math.floor(rnd() * 66), temas[Math.floor(rnd() * temas.length)] + " ✨ #lifestyle #sp", rnd() < .5 ? "REELS" : rnd() < .5 ? "CAROUSEL_ALBUM" : "IMAGE");
      for(let n = 0; n < (verao[k] || 0); n++) add(2 + n * 5 + k, `Minha seleção da coleção de verão da @portalexemplo 🌞 Use o cupom ${i.cupom} e ganhe ${i.desconto} de desconto. #verao2027 #modaexemplo #publi`, n % 2 ? "CAROUSEL_ALBUM" : "REELS");
      for(let n = 0; n < (black[k] || 0); n++) add(30 + k, `Black Friday chegou! Com o cupom ${i.cupom} tem ${i.desconto} off em tudo. #blackexemplo #publi`, "REELS");
    });
    if(perfis[3]) perfis[3] = {...perfis[3], erro:"A Meta não devolveu dados de @rafa.mendes.demo. O perfil precisa ser profissional (comercial ou criador) e público."};
    const pesos = [["MARINA10",9],["LUCAS15",5],["BIA10",11],["RAFA10",1],["JULIA20",16],["DIEGO10",3],["CAROL10",1],["FRETEGRATIS",4],["BEMVINDO5",3]], tot = pesos.reduce((s, p) => s + p[1], 0);
    const vendas = [];
    for(let n = 0; n < 420; n++){
      let r = rnd() * tot, cup = pesos[0][0]; for(const [c, w] of pesos){ if((r -= w) <= 0){ cup = c; break; } }
      vendas.push({publisher_id:pid, pedido:"#" + (10480 + n), dia:dia(1 + Math.floor(rnd() * 88)), cupom:cup, valor_centavos: Math.round((120 + rnd() * 380) * 100), importado_em:agora});
    }
    inf.forEach(i => { delete i._seg; });
    // portal e financeiro: 4 com portal, dados de PIX de 3, meses anteriores fechados
    const RECEB = {0:{tipo:"PF", nome:"Marina Costa", documento:"52998224725", pix_tipo:"email", pix_chave:"marina@exemplo.com.br"}, 2:{tipo:"PJ", nome:"Bia Ramos Conteúdo Digital Ltda", documento:"11222333000181", pix_tipo:"cnpj", pix_chave:"11.222.333/0001-81"}, 4:{tipo:"PJ", nome:"JT Produções Ltda", documento:"45723174000110", pix_tipo:"aleatoria", pix_chave:"7d1c2e9a-41f0-4b8e-9c55-2f8a6d0b3e17"}};
    inf.forEach((i, k) => { i.portal = [0, 1, 2, 4].includes(k); i.user_id = [0, 2, 4].includes(k) ? "u-" + k : null; i.receb = RECEB[k] || {}; });
    const ymDe = k => { const d = new Date(hoje.getFullYear(), hoje.getMonth() - k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
    const pag = [];
    [2, 3].forEach(k => { const ym = ymDe(k); inf.forEach(i => { const vs = vendas.filter(v => v.cupom === i.cupom && v.dia.slice(0, 7) === ym), rec = vs.reduce((s, v) => s + v.valor_centavos, 0), val = Math.round(rec * i.comissao_pct / 100); if(!val) return;
      pag.push({id:`pg-${k}-${i.id}`, publisher_id:pid, influenciador_id:i.id, competencia:ym + "-01", pedidos:vs.length, receita_centavos:rec, comissao_pct:i.comissao_pct, valor_centavos:val,
        status: k === 3 || i.receb.pix_chave && i.id !== "inf-4" ? "pago" : "a_pagar", nf_arquivo: i.receb.pix_chave ? `demo/${i.id}/${ym}.pdf` : null, nf_numero: i.receb.tipo === "PJ" ? String(200 + pag.length) : null,
        nf_enviada_em: i.receb.pix_chave ? ym + "-28T10:00:00Z" : null, pago_em: k === 3 || i.receb.pix_chave && i.id !== "inf-4" ? ymDe(k - 1) + "-10" : null, obs:null, criado_em:agora, atualizado_em:agora}); }); });
    pag.forEach(g => { if(g.status === "a_pagar" && g.nf_arquivo) g.status = "nf_enviada"; });
    const prog = [{publisher_id:pid, nome:"Pelotão Portal Exemplo", aberto:true, cupom_sufixo:"10", desconto:"10%", comissao_pct:8,
      pagina:{titulo:"Entre para o Pelotão", cta:"Quero fazer parte", cor:"", banner:"", formTitulo:"Faça sua inscrição", beneficiosTitulo:"O que você ganha no Pelotão",
        beneficios:[{t:"Cupom com o seu nome", x:"Seus seguidores compram com 10% de desconto."},{t:"8% de comissão", x:"Sobre cada pedido pago com o seu cupom, todo mês."},{t:"Kit de boas-vindas", x:"Os produtos da temporada na sua casa."},{t:"Lançamentos antes", x:"Acesso antecipado às coleções."}],
        passos:[{t:"Inscreva-se", x:"Conte quem você é e qual é o seu @."},{t:"Aprovação em até 5 dias", x:"A equipe avalia o seu perfil e envia o seu cupom."},{t:"Divulgue e ganhe", x:"Publique com #pelotaoexemplo e acompanhe as suas vendas."}],
        faq:[{t:"Preciso ter quantos seguidores?", x:"Não existe mínimo. Avaliamos o conteúdo e a relação com a marca."},{t:"Quando recebo a comissão?", x:"Até o dia 10 de cada mês, por PIX."}]},
      texto:"Você treina, cria conteúdo e já usa os nossos produtos? Inscreva-se no Pelotão: cupom exclusivo para os seus seguidores, comissão sobre as vendas e acesso antecipado aos lançamentos.",
      regulamento:"1. Podem participar maiores de 18 anos com perfil profissional e público no Instagram.\n2. O cupom é pessoal e não pode ser divulgado em sites de cupons.\n3. A comissão é paga todo mês sobre os pedidos pagos com o seu cupom.\n4. A marca pode encerrar a participação a qualquer momento.", atualizado_em:agora}];
    const inscr = [["Paula Andrade","paula.andrade.demo","paula@exemplo.com.br","(21) 99812-4410","Rio de Janeiro","RJ","Corro maratonas e falo de treino e alimentação para 48 mil pessoas. Já uso os produtos há um ano.",1],
      ["Thiago Moura","thiago.moura.demo","thiago@exemplo.com.br","(31) 98701-2290","Belo Horizonte","MG","Personal trainer, posto treinos diários e gosto muito da marca.",2],
      ["Ana Beatriz Lopes","anabia.lopes.demo","anabia@exemplo.com.br",null,"Curitiba","PR",null,3],
      ["Marcos Ribeiro","marcos.ribeiro.demo","marcos@exemplo.com.br","(11) 97450-8811","São Paulo","SP","Ciclista e criador de conteúdo de esportes de resistência.",9]]
      .map(([nome, ig, email, tel, cid, uf, mot, d], k) => ({id:"ins-" + k, publisher_id:pid, nome, instagram:ig, email, telefone:tel, cidade:cid, uf, motivo:mot, aceite_em:diaMenos(d).toISOString(), status: k === 3 ? "recusada" : "nova", influenciador_id:null, criado_em:diaMenos(d).toISOString(), decidido_em:null}));
    return {inf, camp, posts, perfis, vendas, prog, inscr, pag};
  }
  const INFLU = new URLSearchParams(location.search).has("influ");
  if(INFLU && !PUB.modulos.includes("influenciadores")) PUB.modulos.push("influenciadores");
  const IN = INFLU ? gerarInflu() : {inf:[], camp:[], posts:[], perfis:[], vendas:[], prog:[], inscr:[], pag:[]};
  /* ---------- Report de campanhas: linhas diárias fictícias por item de linha ---------- */
  const REPORT = new URLSearchParams(location.search).has("report");
  if(REPORT && !PUB.modulos.includes("report")) PUB.modulos.push("report");
  function gerarReport(){
    const ontem = new Date(); ontem.setUTCHours(12,0,0,0); ontem.setUTCDate(ontem.getUTCDate() - 1);
    const isoD = d => d.toISOString().slice(0,10), mais = (s, n) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return isoD(d); };
    const U = isoD(ontem), ini = mais(U, -150);
    // [pedido_id, nome, anunciante_id, anunciante, início (dias antes de ontem), duração (dias, 0 = sem término), impressões/dia, ctr, itens]
    const P = [
      ["9101","NATAL_CONECTADO_LOJA_AURORA","501","Loja Aurora",20,31,130000,0.0011,["Home · Billboard 970x250","Matéria · Retângulo 300x250","Mobile · Sticky 320x50"]],
      ["9102","BLACK_FRIDAY_LOJA_AURORA","501","Loja Aurora",58,28,160000,0.0013,["Home · Billboard 970x250","Matéria · Retângulo 300x250"]],
      ["9103","VERAO_SEM_JUROS","502","Banco Horizonte",12,45,70000,0.0007,["Matéria · Topo 728x90","Mobile · Retângulo 300x250"]],
      ["9104","SEGURO_VIAGEM_FERIAS","502","Banco Horizonte",50,30,45000,0.0006,["Matéria · Topo 728x90"]],
      ["9105","CONTA_DIGITAL_SEMPRE_ON","502","Banco Horizonte",140,0,22000,0.0004,["ROS · Retângulo 300x250"]],
      ["9106","LANCAMENTO_SUV_TRILHA","503","Motors Brasil",16,31,60000,0.0016,["Home · Billboard 970x250","Galeria · Intersticial"]],
      ["9107","MATRICULAS_2027","504","Faculdade Nova Era",9,60,38000,0.0009,["Matéria · Meio 300x250","Mobile · Sticky 320x50"]],
      ["9108","CAFE_SERRANO_OUTUBRO","505","Café Serrano",85,31,30000,0.0021,["Matéria · Retângulo 300x250"]],
      ["9109","ASSINATURA_PORTAL_EXEMPLO","500","Portal Exemplo",140,0,90000,0.0005,["ROS · Autopromoção"]]
    ];
    const L = [];
    for(const [pid, nome, aid, an, antes, dur, base, ctr, itens] of P){
      const pi = mais(U, -antes), pf = dur ? mais(pi, dur - 1) : "9999-12-31";
      for(let d = pi < ini ? ini : pi; d <= U && d <= pf; d = mais(d, 1)){
        const ds = new Date(d + "T12:00:00Z").getUTCDay(), h = [...(pid + d)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);
        const tot = base * (ds === 0 || ds === 6 ? 0.55 : 1) * (0.85 + (h % 30) / 100);
        itens.forEach((it, k) => { const i = Math.round(tot * (k === 0 ? 0.5 : 0.5 / (itens.length - 1 || 1)) * (itens.length === 1 ? 2 : 1)), c = Math.round(i * ctr * (0.8 + ((h >> (k + 2)) % 40) / 100)), m = i, v = Math.round(i * (0.45 + ((h >> 3) % 30) / 100));
          L.push({dia:d, anunciante_id:aid, anunciante:an, pedido_id:pid, pedido:nome, item_id:pid + "-" + k, item:it, pedido_ini:pi, pedido_fim:pf, imps:i, cliques:c, visiveis:v, mensuraveis:m}); });
      }
    }
    return L;
  }
  const RP_CLIENTE = new URLSearchParams(location.search).get("report") === "cliente";   // ?report=cliente: vê como o anunciante Loja Aurora
  const RP = REPORT ? gerarReport().filter(l => !RP_CLIENTE || l.anunciante_id === "501") : [];
  const RP_CLI = [{email:"midia@lojaaurora.com.br", nome:"Mídia Loja Aurora", anunciantes:["501"], pedidos:[], ativo:true}, {email:"planejamento@agenciaponto.com.br", nome:"Agência Ponto", anunciantes:["502","503"], pedidos:[], ativo:true}, {email:"marketing@novaera.edu.br", nome:"", anunciantes:[], pedidos:["9107"], ativo:false}];
  function rpCampanhas(a){
    const g = new Map();
    for(const l of RP){ if(l.dia < a.p_ini || l.dia > a.p_fim) continue; const x = g.get(l.pedido_id) || {pedido_id:l.pedido_id, pedido:l.pedido, anunciante_id:l.anunciante_id, anunciante:l.anunciante, ini:l.pedido_ini, fim:l.pedido_fim, imps:0, cliques:0, visiveis:0, mensuraveis:0, dias:new Set(), ultimo:null, itens:new Set()};
      x.imps += l.imps; x.cliques += l.cliques; x.visiveis += l.visiveis; x.mensuraveis += l.mensuraveis; if(l.imps){ x.dias.add(l.dia); if(!x.ultimo || l.dia > x.ultimo) x.ultimo = l.dia; } x.itens.add(l.item_id); g.set(l.pedido_id, x); }
    const ug = p => RP.filter(l => l.pedido_id === p && l.imps).reduce((m, l) => l.dia > m ? l.dia : m, "");
    const camps = [...g.values()].filter(x => x.imps > 0).map(x => ({...x, dias:x.dias.size, itens:x.itens.size, ultimo_geral:ug(x.pedido_id)})).sort((a, b) => b.imps - a.imps);
    return {campanhas:camps, atualizado: RP.reduce((m, l) => l.dia > m ? l.dia : m, "") || null, primeiro: RP.reduce((m, l) => !m || l.dia < m ? l.dia : m, "") || null};
  }
  function rpCampanha(a){
    const ls = RP.filter(l => l.pedido_id === a.p_pedido && l.dia >= a.p_ini && l.dia <= a.p_fim), D = new Map(), I = new Map();
    for(const l of ls){ const d = D.get(l.dia) || [l.dia,0,0,0,0]; d[1]+=l.imps; d[2]+=l.cliques; d[3]+=l.visiveis; d[4]+=l.mensuraveis; D.set(l.dia, d);
      const it = I.get(l.item_id) || [l.item,0,0,0,0]; it[1]+=l.imps; it[2]+=l.cliques; it[3]+=l.visiveis; it[4]+=l.mensuraveis; I.set(l.item_id, it); }
    return {dias:[...D.values()].sort((x, y) => x[0] < y[0] ? -1 : 1), itens:[...I.values()].sort((x, y) => y[1] - x[1])};
  }
  function rpAnunciantes(){
    const an = new Map(), pd = new Map();
    for(const l of RP){ an.set(l.anunciante_id, l.anunciante); const p = pd.get(l.pedido_id) || {id:l.pedido_id, nome:l.pedido, anunciante_id:l.anunciante_id, ultimo:""}; if(l.dia > p.ultimo) p.ultimo = l.dia; pd.set(l.pedido_id, p); }
    return {anunciantes:[...an].map(([id, nome]) => ({id, nome})).sort((a, b) => a.nome.localeCompare(b.nome)), pedidos:[...pd.values()].sort((a, b) => a.ultimo < b.ultimo ? 1 : -1), clientes:RP_CLI};
  }

  const DB = {
    perfis:[{id:USER.id, email:USER.email, nome:"Visitante", empresa:"Portal Exemplo", admin:false, criado_em:agora}],
    publishers:[{id:"demo", dados:PUB}],
    acessos:[{user_id:USER.id, publisher_id:"demo", perfil: RP_CLIENTE ? "cliente" : "master", concedido_em:agora}],
    propostas:[], convites:[], integracoes:[], ux_planos:[], servicos:[], servicos_config:[], servicos_condominios:[],
    influ_influenciadores:IN.inf, influ_campanhas:IN.camp, influ_posts:IN.posts, influ_perfis:IN.perfis, influ_vendas:IN.vendas, influ_programa:IN.prog, influ_inscricoes:IN.inscr, influ_pagamentos:IN.pag,
    analise_bases:[{publisher_id:"demo", dados:gerarBI(), atualizado_em:agora}],
    social_bases:[{publisher_id:"demo", dados:gerarSocial(), atualizado_em:agora}]
  };
  const EQUIPE = {usuarios:[{id:USER.id, email:USER.email, nome:"Visitante", perfil:"master", desde:agora.slice(0,10)},{id:"d2", email:"ana.comercial@portalexemplo.com.br", nome:"Ana Souza", perfil:"comercial", desde:"2026-10-02"},{id:"d3", email:"bruno.bi@portalexemplo.com.br", nome:"Bruno Lima", perfil:"bi", desde:"2026-10-15"},{id:"d4", email:"carla.mkt@portalexemplo.com.br", nome:"Carla Dias", perfil:"marketing", desde:"2026-11-03"}], convites:[]};

  /* ---------- cliente em memória com a mesma interface usada pela aplicação ---------- */
  const ok = data => ({data, error:null});
  function consulta(tab){
    let filtros = [], ordem = null, op = "select", valor = null;
    const linhas = () => { let r = (DB[tab] || []).filter(x => filtros.every(([c,v]) => x[c] === v)); if(ordem) r = [...r].sort((a,b) => (a[ordem.c] < b[ordem.c] ? -1 : 1) * (ordem.asc ? 1 : -1)); return r; };
    const executar = () => {
      if(op === "update"){ linhas().forEach(x => Object.assign(x, valor)); return ok(null); }
      if(op === "delete"){ const alvo = new Set(linhas()); DB[tab] = (DB[tab]||[]).filter(x => !alvo.has(x)); return ok(null); }
      return ok(linhas());
    };
    const api = {
      select(){ return api; }, eq(c, v){ filtros.push([c, v]); return api; }, order(c, o){ ordem = {c, asc: !o || o.ascending !== false}; return api; },
      async maybeSingle(){ return ok(linhas()[0] || null); }, async single(){ if(op === "update") executar(); return ok(linhas()[0] || null); }, limit(){ return api; },
      update(v){ op = "update"; valor = v; return api; }, delete(){ op = "delete"; return api; },
      insert(o){ const lista = Array.isArray(o) ? o : [o]; for(const x of lista){ if(tab === "propostas" || tab === "servicos" || tab === "influ_influenciadores" || tab === "influ_campanhas" || tab === "servicos_condominios"){ x.id = x.id || "demo-" + Math.random().toString(36).slice(2); x.criado_em = x.criado_em || new Date().toISOString(); } (DB[tab] = DB[tab] || []).push(x); }
        const res = ok(lista), enc = {select(){ return enc; }, async single(){ return ok(lista[0]); }, then(a, b){ return Promise.resolve(res).then(a, b); }}; return enc; },
      async upsert(o){ const chave = {publishers:"id", acessos:"user_id", analise_bases:"publisher_id", social_bases:"publisher_id", integracoes:"publisher_id", convites:"email", perfis:"id", servicos_config:"publisher_id", influ_vendas:"pedido", influ_programa:"publisher_id"}[tab] || "id"; const lista = Array.isArray(o) ? o : [o]; for(const x of lista){ DB[tab] = (DB[tab]||[]).filter(r => r[chave] !== x[chave]); DB[tab].push(x); } return ok(lista); },
      then(res, rej){ return Promise.resolve(executar()).then(res, rej); }
    };
    return api;
  }
  let SHOP_DEMO = INFLU ? {shop:"portal-exemplo.myshopify.com", status:"conectada", tem_acesso:true, ultima_sync:new Date().toISOString(), pedidos_sync:312, erro:null} : null;
  const cliente = {
    auth:{
      async getSession(){ return ok({session:{user:USER}}); },
      onAuthStateChange(){ return {data:{subscription:{unsubscribe(){}}}}; },
      async signOut(){ location.href = "https://smartree.com.br/"; return ok(null); },
      async signInWithPassword(){ return ok({session:{user:USER}}); }, async signUp(){ return ok(null); },
      async updateUser(){ return ok(null); }, async resetPasswordForEmail(){ return ok(null); }
    },
    from: consulta,
    async rpc(nome, args){
      if(nome === "marca_publica") return ok({nome:PUB.nome, marca:PUB.marca, modulo:PUB.modulo, modulos:PUB.modulos});
      if(nome === "influ_shopify_status") return ok(SHOP_DEMO);
      if(nome === "influ_shopify_vincular"){ const loja = String(args && args.p_shop || "").toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, ""); SHOP_DEMO = {shop: /\.myshopify\.com$/.test(loja) ? loja : loja + ".myshopify.com", status:"pendente", tem_acesso:false}; return ok(SHOP_DEMO); }
      if(nome === "influ_shopify_desvincular"){ SHOP_DEMO = null; return ok({ok:true}); }
      if(nome === "report_campanhas") return ok(rpCampanhas(args || {}));
      if(nome === "report_campanha") return ok(rpCampanha(args || {}));
      if(nome === "report_anunciantes") return ok(rpAnunciantes());
      if(nome === "report_importar") return ok({ok:true, recebidos:(args && args.p_linhas || []).length, gravados:(args && args.p_linhas || []).length});
      if(nome === "report_cliente_salvar"){ const e = String(args.p_email || "").toLowerCase(); const c = RP_CLI.find(x => x.email === e); const v = {email:e, nome:args.p_nome || "", anunciantes:args.p_anunciantes || [], pedidos:args.p_pedidos || [], ativo: c ? c.ativo : false}; if(c) Object.assign(c, v); else RP_CLI.push(v); return ok({ok:true, jaTemConta:false}); }
      if(nome === "report_cliente_remover"){ const i = RP_CLI.findIndex(x => x.email === String(args.p_email).toLowerCase()); if(i >= 0) RP_CLI.splice(i, 1); return ok({ok:true}); }
      if(nome === "equipe_listar") return ok(EQUIPE);
      if(nome === "equipe_convidar"){ EQUIPE.convites.push({email:args && args.p_email, perfil:args && args.p_perfil, em:new Date().toISOString().slice(0,10)}); return ok({ok:true, jaTemConta:false}); }
      if(nome === "equipe_perfil"){ const u = EQUIPE.usuarios.find(x => x.id === (args && args.p_user)); if(u) u.perfil = args.p_perfil; return ok({ok:true}); }
      if(nome === "equipe_remover"){ EQUIPE.usuarios = EQUIPE.usuarios.filter(x => x.id !== (args && args.p_user)); return ok({ok:true}); }
      if(nome === "equipe_cancelar_convite"){ EQUIPE.convites = EQUIPE.convites.filter(x => x.email !== (args && args.p_email)); return ok({ok:true}); }
      return ok(null);
    },
    storage:{from(){ return {getPublicUrl(){ return {data:{publicUrl:""}}; }, async upload(){ return {data:null, error:{message:"Envio de arquivos desativado na demonstração."}}; }, async createSignedUrl(){ return {data:null, error:{message:"Na demonstração não há arquivos de nota."}}; }}; }}
  };
  window.supabase = {createClient(){ return cliente; }};

  /* ---------- faixa de demonstração ---------- */
  const faixa = () => {
    if(document.getElementById("demo-faixa")) return;
    const el = document.createElement("div");
    el.id = "demo-faixa";
    el.innerHTML = `<span><b>Demonstração</b> · O Portal Exemplo é um publisher fictício e todos os números são simulados. Nada do que você fizer aqui é gravado.</span><a href="https://smartree.com.br/#contato" target="_blank" rel="noopener">Quero conhecer a SmarTree</a>`;
    document.body.prepend(el);
  };
  if(document.body) faixa(); else document.addEventListener("DOMContentLoaded", faixa);
})();
