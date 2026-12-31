import { searchCatalog, searchTours } from "./search.ts";
import { spawnSync } from "node:child_process";
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { load } from "js-yaml";
import { records, recordDigest } from "../../.github/example-records.mjs";
import { reviewDigest, reviewReports } from "../../.github/guide-reports.mjs";
import { argumentsFor, measuresFor, reviews } from "./review-cases.ts";
import redirects from "./example-redirects.json" with { type: "json" };
import { examples, samplesForSchema, relatedFiles, connections } from "./example.ts";
import { indexRecords, parseRecord } from "./record-links.ts";
import { GET as recordSearch } from "../pages/example/record-search.json.ts";
import { GET as tourSearch } from "../pages/example/tour-search.json.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  listVersions,
  listSlugs,
  listSlugsByPillar,
  latestVersion,
  readSchema,
  edgesForVersion,
  compareVersionsDesc,
} from "./schemas.ts";
import { alternatives, schemaChanges } from "./schema-changes.ts";
import { catalog, columns, constraints, diffReleases, schemaSummary, summary } from "./catalog.ts";
import { dollars, estimateRunway } from "./runway.ts";

test("the decisions on the homepage and why page agree with the public records", () => {
  const acme = examples.find(company => company.id === "acme");
  const record = key => load(acme.byPath.get(key).source);
  const company = record("entity/company");
  const alex = record("people/team/alex-chen");
  assert.equal(company.id, "entity/acme-corp");
  assert.equal(alex.id, "people/team/alex-chen");
  assert.equal(alex.role, "people/roles/ceo");
  assert.ok(company.founders.includes(alex.id));
  assert.equal(alex.name.full, "Alex Chen");
  assert.equal(alex.employer, company.id);
  assert.equal(record(alex.role).title, "Chief Executive Officer");
  const templates = record("product/features/templates");
  assert.equal(templates.name, "AI Templates");
  assert.equal(templates.status, "in-progress");
  const plan = record("market/campaigns/product-launch-q2");
  assert.equal(plan.status, "planned");
  assert.match(plan.description, /templates/);
  const states = readSchema(latestVersion(), "product-feature").$defs.FeatureStatus.oneOf;
  assert.ok(states.some(state => state.const === "live" && /generally available/i.test(state.description)));

  const actuals = record("financials/actuals/2026-03");
  const { cash_split, monthly_net_burn, runway_months, unrestricted_runway_months } = actuals.custom;
  assert.equal(actuals.currency, "USD");
  assert.equal(actuals.period.end, "2026-03-31");
  assert.equal(cash_split.operating + cash_split.restricted, actuals.balance_sheet.assets.cash_and_equivalents);
  assert.equal(monthly_net_burn, -actuals.cash_flow.operating);
  assert.equal(estimateRunway(actuals.balance_sheet.assets.cash_and_equivalents, monthly_net_burn), runway_months);
  assert.equal(estimateRunway(cash_split.operating, monthly_net_burn), unrestricted_runway_months);
  assert.equal(estimateRunway(cash_split.operating, monthly_net_burn + 50000), 15.31);
  assert.equal(cash_split.operating - 3 * (monthly_net_burn + 50000), 4_985_000);
  assert.match(actuals.custom.assumptions.find(a => a.id === "asm-collections").description, /through June/);
  const roastery = examples.find(company => company.id === "roastery");
  const allocation = roastery.byPath.get("governance/decisions/0002-holiday-reserve").source;
  assert.match(allocation, /60 kg a week/);
  assert.match(allocation, /two consecutive weekly counts leave more than 40 eligible bags/);
});

test("the campaign in the close guide matches Creator ACME’s sponsorship record", () => {
  const creator = examples.find(company => company.id === "creator-acme");
  const subject = "creator/sponsorships/2026-q3-pipeline-deal";
  const deal = load(creator.byPath.get(subject).source);
  assert.equal(deal.id, subject);
  assert.equal(deal.period.end, "2026-09-30");
  assert.equal(deal.associated_videos.length, 3);
  assert.match(deal.deliverables, /Three pre-roll integrations/);
  const payment = load(creator.byPath.get("financials/subledger/bank-transactions/pipelineco-q3").source);
  assert.equal(payment.booking_date, "2026-10-12");
  assert.equal(payment.amount * 100, 1_850_000);
  assert.equal(payment.currency, "USD");
  assert.deepEqual(deal.deal_value, { amount: payment.amount, currency: payment.currency });
});

test("runway calculations require available cash and a positive monthly outflow", () => {
  assert.equal(estimateRunway(0, 1000), 0);
  assert.equal(estimateRunway(1000, 300), 3.33);
  assert.equal(dollars(50000), "$50,000");
  for (const [cash, burn] of [[-1, 200], [NaN, 2], [1, 0], [1, -3], [1, Infinity]]) {
    assert.throws(() => estimateRunway(cash, burn), /Runway/);
  }
});

test("the order in the reference links to the local M42 offer", () => {
  const forge = examples.find(company => company.id === "forge");
  const order = forge.byPath.get("market/orders/cedar-bend");
  const ref = load(order.source).lines[0].offer;
  assert.equal(order.schema.slug, "trade-order");
  assert.equal(ref, "market/offers/m42");
  const offer = forge.byPath.get(ref);
  assert.equal(offer.path, ref + ".yaml");
  assert.equal(load(offer.source).id, ref);
  const line = readSchema(forge.version, order.schema.slug).$defs.TradeLine;
  assert.ok(line.properties.offer["x-corpospec-ref"].includes(offer.schema.slug));
});

test("reader summaries omit implementation history", () => {
  assert.equal(summary("A repository manifest (BDRs 0123, 0124)."), "A repository manifest");
  assert.equal(summary("An external contact per BDR 0123."), "An external contact");
  assert.equal(summary("A currency code (ISO 4217)."), "A currency code (ISO 4217)");
});

test("walkthrough summaries describe only fields present in that release", () => {
  const people = catalog(latestVersion()).find(row => row.slug === "person");
  assert.match(people.summary, /employer and role/);
  assert.equal(people.summary, schemaSummary("person", readSchema(latestVersion(), "person")));
  const older = { properties: { name: {}, email: {} }, description: "A contact. See the guide." };
  assert.equal(schemaSummary("person", older), "A contact");
  assert.equal(schemaSummary("new-type", older), "A contact");
});

