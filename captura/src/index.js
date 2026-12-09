/* SmarTree · captura de páginas para o módulo UX
   Recebe uma URL, abre a página num navegador na nuvem (Cloudflare Browser Rendering) no tamanho de
   computador e de celular, tira a foto e mede onde fica cada bloco de conteúdo.
   Só atende usuários logados na plataforma (token do Supabase) e só os endereços da SmarTree. */
import puppeteer from "@cloudflare/puppeteer";
import { medir, preparar } from "./medir.js";

const ORIGENS = /^https:\/\/([a-z0-9-]+\.)*smartree\.com\.br$/i;
const DISP = {
  desk: { viewport: { width: 1360, height: 900, deviceScaleFactor: 1 }, maxH: 5000, ua: null },
  cel: { viewport: { width: 375, height: 812, deviceScaleFactor: 1, isMobile: true, hasTouch: true }, maxH: 6000,
         ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1" }
};

const cors = origem => ({
  "Access-Control-Allow-Origin": ORIGENS.test(origem || "") ? origem : "https://app.smartree.com.br",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin"
});
const json = (obj, status, origem) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8", ...cors(origem) } });

function urlValida(txt) {
  let u; try { u = new URL(/^https?:\/\//i.test(txt) ? txt : "https://" + txt); } catch (e) { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const h = u.hostname.toLowerCase();
  if (h === "localhost" || !h.includes(".") || /^(\d+\.){3}\d+$/.test(h) || h.endsWith(".local") || h.endsWith(".internal")) return null;
  return u.toString();
}

async function usuario(env, token) {
  if (!token) return null;
  const r = await fetch(env.SB_URL + "/auth/v1/user", { headers: { apikey: env.SB_KEY, Authorization: "Bearer " + token } });
  if (!r.ok) return null;
  const u = await r.json();
  return u && u.id ? u : null;
}

async function capturar(browser, url, d) {
  const cfg = DISP[d], page = await browser.newPage();
  try {
    if (cfg.ua) await page.setUserAgent(cfg.ua);
    await page.setViewport(cfg.viewport);
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 });
    await new Promise(r => setTimeout(r, 1800));
    await page.evaluate(preparar, { maxH: cfg.maxH });
    const m = await page.evaluate(medir, { maxH: cfg.maxH });
    const foto = await page.screenshot({ type: "jpeg", quality: 50, encoding: "base64", clip: { x: 0, y: 0, width: m.w, height: m.h }, captureBeyondViewport: true });
    return { ...m, foto: "data:image/jpeg;base64," + foto, url: page.url(), em: new Date().toISOString() };
  } finally { await page.close().catch(() => {}); }
}

export default {
  async fetch(req, env) {
    const origem = req.headers.get("Origin");
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origem) });
    if (req.method !== "POST") return json({ ok: true, servico: "SmarTree · captura de páginas" }, 200, origem);
    if (origem && !ORIGENS.test(origem)) return json({ erro: "origem" }, 403, origem);
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!(await usuario(env, token))) return json({ erro: "login", msg: "Entre na plataforma para analisar páginas." }, 401, origem);
    let corpo; try { corpo = await req.json(); } catch (e) { return json({ erro: "pedido" }, 400, origem); }
    const url = urlValida(String(corpo.url || ""));
    if (!url) return json({ erro: "url", msg: "Endereço inválido." }, 400, origem);
    const quais = corpo.disp === "desk" || corpo.disp === "cel" ? [corpo.disp] : ["desk", "cel"];
    let browser;
    try {
      browser = await puppeteer.launch(env.BROWSER);
      const saida = {};
      for (const d of quais) saida[d] = await capturar(browser, url, d);
      return json({ ok: true, url, ...saida }, 200, origem);
    } catch (e) {
      const msg = String(e && e.message || e);
      if (/429|rate limit|limit/i.test(msg)) return json({ erro: "limite", msg: "O limite diário de análises gratuitas foi atingido. Tente de novo amanhã." }, 429, origem);
      if (/timeout|net::|ERR_/i.test(msg)) return json({ erro: "abrir", msg: "Não foi possível abrir essa página: ela demorou demais ou recusou o acesso." }, 502, origem);
      return json({ erro: "falha", msg: "Não foi possível analisar a página agora." }, 500, origem);
    } finally { if (browser) await browser.close().catch(() => {}); }
  }
};
