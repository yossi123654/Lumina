// Lets Lumina open without the internet. Files in /assets/ carry their version in
// their name, so a kept copy is always right; the rest is asked for first.
const STORE = "lumina-1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const ask = async () => {
    const answer = await fetch(e.request);
    if (answer.ok) {
      const store = await caches.open(STORE);
      await store.put(e.request, answer.clone());
    }
    return answer;
  };
  const kept = () => caches.match(e.request, { ignoreVary: true });
  e.respondWith(
    url.pathname.startsWith("/assets/")
      ? kept().then((k) => k ?? ask())
      : ask().catch(async () => (await kept()) ?? Response.error()),
  );
});
