// Check the production markup and keyboard interactions against the local static build.
import assert from "node:assert/strict";
import { launch } from "chrome-launcher";
import { connect } from "puppeteer-core";

const origin = process.argv[2];
const chrome = await launch({ chromeFlags: ["--headless=new", "--disable-dev-shm-usage"] });
try {
  const browser = await connect({ browserURL: `http://127.0.0.1:${chrome.port}` });
  const page = await browser.newPage();
  const errors = [];
  const requests = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => requests.push(request.url()));
  await page.setViewport({ width: 320, height: 700, isMobile: true, hasTouch: true });
  await page.goto(origin + "/");
  await page.tap(".open-search");
  const selected = "#search-results [aria-selected=true]";
  const tourIndex = origin + "/example/tour-search.json";
  assert(!requests.includes(tourIndex));
  const nav = await page.$$eval("#primary a", links => links.map(link => [link.textContent.trim(), link.pathname]));
  for (const [query, expected] of [...nav, ...["funding", "loan", "fundraising", "founder"].map(q => [q, "/simulations/financing/"])]) {
    await page.$eval("#search-modal input", (input, value) => {
      input.value = value;
      input.dispatchEvent(new Event("input"));
    }, query);
    assert.equal(await page.$eval(selected, link => link.pathname), expected, query);
  }
  const index = origin + "/example/record-search.json";
  // The prompt, the guide and the company card share the same question.
  await page.$eval("#search-modal input", input => {
    input.value = "PipelineCo";
    input.dispatchEvent(new Event("input"));
  });
  await page.waitForSelector(selected + '[href="/example/creator-acme/#files"]');
  assert.deepEqual(requests.filter(url => url.includes("tour-search")), [tourIndex]);
  assert(!requests.some(url => url.toLowerCase().includes("pipelineco")));
  assert(await page.$eval("#search-results", el => el.scrollWidth <= el.clientWidth));
  assert(!requests.includes(index));
  await page.keyboard.press("Escape");
  await page.keyboard.press("/");
  await page.keyboard.type("entity/acme-corp");
  await page.waitForSelector(selected + '[href="/example/acme/entity/company/#files"]');
  assert.deepEqual(requests.filter(url => url.includes("record-search")), [index]);
  assert(!requests.some(url => url.includes("acme-corp")));
  for (const selector of ["#search-modal", "#search-results", selected]) {
    assert(await page.$eval(selector, el => el.scrollWidth <= el.clientWidth), selector);
  }
  assert(await page.evaluate(() => document.getElementById(document.activeElement.getAttribute("aria-activedescendant"))
    ?.textContent.includes("entity/company.yaml")));
  await Promise.all([page.waitForNavigation(), page.keyboard.press("Enter")]);
  assert.equal(page.url(), origin + "/example/acme/entity/company/#files");
  assert.equal(await page.$eval(".context code", el => el.textContent), "entity/acme-corp");
  assert.equal(await page.$(".shortcuts"), null);

  // The full tree and the on-demand tree both resolve the ID to the same file.
  for (const path of ["/example/acme/entity/company/#files", "/example/"]) {
    if (page.url() !== origin + path) await page.goto(origin + path);
    await page.tap("#file-sidebar > summary");
    await page.focus("#file-search");
    await page.keyboard.type("entity/acme-corp");
    await page.keyboard.press("ArrowDown");
    await page.waitForSelector("#file-tree a:focus");
    assert.equal(await page.evaluate(() => document.activeElement.pathname), "/example/acme/entity/company/");
    assert.equal(await page.$eval("#file-count", node => node.innerText), "1 matching file");
    assert.match(await page.$eval("#file-tree a:focus", link => link.innerText), /company\.yaml\s*ID entity\/acme-corp/);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await page.goto(origin + "/example/acme/operations/services/api/#files");
  assert.match(await page.$eval(".shortcuts [aria-current]", el => el.textContent), /Service/);
  // The tour uses a real line in the original file. Moving to a field by
  // keyboard must leave the entire source intact for copying.
  const source = await page.$eval("#example-source", el => el.textContent);
  const line = await page.$eval(".guide .field span", el => Number(el.textContent.split(" ")[1]));
  await page.focus(".guide .field");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement?.id === "evidence-line");
  assert.equal(await page.$eval("#evidence-line", el => el.textContent), source.split("\n")[line - 1]);
  assert.match(await page.$eval("#evidence-line", el => el.textContent), /sla_ref/);
  assert.equal(await page.$eval("#example-source", el => el.textContent), source);
  assert.equal(await page.$eval("[data-transition]", el => el.dataset.transition), "incoming");
  await page.focus(".guide .forward");
  await Promise.all([page.waitForNavigation(), page.keyboard.press("Enter")]);
  assert.match(page.url(), /\/operations\/incidents\/2026-04-015-api-degradation\/#files$/);
  await page.goto(origin + "/example/creator-acme/creator/videos/warehouse-lag/#files");
  assert.equal(await page.$eval("[data-transition]", el => el.dataset.transition), "comparison");
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  // The relationship panel is server-rendered and shows each field on its
  // source record. A user can follow delivery back to the original order.
  const order = "/example/forge/market/orders/cedar-bend/#files";
  const shipment = "/example/forge/operations/executions/sleeves/#files";
  const ref = (direction, path) => '#record-links [data-direction="' + direction + '"] a[href="' + path + '"]';
  await page.goto(origin + order);
  await page.focus("#record-links > summary");
  await page.keyboard.press("Enter");
  await page.waitForSelector("#record-links[open] [data-direction=outgoing]");
  assert.match(await page.$eval(ref("outgoing", "/example/forge/market/offers/m42/#files"),
    a => a.innerText), /lines\[0\]\.offer/);
  const incoming = ref("incoming", shipment);
  assert.match(await page.$eval(incoming, a => a.innerText), /order/);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.focus(incoming);
  await Promise.all([page.waitForNavigation(), page.keyboard.press("Enter")]);
  assert.equal(page.url(), origin + shipment);
  await page.tap("#record-links > summary");
  assert.match(await page.$eval(ref("outgoing", order), a => a.innerText), /order/);

  // The parent ID also appears in custom.sole_shareholder, which is untyped.
  await page.goto(origin + "/example/acme/entity/company-eu-gmbh/#files");
  const parent = "/example/acme/entity/company/#files";
  assert.deepEqual(await page.$$eval('#example-source a[href="' + parent + '"]', anchors =>
    anchors.map(a => a.closest(".line").textContent.trim())), ["parent_organization: entity/acme-corp"]);
  assert(await page.$('#example-source a[href="/example/acme/people/team/alex-chen/#files"]'));
  assert.deepEqual(await page.$$eval(ref("outgoing", parent) + " code", fields =>
    fields.map(field => field.textContent)), ["parent_organization"]);

  // Supporting material is separate from typed references. Only a literal
  // filename in this company's public index can become a link.
  await page.goto(origin + "/example/acme/product/roadmap/run-creation-reliability/#files");
  await page.tap("#record-links > summary");
  const release = "/example/acme/operations/releases/server-1-8-0/#files";
  assert.equal(await page.$(ref("outgoing", release)), null);
  const evidence = ref("artifacts", release);
  assert.equal(await page.$eval(evidence + " code", el => el.textContent), "milestones[1].evidence_ref");
  await page.focus(evidence);
  await Promise.all([page.waitForNavigation(), page.keyboard.press("Enter")]);
  assert.equal(page.url(), origin + release);
  await page.goto(origin + "/example/acme/brand/uses/launch-wordmark/#files");
  assert.equal(await page.$('[data-direction="artifacts"] a'), null);
  assert.match(await page.$eval('[data-direction="artifacts"] .path', el => el.textContent), /acme-wordmark\.svg$/);

  await page.goto(origin + "/example/acme/entity/company/#files");
  await page.tap("#record-links > summary");
  await page.focus("#record-links input[type=search]");
  await page.keyboard.type("never-a-real-file");
  await page.waitForSelector("#record-links [data-empty]:not([hidden])");
  assert(!requests.some(url => url.includes("never-a-real-file")));
  await page.keyboard.press("Escape");
  await page.waitForSelector("#record-links [data-empty][hidden]");
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  // Browsing a company should not build two hidden lists of every file.
  await page.goto(origin + "/example/");
  const optionCount = () => page.$$eval("#trace option", options => options.length);
  assert.equal(await optionCount(), 0);
  const toggle = async () => {
    await page.focus("#trace summary");
    await page.keyboard.press("Enter");
  };
  await toggle();
  await page.waitForSelector("#trace[open] ol li a");
  const size = await optionCount();
  assert.ok(size > 0);
  await page.tap("#trace .swap");
  const swapped = await page.$eval("#trace .copy", button => button.dataset.copy);
  await toggle();
  await toggle();
  assert.equal(await optionCount(), size);
  assert.equal(await page.$eval("#trace .copy", button => button.dataset.copy), swapped);

  // Open a record away from the tour. The employer ID differs from the
  // literal filename used for sharing. Both must open the same company.
  await page.goto(origin + "/example/acme/people/team/alex-chen/#files");
  await Promise.all([page.waitForNavigation(), page.tap(".trace-start")]);
  await page.waitForSelector("#trace[open] ol li a");
  await page.focus("#trace .choice:last-child input");
  await page.keyboard.type("entity/acme-corp");
  // Each committed choice uses history.replaceState. A mobile tap can
  // resolve before Puppeteer observes the same-document navigation.
  await Promise.all([page.waitForNavigation(), page.keyboard.press("Tab")]);
  assert.equal(await page.$eval("#trace ol li:last-child a", a => a.textContent), "entity/company.yaml");
  assert.equal(new URL(page.url()).searchParams.get("end"), "entity/company.yaml");
  await Promise.all([page.waitForNavigation(), page.tap("#trace [type=checkbox]")]);
  assert.equal(new URL(page.url()).searchParams.get("links"), "both");
  await Promise.all([page.waitForNavigation(), page.tap("#trace .swap")]);
  const shared = page.url();
  assert.equal(new URL(shared).searchParams.get("start"), "entity/company.yaml");
  assert.equal(new URL(shared).searchParams.get("end"), "people/team/alex-chen.yaml");
  assert.equal(new URL(shared).searchParams.get("links"), "both");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => { throw Error("Unavailable"); } } });
  });
  await page.tap("#trace .copy");
  await page.waitForSelector("#trace-link:focus");
  assert.equal(await page.$eval("#trace-link", el => el.value.slice(el.selectionStart, el.selectionEnd)), shared);
  await page.reload();
  await page.waitForSelector("#trace[open] ol li a");
  assert.equal(await page.$eval("#trace ol li:first-child a", a => a.textContent), "entity/company.yaml");
  assert(await page.$eval("#trace [type=checkbox]", el => el.checked));

  // Reverse tabbing into the previous section must clear both sticky bars.
  await page.goto(origin + "/guide/#validate");
  await page.evaluate(() => document.fonts.ready);
  await page.focus("#validate a");
  await page.keyboard.down("Shift");
  await page.keyboard.press("Tab");
  await page.keyboard.up("Shift");
  assert(await page.$eval("#decision .inspect", link => {
    const box = link.getBoundingClientRect();
    return link === document.activeElement && box.top >= document.querySelector(".contents").getBoundingClientRect().bottom
      && link.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
  }), "The focused schema link is hidden under the contents bar");
  await page.goto(origin + "/agents/#verify");
  assert(await page.$eval(".verification summary", heading => {
    const box = heading.getBoundingClientRect();
    return heading.parentElement.open && box.top >= document.querySelector(".contents").getBoundingClientRect().bottom
      && box.bottom < innerHeight;
  }), "The verification link should reveal the disclosure and its heading");
  await page.goto(origin + "/guide/#next");
  const question = await page.$eval('.examples a[href="/example/studio/#files"] span', el => el.textContent);
  await page.tap(".open-search");
  await page.keyboard.type(question);
  await page.waitForSelector(selected + '[href="/example/studio/#files"]');
  await Promise.all([page.waitForNavigation(), page.keyboard.press("Enter")]);
  assert.equal(await page.$eval("#tour-question", el => el.textContent), question);
  await page.tap(".open-search");
  await page.keyboard.type("April credit");
  await page.waitForSelector(selected + '[href^="/example/acme/operations/slas/"]');
  await Promise.all([page.waitForNavigation(), page.keyboard.press("Enter")]);
  assert.match(await page.$eval(".shortcuts [aria-current]", el => el.textContent), /April credit/);
  // A tour can mention "Cash received" and "Q1 accounts" in different steps.
  // Exact schema titles and slugs should still open the schema on Enter.
  for (const [query, slug] of [["Cash Account", "cash-account"], ["invoice-received", "invoice-received"]]) {
    await page.tap(".open-search");
    const version = await page.$eval("#search-modal", modal => modal.dataset.version);
    await page.keyboard.type(query);
    await page.waitForSelector('#search-results a[href$="/' + slug + '/"]');
    await Promise.all([page.waitForNavigation(), page.keyboard.press("Enter")]);
    assert.equal(page.url(), origin + "/schemas/" + version + "/" + slug + "/");
  }
  // Hold just the schema index. The partial result matches "production".
  // Enter waits for a better match unless a reader chose that guide.
  for (const manual of [false, true]) {
    await page.goto(origin + "/schemas/v0.19.0/");
    const schema = "/schemas/v0.19.0/product/";
    const guide = "/guide/pillars/#trace";
    const url = origin + "/schemas/v0.19.0/search.json";
    await page.setCacheEnabled(false);
    await page.setRequestInterception(true);
    const pending = page.waitForRequest(url);
    const hold = req => {
      if (req.url() !== url && !req.isInterceptResolutionHandled()) void req.continue();
    };
    page.on("request", hold);
    await page.tap(".open-search");
    await page.keyboard.type("product");
    await page.waitForSelector(selected + '[href="' + guide + '"]');
    const indexRequest = await pending;
    if (manual) {
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowUp");
      await indexRequest.continue();
      await page.waitForSelector('#search-results a[href="' + schema + '"]');
      assert.equal(await page.$eval(selected, a => a.getAttribute("href")), guide);
      await Promise.all([page.waitForNavigation(), page.keyboard.press("Enter")]);
    } else {
      const navigation = page.waitForNavigation();
      await page.keyboard.press("Enter");
      await indexRequest.continue();
      await navigation;
    }
    assert.equal(page.url(), origin + (manual ? guide : schema));
    page.off("request", hold);
    await page.setRequestInterception(false);
  }
  assert.deepEqual(errors, []);
  await browser.disconnect();
  console.log("Verified navigation, financing terms and record IDs in search.");
} finally {
  await chrome.kill();
}
