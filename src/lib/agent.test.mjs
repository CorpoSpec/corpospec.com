import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { register } from "./browser-tools.ts";
import { fetchRules, lookupRecord, matchPath } from "./path-rules.ts";
import { load } from "js-yaml";
import { GET as catalog } from "../pages/agents.json.ts";
import { GET as raw, getStaticPaths } from "../pages/agents/examples/[company]/[...path].ts";
import { GET as brief } from "../pages/llms.txt.ts";
import { GET as alias } from "../pages/llm.txt.ts";
import { GET as full } from "../pages/llms-full.txt.ts";
import { rawExampleUrl } from "./agents.ts";
import { examples } from "./example.ts";
import { evidenceTours } from "./evidence-tours.ts";
import { resolveTour } from "./resolve-tour.ts";
import { pillarSamples } from "./pillar-samples.ts";
import { PILLARS, hasContext, latestVersion, listSlugs, listVersions, pillarForSlug, readPathIndex, readSchema } from "./schemas.ts";
import { verifyForge } from "../../public/agents/verify-forge.mjs";

const site = "https://corpospec.com";
const routes = new Map();
for (const route of getStaticPaths()) {
  const { company, path } = route.params;
  const url = rawExampleUrl(company, path);
  assert.ok(!routes.has(url), `Duplicate route ${url}`);
  routes.set(url, route);
}

function fetchExample(url) {
  const route = routes.get(url);
  assert.ok(route, `Missing example route ${url}`);
  return raw(route);
}

test("discovery covers the published versions and resolves every schema by its exact ID", async () => {
  const index = await catalog().json();
  assert.equal(index.format_version, 1);
  assert.equal(index.latest_version, latestVersion());
  assert.equal(index.release_field, "corpospec_version");
  const manifest = { corpospec_version: latestVersion().slice(1), schema_version: "3.1.0" };
  assert.equal("v" + manifest[index.release_field], latestVersion());
  assert.deepEqual(index.releases.map((row) => row.version), listVersions());
  for (const release of index.releases) {
    const { version } = release;
    const base = `${site}/schemas/${version}/`;
    assert.equal(release.index_url, base);
    const snapshot = `/schema-paths/${version}.json`;
    assert.equal(release.paths_url, existsSync("public" + snapshot) ? site + snapshot : null);
    if (release.paths_url) {
      const { rules } = readPathIndex(version);
      assert.deepEqual(new Set(rules.map(rule => rule.slug)), new Set(listSlugs(version)));
    }
    assert.equal(release.search_url, base + "search.json");
    assert.equal(release.context_url, hasContext(version) ? base + "context.jsonld" : null);
    assert.equal(release.schema_count, listSlugs(version).length);
    for (const slug of listSlugs(version)) {
      assert.equal(release.schema_url_template.replace("{slug}", slug), readSchema(version, slug).$id);
    }
  }
});