test("sort versions numerically, stable before prerelease", () => {
  const versions = ["v0.9.9", "v0.10.0-beta.2", "v0.10.0", "v0.10.0-beta.10", "v0.10.0-alpha"];
  assert.deepEqual(versions.sort(compareVersionsDesc), [
    "v0.10.0",
    "v0.10.0-beta.10",
    "v0.10.0-beta.2",
    "v0.10.0-alpha",
    "v0.9.9",
  ]);
  assert.match(latestVersion(), /^v\d+\.\d+\.\d+$/);
});

test("every release exposes every slug and its root fields exactly once", () => {
  for (const v of listVersions()) {
    const slugs = listSlugs(v);
    const entries = catalog(v);
    assert.deepEqual(entries.map((row) => row.slug).sort(), slugs);
    assert.deepEqual(
      listSlugsByPillar(v)
        .flatMap((g) => g.slugs)
        .sort(),
      slugs,
    );
    for (const row of entries) {
      const schema = readSchema(v, row.slug);
      assert.deepEqual([...row.fields].sort(), Object.keys(schema.properties ?? {}).sort());
      assert.equal(row.required, schema.required?.length ?? 0);
    }
    for (const edge of edgesForVersion(v)) assert.ok(slugs.includes(edge.from) && slugs.includes(edge.to));
  }
});

test("exact slugs and titles take priority even when punctuation changes the target", () => {
  const rows = catalog("v0.19.0");
  assert.equal(searchCatalog(rows, "Security Control")[0].slug, "control");
  assert.equal(searchCatalog(rows, " SECURITY-CONTROL ")[0].slug, "security-control");
});

test("field matching and typed references lead to real records", () => {
  const data = catalog("v0.18.2");
  assert.equal(searchCatalog(data, "person")[0].slug, "person");
  assert.ok(searchCatalog(data, "functional currency").some((row) => row.slug === "entity"));
  assert.deepEqual(searchCatalog(data, "xyz___not_a_field_xyz"), []);
  assert.ok(
    edgesForVersion("v0.18.2").some(
      (e) => e.from === "person" && e.to === "entity" && e.label === "employer",
    ),
  );
  assert.equal(columns(readSchema("v0.18.2", "entity")).find((f) => f.name === "legal_name").required, true);
});

test("display nullability, constraints, definitions, and requiredness independently", () => {
  const schema = {
    properties: {
      x: { anyOf: [{ $ref: "#/$defs/Tag" }, { type: "null" }] },
      y: { type: "array", items: { $ref: "#/$defs/Tag" }, default: [] },
      z: { type: "integer", minimum: 0, maximum: 10 },
    },
    required: ["x"],
    $defs: { Tag: { enum: ["open", "closed"] } },
  };
  const [x, y, z] = columns(schema);
  assert.equal(x.required, true);
  assert.equal(x.type, "Tag | null");
  assert.equal(y.required, false);
  assert.equal(y.type, "Tag[]");
  assert.deepEqual(y.defs, ["Tag"]);
  assert.match(constraints(z.schema).join(" "), /0.*10/);
});

test("comparison ignores the changed release URL but identifies actual edits", () => {
  const delta = diffReleases("v0.18.2", "v0.18.1");
  assert.ok(delta.unchanged > 0);
  assert.equal(delta.added.length + delta.changed.length + delta.unchanged, listSlugs("v0.18.2").length);
  assert.equal(delta.removed.length + delta.changed.length + delta.unchanged, listSlugs("v0.18.1").length);
});

test("example links resolve through record IDs and preserve previous routes", () => {
  const acme = examples.find((example) => example.id === "acme");
  const company = acme.byPath.get("entity/company");
  const founder = acme.byPath.get("people/team/alex-chen");
  assert.ok(relatedFiles(acme, company).includes(founder));
  assert.ok(relatedFiles(acme, founder).includes(company));
  assert.equal(samplesForSchema("entity").length, examples.length);
  for (const sample of samplesForSchema("entity")) assert.equal(sample.path, "entity/company.yaml");
  const pages = examples.flatMap((example) => example.files.map((file) => file.href));
  assert.equal(new Set(pages).size, pages.length);
  for (const [from, to] of Object.entries(redirects)) {
    assert.ok(!pages.includes(from), from);
    assert.ok(pages.includes(to), to);
  }
});

test("company links carry exact source fields through nested records, arrays and decision metadata", () => {
  const graph = (id, path) => {
    const company = examples.find(example => example.id === id);
    return connections(company, company.byPath.get(path));
  };
  const fields = (edges, path) => edges.find(link => link.file.path === path)?.fields;
  const order = graph("forge", "market/orders/cedar-bend");
  assert.deepEqual(fields(order.outgoing, "market/offers/m42.yaml"), ["lines[0].offer"]);
  assert.deepEqual(fields(order.outgoing, "market/offers/wr80.yaml"), ["lines[1].offer"]);
  const lot = graph("forge", "operations/executions/ff-0507");
  assert.deepEqual(fields(lot.incoming, "metrics/observations/ff-0507.yaml"), ["evidence[0]"]);
  assert.deepEqual(fields(lot.outgoing, "operations/incidents/2026-05-07-reference-drift.yaml"), ["evidence[0]"]);
  const registry = graph("acme", "entity/jurisdiction/de");
  assert.deepEqual(fields(registry.outgoing, "legal/regulatory-filings/berlin-registration.yaml"),
    ["handelsregister.incorporation_filing"]);
  const group = graph("acme", "financials/consolidations/acme");
  assert.deepEqual(fields(group.outgoing, "entity/ownership/eu-subsidiary.yaml"), ["members[0].direct_ownership"]);
  const survey = graph("acme", "metrics/observations/january-response");
  assert.deepEqual(fields(survey.outgoing, "people/engagement/january-handoffs.yaml"), ["evidence[0]"]);
  const person = graph("acme", "people/team/alex-chen");
  assert.deepEqual(fields(person.outgoing, "entity/company.yaml"), ["employer"]);
  assert.deepEqual(fields(person.incoming, "entity/company.yaml"), ["founders[0]"]);
  const decision = graph("acme", "governance/decisions/0032-run-latency-check");
  // The decision_makers strings have no typed reference annotation.
  assert.equal(fields(decision.outgoing, "people/team/sarah-kim.yaml"), undefined);
  assert.deepEqual(fields(decision.outgoing, "governance/decisions/0029-incident-response.md"), ["related[0]"]);
  assert.equal(fields(decision.outgoing, "operations/incidents/2026-04-015-api-degradation.yaml"), undefined);
  assert.deepEqual(graph("acme", "brand/uses/launch-wordmark").artifacts, [
    { field: "evidence", reference: "brand/logos/acme-wordmark.svg" },
  ]);
  const roadmap = graph("acme", "product/roadmap/run-creation-reliability");
  const release = "operations/releases/server-1-8-0.yaml";
  assert.equal(roadmap.artifacts.find(a => a.field === "milestones[1].evidence_ref").file.path, release);
  assert.equal(fields(roadmap.outgoing, release), undefined);
});

