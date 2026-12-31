import { connections, examples, type ExampleFile } from "./example.ts";
import { parseRecord } from "./record-links.ts";
import { latestVersion, listSlugs, PILLARS, pillarForSlug, readSchema, type JsonSchema, type SchemaFile } from "./schemas.ts";

type Company = (typeof examples)[number];
const version = latestVersion();

const labels = {
  maintained: "Maintained",
  outsourced: "Outsourced",
  planned: "Planned",
  not_applicable: "Not applicable",
};

function citation(file: ExampleFile, name = file.name) {
  if (!file.schema) throw new Error("Expected a typed example file");
  return { name, href: file.href + "#files", schema: file.schema.slug };
}

// Check the names against the published schema. Paths omit array indexes.
// Whether these fields have values in any record is a separate CLI check.
function declared(root: SchemaFile, path: unknown): path is string {
  if (typeof path !== "string" || !/^[\w-]+(?:\.[\w-]+)*$/.test(path)) return false;
  let level: JsonSchema[] = [root];
  for (const part of path.split(".")) {
    const nodes = new Set(level);
    level = [];
    for (const node of nodes) {
      if (node.properties && Object.hasOwn(node.properties, part)) level.push(node.properties[part]);
      if (node.items) nodes.add(node.items);
      if (node.$ref?.startsWith("#/$defs/")) {
        const key = node.$ref.slice("#/$defs/".length);
        if (root.$defs && Object.hasOwn(root.$defs, key)) nodes.add(root.$defs[key]);
      }
      for (const variants of [node.allOf, node.anyOf, node.oneOf]) {
        for (const variant of variants ?? []) nodes.add(variant);
      }
    }
    if (!level.length) return false;
  }
  return true;
}

export function inspectRequirement(example: Company, input: unknown) {
  if (!input || typeof input !== "object" || !("schema" in input) || !("minimum" in input)) {
    throw new Error("Missing schema or minimum in a pillar requirement");
  }
  const { schema, minimum } = input;
  const fields: unknown = "fields" in input ? input.fields : [];
  const entity = "entity" in input ? input.entity : null;
  if (typeof schema !== "string" || !listSlugs(example.version).includes(schema)) {
    throw new Error("Expected a published schema for " + example.id);
  }
  const definition = readSchema(example.version, schema);
  if (!definition || typeof minimum !== "number" ||
      !Number.isSafeInteger(minimum) || minimum < 1 || !Array.isArray(fields) ||
      !fields.every((field): field is string => declared(definition, field))) {
    throw new Error("Review the pillar requirement and published fields for " + example.id);
  }
  const scope = typeof entity === "string" && example.byPath.get(entity);
  if (entity !== null && (typeof entity !== "string" || !scope || scope.schema?.slug !== "entity" || scope.id !== entity)) {
    throw new Error("Expected a declared entity ID in " + example.id);
  }
  const files = example.files.filter(file => {
    if (file.schema?.slug !== schema) return false;
    if (entity === null) return true;
    if (schema === "entity") return file.id === entity;
    const record = parseRecord(file.path, file.source)?.value;
    return !!record && typeof record === "object" && "entity" in record && record.entity === entity;
  });
  const unique = new Set(files.map(file => file.name)).size === files.length;
  const candidates = files.map(file => citation(file, unique ? file.name : file.path));
  return { schema, minimum, fields, entity, schemaHref: `/schemas/${example.version}/${schema}/`, candidates };
}

// FieldList anchors top-level fields directly. A union such as metric-snapshot
// instead lists them under the corresponding named definition.
export function requirementFieldHref(rule: ReturnType<typeof inspectRequirement>, field: string) {
  const root = readSchema(version, rule.schema);
  if (!root || !rule.fields.includes(field)) throw new Error("Missing declared requirement field");
  const name = field.split(".")[0];
  if (Object.hasOwn(root.properties ?? {}, name)) return rule.schemaHref + "#field-" + name;
  const shape: JsonSchema = root;
  for (const option of shape.anyOf ?? shape.oneOf ?? []) {
    if (!option.$ref?.startsWith("#/$defs/")) continue;
    const key = option.$ref.slice("#/$defs/".length);
    if (Object.hasOwn(root.$defs?.[key]?.properties ?? {}, name)) {
      return rule.schemaHref + "#field-" + key + "." + name;
    }
  }
  throw new Error("Missing guide field anchor for " + rule.schema);
}

function readPlan(example: Company, raw: unknown, index: number, references: Map<string, ExampleFile>) {
  if (!raw || typeof raw !== "object" || !("pillar" in raw) || typeof raw.pillar !== "string" ||
      !("rationale" in raw) || typeof raw.rationale !== "string" || !("mode" in raw) ||
      typeof raw.mode !== "string" || !Object.hasOwn(labels, raw.mode)) {
    throw new Error("Expected a pillar decision in governance/model.yaml");
  }
  const requirements = "requirements" in raw ? raw.requirements : [];
  if (!Array.isArray(requirements)) throw new Error("Missing requirements array");
  function reference(key: "owner" | "provider") {
    const target = references.get(`pillars[${index}].${key}`);
    return target ? citation(target) : null;
  }
  return {
    pillar: raw.pillar,
    mode: raw.mode,
    label: labels[raw.mode as keyof typeof labels],
    rationale: raw.rationale,
    requirements: requirements.length,
    owner: reference("owner"),
    provider: reference("provider"),
    rules: requirements.map(rule => inspectRequirement(example, rule)),
  };
}

const companies = examples.map((example) => {
  const file = example.byPath.get("governance/model");
  if (file?.schema?.slug !== "company-model") throw new Error("Missing model in " + example.id);
  const model = parseRecord(file.path, file.source)?.value;
  if (!model || typeof model !== "object" || !("pillars" in model) || !Array.isArray(model.pillars)) {
    throw new Error("Missing scope decisions for " + example.id);
  }
  const references = new Map<string, ExampleFile>();
  for (const link of connections(example, file).outgoing) {
    for (const field of link.fields) references.set(field, link.file);
  }
  const decisions = model.pillars.map((plan, index) => readPlan(example, plan, index, references));
  const plans = new Map(decisions.map((entry) => [entry.pillar, entry]));
  if (plans.size !== decisions.length || plans.size !== PILLARS.length - 1) {
    throw new Error("Review each pillar exactly once for " + example.id);
  }
  const counts = new Map<string, number>();
  for (const { schema } of example.files) {
    if (!schema || ["manifest", "company-model"].includes(schema.slug)) continue;
    const pillar = pillarForSlug(schema.version, schema.slug);
    counts.set(pillar, (counts.get(pillar) ?? 0) + 1);
  }
  return { example, href: file.href + "#files", plans, counts };
});

// Read the reviewed decisions directly. Counts describe files, never a
// second interpretation of the validator's business rules.
export const comparisons = PILLARS.filter(({ id }) => id !== "root").map(({ id, label }) => ({
  id,
  label,
  companies: companies.map(({ example, href, plans, counts }) => {
    const plan = plans.get(id);
    if (!plan) throw new Error("Missing " + id + " decision for " + example.id);
    return { ...plan, company: example.label, key: example.id, href, records: counts.get(id) ?? 0 };
  }),
}));
