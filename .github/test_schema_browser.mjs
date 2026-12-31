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
  const setup = await text("#check pre");
  if (["v0.19.0", "v0.20.0"].includes(current.version)) {
    assert.ok(setup.includes("git checkout --detach " + revision));
  } else {
    const release = await (await fetch(origin + "/release.json")).json();
    assert.equal(release.commit, revision);
    assert.equal("v" + release.version, current.version);
    const archive = `corpospec-examples-${current.version}.tar.gz`;
    assert.ok(setup.includes(`/releases/download/${current.version}/${archive}`));
    assert.ok(setup.includes(release.assets[archive]));
  }
  assert.equal(await text("#verdict"), `${total} of ${total} requirements met`);
  await page.select("#minimum", "5");
  assert.equal(await text("#verdict"), `${total - 1} of ${total} met · 1 execution short`);
  await page.select("#minimum", "4");
  assert.equal(await text("#verdict"), `${total} of ${total} requirements met`);
  await fits();
  // A candidate can have the right type and still lack required fields.
  const review = "#review-financials-studio";
  const bank = review + ' [data-rule="bank-transaction"]';
  await page.click('#compare .reading a[href="' + review + '"]');
  await page.waitForSelector(review + "[open]", { visible: true });
  assert.equal(await page.$eval("#compare-pillar", select => select.value), "financials");
  assert.match(await text(bank + " .count"), /^2 qualifying · 1 required$/);
  await page.focus(bank + " .sources summary");
  await page.keyboard.press("Enter");
  await page.waitForSelector(bank + " .paths a", { visible: true });
  assert.equal(await count(bank + " .paths a"), 4);
  await fits();
  await page.select("#compare-pillar", "operations");
  assert.equal(new URL(page.url()).hash, "#compare");
  await page.goto(origin + "/guide/pillars/#review-operations-forge");
  await page.reload();
  await page.waitForSelector("#review-operations-forge[open]", { visible: true });
  assert.equal(await count('[data-comparison]:not([hidden])'), 1);
  await fits();

  await page.setJavaScriptEnabled(false);
  await page.goto(origin + "/guide/pillars/");
  await page.reload();
  assert.equal(await count('[data-comparison]:not([hidden])'), 15);
  assert.equal(await count("[data-rule]"), Object.values(reports.companies).reduce((n, item) => n + item.requirements, 0));
  assert.equal(await count('#upgrade-021 a[href$="/#changes"]'), 6);
  const rule = "--require-link 'metric-observation[calculation=survey_response_rate].evidence=engagement-survey'";
  assert.ok((await text("#upgrade-021 pre")).includes(rule));
  assert.ok((await page.$eval("#upgrade-021 [data-copy]", el => el.dataset.copy)).includes(rule));
  await page.click(review + " > summary");
  await page.waitForSelector(bank, { visible: true });
  await fits();
  await page.goto(origin + "/guide/lifecycle/");
  const counts = `${usage.fields_used.toLocaleString("en-US")} of ${usage.fields.toLocaleString("en-US")}`;
  assert.ok((await text("#fields")).includes(`${counts} field paths across ${usage.schemas_used} of ${usage.schemas}`));
  await fits();
  await page.goto(origin + "/guide/reviews/#fieldwork");
  assert.equal(await count("details.plan"), Object.keys(reports.measures).length);
  const survey = '#fieldwork details[data-report="confirmations"]';
  assert.equal(await count(survey), 2);
  assert.match(await text(survey + "[open] pre"), /disagreement\.json/);
  await page.click(survey + ":not([open]) summary");
  assert.equal(await count(survey + "[open]"), 2);
  assert.match(await text(survey + " + details pre"), /evidence\.json/);
  assert.equal(await href(survey + " p a"), origin + "/example/fieldwork/sustainability/observations/planted-area/#files");
  const payroll = '#acme details[data-report="population"]';
  assert.deepEqual(await page.$$eval(payroll + " .outcome", rows => rows.map(row => row.textContent)), ["Met", "Review"]);
  await page.click(payroll + ' + details[data-report="population"] summary');
  assert.match(await text(payroll + "[open] p"), /46 recipients/);
  assert.match(await text(payroll + "[open] pre"), /population\/payroll-sample\.json/);
  assert.ok(await page.$$eval("#run ~ section figure", figures => figures.length === 37 &&
    figures.every(f => f.querySelector("pre").textContent === f.querySelector("[data-copy]").dataset.copy)));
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
  const sharedFields = base + "explore/?view=fields#entity=person";
  assert.equal(await page.$eval("#share", button => button.dataset.copy), sharedFields);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
  });
  await page.tap("#share");
  await page.waitForSelector("#explorer-link", { visible: true });
  assert(await page.$eval("#explorer-link", (el, url) =>
    el.value === url && el.selectionStart === 0 && el.selectionEnd === url.length, sharedFields));
  await fits();
  await page.goto("about:blank");
  await page.goto(sharedFields);
  await page.waitForSelector('.field-links a[href$="#field-employer"]', { visible: true });
  await page.tap('button[aria-controls="connections"]');
  assert.equal(await page.$eval("#share", button => button.dataset.copy), base + "explore/#entity=person");
  assert.equal(page.url(), base + "explore/#entity=person");
  await page.setViewport({ width: 1440, height: 960, isMobile: false, hasTouch: false });
  await page.goto(base + "explore/#entity=entity");
  await page.waitForSelector('#open-reference[href$="/entity/"]');
  await page.click('button[aria-controls="columns"]');
  assert.equal(await href('.field-links a[href$="#field-legal_name"]'), base + "entity/#field-legal_name");
  await page.click('#choices a[href="#entity=person"]');
  await page.waitForSelector('.field-links a[href$="#field-employer"]', { visible: true });
  assert.equal(await href("#open-reference"), base + "person/");
  assert.equal(page.url(), sharedFields);
  await page.click('button[aria-controls="connections"]');
  await page.goBack();
  await page.waitForSelector('.field-links a[href$="#field-legal_name"]', { visible: true });
  assert.equal(await href("#open-reference"), base + "entity/");
  await page.goForward();
  await page.waitForSelector('#outgoing a[href="#entity=entity"]', { visible: true });
  assert.equal(await href("#open-reference"), base + "person/");
  await fits();
  await page.setViewport({ width: 320, height: 800, isMobile: true, hasTouch: true });
  const observation = origin + "/schemas/v0.21.0/metric-observation/";
  await page.goto(observation + "#changes");
  assert.match(await text("#changes"), /Changes since v0.20.0/);
  assert.equal(await href('#changes a[href="#def-YieldCalculation"]'), observation + "#def-YieldCalculation");
  await page.tap('#changes a[href="#def-YieldCalculation"]');
  await page.waitForSelector("#def-YieldCalculation[open]", { visible: true });
  assert.match(await text("#def-YieldCalculation"), /survey_response_rate/);
  await fits();
  const holders = origin + "/schemas/v0.20.0/stakeholder/";
  await page.goto(holders + "#changes");
  assert.match(await text("#changes"), /Changes since v0.19.0/);
  assert.match(await text("#changes"), /oneOf/);
  assert.match(await text("#field-organization small"), /Conditional/);
  assert.equal(await count("#fields .choice a[href^='#field-']"), 3);
  assert.equal(await href('#changes a[href="#field-organization"]'), holders + "#field-organization");
  await page.tap('#changes a[href="#field-organization"]');
  await page.waitForFunction(() => location.hash === "#field-organization");
  assert.equal(page.url(), holders + "#field-organization");
  await page.waitForFunction(() => {
    const field = document.getElementById("field-organization");
    const box = field.getBoundingClientRect();
    return box.top >= 0 && box.top < innerHeight;
  });
  await fits();
  assert.deepEqual(errors, []);
  await browser.disconnect();
  console.log("Verified guide reports, static schema links, field filtering and explorer navigation.");
} finally {
  await chrome.kill();
}
