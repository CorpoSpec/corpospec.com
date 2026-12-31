import { exampleIndex } from "./agents.ts";
import { examples } from "./example.ts";

// Most declared IDs equal the extensionless path. Only ship the exceptions twice.
// Leave out files without an ID, and never put file contents in the search index.
export const recordSearch = examples.map(company => {
  const paths: string[] = [];
  const aliases: Record<string, string> = {};
  for (const { id, path } of exampleIndex(company).files) {
    if (!id) continue;
    paths.push(path);
    if (id !== path.replace(/\.(yaml|md)$/, "")) aliases[path] = id;
  }
  return { company: company.id, label: company.label, version: company.version, paths, aliases };
});

export type RecordSearch = typeof recordSearch;

// Keep the compact question index separate from the much larger record list.
// Include just the navigation labels and destinations for each reviewed tour.
export const tourSearch = examples.map(({ label, industry, story, topics, href, question, tour }) => ({
  label, industry, href, question,
  aliases: [story, ...topics].join(" "),
  steps: tour.map(({ label, sample }) => ({ label, href: sample.href })),
}));
export type TourSearch = typeof tourSearch;
