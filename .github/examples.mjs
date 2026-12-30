// Compare or refresh public examples and path rules from a reviewed checkout.
import fs from "node:fs";
import path from "node:path";
import { profiles } from "../src/lib/example-profiles.ts";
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

function readRegistry(root, optional = false) {
  const file = path.join(root, registry);
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat && optional) return;
  if (!stat?.isFile()) throw new Error("Expected regular file " + file);
  return fs.readFileSync(file);
}

// Never load code from the upstream tree or use rule paths as filenames.
function validateRegistry(bytes) {
  const version = latestVersion();
  const data = JSON.parse(bytes.toString("utf8"));
  if (
    !/^v\d+\.\d+\.\d+$/.test(version) || data?.format_version !== 1 || data.version !== version ||
    !Array.isArray(data.rules) || !data.rules.length || Object.keys(data).length !== 3
  ) {
    throw new Error(`Expected ${registry} format 1 for ${version}`);
  }
  const slugs = new Set(listSlugs(version));
  const seen = new Set();
  for (const rule of data.rules) {
    if (
      !slugs.has(rule?.slug) || Object.keys(rule).length !== 3 ||
      !["singleton", "collection", "prefix"].includes(rule.kind) ||
      typeof rule.path !== "string" || !/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\/?$/.test(rule.path) ||
      (rule.kind === "collection" && !rule.path.endsWith("/")) ||
      (rule.kind === "singleton" && rule.path.endsWith("/")) ||
      seen.has(rule.path)
    ) {
      throw new Error(`Unexpected rule in ${registry}: ${JSON.stringify(rule)}`);
    }
    seen.add(rule.path);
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
const paths = readRegistry(path.resolve(checkout));
validateRegistry(paths);
const published = readRegistry("public", true);
const incoming = records(source);
const current = records(destination);
const removed = [...current.keys()].filter((name) => !incoming.has(name));
if (removed.length) throw new Error("Review renamed or removed files before syncing:\n" + removed.join("\n"));
const changes = [...incoming]
  .filter(([name, data]) => !current.get(name)?.equals(data))
  .map(([name, data]) => [path.join("content/examples", name), data]);
if (!published?.equals(paths)) changes.push([path.join("public", registry), paths]);
if (changes.length && option !== "--write") {
  throw new Error(
    "Run pnpm examples:sync ../corpospec --write from a matching checkout and review these differences:\n" +
      changes.map(([name]) => name).join("\n"),
  );
}
for (const [output, data] of changes) {
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, data);
}
console.log(`Compared ${incoming.size} public records and ${registry}. Updated ${changes.length}.`);