test("every company has reciprocal links to local typed records, grouped once per destination", () => {
  for (const company of examples) {
    let edges = 0;
    for (const file of company.files) {
      const { outgoing, incoming, artifacts, local } = connections(company, file);
      for (const artifact of artifacts) {
        const match = company.files.find(other => other !== file && other.path === artifact.reference);
        assert.equal(artifact.file, match, artifact.field);
      }
      assert.deepEqual(relatedFiles(company, file), outgoing.map(edge => edge.file));
      if (!file.schema) assert.deepEqual([outgoing, incoming, artifacts, local], [[], [], [], []]);
      for (const edge of local) {
        assert.ok(!edge.file.schema && company.files.includes(edge.file));
        assert.ok(edge.fields.length);
      }
      for (const [links, inverse] of [[outgoing, "incoming"], [incoming, "outgoing"]]) {
        assert.equal(new Set(links.map(link => link.file)).size, links.length);
        for (const edge of links) {
          assert.notEqual(edge.file, file);
          assert.ok(edge.file.schema && company.files.includes(edge.file));
          assert.ok(edge.fields.length);
          assert.deepEqual([...new Set(edge.fields)], edge.fields);
          const reverse = connections(company, edge.file)[inverse].find(other => other.file === file);
          assert.deepEqual(reverse.fields, edge.fields);
        }
      }
      edges += outgoing.length;
    }
    assert.ok(edges > 0, company.id);
  }
});

test("the flexible leave policy remains a company file without a typed reverse link", () => {
  const company = examples.find(example => example.id === "acme");
  const policy = company.byPath.get("people/policies/flexible-leave");
  assert.equal(policy.schema, undefined);
  for (const employee of ["alex-chen", "erin-foster", "raj-patel"]) {
    const leave = company.byPath.get(`people/leave/${employee}-2026`);
    const links = connections(company, leave);
    assert.deepEqual(links.local, [{ file: policy, fields: ["policy"] }]);
    assert.ok(!links.outgoing.some(link => link.file === policy));
    assert.ok(!links.artifacts.some(item => item.field === "policy"));
  }
  assert.deepEqual(connections(company, policy).incoming, []);
});

test("static page props resolve by company and path even when cloned separately", () => {
  const [company, other] = examples;
  const file = company.byPath.get("entity/company");
  assert.deepEqual(connections(structuredClone(company), structuredClone(file)), connections(company, file));
  assert.throws(() => connections(other, file), /selected example company/);
});

test("only typed values in the active schema branch create links", () => {
  const row = (path, slug, body, schema = {}) => ({
    file: { path, schema: { slug, version: "fixture" } },
    value: parseRecord(path, body).value,
    schema,
  });
  const company = row("entity/company.yaml", "entity", '"id": "entity/with.dot" # alias');
  const person = row("people/team/owner.yaml", "person", "id: people/team/owner");
  const local = { file: { path: "company/local.yaml" }, value: { id: "company/alias" } };
  const entity = { "x-corpospec-ref": ["entity"] };
  const subject = row("example/subject.yaml", "sample", `
id: example/subject
owner: people/team/owner
reference: entity/with.dot
myself: example/subject
remote: other:entity/company
optional:
proof: entity/company
evidence: [entity/company, evidence/file, company/alias, other:entity/company]
receipt: https://example.com/receipt.pdf
policy: [company/alias, company/local]
people: entity/company
map:
  west.zone: { target: entity/with.dot }
  east: { target: entity/company }
memo: entity/company
custom: { identity: people/team/owner }
`, {
    properties: {
      id: { "x-corpospec-ref": ["self"] },
      owner: entity, // existing path, wrong target type
      reference: { allOf: [entity, entity] },
      myself: { "x-corpospec-ref": ["sample"] },
      remote: entity, optional: entity,
      proof: { "x-corpospec-ref": ["artefact"] },
      receipt: { "x-corpospec-ref": ["artefact"] },
      evidence: { type: "array", items: { type: "string" }, "x-corpospec-ref": ["entity", "artefact"] },
      policy: { type: "array", items: { type: "string" }, "x-corpospec-ref": ["policy-doc"] },
      people: { type: "array", items: { type: "string" }, "x-corpospec-ref": ["entity"] },
      map: { additionalProperties: { $ref: "#/$defs/Container" } },
      memo: { type: "string" },
    },
    $defs: { Container: { properties: { target: entity } } },
  });
  const sponsor = (kind) => row("creator/sponsorships/demo.yaml", "sponsorship",
    `sponsor: { kind: ${kind}, name: External, entity_id: entity/with.dot }`, readSchema("v0.19.0", "sponsorship"));
  const external = sponsor("external");
  const { links, byPath } = indexRecords([subject, person, external, company, local]);
  assert.equal(byPath.get("entity/with.dot"), company.file);
  assert.deepEqual(links.get(external.file.path).outgoing, []);
  assert.deepEqual(links.get(subject.file.path).outgoing, [{
    file: company.file, fields: ["reference", "evidence[0]", 'map["west.zone"].target', "map.east.target"],
  }]);
  assert.deepEqual(links.get(subject.file.path).artifacts, [
    { field: "proof", reference: "entity/company" },
    { field: "evidence[1]", reference: "evidence/file" },
    { field: "evidence[2]", reference: "company/alias" },
    { field: "receipt", reference: "https://example.com/receipt.pdf" },
  ]);
  assert.deepEqual(links.get(subject.file.path).local, [
    { file: local.file, fields: ["policy[0]", "policy[1]"] },
  ]);
  const internal = sponsor("entity_ref");
  assert.deepEqual(indexRecords([company, internal]).links.get(internal.file.path).outgoing, [
    { file: company.file, fields: ["sponsor.entity_id"] },
  ]);
});

