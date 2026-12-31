import fs from "node:fs";
import path from "node:path";
import { indexRecords, parseRecord, type RecordSource } from "./record-links.ts";
import { evidenceTours } from "./evidence-tours.ts";
import { resolveTour } from "./resolve-tour.ts";
import { exampleHref, profiles } from "./example-profiles.ts";
import { latestVersion, readSchema } from "./schemas.ts";

const version = latestVersion();

export interface ExampleFile {
  name: string;
  id: string | null;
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
  const manifestSource = fs.readFileSync(manifestPath, "utf8");
  const manifestRecord = parseRecord("manifest.yaml", manifestSource);
  const manifest = manifestRecord?.value;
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
  const records: RecordSource[] = [];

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
      const source = file === "manifest.yaml" ? manifestSource : fs.readFileSync(path.join(dir, entry.name), "utf8");
      const parsed = file === "manifest.yaml" ? manifestRecord : parseRecord(file, source);
      const header = parsed?.header ?? "";
      const slug = header.match(
        /^# yaml-language-server: \$schema=https:\/\/corpospec\.com\/schemas\/v[\d.]+\/([\w-]+)\.schema\.json$/,
      )?.[1];
      const schema = slug ? readSchema(version, slug) : undefined;
      if (parsed) {
        const decision = file.endsWith(".md");
        const supplemental = !decision && header.startsWith("# Company-specific record.");
        if (decision && slug !== "bdr") throw new Error(`Expected decision metadata in ${id}/${file}`);
        if (!supplemental && (!schema || header !== "# yaml-language-server: $schema=" + schema.$id)) {
          throw new Error(`Expected a published ${version} schema in ${id}/${file}`);
        }
      }
      const record: ExampleFile = {
        name: entry.name,
        id: parsed?.value && typeof parsed.value === "object" && "id" in parsed.value &&
          typeof parsed.value.id === "string" ? parsed.value.id : null,
        path: file,
        href: file === "manifest.yaml" ? href : `/example/${id}/${key}/`,
        source,
        schema: slug ? { slug, version } : undefined,
      };
      files.push(record);
      folder.files.push(record);
      records.push({ file: record, value: parsed?.value, offset: parsed?.offset, schema: schema ?? undefined });
    }
    return folder;
  }

  const tree = visit();
  const { byPath, links } = indexRecords(records);
  const { question, answer, limit, steps } = evidenceTours[id];
  const tour = resolveTour(steps, { byPath, links });
  return { ...profile, question, answer, limit, tour, href, version, files, tree, byPath, links };
}

export const examples = profiles.map(readExample);

export function connections(company: (typeof examples)[number], file: ExampleFile) {
  // Static route props can be cloned separately from the index.
  const links = company.links.get(file.path);
  const canonical = company.byPath.get(file.path.replace(/\.(yaml|md)$/, ""));
  if (!links || canonical?.href !== file.href) throw new Error("Expected a file from the selected example company.");
  return links;
}

export function relatedFiles(company: (typeof examples)[number], file: ExampleFile): ExampleFile[] {
  return connections(company, file).outgoing.map(link => link.file);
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
