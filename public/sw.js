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
    if (!answer.ok) return answer;
    // Read whole first: a file of many megabytes that is kept while it still arrives can get stuck.
    const body = await answer.arrayBuffer();
    const headers = new Headers(answer.headers);
    headers.delete("content-encoding");
    headers.delete("content-length");
    const copy = () => new Response(body, { status: answer.status, headers });
    const keep = async () => (await caches.open(STORE)).put(e.request, copy());
    // The page does not wait for that. If it fails, as on a full disk, the file can still be used.
    e.waitUntil(keep().catch((why) => console.warn("Not kept for offline use:", e.request.url, why)));
    return copy();
  };
  const kept = () => caches.match(e.request, { ignoreVary: true });
  e.respondWith(
    url.pathname.startsWith("/assets/")
      ? kept().then((k) => k ?? ask())
      : ask().catch(async () => (await kept()) ?? Response.error()),
  );
});
