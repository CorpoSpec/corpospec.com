// File indices are local to one static company snapshot. Share paths, never
// array positions. A single record pair can have several supporting fields.
export type Edge = [target: number, fields: string[]];
export type RecordNode = [path: string, href: string, schema: string | null, edges: Edge[]];
export interface Hop {
  target: number;
  fields: string[];
  reverse: boolean;
}

export function graph(records: RecordNode[]): Hop[][] {
  const adjacency: Hop[][] = records.map(() => []);
  for (const [source, [, , slug, edges]] of records.entries()) {
    for (const [target, fields] of edges) {
      if (!slug || !records[target]?.[2] || !fields.length) throw new Error("Missing typed reference");
      adjacency[source].push({ target, fields, reverse: false });
      if (source !== target) adjacency[target].push({ target: source, fields, reverse: true });
    }
  }
  // Prefer a forward reference when either direction could describe a hop.
  for (const neighbors of adjacency) {
    neighbors.sort((a, b) => Number(a.reverse) - Number(b.reverse) || a.target - b.target);
  }
  return adjacency;
}

export function route(adjacency: Hop[][], start: number, end: number, both: boolean) {
  if (!adjacency[start] || !adjacency[end]) return null;
  const previous = new Map<number, { from: number; hop: Hop }>();
  const queue = [start];
  for (const from of queue) {
    if (from === end) break;
    for (const hop of adjacency[from]) {
      if ((!both && hop.reverse) || hop.target === start || previous.has(hop.target)) continue;
      previous.set(hop.target, { from, hop });
      queue.push(hop.target);
    }
  }
  const path: Hop[] = [];
  for (let at = end; at !== start;) {
    const item = previous.get(at);
    if (!item) return null;
    path.push(item.hop);
    at = item.from;
  }
  return path.reverse();
}

export function routeQuery(start: string, end: string, both: boolean) {
  return "?" + new URLSearchParams({ start, end, links: both ? "both" : "out" }) + "#trace";
}

export function initialRoute(files: RecordNode[], defaults: [number, number], search: string, links = graph(files)) {
  const params = new URLSearchParams(search);
  const position = (key: string, fallback: number) => {
    if (!params.has(key)) return fallback;
    if (params.getAll(key).length !== 1) return -1;
    return files.findIndex(([path]) => path === params.get(key));
  };
  const start = position("start", defaults[0]);
  let end = position("end", defaults[1]);
  const mode = params.get("links") ?? "out";
  if (start < 0 || end < 0 || !["out","both"].includes(mode) || params.getAll("links").length > 1) return null;
  // Only suggest a destination when a record shortcut omits it. Keep the
  // company's tour when reachable, otherwise follow a direct reference.
  const both = mode === "both";
  if (params.has("start") && !params.has("end") && !route(links, start, end, both)?.length) {
    end = links[start].find(hop => !hop.reverse)?.target ?? end;
  }
  return { start, end, both };
}
