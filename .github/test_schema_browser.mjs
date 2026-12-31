// Check the links a reader follows from a field name to related records.
import assert from "node:assert/strict";
import { launch } from "chrome-launcher";
import { connect } from "puppeteer-core";
import reports from "../src/lib/guide-reports.json" with { type: "json" };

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
  const { usage, companies, revision } = reports;
  const total = companies.forge.requirements;
  const text = selector => page.$eval(selector, el => el.textContent.replace(/\s+/g, " ").trim());
  await page.goto(origin + "/guide/pillars/");
  assert.equal(await href('#scope a[href$="/company-model/"]'), base + "company-model/");
  assert.ok((await text("#check pre")).includes("git checkout --detach " + revision));
  assert.equal(await text("#verdict"), `${total} of ${total} requirements met`);
  await page.select("#minimum", "5");
  assert.equal(await text("#verdict"), `${total - 1} of ${total} met · 1 execution short`);
  await page.select("#minimum", "4");
  assert.equal(await text("#verdict"), `${total} of ${total} requirements met`);
  await fits();
  await page.setJavaScriptEnabled(false);
  await page.goto(origin + "/guide/lifecycle/");
  const counts = `${usage.fields_used.toLocaleString("en-US")} of ${usage.fields.toLocaleString("en-US")}`;
  assert.ok((await text("#fields")).includes(`${counts} field paths across ${usage.schemas_used} of ${usage.schemas}`));
  await fits();
  await page.goto(base);
  assert.equal(await count("#groups .name a"), current.schema_count);
  await fits();
  await page.setJavaScriptEnabled(true);
  await page.reload();
  // Place the previous result behind the sticky filters. Shift+Tab should
  // scroll it into view, including on phones where the controls stack.
  await page.evaluate(async () => {
    await document.fonts.ready;
    const links = document.querySelectorAll("#groups a");
    links[16].focus();
    window.scrollBy(0, links[15].getBoundingClientRect().top - 100);
  });
  await page.keyboard.down("Shift");
  await page.keyboard.press("Tab");
  await page.keyboard.up("Shift");
  assert(await page.evaluate(() => {
    const link = document.activeElement;
    return link === document.querySelectorAll("#groups a")[15]
      && link.getBoundingClientRect().top >= document.querySelector(".filters").getBoundingClientRect().bottom;
  }), "The focused schema result is hidden behind the filters");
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
  console.log("Verified guide reports, static schema links, field filtering and explorer navigation.");
} finally {
  await chrome.kill();
}
