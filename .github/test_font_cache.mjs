// Use a disposable Chrome profile. Lighthouse launches its own fresh browser
// for every subsequent audit, without inheriting these fonts or the worker.
import assert from "node:assert/strict";
import { launch } from "chrome-launcher";
import { connect } from "puppeteer-core";

const origin = process.argv[2];
const chrome = await launch({ chromeFlags: ["--headless=new", "--disable-dev-shm-usage"] });
try {
  const browser = await connect({ browserURL: `http://127.0.0.1:${chrome.port}` });
  const page = await browser.newPage();
  const client = await page.createCDPSession();
  const responses = [];
  page.on("response", response => responses.push(response));

  async function visit(path) {
    responses.length = 0;
    const response = await page.goto(origin + path);
    assert.equal(response.status(), 200);
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter(font => font.status === "loaded").map(font => font.family);
    });
    assert.deepEqual(loaded.sort(), ["Inter Variable", "JetBrains Mono Variable"]);
    const fonts = responses.filter(r => r.request().resourceType() === "font");
    assert.equal(fonts.length, 2, `Expected both Latin fonts on ${path}`);
    return fonts;
  }

  const cold = await visit("/");
  assert(cold.every(r => !r.fromServiceWorker() && r.status() === 200));
  await page.evaluate(() => Promise.race([
    navigator.serviceWorker.ready.then(() => true),
    new Promise((_, reject) => setTimeout(() => reject(Error("Font worker did not activate")), 15000)),
  ]));
  const stored = await page.evaluate(async () => {
    const cache = await caches.open("corpospec-fonts");
    return (await cache.keys()).map(request => request.url);
  });
  assert.deepEqual(stored.sort(), cold.map(r => r.url()).sort());

  // Keep Cache Storage, but remove the ordinary HTTP cache.
  await client.send("Network.clearBrowserCache");
  const warm = await visit("/agents/");
  assert(warm.every(r => r.fromServiceWorker() && r.status() === 200));
  assert.deepEqual(warm.map(r => r.url()).sort(), stored);
  const sizes = await page.evaluate(urls => urls.map(url => {
    const entry = performance.getEntriesByName(url, "resource")[0];
    return [entry.transferSize, entry.encodedBodySize];
  }), stored);
  assert(sizes.every(([transfer, bytes]) => transfer === 0 && bytes > 0),
    `Expected both fonts to load from storage, got ${JSON.stringify(sizes)}`);
  assert(await page.evaluate(async () => (await fetch("/agents.json")).ok));
  assert(responses.filter(r => r.fromServiceWorker()).every(r => stored.includes(r.url())));
  console.log("Both fonts reused with zero transfer. Documents and agent data bypassed the worker.");
  await browser.disconnect();
} finally {
  await chrome.kill();
}
