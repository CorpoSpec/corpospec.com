import { graph, initialRoute, route, routeQuery } from "./record-route.ts";
import type { exampleGraph } from "./example-graph.ts";
import { exampleFileHref } from "./example-profiles.ts";

export function activateRoute(box: HTMLDetailsElement) {
  const { files, defaults, companyId }: ReturnType<typeof exampleGraph> =
    JSON.parse(box.querySelector("#trace-data")!.textContent!);
  const links = graph(files);
  const choices = Array.from(box.querySelectorAll<HTMLElement>(".choice"), root => ({
    filter: root.querySelector("input")!,
    select: root.querySelector("select")!,
    text: root.querySelector<HTMLElement>(".selection")!,
    count: root.querySelector<HTMLElement>(".matches")!,
  }));
  const both = box.querySelector<HTMLInputElement>("[type=checkbox]")!;
  const copy = box.querySelector<HTMLButtonElement>(".copy")!;
  const fallback = box.querySelector<HTMLInputElement>("#trace-link")!;
  const swap = box.querySelector<HTMLButtonElement>(".swap")!;
  const result = box.querySelector("ol")!;
  const outcome = box.querySelector<HTMLElement>(".outcome")!;

  const aliases: Record<string, string> = JSON.parse(document.getElementById("file-tree")?.dataset.aliases ?? "{}");
  const optionNames = files.map(([path, slug]) => {
    const name = aliases[path] ?? path.split("/").pop()!.replace(/\.(yaml|md)$/, "");
    return name + " · " + (slug ?? "local file");
  });
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const name of optionNames) {
    if (seen.has(name)) repeated.add(name);
    seen.add(name);
  }
  function populate(index: number, selected: number) {
    const { select, filter, count } = choices[index];
    const query = filter.value.trim().toLowerCase().replace(/^\.corpospec\//, "");
    const terms = query.split(/\s+/);
    const list = document.createDocumentFragment();
    for (const [i, [path, slug]] of files.entries()) {
      const id = aliases[path] ?? path.replace(/\.(yaml|md)$/, "");
      const key = (path + " " + id + " " + (slug ?? "local")).toLowerCase();
      if (!terms.every(term => key.includes(term))) continue;
      if (query === path.toLowerCase() || query === id.toLowerCase()) selected = i;
      const name = optionNames[i];
      list.append(new Option(repeated.has(name) ? name + " · " + path : name, String(i)));
    }
    select.replaceChildren(list);
    select.disabled = !select.options.length;
    count.textContent = select.options.length + (select.options.length === 1 ? " file" : " files");
    if (selected < 0 || select.querySelector('option[value="' + selected + '"]')) {
      select.value = String(selected);
    }
  }

  function show() {
    result.replaceChildren();
    const [start, end] = choices.map(({ select, text }) => {
      const index = select.value ? Number(select.value) : -1;
      text.textContent = files[index]?.[0] ?? (select.disabled ? "No files match this filter." : "Choose a file.");
      return index;
    });
    const ready = start >= 0 && end >= 0;
    swap.disabled = copy.disabled = !ready;
    copy.dataset.copy = ready
      ? location.origin + box.dataset.base + routeQuery(files[start][0], files[end][0], both.checked)
      : "";
    fallback.value = copy.dataset.copy;
    fallback.hidden = true;
    if (!ready) {
      outcome.textContent = "Select a file at each end to show a path.";
      return;
    }
    if (!files[start][1] || !files[end][1]) {
      outcome.textContent = "A selected file has no registered schema. Choose two registered records.";
      return;
    }
    if (start === end) {
      outcome.textContent = "Both selections point to the same file. Choose a different destination.";
      return;
    }
    const path = route(links, start, end, both.checked);
    if (!path) {
      outcome.textContent = !both.checked && route(links, start, end, true)
        ? "No forward path. Allow backwards references to see a connection."
        : "No path through registered references in this company.";
      return;
    }
    const reversed = path.filter(step => step.reverse).length;
    outcome.textContent = path.length + (path.length === 1 ? " link" : " links") +
      " across " + (path.length + 1) + " records" + (reversed ? " · " + reversed + " followed backwards" : "");
    const nodes = [start, ...path.map(step => step.target)];
    for (const [i, index] of nodes.entries()) {
      const [name, slug] = files[index];
      const row = document.createElement("li");
      const node = document.createElement("div");
      node.className = "node";
      node.dataset.step = String(i + 1);
      const link = document.createElement("a");
      link.textContent = name;
      link.href = exampleFileHref(companyId, name) + "#files";
      const type = document.createElement("span");
      type.textContent = slug;
      node.append(link, type);
      row.append(node);
      const step = path[i];
      if (step) {
        const edge = document.createElement("div");
        edge.className = "edge";
        const direction = document.createElement("span");
        const source = step.reverse ? i + 2 : i + 1;
        const target = step.reverse ? i + 1 : i + 2;
        direction.textContent = "Record " + source + " points to " + target + " via";
        edge.append(direction);
        for (const field of step.fields) {
          const code = document.createElement("code");
          code.textContent = field;
          edge.append(code);
        }
        row.append(edge);
      }
      result.append(row);
    }
  }

  function choose(start: number, end: number, backwards: boolean) {
    both.checked = backwards;
    choices.forEach(({ filter }, i) => {
      filter.value = "";
      populate(i, i ? end : start);
    });
    show();
  }

  for (const [i, { select, filter }] of choices.entries()) {
    filter.addEventListener("input", () => {
      populate(i, select.value ? Number(select.value) : defaults[i]);
      show();
    });
    select.addEventListener("change", show);
  }
  both.addEventListener("change", show);
  swap.addEventListener("click", () => choose(Number(choices[1].select.value), Number(choices[0].select.value), both.checked));
  box.querySelector(".reset")!.addEventListener("click", () => choose(...defaults, false));
  // Save committed choices only. Filter input stays local and never enters a URL.
  const remember = () => {
    const url = copy.dataset.copy;
    if (url && url !== location.href) history.replaceState(history.state, "", url);
  };
  box.addEventListener("change", remember);
  swap.addEventListener("click", remember);
  box.querySelector(".reset")!.addEventListener("click", remember);
  const initial = initialRoute(files, defaults, location.search, links);
  if (initial) choose(initial.start, initial.end, initial.both);
  else {
    choose(-1, -1, false);
    outcome.textContent = "The shared selection is unavailable here. Reset or choose two files from this company.";
  }
  if (location.hash === "#trace") {
    box.open = true;
    box.scrollIntoView();
  }
}
