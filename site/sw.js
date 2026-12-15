// Service Worker HMNO v5 — Plataforma Completa HMNO PRD
const CACHE = "hmno-v5";
const ARQUIVOS = [
  "./",
  "index.html",
  "app.html",
  "painel.html",
  "admin.html",
  "tv.html",
  "medico.html",
  "assets/styles.css",
  "assets/config.js",
  "assets/agendamento.js",
  "assets/icon.svg",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "manifest.webmanifest"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  // Não intercepta chamadas de API, SSE ou chamadas para domínios externos
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.includes("/api/")) {
    return;
  }
  // Estratégia Network First com fallback para cache
  e.respondWith(
    fetch(e.request)
      .then(r => {
        const copia = r.clone();
        caches.open(CACHE).then(c => c.put(e.request, copia));
        return r;
      })
      .catch(() => caches.match(e.request))
  );
});
