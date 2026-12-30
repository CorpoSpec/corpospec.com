import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const origin = "https://corpospec.com";
const path = "/_astro/inter.1234abcd.woff2";
const url = origin + path;
const request = { url, destination: "font", method: "GET", headers: new Headers() };
const font = () => new Response("font", { headers: { "content-type": "font/woff2" } });

function worker(fetch, available = true) {
  const entries = new Map();
  const handlers = {};
  const cache = {
    match: async key => entries.get(key.url ?? key),
    put: async (key, response) => entries.set(key, response),
    keys: async () => Array.from(entries.keys(), url => ({ url })),
    delete: async key => entries.delete(key.url),
  };
  runInNewContext(readFileSync(new URL("./font-cache.js", import.meta.url), "utf8"), {
    URL, fetch, fontPaths: [path],
    caches: { async open() { if (!available) throw Error("Storage denied"); return cache; } },
    self: { location: { origin }, addEventListener(name, fn) { handlers[name] = fn; } },
  });
  async function dispatch(name, request) {
    const pending = [];
    const responses = [];
    handlers[name]({ request, waitUntil(p) { pending.push(p); }, respondWith(p) { responses.push(p); } });
    const [result] = await Promise.all(responses);
    await Promise.all(pending);
    return result;
  }
  return { entries, dispatch };
}

test("installation reuses HTTP cache and activation drops retired fonts", async () => {
  const calls = [];
  const { dispatch, entries } = worker(async (target, options) => {
    calls.push([target, options?.mode, options?.cache]);
    return font();
  });
  entries.set(origin + "/_astro/old.woff2", font());
  await dispatch("install");
  await dispatch("activate");
  assert.deepEqual([...entries.keys()], [url]);
  assert.equal(await dispatch("fetch", request), entries.get(url));
  assert.deepEqual(calls, [[url, "same-origin", "only-if-cached"]]);
});

test("only exact font subrequests qualify", async () => {
  const { dispatch } = worker(async () => { throw Error("unexpected fetch"); });
  for (const change of [{ url: origin + "/agents.json" }, { url: "https://example.org" + path },
    { url: url + "?v=1" }, { method: "POST" }, { destination: "document" },
    { cache: "reload" }, { cache: "no-store" }, { cache: "no-cache" },
    { headers: new Headers({ range: "bytes=0-9" }) }]) {
    assert.equal(await dispatch("fetch", { ...request, ...change }), undefined);
  }
});

test("cache misses refill from valid responses and storage failures do not block fonts", async () => {
  for (const response of [new Response("missing", { status: 404 }), new Response("wrong type"),
    { redirected: true, status: 200, clone() { return this; } }, font()]) {
    const { dispatch, entries } = worker(async () => response);
    assert.equal(await dispatch("fetch", request), response);
    assert.equal(entries.has(url), response.headers?.get("content-type") === "font/woff2");
  }
  const denied = worker(font, false);
  await denied.dispatch("install");
  await denied.dispatch("activate");
  assert.equal(await (await denied.dispatch("fetch", request)).text(), "font");
});
