import { describeType, listSlugs, pillarForSlug, readSchema, type JsonSchema } from "./schemas.ts";
import type { SearchRow } from "./search.ts";

export function displayName(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .replace(/\bApi\b/g, "API")
    .replace(/\bAb Experiment\b/g, "A/B Experiment");
}

export function summary(value?: string) {
  // The reference uses the opening sentence. Long examples, project-specific
  // notes and implementation history remain in the original JSON document.
  const text = (value ?? "").split(/\n\n/)[0].replace(/\s+/g, " ").trim();
  const sentence = text.split(
    /(?<!e\.g|i\.e|etc)\.\s+(?=[A-Z\x60])|,?\s+\(?e\.g\.|\s+(?:per |\()?BDRs? \d{4}/,
  )[0];
  if (/\b[A-Z]{9,}\b|\bPR #\d+|github\.com\//.test(sentence)) return "";
  return sentence.replace(/[.:]$/, "").replaceAll("`", "").trim();
}

export function catalog(version: string): SearchRow[] {
  return listSlugs(version).map((slug) => {
    const schema = readSchema(version, slug)!;
    return {
      slug,
      title: displayName(schema.title || slug),
      pillar: pillarForSlug(version, slug),
      summary: summary(schema.description),
      fields: Object.keys(schema.properties ?? {}),
      required: schema.required?.length ?? 0,
    };
  });
}

function definitions(field: JsonSchema): string[] {
  if (field.$ref) return [field.$ref.split("/").pop()!];
  const children = [...(field.anyOf ?? []), ...(field.oneOf ?? []), ...(field.allOf ?? [])];
  if (field.items) children.push(field.items);
  if (field.additionalProperties && typeof field.additionalProperties === "object")
    children.push(field.additionalProperties as JsonSchema);
  return [...new Set(children.flatMap(definitions))];
}

export function columns(parent: JsonSchema) {
  return Object.entries(parent.properties ?? {})
    .map(([name, schema]) => {
      const refs = schema["x-corpospec-ref"];
      return {
        name,
        schema,
        required: parent.required?.includes(name) ?? false,
        type: describeType(schema),
        defs: definitions(schema),
        targets: Array.isArray(refs) ? refs.filter((ref): ref is string => typeof ref === "string") : [],
      };
    })
    .sort((a, b) => Number(b.required) - Number(a.required));
}

export function constraints(schema: JsonSchema): string[] {
  const terms = [
    "format",
    "pattern",
    "minimum",
    "maximum",
    "exclusiveMinimum",
    "exclusiveMaximum",
    "minLength",
    "maxLength",
    "minItems",
    "maxItems",
    "uniqueItems",
    "default",
  ];
  return terms
    .filter((k) => schema[k] !== undefined)
    .map(
      (k) =>
        k.replace(/([A-Z])/g, " $1").toLowerCase() +
        " " +
        (typeof schema[k] === "string" ? schema[k] : JSON.stringify(schema[k])),
    );
}

/** Ignore only the versioned document identifier when comparing published files. */
export function diffReleases(current: string, previous: string) {
  const latest = new Set(listSlugs(current)),
    old = new Set(listSlugs(previous));
  const content = (v: string, slug: string) => {
    const { $id, ...schema } = readSchema(v, slug)!;
    return JSON.stringify(schema);
  };
  const added = [...latest].filter((slug) => !old.has(slug));
  const removed = [...old].filter((slug) => !latest.has(slug));
  const changed = [...latest].filter(
    (slug) => old.has(slug) && content(current, slug) !== content(previous, slug),
  );
  return { added, removed, changed, unchanged: latest.size - added.length - changed.length };
}
