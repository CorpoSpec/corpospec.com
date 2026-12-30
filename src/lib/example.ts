import fs from "node:fs";
import path from "node:path";
import { load } from "js-yaml";

interface ExampleFile {
  name: string;
  path: string;
  href: string;
  source: string;
  schema?: { slug: string; version: string };
}

export interface Folder {
  name: string;
  files: ExampleFile[];
  folders: Folder[];
}

function readExample(id: "acme" | "creator-acme", label: string) {
  const root = path.resolve("content/examples", id);
  const href = id === "acme" ? "/example/" : `/example/${id}/`;
  const manifestPath = path.join(root, "manifest.yaml");
  if (!fs.lstatSync(root).isDirectory() || !fs.lstatSync(manifestPath).isFile()) {
    throw new Error(`Missing example repository or manifest for ${id}`);
  }
  const manifest = load(fs.readFileSync(manifestPath, "utf8"));
  if (
    !manifest ||
    typeof manifest !== "object" ||
    !("corpospec_version" in manifest) ||
    typeof manifest.corpospec_version !== "string" ||
    !/^\d+\.\d+\.\d+$/.test(manifest.corpospec_version)
  ) {
    throw new Error(`Invalid example manifest version for ${id}`);
  }
  const version = `v${manifest.corpospec_version}`;
  const files: ExampleFile[] = [];
  const byPath = new Map<string, ExampleFile>();

  function visit(relative = ""): Folder {
    const dir = path.join(root, relative);
    const folder: Folder = { name: path.basename(dir), files: [], folders: [] };
    const entries = fs
      .readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name, "en"));
    for (const entry of entries) {
      // Only include the public text records. Never follow symlinks or read
      // binary assets, dotfiles or a path supplied by a browser.
      if (entry.name.startsWith(".")) continue;
      const file = path.posix.join(relative, entry.name);
      if (entry.isDirectory()) {
        const child = visit(file);
        if (child.files.length || child.folders.length) folder.folders.push(child);
        continue;
      }
      if (!entry.isFile() || !/\.(?:yaml|md)$/.test(file)) continue;

      const key = file.replace(/\.[^.]+$/, "");
      if (byPath.has(key)) throw new Error(`Duplicate example URL for ${id}/${key}`);
      const source = fs.readFileSync(path.join(dir, entry.name), "utf8");
      // Individual files may pin an older release than the manifest.
      const pin = source.match(
        /^# yaml-language-server: \$schema=https:\/\/corpospec\.com\/schemas\/(v[\d.]+)\/([\w-]+)\.schema\.json\s*$/m,
      );
      const record: ExampleFile = {
        name: entry.name,
        path: file,
        href: file === "manifest.yaml" ? href : `/example/${id}/${key}/`,
        source,
        schema: pin
          ? { slug: pin[2], version: pin[1] }
          : relative === "governance/decisions"
            ? { slug: "bdr", version }
            : undefined,
      };
      files.push(record);
      folder.files.push(record);
      byPath.set(key, record);
    }
    return folder;
  }

  const tree = visit();
  // Some records live at a different path than their declared id.
  for (const file of files) {
    const key = file.source.match(/^id:\s*["']?([\w/-]+)["']?\s*$/m)?.[1];
    if (key) byPath.set(key, file);
  }
  return { id, label, href, version, files, tree, byPath };
}

export const examples = [readExample("acme", "ACME"), readExample("creator-acme", "Creator ACME")];

export function relatedFiles(company: (typeof examples)[number], file: ExampleFile): ExampleFile[] {
  const related = new Set<ExampleFile>();
  for (const ref of file.source.matchAll(/[\w-]+(?:\/[\w-]+)+/g)) {
    const target = company.byPath.get(ref[0]);
    if (target && target !== file) related.add(target);
  }
  return [...related];
}

// Prefer the primary company record over a subsidiary or a historic snapshot.
const samples = examples
  .flatMap((company) =>
    company.files.flatMap((file) =>
      file.schema
        ? [
            {
              slug: file.schema.slug,
              version: file.schema.version,
              company: company.label,
              href: file.href,
              path: file.path,
            },
          ]
        : [],
    ),
  )
  .sort(
    (a, b) =>
      Number(b.path === "entity/company.yaml") - Number(a.path === "entity/company.yaml") ||
      a.path.split("/").length - b.path.split("/").length,
  );

export function sampleForSchema(slug: string, version?: string) {
  return (
    samples.find((s) => s.slug === slug && s.version === version) ?? samples.find((s) => s.slug === slug)
  );
}
