import fs from "node:fs";
import path from "node:path";
import { checkPathIndex, pathIndexUrl, type PathIndex } from "./path-rules.ts";

// Always resolve against the Astro project root. `process.cwd()` is the project
// root during both `astro dev` and `astro build`.
const publicSchemasDir = path.resolve(process.cwd(), "public/schemas");

const semverLike = /^v\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?$/i;

// ─── Pillar taxonomy ────────────────────────────────────────────────────
//
// The canonical Pillar enum lives in `corpospec_types::common::Pillar` (Rust).
// Every published schema (v0.13.1+) carries its pillar id directly via the
// `x-corpospec-pillar` custom keyword stamped by `corpospec-validate`. This
// site reads that keyword via `pillarForSlug()`. The `LEGACY_SLUG_TO_PILLAR`
// table below is a fallback for older versions whose schemas pre-date the
// metadata stamp; new pillars / slugs MUST be added to the Rust source of
// truth, not here.

export type PillarId = string;
export interface PillarMeta {
  id: PillarId;
  label: string;
  blurb: string;
  color: string; // CSS var — for CSS contexts (`var(--pillar-*)` lives in global.css)
}

export const PILLARS: PillarMeta[] = [
  { id: "root", label: "Root", blurb: "Files that identify the company and its data format", color: "var(--pillar-root)" },
  {
    id: "entity",
    label: "Entity",
    blurb: "Legal names, ownership and voting rights",
    color: "var(--pillar-entity)",
  },
  {
    id: "people",
    label: "People",
    blurb: "Team members, roles, assignments, pay and leave",
    color: "var(--pillar-people)",
  },
  {
    id: "governance",
    label: "Governance",
    blurb: "Decisions, approvals and who can act for the company",
    color: "var(--pillar-governance)",
  },
  {
    id: "financials",
    label: "Financials",
    blurb: "Accounts, invoices, payments and cash forecasts",
    color: "var(--pillar-financials)",
  },
  {
    id: "metrics",
    label: "Metrics",
    blurb: "How the team defines and measures results",
    color: "var(--pillar-metrics)",
  },
  {
    id: "product",
    label: "Product",
    blurb: "Features, components and product versions",
    color: "var(--pillar-product)",
  },
  {
    id: "market",
    label: "Market",
    blurb: "Customers, offers, orders, pricing and campaigns",
    color: "var(--pillar-market)",
  },
  {
    id: "brand",
    label: "Brand",
    blurb: "Voice, logos, colors and permission to use them",
    color: "var(--pillar-brand)",
  },
  {
    id: "integrations",
    label: "Integrations",
    blurb: "Which systems share data and when they last ran",
    color: "var(--pillar-integrations)",
  },
  {
    id: "legal",
    label: "Legal",
    blurb: "Agreements, obligations, policies and disputes",
    color: "var(--pillar-legal)",
  },
  {
    id: "creator",
    label: "Creator",
    blurb: "Channels, publications, audiences and revenue",
    color: "var(--pillar-creator)",
  },
  {
    id: "privacy",
    label: "Privacy",
    blurb: "Consent, data requests and how long to keep records",
    color: "var(--pillar-privacy)",
  },
  {
    id: "operations",
    label: "Operations",
    blurb: "Procedures, locations, inventory and deliveries",
    color: "var(--pillar-operations)",
  },
  {
    id: "knowledge",
    label: "Knowledge",
    blurb: "Shared terms, meeting notes and internal guides",
    color: "var(--pillar-knowledge)",
  },
  {
    id: "sustainability",
    label: "Sustainability",
    blurb: "Environmental impact, emissions and supply chains",
    color: "var(--pillar-sustainability)",
  },
];

/**
 * Fallback slug → pillar map used when a schema file has no
 * `x-corpospec-pillar` metadata (every release before v0.13.1).
 *
 * This map MUST cover every slug that has ever been published in any released
 * schema set. It is append-only — entries cannot be removed even if a schema
 * is later renamed, because older versions remain immutable on disk.
 *
 * For releases v0.13.1 onward the Rust generator stamps the pillar directly on
 * each schema, so this map is not consulted.
 */
