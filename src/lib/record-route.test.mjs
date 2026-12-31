import assert from "node:assert/strict";
import test from "node:test";
import { examples } from "./example.ts";
import { exampleIndex } from "./agents.ts";
import { exampleGraph } from "./example-graph.ts";
import { exampleFileHref } from "./example-profiles.ts";
import { graph, route, initialRoute, routeQuery } from "./record-route.ts";

const records = [
  ["a.yaml", "sample", [[2, ["from", "events[2].from"]], [0, ["self"]]]],
  ["b.yaml", "sample", [[2, ["owner"]]]],
  ["c.yaml", "sample", [[0, ["target"]]]],
  ["local.yaml", null, []],
];

test("traversal retains direction and every matching field despite loops and aliases", () => {
  const adjacency = graph(records);
  assert.equal(route(adjacency, 0, 1, false), null);
  assert.deepEqual(route(adjacency, 0, 1, true), [
    { target: 2, fields: ["from", "events[2].from"], reverse: false },
    { target: 1, fields: ["owner"], reverse: true },
  ]);
  assert.equal(route(adjacency, 2, 0, true)[0].reverse, false);
  assert.equal(route(adjacency, 2, 3, true), null);
  assert.deepEqual(route(adjacency, 0, 0, true), []);
  assert.throws(() => graph([["local.yaml", null, [[0, ["note"]]]]]));
});

test("shared paths are exact company-local filenames", () => {
  const defaults = [0, 2];
  const parse = q => initialRoute(records, defaults, q);
  assert.deepEqual(parse(""), { start: 0, end: 2, both: false });
  assert.deepEqual(parse("?start=b.yaml"), { start: 1, end: 2, both: false });
  assert.deepEqual(parse("?start=c.yaml"), { start: 2, end: 0, both: false });
  assert.deepEqual(parse("?start=c.yaml&end=b.yaml"), { start: 2, end: 1, both: false });
  assert.deepEqual(parse("?start=c.yaml&end=c.yaml"), { start: 2, end: 2, both: false });
  assert.deepEqual(parse(routeQuery("c.yaml", "a.yaml", true).split("#")[0]), { start: 2, end: 0, both: true });
  for (const q of ["?links=unknown", "?start=unknown", "?end=", "?end=b.yaml&end=a.yaml", "?start=../a.yaml"]) {
    assert.equal(parse(q), null, q);
  }
});

for (const company of examples) {
  test(company.id + " uses the agent index and shortest reference paths", () => {
    const { files, defaults, companyId } = exampleGraph(company);
    assert.equal(companyId, company.id);
    const index = exampleIndex(company);
    const adjacency = graph(files);
    assert.ok(route(adjacency, ...defaults, false)?.length);
    assert.equal(files.length, index.files.length);
    // Compare with the public machine-readable index. Do not treat opaque
    // pointers or local references as typed graph neighbors.
    const expected = index.files.map(() => []);
    const position = new Map(index.files.map((file, i) => [file.path, i]));
    for (const [i, file] of index.files.entries()) {
      assert.equal(files[i][0], file.path);
      assert.equal(exampleFileHref(companyId, files[i][0]), new URL(file.browse_url).pathname);
      assert.equal(files[i][1], file.schema);
      if (file.references.length) {
        const query = "?start=" + encodeURIComponent(file.path);
        const selection = initialRoute(files, defaults, query, adjacency);
        assert.equal(selection.start, i);
        assert.equal(selection.both, false);
        assert.ok(route(adjacency, i, selection.end, false)?.length, file.path);
      }
      assert.deepEqual(files[i][2], file.references.map(r => [position.get(r.path), r.fields]));
      for (const r of file.references) expected[i].push(position.get(r.path));
    }
    for (const both of [false, true]) {
      const edges = expected.map(targets => new Set(targets));
      if (both) for (const [i, targets] of expected.entries()) for (const j of targets) edges[j].add(i);
      for (const start of new Set([...defaults, ...company.tour.map(t => position.get(t.sample.path))])) {
        const distances = new Map([[start, 0]]);
        for (const [from, distance] of distances) {
          for (const to of edges[from]) if (!distances.has(to)) distances.set(to, distance + 1);
        }
        for (const end of files.keys()) {
          const path = route(adjacency, start, end, both);
          assert.equal(path?.length, distances.get(end));
          if (!path) continue;
          let at = start;
          for (const hop of path) {
            assert.ok(both || !hop.reverse);
            const [a, b] = hop.reverse ? [hop.target, at] : [at, hop.target];
            const edge = index.files[a].references.find(r => r.path === files[b][0]);
            assert.deepEqual(hop.fields, edge.fields);
            at = hop.target;
          }
          assert.equal(at, end);
        }
      }
    }
  });
}
