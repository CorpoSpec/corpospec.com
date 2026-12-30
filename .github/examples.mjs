// Compare or refresh the site's public text examples from a reviewed local checkout.
import fs from "node:fs";
import path from "node:path";
import { profiles } from "../src/lib/example-profiles.ts";

const [, , checkout, option] = process.argv;
if (!checkout || (option && option !== "--write")) {
  throw new Error("Usage: pnpm examples:sync ../corpospec [--write]");
}
const source = path.resolve(checkout, "examples");
const destination = path.resolve("content/examples");

function records(root) {
  if (!fs.lstatSync(root).isDirectory()) throw new Error("Expected directory " + root);
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "flows") continue;
    if (!profiles.some(({ id }) => id === entry.name)) {
      throw new Error("Review unlisted company before syncing: " + entry.name);
    }
  }
  const files = new Map();
  function visit(relative) {
    const directory = path.join(root, relative);
    if (!fs.lstatSync(directory).isDirectory()) throw new Error("Expected directory " + directory);
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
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

const incoming = records(source);
const current = records(destination);
const removed = [...current.keys()].filter((name) => !incoming.has(name));
if (removed.length) throw new Error("Review renamed or removed files before syncing:\n" + removed.join("\n"));
const changes = [...incoming].filter(([name, data]) => !current.get(name)?.equals(data));
if (changes.length && option !== "--write") {
  throw new Error(
    "Run pnpm examples:sync ../corpospec --write from a matching checkout and review these differences:\n" +
      changes.map(([name]) => name).join("\n"),
  );
}
for (const [name, data] of changes) {
  const output = path.join(destination, name);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, data);
}
console.log(`Compared ${incoming.size} public records. Updated ${changes.length}.`);