const LEGACY_SLUG_TO_PILLAR: Record<string, PillarId> = {
  // root
  manifest: "root",
  // entity
  entity: "entity",
  stakeholder: "entity",
  "stock-class": "entity",
  "jurisdiction-de": "entity",
  // people
  person: "people",
  role: "people",
  "org-structure": "people",
  // governance
  bdr: "governance",
  resolution: "governance",
  okr: "governance",
  board: "governance",
  "risk-register": "governance",
  // financials (canonical plural — matches Rust Pillar enum and on-disk dir)
  "financial-model": "financials",
  "bank-account": "financials",
  // metrics
  metric: "metrics",
  cohort: "metrics",
  // product
  product: "product",
  "product-feature": "product",
  "feature-matrix": "product",
  "product-feature-flags": "product",
  "product-lifecycle": "product",
  "product-aso": "product",
  "product-localization": "product",
  "product-platform-config": "product",
  // market
  "market-sizing": "market",
  "gtm-strategy": "market",
  campaign: "market",
  competitor: "market",
  icp: "market",
  "services-pricing": "market",
  monetization: "market",
  // brand
  "brand-foundation": "brand",
  "brand-logo": "brand",
  "brand-colors": "brand",
  "brand-typography": "brand",
  "brand-voice": "brand",
  "brand-architecture": "brand",
  "brand-asset-catalog": "brand",
  "brand-iconography": "brand",
  "brand-photography": "brand",
  // integrations
  integration: "integrations",
  // legal
  contract: "legal",
  policy: "legal",
  "legal-action-item": "legal",
  control: "legal",
  "privacy-classification": "legal",
};

/** Use the publisher's classification, with a frozen fallback for early releases. */
export function pillarForSlug(version: string, slug: string): PillarId {
  const pillar = readSchema(version, slug)?.["x-corpospec-pillar"] ?? LEGACY_SLUG_TO_PILLAR[slug];
  if (!pillar || !/^[a-z][a-z0-9_-]*$/.test(pillar)) {
    throw new Error(`Invalid or missing pillar for ${version}/${slug}`);
  }
  return pillar;
}

export function pillarMeta(id: PillarId): PillarMeta {
  return (
    PILLARS.find((p) => p.id === id) ?? {
      id,
      label: id[0].toUpperCase() + id.slice(1).replace(/[-_]/g, " "),
      blurb: "Published schemas",
      color: "var(--accent)",
    }
  );
}

// ─── Version + slug listing ─────────────────────────────────────────────

export function listVersions(): string[] {
  if (!fs.existsSync(publicSchemasDir)) return [];
  return fs
    .readdirSync(publicSchemasDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && semverLike.test(e.name))
    .map((e) => e.name)
    .sort(compareVersionsDesc);
}

export function latestVersion(): string {
  const versions = listVersions();
  const version = versions.find((v) => !v.includes("-")) ?? versions[0];
  if (!version) throw new Error("No published schema versions");
  return version;
}

// Loading one release for every static route otherwise reparses thousands of files.
const cache = new Map<string, SchemaFile>();
const slugCache = new Map<string, string[]>();
const inDev = import.meta.env?.DEV;

export function listSlugs(version: string): string[] {
  const cached = slugCache.get(version);
  if (cached) return cached;
  const dir = path.join(publicSchemasDir, version);
  if (!fs.existsSync(dir)) return [];
  const slugs = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".schema.json"))
    .map((f) => f.replace(/\.schema\.json$/, ""))
    .sort();
  if (!inDev) slugCache.set(version, slugs);
  return slugs;
}

export function hasContext(version: string): boolean {
  return fs.existsSync(path.join(publicSchemasDir, version, "context.jsonld"));
}

// Only reviewed snapshots are published. Older releases can have schemas
// without a registry, so a missing file must never select the newest rules.
const registries = new Map<string, PathIndex | null>();
export function readPathIndex(version: string): PathIndex | null {
  if (!/^v\d+\.\d+\.\d+$/.test(version)) return null;
  if (registries.has(version)) return registries.get(version)!;
  const file = path.join("public", pathIndexUrl(version));
  const index = fs.existsSync(file) ? checkPathIndex(JSON.parse(fs.readFileSync(file, "utf8")), version) : null;
  if (!inDev) registries.set(version, index);
  return index;
}

