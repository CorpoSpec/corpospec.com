import fs from "node:fs";
import path from "node:path";
import { load } from "js-yaml";
import { exampleHref, profiles } from "./example-profiles.ts";
import { latestVersion, readSchema } from "./schemas.ts";

const version = latestVersion();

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

function readExample(profile: (typeof profiles)[number]) {
  const { id } = profile;
  const root = path.resolve("content/examples", id);
  const href = exampleHref(id);
  const manifestPath = path.join(root, "manifest.yaml");
  if (!fs.lstatSync(root).isDirectory() || !fs.lstatSync(manifestPath).isFile()) {
    throw new Error(`Missing example repository or manifest for ${id}`);
  }
  const manifest = load(fs.readFileSync(manifestPath, "utf8"));
  if (
    !manifest ||
    typeof manifest !== "object" ||
    !("corpospec_version" in manifest) ||
    !("schema_version" in manifest) ||
    manifest.corpospec_version !== version.slice(1) ||
    manifest.schema_version !== version.slice(1)
  ) {
    throw new Error(`Refresh both example manifest versions for ${id} to ${version}`);
  }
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
      const decision = relative === "governance/decisions" && file.endsWith(".md");
      const yaml = decision ? source.match(/^---\r?\n([\s\S]*?)^---\s*$/m)?.[1] : source;
      if (!yaml) throw new Error(`Missing record or decision metadata in ${id}/${file}`);
      const header = yaml.split("\n", 1)[0].trimEnd();
      const slug = header.match(
        /^# yaml-language-server: \$schema=https:\/\/corpospec\.com\/schemas\/v[\d.]+\/([\w-]+)\.schema\.json$/,
      )?.[1];
      if (file.endsWith(".yaml") || decision) {
        const schema = slug && readSchema(version, slug);
        const supplemental = !decision && header.startsWith("# Company-specific record.");
        if (decision && slug !== "bdr") throw new Error(`Expected decision metadata in ${id}/${file}`);
        if (!supplemental && (!schema || header !== "# yaml-language-server: $schema=" + schema.$id)) {
          throw new Error(`Expected a published ${version} schema in ${id}/${file}`);
        }
        // Reject malformed YAML and duplicate keys, including in company extensions.
        load(yaml, { filename: file });
      }
      const record: ExampleFile = {
        name: entry.name,
        path: file,
        href: file === "manifest.yaml" ? href : `/example/${id}/${key}/`,
        source,
        schema: slug ? { slug, version } : undefined,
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
    if (key && byPath.has(key) && byPath.get(key) !== file)
      throw new Error(`Ambiguous record ID ${id}/${key}`);
    if (key) byPath.set(key, file);
  }
  const tour = profile.steps.map(([label, key]) => {
    const sample = byPath.get(key);
    if (!sample?.schema) throw new Error(`Missing guided example ${id}/${key}`);
    return { label, sample };
  });
  return { ...profile, tour, href, version, files, tree, byPath };
}

export const examples = profiles.map(readExample);

export function relatedFiles(company: (typeof examples)[number], file: ExampleFile): ExampleFile[] {
  const related = new Set<ExampleFile>();
  for (const ref of file.source.matchAll(/[\w-]+(?:\/[\w-]+)+/g)) {
    const target = company.byPath.get(ref[0]);
    if (target && target !== file) related.add(target);
  }
  return [...related];
}

// Show one record per company. Prefer the primary entity and the guided
// examples to subsidiaries or whichever file happens to sort first.
export function samplesForSchema(slug: string) {
  return examples.flatMap((company) => {
    const file =
      (slug === "entity" ? company.byPath.get("entity/company") : undefined) ??
      company.tour.find(({ sample }) => sample.schema?.slug === slug)?.sample ??
      company.files.find((record) => record.schema?.slug === slug);
    return file ? [{ company: company.label, version, path: file.path, href: file.href }] : [];
  });
}