test("inline source positions distinguish typed fields from identical text and Markdown prose", () => {
  const file = { path: "governance/decisions/demo.md", schema: { slug: "bdr" } };
  const source = [
    "---", "note: entity/company", "refs: [entity/company, 'entity/company']",
    "map: { west.zone: \"entity/company\" }", "custom: entity/company", "---", "entity/company",
  ].join("\r\n");
  const entity = { "x-corpospec-ref": ["entity"] };
  const schema = { properties: {
    refs: { type: "array", items: entity },
    map: { additionalProperties: entity },
  } };
  const company = { file: { path: "entity/company.yaml", schema: { slug: "entity" } } };
  const subject = { file, schema, ...parseRecord(file.path, source) };
  const { inline, outgoing } = indexRecords([company, subject]).links.get(file.path);
  const positions = [...source.matchAll(/entity\/company/g)].map(match => match.index);
  assert.deepEqual([...inline.keys()], positions.slice(1, 4));
  assert.deepEqual(outgoing[0].fields, ["refs[0]", "refs[1]", 'map["west.zone"]']);

  const indirect = parseRecord(file.path, [
    "---", "note: &name entity/company", "refs:", "  - *name", "  - >-", "    entity/company", "---",
  ].join("\n"));
  const panel = indexRecords([company, { file, schema, ...indirect }]).links.get(file.path);
  assert.deepEqual(panel.outgoing[0].fields, ["refs[0]", "refs[1]"]);
  assert.equal(panel.inline.size, 0);
});

test("aliases come from the root of one document and cannot shadow other aliases or paths", () => {
  const record = (path, content) => ({ file: { path }, value: parseRecord(path, content)?.value });
  const first = record("a/a.yaml", "id: a/alias");
  const duplicate = record("b/b.yaml", "{id: a/alias}");
  const shadow = record("a/alias.yaml", "id: other/alias");
  for (const other of [duplicate, shadow]) {
    assert.throws(() => indexRecords([first, other]), /Ambiguous/);
    assert.throws(() => indexRecords([other, first]), /Ambiguous/);
  }
  const note = record("governance/journal/note.md", "id: a/alias");
  const decision = record("governance/decisions/test.md", "---\r\nid: a/real\r\n---\r\nid: a/alias\n");
  const child = record("b/b.yaml", "child:\n  id: a/alias");
  const { byPath } = indexRecords([first, note, decision, child]);
  assert.equal(byPath.get("a/alias"), first.file);
  assert.equal(byPath.get("a/real"), decision.file);
  assert.throws(() => parseRecord("bad.yaml", "id: a/b\nid: c/d"), /Map keys must be unique/);
  assert.throws(() => parseRecord("governance/decisions/test.md", "Body\n---\nid: a/fake\n---"), /metadata/);
});

test("company questions and every step are searchable without loading record contents", async () => {
  const rows = await tourSearch().json();
  for (const { label, question, href, tour } of examples) {
    assert.equal(searchTours(rows, question)[0]?.href, href, question);
    for (const { label: step, sample } of tour) {
      assert.ok(searchTours(rows, step).some(match => match.href === sample.href), step);
      assert.equal(searchTours(rows, label + " " + step)[0]?.href, sample.href, label + " " + step);
    }
  }
  for (const [q, path] of [
    ["PipelineCo", "/example/creator-acme/"], ["Mill House", "/example/studio/"],
    ["cafe price", "/example/roastery/"], ["May's 12000", "/example/relay/"],
    ["quality check", "/example/forge/"],
  ]) assert.ok(searchTours(rows, q).some(hit => hit.href.startsWith(path)), q);
  assert.deepEqual(searchTours(rows, "entity/acme-corp"), []);
  assert.deepEqual(searchTours(rows, "?"), []);
  for (const row of rows) for (const step of row.steps) {
    assert.deepEqual(Object.keys(step).sort(), ["href", "label"]);
  }
});

test("the public record search finds declared IDs even when paths differ", async () => {
  const rows = await recordSearch().json();
  assert.deepEqual(rows.map(row => row.company), examples.map(example => example.id));
  assert.equal(rows.find(row => row.company === "acme").aliases["entity/company.yaml"], "entity/acme-corp");
  for (const { company, paths, aliases } of rows) {
    const example = examples.find(item => item.id === company);
    for (const path of paths) {
      const stem = path.replace(/\.(yaml|md)$/, "");
      const id = aliases[path] ?? stem;
      assert.equal(example.byPath.get(id)?.path, path);
    }
    for (const [id, file] of example.byPath) {
      if (id !== file.path.replace(/\.(yaml|md)$/, "")) assert.equal(aliases[file.path], id);
    }
  }
});

test("every company has a guided case and uses the latest stable schemas", () => {
  const folders = readdirSync("content/examples", { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name);
  assert.deepEqual(examples.map((example) => example.id).sort(), folders.sort());
  const version = latestVersion();
  const businessTypes = new Set();
  for (const company of examples) {
    const entity = load(company.byPath.get("entity/company").source);
    businessTypes.add(entity.business_type);
    const manifest = load(company.byPath.get("manifest").source);
    assert.equal(company.version, version);
    assert.equal(manifest.corpospec_version, version.slice(1));
    assert.equal(manifest.schema_version, version.slice(1));
    assert.ok(company.tour.length >= 3);
    const pillars = new Set();
    for (const file of company.files) {
      if (!file.schema) {
        if (file.name.endsWith(".yaml")) assert.match(file.source, /^# Company-specific record\./);
        assert.doesNotMatch(file.source, /yaml-language-server:/);
        continue;
      }
      const schema = readSchema(version, file.schema.slug);
      assert.ok(schema, file.path);
      if (schema["x-corpospec-pillar"] !== "root") pillars.add(schema["x-corpospec-pillar"]);
      if (file.name.endsWith(".yaml")) {
        assert.equal(file.source.split("\n")[0], "# yaml-language-server: $schema=" + schema.$id);
      }
    }
    assert.deepEqual(pillars, new Set(manifest.pillars), company.id);
  }
  assert.ok(businessTypes.size >= 8);
});

function exampleSyncFixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "corpospec-examples-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const upstream = join(cwd, "standard");
  const script = resolve(".github/examples.mjs");
  const sync = (...flags) =>
    spawnSync(process.execPath, ["--experimental-strip-types", script, upstream, ...flags], {
      cwd,
      encoding: "utf8",
    });
  const site = join(cwd, "content/examples");
  mkdirSync(site, { recursive: true });
  for (const { id, byPath } of examples) {
    const folder = join(upstream, "examples", id);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "manifest.yaml"), byPath.get("manifest").source);
    writeFileSync(join(folder, "decision.md"), "Initial decision\n");
  }
  const registry = {
    format_version: 1,
    version: latestVersion(),
    rules: [
      { slug: "manifest", kind: "singleton", path: "manifest" },
      { slug: "person", kind: "collection", path: "people/team/" },
      { slug: "entity", kind: "prefix", path: "entity/company" },
    ],
  };
  const release = join(cwd, "public/schemas", registry.version);
  mkdirSync(release, { recursive: true });
  for (const { slug } of registry.rules) writeFileSync(join(release, slug + ".schema.json"), "{}");
  const source = join(upstream, "schema-paths.json");
  const mirror = join(cwd, "public/schema-paths.json");
  writeFileSync(source, JSON.stringify(registry, null, 2) + "\n");
  return { upstream, site, sync, registry, source, mirror, snapshots: join(cwd, "public/schema-paths") };
}

