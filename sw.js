// tools/build.mjs 가 sw.js 로 만든다. sw.js 를 직접 고치지 않는다.
const CACHE = 'dalbit-matgo-dbe9dfbd06';
const FILES = [
  "./",
  "./index.html",
  "./style.css",
  "./manifest.webmanifest",
  "./CREDITS.md",
  "./src/ai.js",
  "./src/cards.js",
  "./src/engine.js",
  "./src/rules.js",
  "./src/scoring.js",
  "./src/ui/anim.js",
  "./src/ui/app.js",
  "./src/ui/art.js",
  "./src/ui/pwa.js",
  "./src/ui/sound.js",
  "./src/ui/store.js",
  "./src/ui/view.js",
  "./assets/hwatu/1-gwang.svg",
  "./assets/hwatu/1-pi-1.svg",
  "./assets/hwatu/1-pi-2.svg",
  "./assets/hwatu/1-tti.svg",
  "./assets/hwatu/10-pi-1.svg",
  "./assets/hwatu/10-pi-2.svg",
  "./assets/hwatu/10-tti.svg",
  "./assets/hwatu/10-yeol.svg",
  "./assets/hwatu/11-gwang.svg",
  "./assets/hwatu/11-pi-1.svg",
  "./assets/hwatu/11-pi-2.svg",
  "./assets/hwatu/11-ssangpi.svg",
  "./assets/hwatu/12-gwang.svg",
  "./assets/hwatu/12-ssangpi.svg",
  "./assets/hwatu/12-tti.svg",
  "./assets/hwatu/12-yeol.svg",
  "./assets/hwatu/2-pi-1.svg",
  "./assets/hwatu/2-pi-2.svg",
  "./assets/hwatu/2-tti.svg",
  "./assets/hwatu/2-yeol.svg",
  "./assets/hwatu/3-gwang.svg",
  "./assets/hwatu/3-pi-1.svg",
  "./assets/hwatu/3-pi-2.svg",
  "./assets/hwatu/3-tti.svg",
  "./assets/hwatu/4-pi-1.svg",
  "./assets/hwatu/4-pi-2.svg",
  "./assets/hwatu/4-tti.svg",
  "./assets/hwatu/4-yeol.svg",
  "./assets/hwatu/5-pi-1.svg",
  "./assets/hwatu/5-pi-2.svg",
  "./assets/hwatu/5-tti.svg",
  "./assets/hwatu/5-yeol.svg",
  "./assets/hwatu/6-pi-1.svg",
  "./assets/hwatu/6-pi-2.svg",
  "./assets/hwatu/6-tti.svg",
  "./assets/hwatu/6-yeol.svg",
  "./assets/hwatu/7-pi-1.svg",
  "./assets/hwatu/7-pi-2.svg",
  "./assets/hwatu/7-tti.svg",
  "./assets/hwatu/7-yeol.svg",
  "./assets/hwatu/8-gwang.svg",
  "./assets/hwatu/8-pi-1.svg",
  "./assets/hwatu/8-pi-2.svg",
  "./assets/hwatu/8-yeol.svg",
  "./assets/hwatu/9-pi-1.svg",
  "./assets/hwatu/9-pi-2.svg",
  "./assets/hwatu/9-tti.svg",
  "./assets/hwatu/9-yeol.svg",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith('dalbit-matgo-') && k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

// 연결되면 새 파일을 받고, 끊겨 있으면 저장해 둔 파일을 쓴다.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) return response;
        throw new Error(`HTTP ${response.status}`);
      })
      .catch(async () => (await caches.match(request, { ignoreSearch: true })) ?? Response.error()),
  );
});
