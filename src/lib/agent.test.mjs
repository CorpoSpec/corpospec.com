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
import { pillarSamples } from "./pillar-samples.ts";
import { PILLARS, hasContext, latestVersion, listSlugs, listVersions, pillarForSlug, readPathIndex, readSchema } from "./schemas.ts";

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
    for (const step of entry.tour) {
      assert.ok(files.find((file) => file.path === step.path)?.schema_url);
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
  assert.equal(index.docs.pillars, site + "/guide/pillars/");
  for (const guide of [short, long]) assert.ok(guide.includes(index.docs.pillars));
  assert.equal(index.docs.lifecycle, site + "/guide/lifecycle/");
  assert.ok(short.includes(index.docs.lifecycle));
  assert.equal(index.docs.close, site + "/guide/close/");
  for (const guide of [short, long]) assert.ok(guide.includes(index.docs.close));
  assert.equal(index.docs.group_reporting, site + "/guide/group-reporting/");
  for (const guide of [short, long]) assert.ok(guide.includes(index.docs.group_reporting));
  for (const [key, path] of Object.entries({
    simulations: "/simulations/",
    financing: "/simulations/financing/",
    expansion: "/simulations/expansion/",
    consolidation: "/simulations/consolidation/",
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
  assert.ok(long.includes("name.full " + person.name.full));
  assert.ok(long.includes("employer " + person.employer));
  assert.ok(long.includes("legal_name " + company.legal_name));
  const makers = readSchema(forge.version, "bdr").properties.decision_makers;
  assert.equal(makers.items.type, "string");
  assert.equal(makers["x-corpospec-ref"], undefined);
  const annotation = readSchema(forge.version, process.schema).properties.owner["x-corpospec-ref"];
  assert.ok(annotation.includes(owner.schema));
  assert.equal(employer.schema, "entity");
  for (const record of [process, owner, employer]) assert.ok(long.includes(record.url));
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
  for (const version of ["v0.18.2", "v0.19.0"]) {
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
