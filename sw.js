/* SmarTree · service worker mínimo para o app instalado (PWA) das Ordens e orçamentos.
   Não guarda nada em cache: o sistema sempre carrega a versão mais nova da internet.
   Sem conexão, mostra um aviso em vez da tela de erro do navegador. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  if(e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sem conexão</title>' +
    '<body style="margin:0;font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;background:#fff;color:#13233F;text-align:center;padding:24px">' +
    '<div><h1 style="font-size:20px;margin:0 0 8px">Sem conexão com a internet</h1><p style="margin:0 0 20px;color:#5C677D">Confira o Wi-Fi ou os dados móveis do tablet e tente de novo.</p>' +
    '<button onclick="location.reload()" style="font:600 16px system-ui;padding:12px 20px;border-radius:8px;border:0;background:#1F5FBF;color:#fff">Tentar de novo</button></div>',
    {headers: {"Content-Type": "text/html; charset=utf-8"}})));
});