test("the freshness check detects changes between releases without editing either tree", (t) => {
  const { upstream, site, sync, source, mirror } = exampleSyncFixture(t);
  const initial = sync();
  assert.equal(initial.status, 1);
  assert.match(initial.stderr, /schema-paths\.json/);
  assert.equal(existsSync(mirror), false);
  const written = sync("--write");
  assert.equal(written.status, 0, written.stderr);
  assert.equal(sync().status, 0);
  const originalBytes = readFileSync(source, "utf8");
  assert.equal(readFileSync(mirror, "utf8"), originalBytes);
  writeFileSync(mirror, originalBytes.trimEnd());
  const stale = sync();
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /schema-paths\.json/);
  assert.equal(readFileSync(mirror, "utf8"), originalBytes.trimEnd());
  assert.equal(readFileSync(source, "utf8"), originalBytes);
  assert.equal(sync("--write").status, 0);
  assert.equal(readFileSync(mirror, "utf8"), originalBytes);
  for (const name of ["decision.md", "manifest.yaml"]) {
    const file = join(site, "acme", name);
    const original = readFileSync(file, "utf8");
    const changed = name.endsWith(".yaml")
      ? original.replace("acme-corp", "acme-updated")
      : "Revised decision\n";
    writeFileSync(file, changed);
    const check = sync();
    assert.equal(check.status, 1);
    assert.ok(check.stderr.includes(join("acme", name)));
    assert.equal(readFileSync(file, "utf8"), changed);
    assert.equal(readFileSync(join(upstream, "examples", "acme", name), "utf8"), original);
    assert.equal(sync("--write").status, 0);
    assert.equal(readFileSync(file, "utf8"), original);
  }
  writeFileSync(join(site, "acme", "retired.yaml"), "old: true\n");
  const removal = sync("--write");
  assert.equal(removal.status, 1);
  assert.match(removal.stderr, /retired\.yaml/);
});

test("sync checks every company asset and keeps flow programs outside the mirror", (t) => {
  const { upstream, site, sync } = exampleSyncFixture(t);
  const bytes = Buffer.from([0, 0xff, 0, 0x7f]);
  const file = join(site, "forge", "mark.svg");
  writeFileSync(join(upstream, "examples/forge", "mark.svg"), bytes);
  mkdirSync(join(upstream, "examples/flows"));
  writeFileSync(join(upstream, "examples/flows", "plan.json"), "{}");
  assert.equal(sync("--write").status, 0);
  assert.deepEqual(readFileSync(file), bytes);
  assert.equal(existsSync(join(site, "flows")), false);
  writeFileSync(file, "changed");
  assert.equal(sync().status, 1);
  writeFileSync(file, bytes);
  writeFileSync(join(site, "forge", "extra.ttf"), bytes);
  assert.equal(sync().status, 1);
});