export function listSlugsByPillar(version: string): Array<{ pillar: PillarMeta; slugs: string[] }> {
  const all = listSlugs(version);
  const groups = new Map<PillarId, string[]>();
  for (const slug of all) {
    const p = pillarForSlug(version, slug);
    if (!groups.has(p)) groups.set(p, []);
    groups.get(p)!.push(slug);
  }
  const order = new Set([...PILLARS.map((p) => p.id), ...groups.keys()]);
  return [...order]
    .filter((id) => groups.has(id))
    .map((id) => ({ pillar: pillarMeta(id), slugs: groups.get(id)! }));
}

// ─── Schema introspection ───────────────────────────────────────────────

export interface SchemaFile {
  $id?: string;
  $schema?: string;
  $defs?: Record<string, JsonSchema>;
  title?: string;
  description?: string;
  type?: string | string[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  "x-corpospec-pillar"?: string;
  [k: string]: unknown;
}

export interface JsonSchema {
  $ref?: string;
  type?: string | string[];
  description?: string;
  format?: string;
  pattern?: string;
  enum?: unknown[];
  items?: JsonSchema;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  anyOf?: JsonSchema[];
  allOf?: JsonSchema[];
  oneOf?: JsonSchema[];
  [k: string]: unknown;
}

export function readSchema(version: string, slug: string): SchemaFile | null {
  const file = path.join(publicSchemasDir, version, `${slug}.schema.json`);
  const cached = cache.get(file);
  if (cached) return cached;
  if (!fs.existsSync(file)) return null;
  try {
    const schema: SchemaFile = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!inDev) cache.set(file, schema);
    return schema;
  } catch (err) {
    // Surface a readable build-time error rather than silently returning
    // empty — a malformed schema must fail loudly so it can be fixed.
    throw new Error(`readSchema: failed to parse ${version}/${slug}: ${(err as Error).message}`);
  }
}

export function describeType(prop: JsonSchema): string {
  if (prop.$ref) return refToName(prop.$ref);
  if (prop.const !== undefined) return JSON.stringify(prop.const);
  if (prop.additionalProperties && typeof prop.additionalProperties === "object" && !prop.properties) {
    return "map<string, " + describeType(prop.additionalProperties as JsonSchema) + ">";
  }
  const variants = prop.anyOf ?? prop.oneOf ?? prop.allOf;
  if (variants) return variants.map(describeType).join(prop.allOf ? " & " : " | ");
  if (prop.enum) return prop.enum.map((e) => JSON.stringify(e)).join(" | ");
  if (Array.isArray(prop.type)) return prop.type.map((type) => describeType({ ...prop, type })).join(" | ");
  if (prop.type === "array") {
    const item = describeType(prop.items ?? {});
    return (item.includes(" | ") ? "(" + item + ")" : item) + "[]";
  }
  return prop.type ?? (prop.properties ? "object" : "any");
}

function refToName(ref: string): string {
  const parts = ref.split("/");
  return parts[parts.length - 1];
}

// ─── Graph: cross-entity relationships (derived from x-corpospec-ref) ────
//
// Relationships are NOT hand-maintained. Every PathRef-typed property in the
// CorpoSpec type model declares its target entity via the `x-corpospec-ref`
// schema keyword (stamped per field in corpospec-types, enforced complete by
// the `every_path_ref_property_declares_a_target` test). This site reads that
// keyword straight from the published schema files and derives the full graph
// — single source of truth, complete by construction. Two reserved targets are
// excluded: `self` (an entity's own `id`) and `artefact` (opaque file/blob
// references that are not CorpoSpec entities).

export interface RelationEdge {
  from: string; // slug
  to: string; // slug
  label?: string; // source field name(s)
}

const SCHEMA_REF_KEYWORD = "x-corpospec-ref";
const REF_SENTINELS = new Set(["self", "artefact"]);

/** Mirror of `corpospec_validate::schemas::property_is_path_ref`. */
function propertyIsPathRef(prop: JsonSchema | undefined): boolean {
  if (!prop || typeof prop !== "object") return false;
  if (typeof prop.$ref === "string" && prop.$ref.split("/").pop() === "PathRef") return true;
  for (const branches of [prop.anyOf, prop.oneOf, prop.allOf]) {
    if (Array.isArray(branches) && branches.some(propertyIsPathRef)) return true;
  }
  if (prop.items && propertyIsPathRef(prop.items)) return true;
  const extra = (prop as { additionalProperties?: JsonSchema }).additionalProperties;
  if (extra && propertyIsPathRef(extra)) return true;
  return false;
}