test("per-company indexes cover exactly the browser's public records and preserve source bytes", async () => {
  const index = await catalog().json();
  assert.deepEqual(index.examples.map((entry) => entry.id), examples.map((company) => company.id));
  const seen = new Set();
  for (const entry of index.examples) {
    const company = examples.find((item) => item.id === entry.id);
    assert.equal(entry.version, company.version);
    assert.equal(entry.browse_url, site + company.href);
    const { files, format_version, ...metadata } = await fetchExample(entry.index_url).json();
    seen.add(entry.index_url);
    assert.equal(format_version, index.format_version);
    assert.deepEqual(metadata, entry);
    assert.equal(files.length, entry.record_count);
    assert.deepEqual(files.map((file) => file.path), company.files.map((file) => file.path));
    assert.equal(entry.manifest_url, files.find((file) => file.path === "manifest.yaml").url);
    const authored = evidenceTours[entry.id];
    assert.equal(entry.question, authored.question);
    assert.equal(entry.limit, authored.limit);
    assert.equal(entry.answer, authored.answer);
    assert.equal(entry.tour.length, authored.steps.length);
    for (const [i, step] of entry.tour.entries()) {
      const current = files.find(file => file.path === step.path);
      assert.ok(current?.schema_url);
      assert.equal(step.value, authored.steps[i].expect);
      assert.equal(step.field, authored.steps[i].field);
      assert.equal(step.reading, authored.steps[i].reading);
      assert.ok(step.line > 0);
      const next = entry.tour[i + 1];
      if (!next) {
        assert.equal(step.next, null);
        continue;
      }
      const forward = current.references.find(edge => edge.path === next.path);
      const reverse = files.find(file => file.path === next.path).references.find(edge => edge.path === step.path);
      const direction = forward ? "outgoing" : reverse ? "incoming" : "comparison";
      assert.deepEqual(step.next, { direction, fields: (forward ?? reverse)?.fields ?? [] });
    }
    for (const file of files) {
      const record = company.byPath.get(file.path.replace(/\.(yaml|md)$/, ""));
      assert.equal(file.browse_url, site + record.href);
      if (file.id) assert.equal(company.byPath.get(file.id), record);
      assert.equal(file.schema, record.schema?.slug ?? null);
      const schema = file.schema && readSchema(entry.version, file.schema);
      assert.equal(file.schema_url, schema?.$id ?? null);
      const response = fetchExample(file.url);
      seen.add(file.url);
      const type = file.path.endsWith(".yaml") ? "application/yaml" : "text/markdown";
      assert.equal(response.headers.get("content-type"), type + "; charset=utf-8");
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.deepEqual(bytes, readFileSync(`content/examples/${entry.id}/${file.path}`));
      assert.equal(file.sha256, createHash("sha256").update(bytes).digest("hex"));
    }
  }
  assert.deepEqual(seen, new Set(routes.keys()));
});

test("the public index lets clients trace links and locate external evidence by field", async () => {
  const { examples } = await catalog().json();
  for (const company of examples) {
    const { files } = await fetchExample(company.index_url).json();
    const records = new Map(files.map(file => [file.path, file]));
    for (const file of files) {
      assert.ok(Array.isArray(file.references));
      assert.ok(Array.isArray(file.artifact_fields));
      for (const link of file.local_references) {
        assert.equal(records.get(link.path)?.schema, null);
        assert.ok(link.fields.length > 0);
      }
      assert.equal(new Set(file.references.map(link => link.path)).size, file.references.length);
      for (const link of file.references) {
        assert.ok(records.get(link.path)?.schema);
        assert.notEqual(file.path, link.path);
        assert.ok(link.fields.length > 0);
        assert.deepEqual(Object.keys(link).sort(), ["fields", "path"]);
      }
    }
    if (company.id === "forge") {
      const order = records.get("market/orders/cedar-bend.yaml");
      assert.deepEqual(order.references.find(link => link.path === "market/offers/m42.yaml").fields, ["lines[0].offer"]);
      const source = records.get("operations/executions/sleeves.yaml");
      assert.deepEqual(source.references.find(link => link.path === order.path).fields, ["order"]);
    }
  }
});

test("the pillar guide links one typed company record per pillar", () => {
  const expected = PILLARS.map(({ id }) => id).filter((id) => id !== "root");
  assert.deepEqual(pillarSamples.map(([id]) => id).sort(), expected.sort());
  for (const [pillar, company, path] of pillarSamples) {
    const record = examples.find(({ id }) => id === company)?.byPath.get(path);
    assert.ok(record?.schema, `Missing typed example ${company}/${path}`);
    assert.equal(pillarForSlug(record.schema.version, record.schema.slug), pillar);
  }
});

