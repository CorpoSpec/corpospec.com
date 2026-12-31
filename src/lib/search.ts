import type { TourSearch } from "./example-search.ts";

export interface SearchRow {
  slug: string;
  title: string;
  pillar: string;
  summary: string;
  fields: string[];
  required: number;
}

// A reader may type "cafe" or "12000" after seeing “café” or “12,000”.
// Only relax spelling for questions. IDs and schema names retain their syntax.
function tourTerm(value: string) {
  return normalize(value.normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/[’']/g, "").replace(/(\d),(?=\d)/g, "$1").replace(/[?,.]/g, " "));
}

export function searchTours(companies: TourSearch, value: string) {
  const q = tourTerm(value);
  if (!q || q.includes("/")) return [];
  const words = q.split(" ");
  const results = [];
  for (const { label, industry, aliases, href, question, steps } of companies) {
    const name = tourTerm(label);
    const step = steps.find(row => {
      const title = tourTerm(row.label);
      return q === title || q === name + " " + title;
    });
    if (step) {
      results.push({ title: label + " · " + step.label, href: step.href, detail: "Tour step", rank: 0 });
      continue;
    }
    const text = tourTerm([name, industry, "example", aliases, question, ...steps.map(s => s.label)].join(" "));
    if (!words.every(word => text.includes(word))) continue;
    results.push({ title: question, href, detail: label, rank: q === name || q === tourTerm(question) ? 0 : 1 });
  }
  return results.sort((a, b) => a.rank - b.rank);
}

export function normalize(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[-_\s]+/g, " ");
}

/** Rank literal slug and title matches before fields and descriptions. */
export function searchCatalog<T extends Omit<SearchRow, "required">>(items: T[], value: string): T[] {
  const q = normalize(value);
  if (!q) return items;
  const literal = value.trim().toLowerCase();
  const words = q.split(" ");
  function score(row: T) {
    const slug = normalize(row.slug),
      title = normalize(row.title);
    // “Security Control” is the title of control, while security-control
    // is a different schema. Keep punctuation for this first comparison.
    if (row.slug.toLowerCase() === literal || row.title.toLowerCase() === literal) return 1;
    if (slug === q || title === q) return 2;
    if (slug.startsWith(q) || title.startsWith(q)) return 3;
    if (slug.includes(q) || title.includes(q)) return 4;
    if (row.fields.some((field) => normalize(field) === q)) return 5;
    const all = normalize([row.slug, row.title, row.pillar, row.summary, ...row.fields].join(" "));
    return words.every((word) => all.includes(word)) ? 6 : 0;
  }
  return items
    .map((row) => ({ row, rank: score(row) }))
    .filter((item) => item.rank)
    .sort((a, b) => a.rank - b.rank)
    .map((item) => item.row);
}