/** Real (non-sentinel) target slugs declared on a PathRef property. */
function refTargets(prop: JsonSchema): string[] {
  const raw = (prop as Record<string, unknown>)[SCHEMA_REF_KEYWORD];
  if (!Array.isArray(raw)) return [];
  return raw.filter((t): t is string => typeof t === "string" && !REF_SENTINELS.has(t));
}

/** Every typed reference declared by one schema (root + every `$def`). */
function edgesFromSchema(slug: string, schema: SchemaFile): RelationEdge[] {
  const out: RelationEdge[] = [];
  for (const [prefix, bag] of [["", schema], ...Object.entries(schema.$defs ?? {})] as const) {
    if (!bag?.properties) continue;
    for (const [name, prop] of Object.entries(bag.properties)) {
      if (!propertyIsPathRef(prop)) continue;
      for (const to of refTargets(prop))
        out.push({ from: slug, to, label: prefix ? prefix + "." + name : name });
    }
  }
  return out;
}

/**
 * Frozen fallback for schema sets published *before* the `x-corpospec-ref`
 * keyword existed (≤ v0.16.0). Published schema files are immutable, so older
 * versions cannot be re-derived — this hand-curated map keeps their graph
 * non-empty. From v0.17.0 onward every schema carries `x-corpospec-ref` and
 * the graph is derived in full; this list is never consulted for those.
 */
const LEGACY_CURATED_EDGES: RelationEdge[] = [
  { from: "entity", to: "person", label: "founders" },
  { from: "entity", to: "stakeholder", label: "equity" },
  { from: "entity", to: "jurisdiction-de", label: "jurisdiction" },
  { from: "entity", to: "bank-account", label: "banking" },
  { from: "entity", to: "entity", label: "subsidiaries" },
  { from: "org-structure", to: "person", label: "members" },
  { from: "org-structure", to: "role", label: "roles" },
  { from: "org-structure", to: "entity", label: "company" },
  { from: "person", to: "role", label: "role" },
  { from: "role", to: "role", label: "reports_to" },
  { from: "stakeholder", to: "stock-class", label: "class" },
  { from: "stakeholder", to: "person", label: "holder" },
  { from: "bdr", to: "person", label: "decision_makers" },
  { from: "bdr", to: "bdr", label: "supersedes" },
  { from: "resolution", to: "person", label: "signatories" },
  { from: "resolution", to: "bdr", label: "implements" },
  { from: "resolution", to: "entity", label: "entity" },
  { from: "resolution", to: "contract", label: "contracts" },
  { from: "okr", to: "person", label: "owner" },
  { from: "okr", to: "bdr", label: "decisions" },
  { from: "board", to: "person", label: "members" },
  { from: "board", to: "entity", label: "entity" },
  { from: "risk-register", to: "person", label: "owner" },
  { from: "risk-register", to: "control", label: "controls" },
  { from: "financial-model", to: "metric", label: "metrics" },
  { from: "financial-model", to: "bank-account", label: "accounts" },
  { from: "financial-model", to: "entity", label: "entity" },
  { from: "metric", to: "financial-model", label: "driver" },
  { from: "metric", to: "metric", label: "related" },
  { from: "cohort", to: "metric", label: "metric" },
  { from: "product", to: "product-feature", label: "features" },
  { from: "feature-matrix", to: "product-feature", label: "features" },
  { from: "feature-matrix", to: "competitor", label: "competitors" },
  { from: "product-lifecycle", to: "product-feature-flags", label: "flips" },
  { from: "product-aso", to: "product", label: "product" },
  { from: "product-localization", to: "product", label: "product" },
  { from: "product-platform-config", to: "product", label: "product" },
  { from: "gtm-strategy", to: "icp", label: "targets" },
  { from: "gtm-strategy", to: "bdr", label: "decisions" },
  { from: "campaign", to: "icp", label: "targets" },
  { from: "campaign", to: "bdr", label: "decisions" },
  { from: "monetization", to: "product", label: "product" },
  { from: "monetization", to: "bdr", label: "decisions" },
  { from: "services-pricing", to: "product", label: "product" },
  { from: "services-pricing", to: "bdr", label: "decisions" },
  { from: "competitor", to: "product", label: "vs." },
  { from: "icp", to: "icp", label: "inherits_from" },
  { from: "brand-architecture", to: "product", label: "products" },
  { from: "brand-architecture", to: "bdr", label: "decisions" },
  { from: "brand-foundation", to: "bdr", label: "decisions" },
  { from: "brand-logo", to: "brand-asset-catalog", label: "asset" },
  { from: "brand-typography", to: "brand-asset-catalog", label: "fonts" },
  { from: "brand-iconography", to: "brand-asset-catalog", label: "icons" },
  { from: "brand-photography", to: "brand-asset-catalog", label: "photos" },
  { from: "contract", to: "person", label: "parties" },
  { from: "contract", to: "entity", label: "entity" },
  { from: "contract", to: "bdr", label: "decisions" },
  { from: "policy", to: "control", label: "controls" },
  { from: "policy", to: "bdr", label: "decisions" },
  { from: "legal-action-item", to: "person", label: "owner" },
  { from: "privacy-classification", to: "product", label: "product" },
  { from: "integration", to: "person", label: "owner" },
  { from: "integration", to: "metric", label: "outputs" },
  { from: "manifest", to: "entity", label: "company" },
];

