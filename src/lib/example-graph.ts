import { connections, type examples } from "./example.ts";
import { graph, route, type RecordNode } from "./record-route.ts";

// Endpoints in each guide's checked tour. Intermediate records are computed
// exclusively from the company's schema-backed references, never prose.
const pairs: Record<string, [number, number]> = {
  acme: [3, 4], "creator-acme": [1, 2], fieldwork: [1, 3], forge: [2, 5],
  relay: [1, 2], roastery: [2, 0], studio: [2, 0], swim: [1, 3],
};

export function exampleGraph(company: typeof examples[number]) {
  const paths = new Map(company.files.map(({ path }, i) => [path, i]));
  const files: RecordNode[] = company.files.map(file => [
    file.path, file.schema?.slug ?? null,
    connections(company, file).outgoing.map(link => [paths.get(link.file.path)!, link.fields]),
  ]);
  const [a, b] = pairs[company.id];
  const start = paths.get(company.tour[a].sample.path)!;
  const end = paths.get(company.tour[b].sample.path)!;
  if (!route(graph(files), start, end, false)?.length) {
    throw new Error("Check the suggested record route for " + company.id);
  }
  return { companyId: company.id, files, defaults: [start, end] as [number, number] };
}
