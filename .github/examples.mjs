// Compare or refresh public examples and path rules from a reviewed checkout.
import fs from "node:fs";
import path from "node:path";
import { profiles } from "../src/lib/example-profiles.ts";
import { checkPathIndex } from "../src/lib/path-rules.ts";
import { latestVersion, listSlugs } from "../src/lib/schemas.ts";

const [, , checkout, option] = process.argv;
if (!checkout || (option !== undefined && option !== "--write") || process.argv.length > 4) {
  throw new Error("Usage: pnpm examples:sync ../corpospec [--write]");
}
const source = path.resolve(checkout, "examples");
const destination = path.resolve("content/examples");
const registry = "schema-paths.json";

function requireDirectory(root) {
  if (!fs.lstatSync(root).isDirectory()) throw new Error("Expected directory " + root);
}

function readRegistry(file, optional = false) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat && optional) return;
  if (!stat?.isFile()) throw new Error("Expected regular file " + file);
  return fs.readFileSync(file);
}

// Never load code from the upstream tree or use rule paths as filenames.
function validateRegistry(bytes, version) {
  const data = checkPathIndex(JSON.parse(bytes.toString("utf8")), version);
  const registered = new Set(data.rules.map(rule => rule.slug));
  const slugs = listSlugs(version);
  if (slugs.length !== registered.size || slugs.some(slug => !registered.has(slug))) {
    throw new Error(`Schema list differs from ${registry} for ${version}`);
  }
}

function records(root) {
  requireDirectory(root);
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error("Unexpected symlink " + entry.name);
    if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "flows") continue;
    if (!profiles.some(({ id }) => id === entry.name)) {
      throw new Error("Review unlisted company before syncing: " + entry.name);
    }
  }
  const files = new Map();
  function visit(relative) {
    const folder = path.join(root, relative);
    requireDirectory(folder);
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const name = path.join(relative, entry.name);
      if (entry.isSymbolicLink()) throw new Error("Unexpected symlink " + name);
      if (entry.isDirectory()) visit(name);
      if (entry.isFile() && /\.(yaml|md)$/.test(name)) {
        files.set(name, fs.readFileSync(path.join(root, name)));
      }
    }
  }
  for (const { id } of profiles) {
    if (!fs.existsSync(path.join(root, id))) {
      if (root === destination) continue;
      throw new Error(`Missing upstream company ${id}. Check the standard revision before syncing.`);
    }
    visit(id);
    if (!files.has(path.join(id, "manifest.yaml"))) throw new Error("Missing manifest for " + id);
  }
  return files;
}

for (const root of [path.resolve(checkout), "content", "public", "public/schemas"]) requireDirectory(root);
const paths = readRegistry(path.resolve(checkout, registry));
const version = latestVersion();
validateRegistry(paths, version);
const mirror = path.join("public", registry);
const published = readRegistry(mirror, true);
const snapshots = path.join("public", "schema-paths");
if (fs.lstatSync(snapshots, { throwIfNoEntry: false })) requireDirectory(snapshots);
const snapshot = path.join(snapshots, version + ".json");
const saved = readRegistry(snapshot, true);
if (saved && !saved.equals(paths)) {
  throw new Error("Published path rules changed for " + snapshot + ". Review the upstream release.");
}
// The rolling alias may only advance once the prior release has a snapshot.
if (published && !published.equals(paths)) {
  const previous = JSON.parse(published.toString("utf8")).version;
  if (typeof previous !== "string" || !/^v\d+\.\d+\.\d+$/.test(previous)) {
    throw new Error("Invalid version in " + mirror);
  }
  // A stale local alias can be repaired from the current verified snapshot.
  if (!(previous === version && saved) &&
      !readRegistry(path.join(snapshots, previous + ".json"), true)?.equals(published)) {
    throw new Error("Preserve the reviewed path rules for " + previous + " before updating " + mirror);
  }
}
const incoming = records(source);
const current = records(destination);
const removed = [...current.keys()].filter((name) => !incoming.has(name));
if (removed.length) throw new Error("Review renamed or removed files before syncing:\n" + removed.join("\n"));
const changes = [...incoming]
  .filter(([name, data]) => !current.get(name)?.equals(data))
  .map(([name, data]) => [path.join("content/examples", name), data]);
if (!saved) changes.push([snapshot, paths]);
if (!published?.equals(paths)) changes.push([mirror, paths]);
if (changes.length && option !== "--write") {
  throw new Error(
    "Run pnpm examples:sync ../corpospec --write from a matching checkout and review these differences:\n" +
      changes.map(([name]) => name).join("\n"),
  );
}
for (const [output, data] of changes) {
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, data, { flag: output === snapshot ? "wx" : "w" });
}
console.log(`Compared ${incoming.size} public records and ${registry}. Updated ${changes.length}.`);
