import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { profiles } from "../src/lib/example-profiles.ts";

export function requireDirectory(root) {
  if (!fs.lstatSync(root).isDirectory()) throw new Error("Expected directory " + root);
}

// Bind guide results to the same filenames and source bytes as the mirror.
export function recordDigest(files) {
  const rows = [...files].map(([name, data]) => {
    const digest = createHash("sha256").update(data).digest("hex");
    return JSON.stringify([name.split(path.sep).join("/"), digest]);
  });
  return createHash("sha256").update(rows.sort().join("\n")).digest("hex");
}

export function records(root, { mirror = false, assets = false } = {}) {
  requireDirectory(root);
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error("Unexpected symlink " + entry.name);
    if (!mirror && (entry.isFile() || entry.name === "flows")) continue;
    if (!entry.isDirectory()) throw new Error("Unexpected entry " + entry.name);
    if (!profiles.some(({ id }) => id === entry.name)) {
      throw new Error("Review unlisted company before syncing: " + entry.name);
    }
  }
  const files = new Map();
  function visit(relative) {
    const folder = path.join(root, relative);
    requireDirectory(folder);
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) throw new Error("Unexpected hidden entry " + entry.name);
      const name = path.join(relative, entry.name);
      if (entry.isSymbolicLink()) throw new Error("Unexpected symlink " + name);
      if (entry.isDirectory()) visit(name);
      if (entry.isFile() && (assets || /\.(yaml|md)$/.test(name))) {
        files.set(name, fs.readFileSync(path.join(root, name)));
      }
    }
  }
  for (const { id } of profiles) {
    if (!fs.existsSync(path.join(root, id))) {
      if (mirror) continue;
      throw new Error(`Missing upstream company ${id}. Check the standard revision before syncing.`);
    }
    visit(id);
    if (!files.has(path.join(id, "manifest.yaml"))) throw new Error("Missing manifest for " + id);
  }
  return files;
}
