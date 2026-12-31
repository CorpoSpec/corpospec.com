// Check the links a reader follows from a field name to related records.
import assert from "node:assert/strict";
import { launch } from "chrome-launcher";
import { connect } from "puppeteer-core";

const origin = process.argv[2];
const catalog = await (await fetch(origin + "/agents.json")).json();
const current = catalog.releases.find(row => row.version === catalog.latest_version);
const base = origin + "/schemas/" + current.version + "/";
const chrome = await launch({ chromeFlags: ["--headless=new", "--disable-dev-shm-usage"] });
try {
  const browser = await connect({ browserURL: `http://127.0.0.1:${chrome.port}` });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const href = selector => page.$eval(selector, el => el.href);
  const count = selector => page.$$eval(selector, rows => rows.length);
  const fits = async () => assert(await page.evaluate(() =>
    document.documentElement.scrollWidth <= innerWidth), "Horizontal overflow on " + page.url());

  await page.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true });
  await page.setJavaScriptEnabled(false);
  await page.goto(base);
  assert.equal(await count("#groups .name a"), current.schema_count);
  await fits();
  await page.setJavaScriptEnabled(true);
  await page.reload();
  await page.type("#filter", "employer");
  const field = '#groups a.field[href$="/person/#field-employer"]';
  await page.waitForSelector(field, { visible: true });
  await page.focus(field);
  await Promise.all([page.waitForNavigation(), page.keyboard.press("Enter")]);
  assert.equal(page.url(), base + "person/#field-employer");
  await page.type("#fields input[type=search]", "employer");
  assert.equal(await count("#fields [data-field]:not([hidden])"), 1);
  await page.waitForSelector("#field-employer", { visible: true });
  await fits();

  await page.goto(base + "explore/#entity=person");
  await page.waitForSelector('#outgoing a[href="#entity=entity"]');
  await page.tap('button[aria-controls="columns"]');
  assert.equal(await href('.field-links a[href$="#field-employer"]'), base + "person/#field-employer");
  await fits();
  await page.setViewport({ width: 1440, height: 960, isMobile: false, hasTouch: false });
  await page.goto(base + "explore/#entity=entity");
  await page.waitForSelector('#open-reference[href$="/entity/"]');
  await page.click('button[aria-controls="columns"]');
  assert.equal(await href('.field-links a[href$="#field-legal_name"]'), base + "entity/#field-legal_name");
  await page.click('#choices a[href="#entity=person"]');
  await page.waitForSelector('.field-links a[href$="#field-employer"]', { visible: true });
  assert.equal(await href("#open-reference"), base + "person/");
  await fits();
  assert.deepEqual(errors, []);
  await browser.disconnect();
  console.log("Verified static schema links, field filtering and explorer navigation.");
} finally {
  await chrome.kill();
}
