import type { JsonSchema, SchemaFile } from "./schemas.ts";

interface Change {
  kind: "Field" | "Definition" | "Document";
  name: string;
  status: "Added" | "Removed" | "Updated";
  before?: string;
  after?: string;
  rules: string[];
}

// Compare declared fields and definitions in their own scope. An optional
// property may still be required inside an alternative or a conditional.
function state(parent: SchemaFile, name: string) {
  if (!Object.hasOwn(parent.properties ?? {}, name)) return "Absent";
  return parent.required?.includes(name) ? "Required" : "Outside required list";
}

function different(left: unknown, right: unknown) {
  return JSON.stringify(left) !== JSON.stringify(right);
}

function names(left: object, right: object) {
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].sort();
}

function updated(left: JsonSchema, right: JsonSchema) {
  return names(left, right).filter(k => different(left[k], right[k]));
}

/** A navigation aid for the release diff. No schema descriptions, extension
 * content, examples or default values are copied into another release. */
export function schemaChanges(previous: SchemaFile, current: SchemaFile): Change[] {
  const rows: Change[] = [];
  for (const key of ["properties", "$defs"] as const) {
    const field = key === "properties";
    const left = previous[key] ?? {};
    const right = current[key] ?? {};
    for (const name of names(left, right)) {
      const was = Object.hasOwn(left, name);
      const now = Object.hasOwn(right, name);
      const before = field ? state(previous, name) : undefined;
      const after = field ? state(current, name) : undefined;
      if (was && now && before === after && !different(left[name], right[name])) continue;
      const rules = was && now ? updated(left[name], right[name]) : [];
      if (was && now && before !== after) rules.unshift("required");
      rows.push({
        kind: field ? "Field" : "Definition",
        status: !was ? "Added" : !now ? "Removed" : "Updated",
        name, before, after, rules,
      });
    }
  }
  for (const name of updated(previous, current)) {
    if (name === "$id" || name === "properties" || name === "$defs") continue;
    if (name === "required" && rows.some(r => r.kind === "Field" && r.rules.includes("required"))) {
      // Retain a document row for changes that have no named field.
      const fields = new Set(names(previous.properties ?? {}, current.properties ?? {}));
      if ([...previous.required ?? [], ...current.required ?? []].every(k => fields.has(k))) continue;
    }
    rows.push({kind: "Document", name, rules: [], status:
      !Object.hasOwn(previous, name) ? "Added" : !Object.hasOwn(current, name) ? "Removed" : "Updated"});
  }
  return rows;
}

/** Only describe a choice when every branch supplies unconditional keys.
 * A branch may still narrow a field's allowed values. */
export function alternatives(schema: SchemaFile) {
  const groups = schema.oneOf ? "oneOf" : "anyOf";
  const choices = schema[groups];
  if (!Array.isArray(choices) || !choices.length) return null;
  const sets: string[][] = [];
  for (const option of choices) {
    const keys: unknown = option?.required;
    if (!Array.isArray(keys) || !keys.length ||
        !keys.every(name => typeof name === "string" && Object.hasOwn(schema.properties ?? {}, name))) return null;
    sets.push(keys);
  }
  return { exclusive: groups === "oneOf", sets };
}