test("the text guides point to working resources and demonstrate a real typed reference", async () => {
  const short = await brief().text();
  const long = await full().text();
  assert.equal(await alias().text(), short);
  const [intro, ...sections] = short.trim().split("\n\n## ");
  assert.ok(intro.startsWith("# CorpoSpec\n\n> "));
  assert.ok(sections.length > 0);
  for (const section of sections) {
    const [title, list] = section.split("\n\n");
    assert.ok(title);
    for (const line of list.split("\n")) assert.match(line, /^- \[[^\]]+\]\(https:\/\/[^\s)]+\)$/);
  }
  assert.ok(short.includes(site + "/agents.json"));
  assert.ok(short.includes(latestVersion()));
  assert.ok(long.length > short.length);
  const index = await catalog().json();
  assert.equal(index.docs.review_skill, site + "/skills/corpospec-review/SKILL.md");
  assert.equal(index.docs.why, site + "/why/");
  for (const guide of [short, long]) assert.ok(guide.includes(index.docs.why));
  assert.ok(long.includes("financials/actuals/2026-03.yaml"));
  assert.ok(long.includes("product/features/templates.yaml"));
  assert.ok(short.includes(index.docs.review_skill));
  assert.equal(index.docs.verification_example, site + "/agents/verify-forge.mjs");
  for (const guide of [short, long]) assert.ok(guide.includes(index.docs.verification_example));
  assert.equal(index.docs.pillars, site + "/guide/pillars/");
  for (const guide of [short, long]) assert.ok(guide.includes(index.docs.pillars));
  assert.equal(index.docs.lifecycle, site + "/guide/lifecycle/");
  assert.ok(short.includes(index.docs.lifecycle));
  assert.equal(index.docs.reviews, site + "/guide/reviews/");
  for (const guide of [short, long]) assert.ok(guide.includes(index.docs.reviews));
  assert.equal(index.docs.close, site + "/guide/close/");
  for (const guide of [short, long]) assert.ok(guide.includes(index.docs.close));
  assert.equal(index.docs.group_reporting, site + "/guide/group-reporting/");
  for (const guide of [short, long]) assert.ok(guide.includes(index.docs.group_reporting));
  for (const [key, path] of Object.entries({
    simulations: "/simulations/",
    financing: "/simulations/financing/",
    expansion: "/simulations/expansion/",
    consolidation: "/simulations/consolidation/",
    subscription: "/guide/lifecycle/#subscription",
    simulation_data: "/simulations/data.json",
  })) {
    assert.equal(index.docs[key], site + path);
    for (const guide of [short, long]) assert.ok(guide.includes(`](${site}${path})`), path);
  }
  const known = new Set([site + "/agents.json", ...Object.values(index.docs), ...routes.keys()]);
  for (const release of index.releases) {
    known.add(release.search_url);
    if (release.paths_url) known.add(release.paths_url);
    for (const slug of listSlugs(release.version)) known.add(readSchema(release.version, slug).$id);
  }
  for (const [, url] of (short + long).matchAll(/\]\(([^)]+)\)/g)) assert.ok(known.has(url), url);

  const forge = index.examples.find((item) => item.id === "forge");
  const { files } = await fetchExample(forge.index_url).json();
  const process = files.find((item) => item.path === "operations/processes/sleeve-lot.yaml");
  const data = load(await fetchExample(process.url).text());
  assert.match(data.name, /shaft sleeve/i);
  const owner = files.find((item) => item.id === data.owner);
  const person = load(await fetchExample(owner.url).text());
  const employer = files.find((item) => item.id === person.employer);
  const company = load(await fetchExample(employer.url).text());
  assert.ok(long.includes("owner " + data.owner));
  assert.equal(data.entity, person.employer);
  assert.ok(long.includes("entity field points to " + data.entity));
  for (const [from, field, to] of [
    [process, "entity", employer], [process, "owner", owner], [owner, "employer", employer],
  ]) {
    assert.ok(from.references.some(link => link.path === to.path && link.fields.includes(field)), field);
  }
  const personSchema = readSchema(forge.version, owner.schema);
  assert.ok(!personSchema.required.includes("employer"));
  assert.ok(personSchema.properties.employer.anyOf.some(option => option.type === "null"));
  assert.ok(long.includes("name.full " + person.name.full));
  assert.ok(long.includes("employer " + person.employer));
  assert.ok(long.includes("legal_name " + company.legal_name));
  const bdr = readSchema(forge.version, "bdr");
  const makers = bdr.properties.decision_makers;
  assert.equal(makers.items.type, "string");
  assert.equal(makers["x-corpospec-ref"], undefined);
  assert.equal(bdr.properties.date.$ref, "#/$defs/IsoDate");
  assert.equal(bdr.$defs.IsoDate.format, "date");
  assert.deepEqual(bdr.properties.supersedes["x-corpospec-ref"], ["bdr"]);
  for (const term of ["decision_makers", "YYYY-MM-DD", "supersedes"]) assert.ok(long.includes(term), term);
  const annotation = readSchema(forge.version, process.schema).properties.owner["x-corpospec-ref"];
  assert.ok(annotation.includes(owner.schema));
  assert.equal(employer.schema, "entity");
  for (const record of [process, owner, employer]) assert.ok(long.includes(record.url));
});

