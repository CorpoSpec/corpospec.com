import { load } from "js-yaml";
import { examples } from "./example.ts";
import { PILLARS, pillarForSlug } from "./schemas.ts";

const labels = {
  maintained: "Maintained",
  outsourced: "Outsourced",
  planned: "Planned",
  not_applicable: "Not applicable",
};

function readPlan(raw: unknown) {
  if (!raw || typeof raw !== "object" || !("pillar" in raw) || typeof raw.pillar !== "string" ||
      !("rationale" in raw) || typeof raw.rationale !== "string" || !("mode" in raw) ||
      typeof raw.mode !== "string" || !Object.hasOwn(labels, raw.mode)) {
    throw new Error("Expected a pillar decision in governance/model.yaml");
  }
  const requirements = "requirements" in raw ? raw.requirements : [];
  if (!Array.isArray(requirements)) throw new Error("Missing requirements array");
  return {
    pillar: raw.pillar,
    mode: raw.mode,
    label: labels[raw.mode as keyof typeof labels],
    rationale: raw.rationale,
    requirements: requirements.length,
  };
}

const companies = examples.map((example) => {
  const file = example.byPath.get("governance/model");
  if (file?.schema?.slug !== "company-model") throw new Error("Missing model in " + example.id);
  const model = load(file.source);
  if (!model || typeof model !== "object" || !("pillars" in model) || !Array.isArray(model.pillars)) {
    throw new Error("Missing scope decisions for " + example.id);
  }
  const decisions = model.pillars.map(readPlan);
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
