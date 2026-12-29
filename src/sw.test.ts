import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { runInNewContext } from "node:vm";

const HOME = "https://lumina.test";
const code = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");

/** What the server has now. Nothing at all: there is no internet. */
let server: Map<string, [text: string, type: string]> | undefined;
let kept: Map<string, Response>;
let asked: string[];
let ask: (path: string, mode?: string) => Promise<Response>;

/** Runs the real file with just enough of a browser around it. */
beforeEach(() => {
  server = new Map();
  kept = new Map();
  asked = [];
  const bare = (url: string) => url.split("?")[0];
  const hear = new Map<string, (e: object) => void>();
  const caches = {
    open: async () => ({ put: async (r: { url: string }, answer: Response) => void kept.set(r.url, answer) }),
    async match(r: { url: string }, { ignoreSearch = false } = {}) {
      const url = [...kept.keys()].find((k) => (ignoreSearch ? bare(k) === bare(r.url) : k === r.url));
      return url && kept.get(url)!.clone();
    },
  };
  const fetch = async ({ url }: { url: string }) => {
    asked.push(url);
    if (!server) throw new TypeError("no internet");
    const [text, type] = server.get(url.slice(HOME.length)) ?? ["", ""];
    return new Response(text, { status: type ? 200 : 404, headers: { "content-type": type } });
  };
  const self = { addEventListener: (type: string, f: (e: object) => void) => hear.set(type, f) };
  runInNewContext(code, { self, caches, fetch, location: new URL(HOME), Headers, Response, URL, console });
  ask = async (path, mode = "no-cors") => {
    const work: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    hear.get("fetch")!({
      request: { url: HOME + path, method: "GET", mode },
      waitUntil: (p: Promise<unknown>) => work.push(p),
      respondWith: (p: Promise<Response>) => (answer = p),
    });
    const got = await answer!;
    await Promise.all(work);
    return got;
  };
});

test("a file with its version in its name is asked for once", async () => {
  server!.set("/assets/a-1.js", ["one", "text/javascript"]);
  for (let i = 0; i < 2; i++) assert.equal(await (await ask("/assets/a-1.js")).text(), "one");
  assert.equal(asked.length, 1);
});

test("the page is the newest there is, and the kept one without internet", async () => {
  server!.set("/", ["old", "text/html"]);
  await ask("/", "navigate");
  server!.set("/", ["new", "text/html"]);
  assert.equal(await (await ask("/", "navigate")).text(), "new");
  server = undefined;
  assert.equal(await (await ask("/", "navigate")).text(), "new");
});

test("without internet the page opens with any setting, its own copy first", async () => {
  server!.set("/", ["plain", "text/html"]);
  server!.set("/?light=low", ["low", "text/html"]);
  await ask("/", "navigate");
  await ask("/?light=low", "navigate");
  server = undefined;
  assert.equal(await (await ask("/?light=low", "navigate")).text(), "low");
  assert.equal(await (await ask("/?light=high", "navigate")).text(), "plain");
  assert.equal((await ask("/icon.png?1")).type, "error");
});

test("a page that comes in place of a missing file is refused, and not kept", async () => {
  server!.set("/assets/gone-1.js", ["<!doctype html>", "text/html; charset=utf-8"]);
  assert.equal((await ask("/assets/gone-1.js")).status, 404);
  assert.equal(kept.size, 0);
  server!.set("/assets/gone-1.js", ["back", "text/javascript"]);
  assert.equal(await (await ask("/assets/gone-1.js")).text(), "back");
});