test("the full agent guide follows ACME's published links, local files and evidence fields", async () => {
  const text = await full().text();
  const acme = (await catalog().json()).examples.find(company => company.id === "acme");
  const { files } = await fetchExample(acme.index_url).json();
  const byPath = new Map(files.map(file => [file.path, file]));
  const ledger = byPath.get("people/leave/alex-chen-2026.yaml");
  const person = byPath.get("people/team/alex-chen.yaml");
  const policy = byPath.get("people/policies/flexible-leave.yaml");
  const wordmark = byPath.get("brand/uses/launch-wordmark.yaml");
  const roadmap = byPath.get("product/roadmap/run-creation-reliability.yaml");
  const release = byPath.get("operations/releases/server-1-8-0.yaml");
  for (const file of [ledger, person, policy, wordmark, roadmap, release]) assert.ok(text.includes(file.url), file.path);
  for (const key of ["references", "local_references", "artifact_fields"]) {
    assert.match(text, new RegExp("\\b" + key + "\\b"));
  }
  assert.ok(ledger.references.some(link => link.path === person.path && link.fields.includes("person")));
  assert.ok(ledger.local_references.some(link => link.path === policy.path && link.fields.includes("policy")));
  assert.equal(policy.schema_url, null);
  assert.ok(wordmark.artifact_fields.includes("evidence"));
  const image = load(await fetchExample(wordmark.url).text()).evidence;
  assert.equal(image, "brand/logos/acme-wordmark.svg");
  assert.equal(byPath.has(image), false);
  assert.ok(roadmap.artifact_fields.includes("milestones[1].evidence_ref"));
  const milestone = load(await fetchExample(roadmap.url).text()).milestones[1];
  assert.equal(byPath.get(milestone.evidence_ref), release);
  assert.equal(load(await fetchExample(release.url).text()).version, "1.8.0");
});

// Run the downloadable script against the actual public routes, without a network fallback.
async function forgeFixture() {
  const discovery = await catalog().json();
  const example = discovery.examples.find(item => item.id === "forge");
  const index = await fetchExample(example.index_url).json();
  const files = Object.fromEntries([
    "manifest.yaml", "operations/processes/sleeve-lot.yaml", "people/team/ivo-ternell.yaml", "entity/company.yaml",
  ].map(path => {
    const file = index.files.find(row => row.path === path);
    return [file.schema, file];
  }));
  const schemas = Object.fromEntries(Object.keys(files).map(type => [
    type, structuredClone(readSchema(example.version, type)),
  ]));
  const changes = new Map();
  async function replace(file, pattern, text) {
    const body = (await fetchExample(file.url).text()).replace(pattern, text);
    file.sha256 = createHash("sha256").update(body).digest("hex");
    changes.set(file.url, body);
  }
  function request(url, options) {
    assert.equal(options.redirect, "error");
    if (url === site + "/agents.json") return Response.json(discovery);
    if (url === example.index_url) return Response.json(index);
    for (const [type, file] of Object.entries(files)) {
      if (url === file.schema_url) return Response.json(schemas[type]);
    }
    return changes.has(url) ? new Response(changes.get(url)) : fetchExample(url);
  }
  return { index, ...files, schemas, replace, run: () => verifyForge(request) };
}

test("the Node example returns three citations for the Fallow Forge answer", async () => {
  const fixture = await forgeFixture();
  const { version, answer, citations } = await fixture.run();
  assert.equal(version, fixture.index.version);
  assert.match(answer, /Fallow Forge LLC employs Ivo Ternell, who owns .*shaft sleeve/);
  const [process, owner, employer] = citations;
  assert.equal(process.fields.owner, owner.fields.id);
  assert.equal(owner.fields.employer, employer.fields.id);
  assert.equal(owner.fields["name.full"], "Ivo Ternell");
  assert.equal(employer.fields.legal_name, "Fallow Forge LLC");
  assert.deepEqual(citations.map(({ fields }) => fields.status), ["approved", "active", "active"]);
  assert.deepEqual(citations.map(({ url, sha256 }) => [url, sha256]),
    [fixture["process-map"], fixture.person, fixture.entity].map(file => [file.url, file.sha256]));
});