test("sync preserves each release's path rules before advancing the latest alias", (t) => {
  const { sync, registry, source, mirror, snapshots } = exampleSyncFixture(t);
  const snapshot = join(snapshots, registry.version + ".json");
  const original = readFileSync(source);
  assert.equal(sync("--write").status, 0);
  assert.deepEqual(readFileSync(snapshot), original);
  const prior = join(snapshots, "v0.1.0.json");
  const priorBytes = JSON.stringify({ ...registry, version: "v0.1.0" });
  writeFileSync(mirror, priorBytes);
  assert.match(sync("--write").stderr, /Preserve the reviewed path rules/);
  assert.equal(readFileSync(mirror, "utf8"), priorBytes);
  writeFileSync(prior, priorBytes);
  assert.equal(sync("--write").status, 0);
  assert.deepEqual(readFileSync(mirror), original);
  assert.equal(readFileSync(prior, "utf8"), priorBytes);
  writeFileSync(source, JSON.stringify({ ...registry, rules: registry.rules.toReversed() }));
  assert.match(sync("--write").stderr, /Published path rules changed/);
  assert.deepEqual(readFileSync(snapshot), original);
  assert.deepEqual(readFileSync(mirror), original);
  writeFileSync(source, original);
  rmSync(snapshot);
  assert.match(sync().stderr, /schema-paths\//);
  symlinkSync(source, snapshot);
  assert.equal(sync("--write").status, 1);
});

test("sync checks the registry before writing any examples and rejects symlinks", (t) => {
  const { upstream, site, sync, registry, source, mirror } = exampleSyncFixture(t);
  const original = readFileSync(source);
  assert.equal(sync("--write").status, 0);
  writeFileSync(join(upstream, "examples/acme/decision.md"), "Updated decision\n");
  for (const change of [
    { version: "v999.0.0" },
    { format_version: 2 },
    { rules: [] },
    { rules: [{ slug: "person", kind: "collection", path: "../people/" }] },
    { rules: [{ slug: "person", kind: "unknown", path: "people/" }] },
    { rules: [{ slug: "unpublished", kind: "collection", path: "people/" }] },
  ]) {
    writeFileSync(source, JSON.stringify({ ...registry, ...change }));
    const invalid = sync("--write");
    assert.equal(invalid.status, 1, JSON.stringify(change));
    assert.match(invalid.stderr, /schema-paths\.json/);
    assert.deepEqual(readFileSync(mirror), original);
  }
  rmSync(source);
  assert.equal(sync("--write").status, 1);
  symlinkSync(mirror, source);
  assert.equal(sync("--write").status, 1);
  rmSync(source);
  writeFileSync(source, original);
  rmSync(mirror);
  symlinkSync(source, mirror);
  assert.equal(sync("--write").status, 1);
  assert.equal(readFileSync(join(site, "acme/decision.md"), "utf8"), "Initial decision\n");
  assert.deepEqual(readFileSync(source), original);
});

test("sample invoices reconcile with the matching receipts and disbursements", () => {
  const cents = (value) => Math.round(value * 100);
  for (const company of examples) {
    for (const file of company.files) {
      if (!["invoice-issued", "invoice-received"].includes(file.schema?.slug)) continue;
      const invoice = load(file.source);
      const total = invoice.lines.reduce(
        (sum, line) => sum + cents(line.total_net) + cents(line.vat_amount),
        0,
      );
      assert.equal(total, cents(invoice.total_gross), file.path);
      let paid = 0;
      for (const payment of invoice.payments ?? []) {
        const bankFile = company.byPath.get(payment.bank_transaction);
        assert.equal(bankFile?.schema?.slug, "bank-transaction", file.path);
        const transaction = load(bankFile.source);
        assert.ok(transaction.reconciled_to.includes(invoice.id), file.path);
        assert.equal(transaction.currency, invoice.currency, file.path);
        const sign = file.schema.slug === "invoice-issued" ? 1 : -1;
        assert.equal(cents(transaction.amount), sign * cents(payment.amount), file.path);
        paid += cents(payment.amount);
      }
      if (invoice.status === "paid") assert.equal(paid, total, file.path);
    }
  }
});

test("creator monthly accounts match the individual revenue streams", () => {
  const creator = examples.find((company) => company.id === "creator-acme");
  const streams = creator.files
    .filter((file) => file.schema?.slug === "revenue-stream")
    .flatMap((file) => load(file.source).monthly_amounts);
  for (const file of creator.files.filter((file) => file.schema?.slug === "financial-model")) {
    const model = load(file.source);
    const entries = streams.filter((item) => item.month === model.period.start);
    const receipts = entries.reduce((sum, item) => sum + Math.round(100 * item.amount.amount), 0);
    assert.equal(receipts, Math.round(100 * model.income_statement.revenue), file.path);
  }
});

test("nested references preserve the type name and sentinels never become schemas", () => {
  const edges = edgesForVersion("v0.18.2");
  assert.ok(
    edges.some(
      (e) => e.from === "person" && e.to === "contract" && e.label === "PersonCustom.employment_contract",
    ),
  );
  assert.ok(edges.some((e) => e.from === "entity" && e.to === "entity"));
  assert.ok(!edges.some((e) => ["self", "artefact"].includes(e.to)));
  const [map] = columns({
    properties: { aliases: { type: "object", additionalProperties: { $ref: "#/$defs/Alias" } } },
  });
  assert.equal(map.type, "map<string, Alias>");
  assert.deepEqual(map.defs, ["Alias"]);
});

test("v0.19.0 adds typed evidence", () => {
  const release = "v0.19.0";
  const delta = diffReleases(release, "v0.18.2");
  assert.equal(delta.added.length, 26);
  assert.equal(delta.removed.length, 0);
  assert.equal(listSlugs(release).length, 191);
  const edges = edgesForVersion(release);
  for (const [from, to] of [["company-model", "entity"], ["settlement", "bank-transaction"], ["execution", "trade-order"], ["publication", "brand-use"]]) {
    assert.ok(edges.some((e) => e.from === from && e.to === to), from + " to " + to);
  }
});

test("v0.20.0 preserves the catalog and connects seven new record types to examples", () => {
  const release = "v0.20.0";
  const delta = diffReleases(release, "v0.19.0");
  assert.deepEqual(delta.removed, []);
  assert.deepEqual(delta.added, ["customer-return", "mcp-server", "performance-review-cycle",
    "service-series", "subscription", "training-completion", "workforce-entry"]);
  assert.equal(delta.changed.length, 34);
  const rows = catalog(release);
  assert.equal(rows.length, 198);
  const edges = edgesForVersion(release);
  for (const slug of delta.added) {
    const first = searchCatalog(rows, slug)[0];
    assert.equal(first.slug, slug);
    assert.ok(first.summary.length > 35, slug);
    assert.ok(edges.some(edge => edge.from === slug), slug);
    assert.ok(samplesForSchema(slug).length, slug);
  }
  assert.equal(rows.find(row => row.slug === "mcp-server").title, "MCP Server");
});

test("the v0.21.0 upgrade distinguishes structural changes from revised descriptions", () => {
  const current = "v0.21.0", previous = "v0.20.0";
  const delta = diffReleases(current, previous);
  assert.deepEqual(delta.added, []);
  assert.deepEqual(delta.removed, []);
  assert.equal(delta.changed.length, 81);
  assert.equal(delta.unchanged, 117);
  const structure = (version, slug) => JSON.stringify(readSchema(version, slug),
    (key, value) => key === "$id" || key === "description" ? undefined : value);
  const structural = delta.changed.filter(slug => structure(current, slug) !== structure(previous, slug));
  assert.deepEqual(structural.sort(), ["consolidation", "entity", "jurisdiction-de", "metric", "metric-observation", "role"]);
  for (const slug of delta.changed) {
    assert.ok(schemaChanges(readSchema(previous, slug), readSchema(current, slug)).length, slug);
  }
});

test("the ACME survey review selects only the aggregate reading and reproduces participation", () => {
  const company = examples.find(example => example.id === "acme");
  const observations = company.files.filter(file => file.schema?.slug === "metric-observation")
    .map(file => load(file.source));
  assert.equal(observations.length, 4);
  assert.equal(observations.filter(row => row.calculation == null).length, 3);
  const response = observations.find(row => row.calculation === "survey_response_rate");
  assert.equal(response.id, "metrics/observations/january-response");
  assert.deepEqual(response.evidence, ["people/engagement/january-handoffs"]);
  const survey = load(company.byPath.get(response.evidence[0]).source);
  assert.deepEqual([survey.response_count, survey.population_size], [30, 38]);
  assert.deepEqual(response.value, { units: 7895, scale: 2, unit: "percentage" });
  assert.equal(Math.round(survey.response_count * 10000 / survey.population_size), response.value.units);
});

test("the guide digest detects renamed or edited files regardless of traversal order", () => {
  const files = [["one.yaml", "value: one"], ["two.md", "notes"]];
  const digest = recordDigest(files);
  assert.equal(recordDigest(files.toReversed()), digest);
  assert.notEqual(recordDigest([files[0], ["two.md", "new notes"]]), digest);
  assert.notEqual(recordDigest([files[0], ["other.md", "notes"]]), digest);
});

test("the guides agree with the CLI reports for each example company", async () => {
  const { comparisons } = await import("./pillar-plans.ts");
  const reports = JSON.parse(readFileSync(new URL("./guide-reports.json", import.meta.url), "utf8"));
  const { revision } = JSON.parse(readFileSync(new URL("./simulation-data.json", import.meta.url), "utf8"));
  assert.equal(reports.revision, revision, "Refresh guide reports with the pinned CLI");
  assert.equal(reports.examples_sha256, recordDigest(records(resolve("content/examples"))),
    "Refresh the guide reports with pnpm simulations:check ../corpospec --write");
  const { usage } = reports;
  assert.equal(usage.schemas, listSlugs(latestVersion()).length);
  const typed = examples.flatMap(company => company.files.flatMap(file => file.schema ? [file.schema.slug] : []));
  assert.equal(examples.flatMap(company => company.files).length, 1038);
  assert.equal(typed.length, 993);
  assert.deepEqual(usage, { schemas: 198, schemas_used: 198, fields: 4826, fields_used: 3670 });
  assert.equal(usage.schemas_used, new Set(typed).size);
  assert.ok(usage.fields_used > 0 && usage.fields_used <= usage.fields);
  assert.equal(comparisons.length, 15);
  const entries = comparisons.flatMap((group) => group.companies);
  assert.deepEqual(Object.keys(reports.companies).sort(), examples.map(c => c.id).sort());
  for (const { id } of examples) {
    const rows = entries.filter(row => row.key === id);
    assert.equal(rows.length, comparisons.length);
    assert.deepEqual(reports.companies[id], {
      requirements: rows.reduce((total, row) => total + row.requirements, 0),
      records: rows.reduce((total, row) => total + row.records, 0),
    }, id);
  }
  const plant = entries.find(row => row.key === "forge" && row.pillar === "operations");
  assert.equal(plant.requirements, reports.operations.checks);
  assert.ok(entries.some((r) => r.key === "roastery" && r.pillar === "operations" && r.mode === "outsourced"));
  assert.ok(entries.every((r) => r.mode !== "maintained" || (r.requirements > 0 && r.records > 0)));
});

test("the pillar guide cites each declaration, its typed references and all candidate files", async () => {
  const { comparisons, requirementFieldHref } = await import("./pillar-plans.ts");
  const { qualifying } = JSON.parse(readFileSync(new URL("./guide-reports.json", import.meta.url), "utf8"));
  const entries = comparisons.flatMap(group => group.companies);
  const rules = entries.flatMap(row => row.rules);
  assert.equal(entries.length, 120);
  assert.equal(rules.length, 207);
  assert.equal(rules.flatMap(rule => rule.fields).length, 474);
  assert.equal(rules.flatMap(rule => rule.candidates).length, 499);
  assert.equal(entries.filter(row => !row.rules.length).length, 34);
  const citation = (file, name = file.name) => ({ name, href: file.href + "#files", schema: file.schema.slug });
  for (const company of examples) {
    const model = company.byPath.get("governance/model");
    const { pillars } = load(model.source);
    for (const row of entries.filter(entry => entry.key === company.id)) {
      const { owner, provider, requirements = [] } = pillars.find(plan => plan.pillar === row.pillar);
      const counts = qualifying[company.id][row.pillar];
      assert.equal(row.href, model.href + "#files");
      assert.deepEqual(row.owner, owner ? citation(company.byPath.get(owner)) : null);
      assert.deepEqual(row.provider, provider ? citation(company.byPath.get(provider)) : null);
      assert.equal(row.rules.length, requirements.length);
      assert.equal(counts.length, requirements.length);
      for (const [i, { schema, minimum, fields = [], entity = null }] of requirements.entries()) {
        const definition = readSchema(company.version, schema);
        assert.equal(definition["x-corpospec-pillar"], row.pillar);
        const variant = schema === "metric-snapshot" && (fields.includes("period") ? "MetricMonth" : "MetricSample");
        const prefix = variant ? variant + "." : "";
        const anchors = columns(variant ? definition.$defs[variant] : definition).map(({ name }) => name);
        for (const path of fields) {
          const first = path.split(".")[0];
          assert.ok(anchors.includes(first), path);
          assert.equal(requirementFieldHref(row.rules[i], path), row.rules[i].schemaHref + "#field-" + prefix + first);
        }
        const matching = company.files.filter(file => {
          if (file.schema?.slug !== schema) return false;
          if (!entity) return true;
          const record = load(file.source);
          return record[schema === "entity" ? "id" : "entity"] === entity;
        });
        const unique = new Set(matching.map(file => file.name)).size === matching.length;
        const candidates = matching.map(file => citation(file, unique ? file.name : file.path));
        assert.deepEqual(row.rules[i], {
          schema, minimum, fields, entity, schemaHref: `/schemas/${company.version}/${schema}/`, candidates,
        });
        assert.ok(Number.isSafeInteger(counts[i]) && minimum <= counts[i] && counts[i] <= candidates.length);
        if (company.id === "studio" && schema === "bank-transaction") {
          assert.deepEqual([counts[i], candidates.length], [2, 4], "Keep nonqualifying candidates visible");
        }
      }
    }
  }
});

test("pillar citations use exact entity IDs and only published field paths", async () => {
  const { inspectRequirement, requirementFieldHref } = await import("./pillar-plans.ts");
  const acme = examples.find(company => company.id === "acme");
  const rule = { schema: "entity", minimum: 1, entity: "entity/acme-corp" };
  const parent = inspectRequirement(acme, rule);
  assert.deepEqual(parent.candidates.map(c => c.name), ["company.yaml"]);
  assert.throws(() => requirementFieldHref(parent, "legal_name"), /declared requirement field/);
  // The parent holds the subsidiary. The ownership record's literal scope is the subsidiary.
  assert.deepEqual(inspectRequirement(acme, { ...rule, schema: "ownership-link" }).candidates, []);
  for (const entity of ["entity/company", "people/roles/ceo", "entity/unknown"]) {
    assert.throws(() => inspectRequirement(acme, { ...rule, entity }), /declared entity ID/);
  }
  assert.throws(() => inspectRequirement(acme, { ...rule, schema: "../entity" }), /published schema/);
  for (const path of ["lines.0.net", "lines.net.unknown", "lines..net", "toString"]) {
    assert.throws(() => inspectRequirement(acme, { schema: "trade-order", minimum: 1, fields: [path] }),
      /published fields/);
  }
});

test("duplicate candidate filenames retain the correct path and link", async () => {
  const { inspectRequirement } = await import("./pillar-plans.ts");
  const acme = examples.find(company => company.id === "acme");
  const files = ["north", "south"].map(branch => ({
    ...acme.byPath.get("entity/company"), name: "company.yaml", path: `entity/${branch}/company.yaml`,
    href: `/example/acme/entity/${branch}/company/`,
  }));
  const rule = inspectRequirement({ ...acme, files }, { schema: "entity", minimum: 1 });
  assert.deepEqual(rule.candidates, files.map(file => ({
    name: file.path, schema: "entity", href: file.href + "#files",
  })));
});

test("the report guide uses one measured plan per company and links every question to a typed file", () => {
  const { cases_sha256, measures } = JSON.parse(readFileSync(new URL("./guide-reports.json", import.meta.url)));
  assert.equal(cases_sha256, reviewDigest(), "Refresh the reviewed commands and results together");
  assert.deepEqual(Object.keys(measures), examples.map(company => company.id));
  assert.equal(Object.values(measures).reduce((sum, plan) => sum + plan.checks, 0), 89);
  assert.equal(reviews.filter(row => row.expect.passed === false).length, 9);
  assert.equal(reviews.length, 29);
  assert.equal(new Set(reviews.map(row => row.report)).size, 18);
  const commands = new Set();
  for (const company of examples) {
    const plan = measures[company.id];
    assert.ok(plan.start <= plan.end && plan.end <= plan.as_of && plan.checks > 0);
    commands.add(measuresFor(company.id).join(" "));
    assert.ok(reviews.some(row => row.company === company.id));
  }
  for (const row of reviews) {
    const args = argumentsFor(row.company, row.report, row.options);
    const company = examples.find(company => company.id === row.company);
    assert.ok(company.byPath.get(row.record)?.schema, row.record);
    assert.ok(Object.keys(row.expect).length > 1);
    assert.ok(args.every(token => /^[a-z0-9][a-z0-9./-]*$|^--[a-z-]+$|^\.$/.test(token)));
    if (typeof row.expect.passed === "boolean") assert.equal(args.includes("--check"), row.expect.passed);
    commands.add(args.join(" "));
  }
  assert.equal(commands.size, reviews.length + examples.length);
  const dispute = reviews.filter(row => row.company === "fieldwork" && row.report === "confirmations");
  assert.deepEqual(dispute.map(row => row.expect["readings.0.state"]), ["contradicted", "confirmed"]);
  assert.ok(dispute.every(row => row.expect.source_checks === true));
  const payroll = reviews.filter(row => row.company === "acme" && row.report === "population");
  assert.deepEqual(payroll.map(row => row.expect.passed), [true, false]);
  const acme = examples.find(company => company.id === "acme");
  const batch = load(acme.byPath.get(payroll[1].record).source);
  assert.equal(batch.recipient_count, 47);
  assert.equal(payroll[1].expect["comparisons.0.matched"] + payroll[1].expect["comparisons.0.control.short"],
    batch.recipient_count);
});

test("guide generation fails when a hold disappears or a cited output field goes missing", () => {
  const first = reviews[0];
  assert.equal(first.expect.passed, false);
  for (const change of [{ passed: true }, { observed_days: undefined }]) {
    assert.throws(() => reviewReports(() => ({ ...first.expect, ...change })),
      error => error.message.includes(first.question));
  }
});

test("release comparisons separate field requirements, definitions and document constraints", () => {
  const prior = readSchema("v0.19.0", "stakeholder");
  const current = readSchema("v0.20.0", "stakeholder");
  const rows = schemaChanges(prior, current);
  assert.ok(rows.some(row => row.name === "person" && row.before === "Required" && row.rules.includes("required")));
  assert.ok(rows.some(row => row.name === "oneOf" && row.kind === "Document"));
  assert.ok(rows.some(row => row.name === "organization" && row.status === "Added"));
  assert.deepEqual(alternatives(current), {
    exclusive: true, sets: [["person"], ["organization"], ["organization_name"]],
  });
  assert.equal(alternatives(prior), null);
  assert.equal(alternatives({properties:{a:{}}, anyOf:[{required:["a"]}, {const:false}]}), null);
  assert.equal(alternatives({properties:{a:{}}, oneOf:[{required:["missing"]}]}), null);
  assert.deepEqual(schemaChanges(prior, {...prior, $id:"replacement"}), []);
  const drop = schemaChanges({properties: {x:{}}, $defs: {Y: {enum:["sensitive-value"]}}}, {});
  assert.deepEqual(drop.map(row => [row.status, row.kind]), [["Removed","Field"], ["Removed","Definition"]]);
  assert.ok(!JSON.stringify(drop).includes("sensitive-value"));
  for (const slug of diffReleases("v0.20.0", "v0.19.0").changed) {
    const changes = schemaChanges(readSchema("v0.19.0", slug), readSchema("v0.20.0", slug));
    assert.ok(changes.length, slug);
  }
});

test("the guide pins the installer and example archive to one release", async () => {
  const { instructions } = await import("./installation.ts");
  const tag = "v1.2.3";
  const revision = "a".repeat(40);
  const release = {
    format_version: 1, version: "1.2.3", commit: revision,
    assets: { "install.sh": "1".repeat(64), "corpospec-examples-v1.2.3.tar.gz": "2".repeat(64) },
  };
  const { install, examples } = instructions(tag, revision, release);
  assert.ok(install.includes("/releases/download/v1.2.3/install.sh"));
  assert.ok(install.includes("1".repeat(64)));
  assert.ok(install.includes("--version 1.2.3"));
  assert.ok(examples.includes("/releases/download/v1.2.3/corpospec-examples-v1.2.3.tar.gz"));
  assert.ok(examples.includes("2".repeat(64)));
  assert.doesNotMatch(install + examples, /cargo |git clone/);
  assert.throws(() => instructions(tag, revision));
  assert.throws(() => instructions(tag, "b".repeat(40), release));
  assert.throws(() => instructions(tag, revision, { ...release, version: "1.2.4" }));
  assert.throws(() => instructions(tag, revision, { ...release, assets: { "install.sh": "invalid" } }));
});
