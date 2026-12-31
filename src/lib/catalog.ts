import { describeType, listSlugs, pillarForSlug, readSchema, type JsonSchema } from "./schemas.ts";
import type { SearchRow } from "./search.ts";

export function displayName(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .replace(/\bApi\b/g, "API")
    .replace(/\bMcp\b/g, "MCP")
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

// Explain the records used in the walkthroughs. Use the published description
// for other types and for releases that lack any of the fields mentioned.
const introductions: Record<string, [string[], string]> = {
  manifest: [["company_id", "corpospec_version", "pillars"], "Identify the company, its CorpoSpec version and the business areas it records"],
  entity: [["legal_name", "jurisdiction", "functional_currency"], "Record the company’s legal name, jurisdiction and accounting currency"],
  person: [["name", "email", "employer", "role"], "Record a person’s name and email and link them to their employer and role"],
  role: [["title", "unit", "reports_to"], "Describe a job title, where it sits in the company and which role it reports to"],
  bdr: [["status", "date", "decision_makers", "risk_level"], "Record a decision’s status, date, decision makers and risk level at the top of a Markdown file"],
  "process-map": [["owner", "nodes", "flows", "next_review_due"], "Show who owns a process, how its steps connect and when the next review is due"],
  campaign: [["objective", "start_date", "end_date", "budget", "status"], "Track a marketing campaign’s goal, dates, budget and status"],
  "product-feature": [["name", "status"], "Name a feature and track its release status"],
  "financial-model": [["period", "income_statement", "balance_sheet", "cash_flow"], "Report income, the balance sheet and cash flow for one period"],
  "customer-return": [["shipment", "lot", "quantity", "events"], "Track a returned lot from authorization and receipt to inspection and disposition"],
  "mcp-server": [["owner", "tools", "authentication"], "Record who owns an MCP server, how it authenticates requests and which tools it lists"],
  "performance-review-cycle": [["period_start", "period_end", "calibration_deadline"], "Set the review period and deadlines for feedback and calibration"],
  "service-series": [["bookings", "sessions_per_place", "capacity"], "Compare bookings and capacity with delivered sessions, replacements and attendance"],
  subscription: [["customer", "contract", "events"], "Follow a customer’s recurring service from the agreement through dated changes in access"],
  "training-completion": [["person", "module", "status", "due_date"], "Record an individual training assignment, deadline and completion status"],
  "workforce-entry": [["seat", "funding_ref", "assignment", "plan"], "Link a funded position to a work assignment and an onboarding plan"],
};

export function schemaSummary(slug: string, schema: JsonSchema) {
  const intro = introductions[slug];
  return intro && intro[0].every(key => Object.hasOwn(schema.properties ?? {}, key))
    ? intro[1]
    : summary(schema.description);
}

export function catalog(version: string): SearchRow[] {
  return listSlugs(version).map((slug) => {
    const schema = readSchema(version, slug)!;
    return {
      slug,
      title: displayName(schema.title || slug),
      pillar: pillarForSlug(version, slug),
      summary: schemaSummary(slug, schema),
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
