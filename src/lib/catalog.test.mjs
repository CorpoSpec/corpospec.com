import { searchCatalog } from "./search.ts";
import { examples, sampleForSchema, relatedFiles } from "./example.ts";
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
import { catalog, columns, constraints, diffReleases, summary } from "./catalog.ts";

test("reader summaries omit implementation history", () => {
  assert.equal(summary("A repository manifest (BDRs 0123, 0124)."), "A repository manifest");
  assert.equal(summary("An external contact per BDR 0123."), "An external contact");
  assert.equal(summary("A currency code (ISO 4217)."), "A currency code (ISO 4217)");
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

test("example links keep file-level pins and resolve references through record IDs", () => {
  const acme = examples.find((example) => example.id === "acme");
  const company = acme.byPath.get("entity/company");
  const founder = acme.byPath.get("people/team/alex-chen");
  assert.ok(relatedFiles(acme, company).includes(founder));
  assert.ok(relatedFiles(acme, founder).includes(company));
  assert.equal(sampleForSchema("manifest", "v0.13.1")?.href, "/example/creator-acme/");
  assert.equal(sampleForSchema("entity")?.version, "v0.14.1");
  const pages = examples.flatMap((example) => example.files.map((file) => file.href));
  assert.equal(new Set(pages).size, pages.length);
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
