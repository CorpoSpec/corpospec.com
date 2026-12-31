// Node.js 24.2+ and js-yaml 4. Run with node verify-forge.mjs.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { JSON_SCHEMA, load } from "js-yaml";

const site = "https://corpospec.com";

function one(rows, key, value) {
  assert(typeof value === "string" && value.trim(), "Missing " + key);
  const matches = rows.filter(row => row[key] === value);
  assert.equal(matches.length, 1, `Expected exactly one ${key} = ${value}`);
  return matches[0];
}

function textField({ file, data }, name) {
  const value = name.split(".").reduce((row, part) => row?.[part], data);
  assert(typeof value === "string" && value.trim(), `Missing ${name} in ${file.path}`);
  return value;
}

function checkStatus(record, ...allowed) {
  const status = textField(record, "status");
  assert(allowed.includes(status), `Cannot confirm a current answer. ${record.file.path} has status ${status}.`);
}

export async function verifyForge(request = fetch) {
  async function get(url) {
    assert.equal(new URL(url).origin, site);
    const response = await request(url, { redirect: "error", signal: AbortSignal.timeout(10000) });
    assert(response.ok, `HTTP ${response.status} for ${url}`);
    return response;
  }

  // Keep one index for the entire question, even if a new release goes live.
  const catalog = await (await get(site + "/agents.json")).json();
  assert.equal(catalog.format_version, 1);
  const example = one(catalog.examples, "id", "forge");
  assert.equal(example.index_url, site + "/agents/examples/forge/index.json");
  const index = await (await get(example.index_url)).json();
  assert.equal(index.format_version, 1);
  assert.equal(index.id, example.id);
  assert.equal(index.version, example.version);
  assert.equal(index.index_url, example.index_url, "Index URL mismatch");
  assert.equal(index.manifest_url, example.manifest_url, "Manifest URL mismatch");
  assert.equal(index.record_count, example.record_count, "Catalog and index record counts differ");
  assert.equal(index.files.length, index.record_count, "Incomplete or inconsistent file list");
  const paths = new Set();
  for (const { path } of index.files) {
    assert(!paths.has(path), "Duplicate index entry for " + path);
    paths.add(path);
  }
  const release = one(catalog.releases, "version", index.version);
  assert.match(release.version, /^v\d+\.\d+\.\d+$/);
  assert.equal(release.schema_url_template, site + "/schemas/" + index.version + "/{slug}.schema.json");

  async function read(file, type) {
    assert.match(file.path, /^(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.yaml$/);
    assert.equal(file.schema, type, "Wrong type for " + file.path);
    assert.equal(file.schema_url, release.schema_url_template.replace("{slug}", type));
    assert.equal(file.url, site + "/agents/examples/forge/" + file.path);
    const bytes = Buffer.from(await (await get(file.url)).arrayBuffer());
    assert.equal(createHash("sha256").update(bytes).digest("hex"), file.sha256, "Stale " + file.path);
    const data = load(bytes.toString("utf8"), { schema: JSON_SCHEMA });
    if (type !== "manifest") {
      const id = textField({ file, data }, "id");
      assert.equal(one(index.files, "id", id), file, "ID mismatch in " + file.path);
    }
    const schema = await (await get(file.schema_url)).json();
    assert.equal(schema.$id, file.schema_url);
    return { file, data, schema };
  }

  const manifest = one(index.files, "path", "manifest.yaml");
  assert.equal(manifest.url, example.manifest_url);
  const company = await read(manifest, "manifest");
  assert.equal(textField(company, "company_id"), "fallow-forge");
  assert.equal("v" + textField(company, "corpospec_version"), release.version, "Manifest release mismatch");

  async function follow(source, field, targetType) {
    const targets = source.schema.properties?.[field]?.["x-corpospec-ref"];
    assert(Array.isArray(targets) && targets.includes(targetType),
      `Unexpected target for ${field} in ${source.file.schema_url}`);
    const id = textField(source, field);
    const file = one(index.files, "id", id);
    const conflict = index.files.find(row => row !== file && row.path.replace(/\.(yaml|md)$/, "") === id);
    assert(!conflict, "A different file also matches " + id);
    return read(file, targetType);
  }

  // This example's policy for answering in the present tense.
  const start = one(index.files, "path", "operations/processes/sleeve-lot.yaml");
  const process = await read(start, "process-map");
  checkStatus(process, "approved");
  const owner = await follow(process, "owner", "person");
  checkStatus(owner, "active", "on-leave");
  const employer = await follow(owner, "employer", "entity");
  checkStatus(employer, "active");

  function cite(record, ...names) {
    const { file } = record;
    const fields = Object.fromEntries(names.map(name => [name, textField(record, name)]));
    return { url: file.url, sha256: file.sha256, fields };
  }

  return {
    version: release.version,
    citations: [
      cite(process, "id", "name", "owner", "status"),
      cite(owner, "id", "name.full", "employer", "status"),
      cite(employer, "id", "legal_name", "status"),
    ],
    answer: `${employer.data.legal_name} employs ${owner.data.name.full}, who owns “${process.data.name}”.`,
  };
}

if (import.meta.main) {
  console.log(JSON.stringify(await verifyForge(), null, 2));
}
