/* LOFROST service worker: phone notifications, and rider/collector screens that open without signal. */
const STATIC_CACHE = "lofrost-static-v2";
const PAGES_CACHE = "lofrost-pages-v1";
const KEEP = [STATIC_CACHE, PAGES_CACHE];

// Pages kept on the phone for working offline (rider / collector screens only).
const OFFLINE_SECTION = "/staff";

const OFFLINE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>No signal · LOFROST</title>
<style>body{font-family:system-ui,sans-serif;margin:0;padding:24px;color:#0f172a;background:#f8fafc}
h1{font-size:22px}p{font-size:17px;line-height:1.5}a{display:inline-block;margin-top:12px;padding:14px 20px;
border-radius:12px;background:#1a4d8f;color:#fff;text-decoration:none;font-weight:600;font-size:17px}</style></head>
<body><h1>No signal</h1><p>This page is not saved on this phone. Open it again when you have signal.</p>
<a href="/staff">Go to my list</a></body></html>`;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("lofrost-") && !KEEP.includes(name)) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

function isOfflinePage(url) {
  return url.pathname === OFFLINE_SECTION || url.pathname.startsWith(OFFLINE_SECTION + "/");
}

/** Saved pages are keyed by path only (so /staff/deliveries/x?done=1 replaces /staff/deliveries/x). */
function pageKey(url) {
  return new URL(url.pathname, url.origin).href;
}

function offlineResponse() {
  return new Response(OFFLINE_HTML, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

/** A real page for this person (not a redirect to /login, not an error). */
function isGoodPage(response) {
  return response.ok && !response.redirected && (response.headers.get("content-type") || "").includes("text/html");
}

async function cacheStaticFrom(html) {
  const cache = await caches.open(STATIC_CACHE);
  const urls = new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) || []);
  await Promise.all(
    [...urls].map(async (u) => {
      if (await cache.match(u)) return;
      try {
        const res = await fetch(u);
        if (res.ok) await cache.put(u, res);
      } catch {
        /* try again next time */
      }
    }),
  );
}

async function savePage(url, response) {
  const html = await response.clone().text();
  const cache = await caches.open(PAGES_CACHE);
  await cache.put(pageKey(url), response);
  await cacheStaticFrom(html);
}

async function navigate(event, url) {
  if (url.pathname === "/login") {
    // Logged out (or session ended): forget saved pages, they hold store details.
    event.waitUntil(caches.delete(PAGES_CACHE));
    try {
      return await fetch(event.request);
    } catch {
      return offlineResponse();
    }
  }
  if (!isOfflinePage(url)) {
    try {
      return await fetch(event.request);
    } catch {
      return offlineResponse();
    }
  }
  try {
    const response = await fetch(event.request);
    if (isGoodPage(response)) event.waitUntil(savePage(url, response.clone()));
    return response;
  } catch {
    const saved = await caches.match(pageKey(url), { cacheName: PAGES_CACHE });
    return saved || offlineResponse();
  }
}

async function staticAsset(request) {
  const cache = await caches.open(STATIC_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(navigate(event, url));
    return;
  }
  // Build files never change (their names change instead): keep them.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/brand/")) {
    event.respondWith(staticAsset(request));
  }
  // Everything else (data, server actions, photos) always goes to the network.
});

// The rider/collector list asks to save the pages they may need without signal.
self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type !== "cache-pages" || !Array.isArray(data.urls)) return;
  event.waitUntil(
    Promise.all(
      data.urls.slice(0, 60).map(async (raw) => {
        const url = new URL(raw, self.location.origin);
        if (url.origin !== self.location.origin || !isOfflinePage(url)) return;
        try {
          const response = await fetch(url.href, { credentials: "same-origin", headers: { Accept: "text/html" } });
          if (isGoodPage(response)) await savePage(url, response);
        } catch {
          /* offline: keep what we have */
        }
      }),
    ),
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "LOFROST", {
      body: data.body || "",
      tag: data.tag,
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          await client.focus();
          if ("navigate" in client) await client.navigate(target.href).catch(() => undefined);
          return;
        }
      }
      await self.clients.openWindow(target.href);
    })(),
  );
});