test("the Node example stops on a stale file, version mismatch or inconsistent schema", async () => {
  const fixture = await forgeFixture();
  fixture.person.sha256 = "0".repeat(64);
  await assert.rejects(fixture.run(), /Stale people/);
  const mixed = await forgeFixture();
  mixed.index.version = "v0.0.0";
  await assert.rejects(mixed.run(), /v0\.0\.0/);
  const stale = await forgeFixture();
  await stale.replace(stale.manifest, /^corpospec_version: .*$/m, 'corpospec_version: "0.0.0"');
  await assert.rejects(stale.run(), /Manifest release mismatch/);
  const wrongSchema = await forgeFixture();
  wrongSchema.schemas.entity.$id = "https://corpospec.com/wrong.schema.json";
  await assert.rejects(wrongSchema.run(), /wrong\.schema\.json/);
});

test("the Node example needs a unique matching ID and the declared target type for each link", async () => {
  const missing = await forgeFixture();
  missing.person.id = null;
  await assert.rejects(missing.run(), /Expected exactly one id = people/);
  const duplicate = await forgeFixture();
  duplicate.manifest.id = duplicate.entity.id;
  await assert.rejects(duplicate.run(), /Expected exactly one id = entity/);
  const ambiguous = await forgeFixture();
  ambiguous.index.files.find(file => file.path.startsWith("financials/")).path = "entity/company.md";
  await assert.rejects(ambiguous.run(), /different file also matches entity/);
  const wrongId = await forgeFixture();
  await wrongId.replace(wrongId.person, /^id: .*$/m, "id: entity/company");
  await assert.rejects(wrongId.run(), /ID mismatch/);
  const wrongType = await forgeFixture();
  wrongType.person.schema = "entity";
  await assert.rejects(wrongType.run(), /Wrong type/);
  const wrongTarget = await forgeFixture();
  wrongTarget.schemas.person.properties.employer["x-corpospec-ref"] = ["person"];
  await assert.rejects(wrongTarget.run(), /Unexpected target for employer/);
});

test("the Node example rejects inconsistent links, counts and paths in the index", async () => {
  const links = await forgeFixture();
  links.index.index_url = site + "/agents/examples/acme/index.json";
  await assert.rejects(links.run(), /Index URL mismatch/);
  const manifest = await forgeFixture();
  manifest.index.manifest_url = site + "/agents/examples/acme/manifest.yaml";
  await assert.rejects(manifest.run(), /Manifest URL mismatch/);
  const counts = await forgeFixture();
  counts.index.record_count--;
  await assert.rejects(counts.run(), /record counts differ/);
  const incomplete = await forgeFixture();
  incomplete.index.files.pop();
  await assert.rejects(incomplete.run(), /Incomplete or inconsistent file list/);
  const duplicate = await forgeFixture();
  duplicate.entity.path = duplicate.person.path;
  await assert.rejects(duplicate.run(), /Duplicate index entry for people/);
});

test("the Node example identifies missing fields and the file or schema to check", async () => {
  const missing = await forgeFixture();
  await missing.replace(missing.person, /^employer: .*$/m, "employer: null");
  await assert.rejects(missing.run(), /Missing employer in people\/team\/ivo-ternell\.yaml/);
  const blank = await forgeFixture();
  await blank.replace(blank.person, /^  full: .*$/m, '  full: ""');
  await assert.rejects(blank.run(), /Missing name\.full in people/);
  const schema = await forgeFixture();
  delete schema.schemas.person.properties.employer;
  await assert.rejects(schema.run(), /Unexpected target for employer in .*person\.schema\.json/);
});

test("the Node example checks each lifecycle status before answering in the present tense", async () => {
  for (const [type, status] of [
    ["process-map", "retired"], ["person", "departed"], ["person", "planned"], ["entity", "dissolved"],
  ]) {
    const fixture = await forgeFixture();
    await fixture.replace(fixture[type], /^status: .*$/m, "status: " + status);
    await assert.rejects(fixture.run(), new RegExp("has status " + status));
  }
  const leave = await forgeFixture();
  await leave.replace(leave.person, /^status: .*$/m, "status: on-leave");
  assert.equal((await leave.run()).citations[1].fields.status, "on-leave");
});

