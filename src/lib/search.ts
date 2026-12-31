export interface SearchRow {
  slug: string;
  title: string;
  pillar: string;
  summary: string;
  fields: string[];
  required: number;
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
  const words = q.split(" ");
  function score(row: T) {
    const slug = normalize(row.slug),
      title = normalize(row.title);
    if (slug === q || title === q) return 1;
    if (slug.startsWith(q) || title.startsWith(q)) return 2;
    if (slug.includes(q) || title.includes(q)) return 3;
    if (row.fields.some((field) => normalize(field) === q)) return 4;
    const all = normalize([row.slug, row.title, row.pillar, row.summary, ...row.fields].join(" "));
    return words.every((word) => all.includes(word)) ? 5 : 0;
  }
  return items
    .map((row) => ({ row, rank: score(row) }))
    .filter((item) => item.rank)
    .sort((a, b) => a.rank - b.rank)
    .map((item) => item.row);
}
