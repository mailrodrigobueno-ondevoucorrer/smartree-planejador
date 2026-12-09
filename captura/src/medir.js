/* Roda DENTRO da página capturada (page.evaluate). Mede onde ficam menu, títulos, textos, imagens,
   formulários, rodapé e anúncios que já existem, e calcula os pontos de inserção (entre parágrafos da
   coluna principal, topo e antes do rodapé) e as laterais livres. Tudo em pixels da página, a partir do topo.
   Precisa ser autocontida: não pode usar nada de fora desta função. */
export function medir(opts) {
  const maxH = opts.maxH || 6000;
  const W = document.documentElement.clientWidth;
  const H = Math.min(maxH, Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0));
  const AD = 'ins.adsbygoogle,[id^="div-gpt-ad"],[id^="gpt-ad"],[data-google-query-id],iframe[id^="google_ads_iframe"],iframe[src*="googlesyndication"],iframe[src*="doubleclick"],[id^="taboola"],.trc_related_container,[id^="outbrain"],.OUTBRAIN';
  const caixa = el => {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity === 0) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return null;
    const x = Math.max(0, Math.round(r.left + scrollX)), y = Math.round(r.top + scrollY);
    const w = Math.round(Math.min(r.width, W - x)), h = Math.round(r.height);
    if (y >= H || y + h <= 0 || w < 8) return null;
    return { x, y: Math.max(0, y), w, h: Math.min(h, H - Math.max(0, y)) };
  };
  const els = [], ads = [...document.querySelectorAll(AD)].filter(a => !a.parentElement || !a.parentElement.closest(AD));
  const dentroDe = (el, sel) => !!el.parentElement && !!el.parentElement.closest(sel);
  const add = (k, el, b) => { if (b && els.length < 3000) els.push({ k, x: b.x, y: b.y, w: b.w, h: b.h }); };

  // anúncios que já existem
  ads.forEach(a => add("anuncio", a, caixa(a)));
  // rodapé e menu (caixas inteiras)
  const footers = [...document.querySelectorAll('footer, [role="contentinfo"]')].filter(f => !dentroDe(f, 'footer, [role="contentinfo"]'));
  const rod = footers.map(caixa).filter(Boolean).filter(b => b.y > H * 0.4).sort((a, b) => a.y - b.y)[0] || null;
  if (rod) els.push({ k: "rodape", ...rod });
  const topo = [...document.querySelectorAll('header, nav, [role="navigation"], [role="banner"]')]
    .filter(n => !dentroDe(n, 'footer, [role="contentinfo"]') && !dentroDe(n, AD))
    .map(n => [n, caixa(n)]).filter(([, b]) => b && b.y < 400 && b.h < 400);
  topo.forEach(([n, b]) => add("menu", n, b));
  const menuFim = topo.reduce((m, [, b]) => Math.max(m, b.y + b.h), 0);
  // demais blocos de conteúdo
  const GRUPOS = [["titulo", "h1,h2,h3"], ["texto", "p,li,blockquote,h4,h5,h6,dd,dt,figcaption,td,th,pre"], ["imagem", "img,picture,video,canvas,iframe,svg"], ["formulario", "form,input,select,textarea,button"]];
  const fora = 'footer, [role="contentinfo"], ' + AD;
  for (const [k, sel] of GRUPOS) {
    document.querySelectorAll(sel).forEach(el => {
      if (dentroDe(el, fora) || el.matches(AD)) return;
      if (k === "texto" && !el.textContent.trim()) return;
      if (k === "texto" && el.tagName === "LI" && el.querySelector("p,li")) return;
      if (k === "imagem" && el.tagName === "svg" && el.closest("button,a")) return;
      const b = caixa(el); if (!b) return;
      if (k === "imagem" && (b.w < 40 || b.h < 30)) return;
      if (b.y + b.h <= menuFim && b.y < 400) return;   // já coberto pelo menu
      add(k, el, b);
    });
  }

  // limites do conteúdo (para topo, rodapé e laterais livres)
  const corpo = els.filter(e => ["titulo", "texto", "imagem"].includes(e.k) && e.w < W * 0.98);
  const pct = (arr, p) => { if (!arr.length) return null; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))]; };
  let esq = pct(corpo.map(e => e.x), 0.03) ?? 0, dir = pct(corpo.map(e => e.x + e.w), 0.97) ?? W;
  if (dir - esq < 200) { esq = 0; dir = W; }
  const rodTopo = rod ? rod.y : H;

  // coluna principal: o grupo de parágrafos com mais itens (mesma esquerda e largura)
  const ps = [...document.querySelectorAll("p")].filter(p => !dentroDe(p, fora) && p.textContent.trim().length >= 60).map(caixa).filter(b => b && b.w >= 200 && b.y > menuFim);
  const grupos = {};
  ps.forEach(b => { const key = Math.round(b.x / 12) + "|" + Math.round(b.w / 12); (grupos[key] = grupos[key] || []).push(b); });
  const col = Object.values(grupos).sort((a, b) => b.length - a.length)[0] || [];
  col.sort((a, b) => a.y - b.y);
  const zonas = [];
  const livreNaLinha = (y, x, w) => !els.some(e => e.k !== "rodape" && e.y < y && e.y + e.h > y && e.x < x + w && e.x + e.w > x);
  const ini = Math.max(0, menuFim) + 4;
  if (menuFim > 0 && livreNaLinha(ini, esq, dir - esq)) zonas.push({ id: "topo", nome: "Topo da página", grupo: "topo", i: 0, y: ini, x: esq, w: Math.round(dir - esq) });
  let n = 0;
  for (let j = 0; j < col.length - 1 && zonas.length < 40; j++) {
    const a = col[j], b = col[j + 1], gap = b.y - (a.y + a.h);
    if (gap < 0) continue;
    const y = Math.round(a.y + a.h + Math.min(gap / 2, 12));
    if (!livreNaLinha(y, a.x, a.w)) continue;
    n++; zonas.push({ id: "p" + n, nome: `Entre parágrafos ${j + 1} e ${j + 2}`, grupo: "art", i: n, y, x: a.x, w: a.w });
  }
  if (col.length) { const u = col[col.length - 1], y = u.y + u.h + 6; if (y < rodTopo - 20 && livreNaLinha(y, u.x, u.w)) zonas.push({ id: "fim", nome: "Fim da matéria", grupo: "art", i: n + 2, y, x: u.x, w: u.w }); }
  if (rod && rod.y < H) zonas.push({ id: "rod", nome: "Antes do rodapé", grupo: "rod", i: 0, y: Math.max(0, rod.y - 2), x: esq, w: Math.round(dir - esq) });
  zonas.sort((a, b) => a.y - b.y);

  // laterais livres (fora da área de conteúdo, entre o menu e o rodapé)
  const livres = [], yIni = menuFim + 8, yFim = Math.min(rodTopo, H) - 8;
  if (yFim - yIni > 300) {
    if (esq >= 130) livres.push({ nome: "Lateral esquerda", x: 0, y: yIni, w: Math.round(esq - 10), h: yFim - yIni });
    if (W - dir >= 130) livres.push({ nome: "Lateral direita", x: Math.round(dir + 10), y: yIni, w: Math.round(W - dir - 10), h: yFim - yIni });
  }
  return { w: W, h: H, titulo: (document.title || "").slice(0, 200), els, zonas, livres, menuFim, coluna: col.length ? { x: col[0].x, w: col[0].w } : null };
}

/* Antes da foto: rola a página para carregar imagens preguiçosas e tira de cena barras fixas
   (aviso de cookies, pop-ups, barras grudadas no rodapé). Cabeçalhos fixos no topo viram estáticos. */
export async function preparar(opts) {
  const maxH = opts.maxH || 6000, pausa = ms => new Promise(r => setTimeout(r, ms));
  for (let y = 0; y < Math.min(document.documentElement.scrollHeight, maxH); y += Math.round(innerHeight * 0.9)) { scrollTo(0, y); await pausa(120); }
  scrollTo(0, 0); await pausa(250);
  document.querySelectorAll("body *").forEach(el => {
    const cs = getComputedStyle(el);
    if (cs.position === "sticky") { el.style.setProperty("position", "static", "important"); return; }
    if (cs.position !== "fixed") return;
    const r = el.getBoundingClientRect();
    if (r.top < 160 && r.height < 220 && r.width > innerWidth * 0.6) { el.style.setProperty("position", "absolute", "important"); el.style.setProperty("top", (r.top + scrollY) + "px", "important"); }
    else el.style.setProperty("display", "none", "important");
  });
  document.querySelectorAll("img[loading=lazy]").forEach(i => { i.loading = "eager"; });
  await pausa(300);
}