test("raw URLs encode each segment and reject non-public paths", () => {
  assert.equal(rawExampleUrl("a b", "folder/x#1?.yaml"), site + "/agents/examples/a%20b/folder/x%231%3F.yaml");
  for (const path of ["../file.yaml", "/file.yaml", "folder/.hidden/file.md"]) {
    assert.throws(() => rawExampleUrl("forge", path));
  }
});

const pathIndex = JSON.parse(readFileSync("public/schema-paths.json", "utf8"));

test("the published path index agrees with the release and the examples", () => {
  const { rules } = pathIndex;
  assert.equal(pathIndex.version, latestVersion());
  assert.equal(pathIndex.format_version, 1);
  assert.deepEqual(new Set(rules.map(rule => rule.slug)), new Set(listSlugs(latestVersion())));
  for (const company of examples) {
    for (const file of company.files) {
      if (!file.schema && !file.path.endsWith(".yaml")) continue;
      assert.equal(matchPath(rules, file.path)?.slug, file.schema?.slug, file.path);
    }
  }
  assert.equal(matchPath(rules, ".corpospec/manifest.yaml").slug, "manifest");
  assert.equal(matchPath(rules, "product/lifecycle.yaml").slug, "product-lifecycle");
  assert.equal(matchPath(rules, "product/lifecycle-planning.yaml").slug, "product");
  assert.equal(matchPath(rules, "governance/decisions/001-review.md").slug, "bdr");
  assert.equal(matchPath(rules, "other/extra.yaml"), undefined);
  for (const path of ["/tmp/test.yaml", "../example.yaml", "a/../b.yaml", "foo/.env.yaml", "file.json"])
    assert.throws(() => matchPath(rules, path));
});

test("the lookup only offers schemas for files the validator collects", () => {
  for (const version of ["v0.18.2", "v0.19.0", "v0.20.0", "v0.21.0"]) {
    const { rules } = readPathIndex(version);
    assert.equal(lookupRecord(rules, ".corpospec/governance/decisions/001-review.md").slug, "bdr");
    assert.equal(lookupRecord(rules, "people/team/sample.yaml").slug, "person");
    assert.equal(matchPath(rules, "people/team/sample.md").slug, "person");
    for (const path of ["people/team/sample.md", "governance/decisions/sub/001-review.md", "manifest.md"]) {
      assert.throws(() => lookupRecord(rules, path), /Markdown/);
    }
    assert.throws(() => lookupRecord(rules, ".corpospec/schemas/sample.yaml"), /skips/);
  }
});

test("published snapshots resolve paths using their own release", () => {
  const file = "product/revisions/v2.yaml";
  assert.equal(matchPath(readPathIndex("v0.18.2").rules, file).slug, "product");
  assert.equal(matchPath(readPathIndex("v0.19.0").rules, file).slug, "item-revision");
  const previous = readPathIndex("v0.19.0").rules;
  const current = readPathIndex("v0.20.0").rules;
  assert.equal(current.length, 230);
  assert.deepEqual(readPathIndex("v0.21.0").rules, current);
  for (const [path, slug] of [
    ["commercial/subscriptions/havel-druck.yaml", "subscription"],
    ["operations/returns/cedar-bend.yaml", "customer-return"],
    ["operations/service-series/spring-junior.yaml", "service-series"],
    ["people/training-completions/admission-rehearsal-junior.yaml", "training-completion"],
    ["people/hiring/entries/platform-operations.yaml", "workforce-entry"],
    ["people/review-cycles/q1-2026.yaml", "performance-review-cycle"],
    ["mcp/servers/acme-api.yaml", "mcp-server"],
  ]) {
    assert.equal(lookupRecord(previous, path), undefined, path);
    assert.equal(lookupRecord(current, path).slug, slug);
  }
  assert.equal(readPathIndex("v0.13.1"), null);
  assert.equal(readPathIndex("v999.0.0"), null);
  assert.equal(readPathIndex("../v0.19.0"), null);
  assert.deepEqual(readFileSync("public/schema-paths.json"),
    readFileSync(`public/schema-paths/${latestVersion()}.json`));
});

