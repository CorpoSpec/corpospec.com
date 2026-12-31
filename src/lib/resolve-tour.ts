import type { EvidenceStep } from "./evidence-tours.ts";
import { parseRecord, type indexRecords } from "./record-links.ts";

type Index = ReturnType<typeof indexRecords>;

function locate(step: EvidenceStep, index: Index) {
  const sample = index.byPath.get(step.path);
  // Only link a literal file in the same company, never a renamed ID or
  // an alias. Check the original YAML node including the decision header.
  if (!sample?.schema || sample.path.replace(/\.(yaml|md)$/, "") !== step.path) {
    throw new Error("Missing guided example " + step.path);
  }
  if (!/^[\w-]+(?:\.[\w-]+|\[(?:0|[1-9]\d*)\])*$/.test(step.field)) {
    throw new Error("Invalid evidence field " + step.field);
  }
  const keys = [...step.field.matchAll(/([\w-]+)|\[(\d+)\]/g)].map(m => m[1] ?? Number(m[2]));
  const line = parseRecord(sample.path, sample.source)?.line(keys, step.expect);
  if (!line) throw new Error("Review " + sample.path + " field " + step.field + " before publishing the tour.");
  return { ...step, sample, line };
}

function transition(index: Index, current: string, next?: string) {
  if (!next) return null;
  const links = index.links.get(current);
  if (!links) throw new Error("Missing record " + current);
  for (const direction of ["outgoing", "incoming"] as const) {
    const link = links[direction].find(row => row.file.path === next);
    if (link) return { direction, fields: link.fields };
  }
  // The writer's sequence never creates a reference that is absent in YAML.
  return { direction: "comparison" as const, fields: [] };
}

export function resolveTour(steps: EvidenceStep[], index: Index) {
  if (!steps.length || new Set(steps.map(step => step.path)).size !== steps.length) {
    throw new Error("A tour needs distinct records.");
  }
  const sources = steps.map(step => locate(step, index));
  return sources.map((step, i) => ({
    ...step,
    next: transition(index, step.sample.path, sources[i + 1]?.sample.path),
  }));
}
