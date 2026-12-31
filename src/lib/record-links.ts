import { JSON_SCHEMA, load } from "js-yaml";
import type { ExampleFile } from "./example.ts";
import type { JsonSchema, SchemaFile } from "./schemas.ts";

export interface RecordSource {
  file: ExampleFile;
  value: unknown;
  schema?: SchemaFile;
}

interface Link {
  file: ExampleFile;
  fields: string[];
}

interface Connections {
  outgoing: Link[];
  incoming: Link[];
  /** Named schema target, but only a company-specific local record exists. */
  local: Link[];
  artifacts: { field: string; reference: string }[];
}

// Only decisions have published Markdown metadata. Never inspect a journal
// body or a second YAML-looking block embedded in the text of a decision.
export function parseRecord(path: string, source: string) {
  let yaml = source;
  if (path.endsWith(".md")) {
    if (!/^governance\/decisions\/[^/]+\.md$/.test(path)) return;
    const metadata = source.match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
    if (!metadata) throw new Error(`Missing decision metadata in ${path}`);
    yaml = metadata[1];
  }
  return {
    header: yaml.split("\n", 1)[0].trimEnd(),
    value: load(yaml, { filename: path, schema: JSON_SCHEMA }),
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

type Visit = (field: string, ref: string, targets: string[]) => void;

function walkRecord(root: SchemaFile, value: unknown, visit: Visit) {
  // A local schema can refer to itself, and YAML aliases can share values.
  // Stop cycles on this traversal only. Two occurrences get distinct fields.
  const trail: [JsonSchema, unknown][] = [];
  function walk(node: JsonSchema, data: unknown, field: string, inherited: string[] = []) {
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
      data.forEach((v, i) => walk(item, v, `${field}[${i}]`, targets));
    }
    if (object(data)) {
      for (const [key, child] of Object.entries(data)) {
        const prop = node.properties && Object.hasOwn(node.properties, key) && node.properties[key];
        const schema = prop || node.additionalProperties;
        if (!object(schema)) continue;
        const path = /^[\w-]+$/.test(key) ? (field ? field + "." + key : key) : `${field}[${JSON.stringify(key)}]`;
        walk(schema, child, path, prop ? [] : targets);
      }
    }
    trail.pop();
  }
  walk(root, value, "");
}

// Index one company in two passes. An alias cannot shadow a filename or
// another ID, regardless of which directory the build traversed first.
export function indexRecords(records: RecordSource[]) {
  const byPath = new Map<string, ExampleFile>();
  const links = new Map<string, Connections>();
  for (const { file, value } of records) {
    links.set(file.path, { outgoing: [], incoming: [], local: [], artifacts: [] });
    const id = object(value) && Object.hasOwn(value, "id") && value.id;
    for (const key of [file.path.replace(/\.(yaml|md)$/, ""), id]) {
      if (typeof key !== "string" || !key) continue;
      const previous = byPath.get(key);
      if (previous && previous !== file) throw new Error(`Ambiguous example ID or path: ${key}`);
      byPath.set(key, file);
    }
  }
  for (const { file, schema, value } of records) {
    if (!schema) continue;
    const source = links.get(file.path)!;
    const destinations = new Map<ExampleFile, Set<string>>();
    const opaque = new Map<string, string>();
    walkRecord(schema, value, (field, ref, targets) => {
      const target = ref.includes(":") ? undefined : byPath.get(ref);
      if (target === file) return;
      if (targets.includes("artefact") && (!target?.schema || targets.length === 1)) {
        opaque.set(field, ref);
      } else if (target && (!target.schema || targets.includes(target.schema.slug))) {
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
    source.artifacts = [...opaque].map(([field, reference]) => ({ field, reference }));
  }
  return { byPath, links };
}