test("browser tools keep queries local and never use current rules for older releases", async t => {
  const latest = latestVersion();
  const requests = [];
  t.mock.method(globalThis, "fetch", async url => {
    requests.push(url);
    if (url.startsWith("/schema-paths/")) return Response.json(JSON.parse(readFileSync("public" + url)));
    return Response.json([{slug: "person", title: "Person", fields: ["employer"], summary: "", pillar: "people"}]);
  });
  const tools = new Map();
  const manager = { registerTool: tool => tools.set(tool.name, tool) };
  await register(manager, latest, true);
  assert.equal(tools.size, 2);
  assert.equal(requests.length, 0);
  const resolve = tools.get("resolve_corpospec_path");
  const search = tools.get("search_corpospec_schemas");
  const result = async response => JSON.parse((await response).content[0].text);
  assert.equal((await result(resolve.execute({ path: "people/team/sample.yaml" }))).match.slug, "person");
  assert.equal((await result(resolve.execute({ path: "other/extra.yaml" }))).match, null);
  await assert.rejects(resolve.execute({ path: "people/team/sample.md" }), /Markdown/);
  assert.equal((await result(search.execute({ query: "employer" }))).results[0].slug, "person");
  await assert.rejects(search.execute({ query: " " }));
  assert.deepEqual(requests, [`/schema-paths/${latest}.json`, `/schemas/${latest}/search.json`]);
  tools.clear();
  await register(manager, "v0.18.2", true);
  const archived = tools.get("resolve_corpospec_path");
  const file = { path: "product/revisions/v2.yaml" };
  assert.equal((await result(archived.execute(file))).match.schema_url, site + "/schemas/v0.18.2/product.schema.json");
  assert.equal((await result(resolve.execute(file))).version, latest);
  assert.deepEqual(requests.slice(2), ["/schema-paths/v0.18.2.json"]);
  tools.clear();
  await register(manager, "v0.13.1", false);
  assert.deepEqual([...tools.keys()], ["search_corpospec_schemas"]);

  tools.clear();
  let version = "v0.18.2";
  await register(manager, () => version, true);
  const liveResolve = tools.get("resolve_corpospec_path");
  const liveSearch = tools.get("search_corpospec_schemas");
  const archivedResult = liveResolve.execute(file);
  version = "v0.19.0";
  assert.equal((await result(archivedResult)).match.slug, "product");
  assert.equal((await result(liveResolve.execute(file))).match.slug, "item-revision");
  version = "v0.18.2";
  assert.equal((await result(liveSearch.execute({ query: "person" }))).version, version);
  assert.equal(requests.at(-1), "/schemas/v0.18.2/search.json");
  const count = requests.length;
  for (version of ["", "../not-a-release"]) {
    await assert.rejects(liveResolve.execute(file), /available/);
    await assert.rejects(liveSearch.execute({ query: "person" }), /available/);
  }
  assert.equal(requests.length, count);
});

test("path lookups reject missing and mismatched releases without falling back", async t => {
  const requests = [];
  t.mock.method(globalThis, "fetch", async url => {
    requests.push(url);
    return requests.length === 1 ? new Response("", { status: 404 }) : Response.json(pathIndex);
  });
  await assert.rejects(fetchRules("../private"), /stable release/);
  await assert.rejects(fetchRules("v999.0.0"), /unavailable/);
  await assert.rejects(fetchRules("v999.0.0"), /unavailable/);
  assert.deepEqual(requests, ["/schema-paths/v999.0.0.json", "/schema-paths/v999.0.0.json"]);
});

test("guided evidence rejects stale scalar values, aliases, duplicate files and noncanonical indexes", () => {
  const company = examples.find(c => c.id === "acme");
  const steps = evidenceTours.acme.steps;
  const first = steps[0];
  const last = steps.at(-1);
  assert.throws(() => resolveTour([{ ...first, expect: String(first.expect) }], company), /Review/);
  assert.throws(() => resolveTour([{ ...first, expect: 351 }], company), /Review/);
  assert.throws(() => resolveTour([{ ...first, path: "entity/acme-corp" }], company), /Missing/);
  assert.throws(() => resolveTour([first, first], company), /distinct/);
  assert.throws(() => resolveTour([{ ...last, field: "period_history[03].credit_pct_owed" }], company), /Invalid/);
  assert.throws(() => resolveTour([{ ...last, field: "period_history[99].credit_pct_owed" }], company), /Review/);
});
