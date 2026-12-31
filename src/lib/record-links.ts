import { isScalar, parseDocument } from "yaml";
import type { ExampleFile } from "./example.ts";
import type { JsonSchema, SchemaFile } from "./schemas.ts";

type FieldPath = (string | number)[];

export interface RecordSource {
  file: ExampleFile;
  value: unknown;
  schema?: SchemaFile;
  offset?: (path: FieldPath, ref: string) => number | undefined;
}

interface Link {
  file: ExampleFile;
  fields: string[];
}

interface Connections {
  /** Source text offset of each typed reference, including decision metadata. */
  inline: Map<number, ExampleFile>;
  outgoing: Link[];
  incoming: Link[];
  /** Named schema target, but only a company-specific local record exists. */
  local: Link[];
  artifacts: { field: string; reference: string; file?: ExampleFile }[];
}

// Only decisions have published Markdown metadata. Never inspect a journal
// body or a second YAML-looking block embedded in the text of a decision.
export function parseRecord(path: string, source: string) {
  let yaml = source;
  let start = 0;
  if (path.endsWith(".md")) {
    if (!/^governance\/decisions\/[^/]+\.md$/.test(path)) return;
    const metadata = source.match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
    if (!metadata) throw new Error(`Missing decision metadata in ${path}`);
    yaml = metadata[1];
    start = source.indexOf("\n") + 1;
  }
  const document = parseDocument(yaml, { resolveKnownTags: false, logLevel: "error" });
  const issue = document.errors[0] ?? document.warnings[0];
  if (issue) throw new Error(`${path}: ${issue.message}`);
  return {
    header: yaml.split("\n", 1)[0].trimEnd(),
    value: document.toJS() as unknown,
    line(keys: FieldPath, expected: string | number | boolean) {
      const field = document.getIn(keys, true);
      if (!isScalar(field) || !field.range || field.value !== expected) return;
      return source.slice(0, start + field.range[0]).split("\n").length;
    },
    offset(keys: FieldPath, ref: string) {
      // Aliases and folded or escaped strings can still appear in the panel.
      // Inline links require the literal ID at the field's own position.
      const node = document.getIn(keys, true);
      if (!isScalar(node) || !node.range || node.value !== ref) return;
      const from = node.range[0];
      const literal = yaml.slice(from, node.range[1]);
      if (literal === ref) return start + from;
      if (literal === '"' + ref + '"' || literal === "'" + ref + "'") return start + from + 1;
    },
  };
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function definition(root: SchemaFile, ref: string) {
  if (!ref.startsWith("#/$defs/")) return;
  const name = ref.slice("#/$defs/".length).replaceAll("~1", "/").replaceAll("~0", "~");
  if (root.$defs && Object.hasOwn(root.$defs, name)) return root.$defs[name];
}

// Select the branch by the shape and discriminators emitted by the schema
// generator. Full schema validation belongs to the publisher.
function matches(root: SchemaFile, node: JsonSchema, value: unknown, seen: JsonSchema[] = []): boolean {
  if (seen.includes(node)) return false;
  if (node.$ref) {
    const target = definition(root, node.$ref);
    if (!target || !matches(root, target, value, [...seen, node])) return false;
  }
  if (node.const !== undefined && node.const !== value) return false;
  if (node.enum && !node.enum.includes(value)) return false;
  if (node.type) {
    const type = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
    const types = Array.isArray(node.type) ? node.type : [node.type];
    if (!types.includes(type) && !(types.includes("integer") && Number.isInteger(value))) return false;
  }
  if (object(value)) {
    if (node.required?.some(key => !Object.hasOwn(value, key))) return false;
    if (node.additionalProperties === false &&
        Object.keys(value).some(key => !Object.hasOwn(node.properties ?? {}, key))) return false;
    for (const [key, prop] of Object.entries(node.properties ?? {})) {
      if (Object.hasOwn(value, key) && !matches(root, prop, value[key], [...seen, node])) return false;
    }
  }
  return true;
}

type Visit = (path: FieldPath, ref: string, targets: string[]) => void;

function fieldName(path: FieldPath) {
  return path.map((key, i) => typeof key === "string" && /^[\w-]+$/.test(key)
    ? (i ? "." : "") + key : `[${JSON.stringify(key)}]`).join("");
}

function walkRecord(root: SchemaFile, value: unknown, visit: Visit) {
  // A local schema can refer to itself, and YAML aliases can share values.
  // Stop cycles on this traversal only. Two occurrences get distinct fields.
  const trail: [JsonSchema, unknown][] = [];
  function walk(node: JsonSchema, data: unknown, field: FieldPath, inherited: string[] = []) {
    if (data == null || trail.some(([schema, value]) => schema === node && value === data)) return;
    const raw = node["x-corpospec-ref"];
    const targets = Array.isArray(raw) ? raw.filter(t => typeof t === "string") : inherited;
    if (targets.length && typeof data === "string") {
      if (!targets.includes("self") && matches(root, node, data)) visit(field, data, targets);
      return;
    }

    trail.push([node, data]);
    if (node.$ref) {
      const target = definition(root, node.$ref);
      if (target) walk(target, data, field, targets);
    }
    for (const branch of node.allOf ?? []) walk(branch, data, field, targets);
    for (const branch of node.anyOf ?? []) {
      if (matches(root, branch, data)) walk(branch, data, field, targets);
    }
    if (node.oneOf) {
      const choices = node.oneOf.filter(branch => matches(root, branch, data));
      if (choices.length === 1) walk(choices[0], data, field, targets);
    }
    if (Array.isArray(data) && node.items) {
      const item = node.items;
      data.forEach((v, i) => walk(item, v, [...field, i], targets));
    }
    if (object(data)) {
      for (const [key, child] of Object.entries(data)) {
        const prop = node.properties && Object.hasOwn(node.properties, key) && node.properties[key];
        const schema = prop || node.additionalProperties;
        if (!object(schema)) continue;
        walk(schema, child, [...field, key], prop ? [] : targets);
      }
    }
    trail.pop();
  }
  walk(root, value, []);
}

// Index one company in two passes. An alias cannot shadow a filename or
// another ID, regardless of which directory the build traversed first.
export function indexRecords(records: RecordSource[]) {
  const byPath = new Map<string, ExampleFile>();
  const files = new Map(records.map(({ file }) => [file.path, file]));
  const links = new Map<string, Connections>();
  for (const { file, value } of records) {
    links.set(file.path, { inline: new Map(), outgoing: [], incoming: [], local: [], artifacts: [] });
    const id = object(value) && Object.hasOwn(value, "id") && value.id;
    for (const key of [file.path.replace(/\.(yaml|md)$/, ""), id]) {
      if (typeof key !== "string" || !key) continue;
      const previous = byPath.get(key);
      if (previous && previous !== file) throw new Error(`Ambiguous example ID or path: ${key}`);
      byPath.set(key, file);
    }
  }
  for (const { file, schema, value, offset } of records) {
    if (!schema) continue;
    const source = links.get(file.path)!;
    const destinations = new Map<ExampleFile, Set<string>>();
    const opaque = new Map<string, string>();
    walkRecord(schema, value, (path, ref, targets) => {
      // A repository alias is outside this company, even when a field also
      // allows an artefact. Artefact-only fields can contain opaque URLs.
      if (ref.includes(":") && targets.some(target => target !== "artefact")) return;
      const field = fieldName(path);
      const target = byPath.get(ref);
      if (target === file) return;
      if (targets.includes("artefact") && (!target?.schema || targets.length === 1)) {
        opaque.set(field, ref);
      } else if (target && (!target.schema || targets.includes(target.schema.slug))) {
        const position = target.schema && offset?.(path, ref);
        if (position !== undefined) source.inline.set(position, target);
        const fields = destinations.get(target) ?? new Set<string>();
        fields.add(field);
        destinations.set(target, fields);
      }
    });
    for (const [target, unique] of destinations) {
      const fields = [...unique];
      if (target.schema) {
        source.outgoing.push({ file: target, fields });
        links.get(target.path)!.incoming.push({ file, fields });
      } else {
        source.local.push({ file: target, fields });
      }
    }
    // Evidence can be an opaque string. Only link an exact indexed filename
    // in this company. Never infer an extension, resolve an ID or follow a URL.
    source.artifacts = [...opaque].map(([field, reference]) => {
      const match = files.get(reference);
      return match && match !== file ? { field, reference, file: match } : { field, reference };
    });
  }
  return { byPath, links };
}
