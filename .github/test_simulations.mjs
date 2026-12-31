// Exercise the built site so a broken control cannot pass the arithmetic tests.
import assert from "node:assert/strict";
import { launch } from "chrome-launcher";
import { connect } from "puppeteer-core";

const base = process.argv[2] + "/simulations/";
const chrome = await launch({ chromeFlags: ["--headless=new", "--disable-dev-shm-usage"] });
try {
  const browser = await connect({ browserURL: `http://127.0.0.1:${chrome.port}` });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  const text = selector => page.$eval(selector, el => el.innerText);
  const fits = async () => assert(await page.evaluate(() =>
    document.documentElement.scrollWidth <= innerWidth), "Horizontal overflow on " + page.url());

  await page.setViewport({ width: 360, height: 800 });
  await page.goto(base);
  assert.equal(await text("#end-cash"), "$1,340,000");
  await page.click('input[name="months"][value="3"]');
  assert.equal(await text("#end-cash"), "$4,985,000");
  await page.focus("#spend");
  await page.keyboard.press("End");
  assert.equal(await text("#end-cash"), "$4,685,000");
  assert.match(await text("#command"), /--extra-burn 150000[\s\S]*--horizon 3/);
  await page.focus("#inspect");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await text("#point-month"), "May 2026");
  assert.equal(await text("#point-cash"), "$5,190,000");
  await fits();

  // The same assumptions survive a round trip, reload and Back without extra history entries.
  const follow = selector => Promise.all([page.waitForNavigation(), page.click(selector)]);
  const saved = page.url();
  await follow("#runway-link");
  assert.match(await text("#formula"), /12\.28 months/);
  await page.focus("#extra-spend");
  await page.keyboard.press("ArrowLeft");
  assert.match(await text("#cash-forecast"), /\$145,000.*\$125,000.*\$150,000/);
  await page.keyboard.press("ArrowRight");
  await follow("#cash-forecast a");
  assert.equal(page.url(), saved);
  await page.reload();
  assert.equal(await text("#end-cash"), "$4,685,000");
  await page.goBack();
  assert.match(await text("#formula"), /12\.28 months/);
  await page.goBack();
  assert.equal(await text("#end-cash"), "$4,685,000");
  await page.goto(base + "?extra=55000");
  assert.equal(await text("#spending"), "$50,000");
  assert.equal(await page.$eval("[data-cash-warning]", el => el.hidden), false);

  // A tap on the chart must leave a visible result after the finger lifts.
  await page.setViewport({ width: 375, height: 750, isMobile: true, hasTouch: true });
  await page.goto(base);
  await page.tap("#inspect");
  assert.equal(await text("#point-month"), "Sep 2026");
  assert.equal(await text("#point-cash"), "$3,770,000");
  assert.equal(await page.$eval(".cursor", el => el.offsetHeight > 0), true);
  await page.keyboard.press("Escape");
  assert.equal(await page.$eval(".cursor", el => el.offsetHeight > 0), false);
  await fits();
  await page.setViewport({ width: 360, height: 800 });

  // All three Atlas comparisons also work when scripts are disabled.
  await page.setJavaScriptEnabled(false);
  for (const [route, choice, result] of [
    ["financing", "4000000", "60%"],
    ["expansion", "slow", "Hold."],
    ["consolidation", "combined", "$12,100"],
  ]) {
    await page.goto(base + route + "/");
    await page.click(`input[value="${choice}"]`);
    const visible = await page.$$eval("[data-view]", nodes =>
      nodes.filter(node => node.offsetHeight > 0).map(node => node.innerText));
    assert.equal(visible.length, 1);
    assert(visible[0].includes(result), route);
    await fits();
  }
  assert.deepEqual(errors, []);
  console.log("Verified cash projections and the three Atlas comparisons.");
  await browser.disconnect();
} finally {
  await chrome.kill();
}
