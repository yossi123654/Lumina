// Lets Lumina open without the internet. Files in /assets/ carry their version in
// their name, so a kept copy is always right; the rest is asked for first.
const STORE = "lumina-1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const asset = url.pathname.startsWith("/assets/");
  const ask = async () => {
    const answer = await fetch(e.request);
    if (!answer.ok) return answer;
    // Some servers send the page in place of a file they no longer have. Kept, it would stay wrong.
    if (asset && answer.headers.get("content-type")?.startsWith("text/html")) return new Response("", { status: 404 });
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
  const kept = (more) => caches.match(e.request, { ignoreVary: true, ...more });
  // The page is the same whatever settings its address carries, as in /?light=low.
  const alike = () => (e.request.mode === "navigate" ? kept({ ignoreSearch: true }) : undefined);
  e.respondWith(
    asset
      ? kept().then((k) => k ?? ask())
      : ask().catch(async () => (await kept()) ?? (await alike()) ?? Response.error()),
  );
});