/**
 * Field-level relationship list for a version: one edge per
 * (source entity, target slug, field). Edges whose target is not a published
 * slug in this version are dropped. Used by the per-entity detail panel to
 * show both sides of every relationship.
 *
 * Derived from `x-corpospec-ref` (v0.17.0+). For older schema sets that carry
 * no such keyword the derivation yields nothing, so we fall back to the frozen
 * [`LEGACY_CURATED_EDGES`] map.
 */
const relations = new Map<string, RelationEdge[]>();
export function edgesForVersion(version: string): RelationEdge[] {
  const cached = relations.get(version);
  if (cached) return cached;
  const slugs = new Set(listSlugs(version));
  const edges: RelationEdge[] = [];
  for (const slug of slugs) {
    const schema = readSchema(version, slug);
    if (!schema) continue;
    for (const e of edgesFromSchema(slug, schema)) {
      if (slugs.has(e.to)) edges.push(e);
    }
  }
  const result = hasPublishedEdges(version)
    ? edges
    : LEGACY_CURATED_EDGES.filter((e) => slugs.has(e.from) && slugs.has(e.to));
  if (!inDev) relations.set(version, result);
  return result;
}

/**
 * Deduplicated (from → to) edges for the relationship graph. Multiple fields
 * connecting the same pair collapse into one edge whose label lists the
 * contributing fields. Genuine recursive relationships (from === to, e.g. a
 * BDR superseding a BDR) are preserved; only the `self`-sentinel identity
 * field is excluded (already dropped in `refTargets`).
 */
export function graphEdgesForVersion(version: string): RelationEdge[] {
  const merged = new Map<string, RelationEdge>();
  for (const e of edgesForVersion(version)) {
    const key = `${e.from}\0${e.to}`;
    const existing = merged.get(key);
    if (existing) {
      const labels = new Set((existing.label ?? "").split(", ").filter(Boolean));
      if (e.label) labels.add(e.label);
      existing.label = [...labels].join(", ");
    } else {
      merged.set(key, { ...e });
    }
  }
  return [...merged.values()];
}

// ─── Version comparison ────────────────────────────────────────────────

export function hasPublishedEdges(version: string) {
  return compareVersionsDesc(version, "v0.17.0") <= 0;
}

export function compareVersionsDesc(a: string, b: string): number {
  const [av, bv] = [a, b].map((v) => v.slice(1).split("-", 1)[0]);
  const numeric = bv.localeCompare(av, "en", { numeric: true });
  if (numeric) return numeric;
  const [ap, bp] = [a, b].map((v) => v.slice(av.length + 2));
  if (!ap || !bp) return Number(!!ap) - Number(!!bp);
  const left = ap.split("."),
    right = bp.split(".");
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    if (left[i] === right[i]) continue;
    const an = /^\d+$/.test(left[i]),
      bn = /^\d+$/.test(right[i]);
    if (an !== bn) return an ? 1 : -1;
    if (an) return Number(right[i]) - Number(left[i]);
    return right[i] > left[i] ? 1 : -1;
  }
  return right.length - left.length;
}
