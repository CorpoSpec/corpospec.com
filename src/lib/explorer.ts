import { searchCatalog, type SearchRow } from "./search.ts";
import type { RelationEdge } from "./schemas.ts";

interface RecordRow extends SearchRow {
  types: string[];
}
const ui = document.querySelector<HTMLElement>(".explorer")!;
const { records, edges }: { records: RecordRow[]; edges: RelationEdge[] } =
  JSON.parse(document.getElementById("explorer-data")!.textContent!);
const bySlug = new Map(records.map((row) => [row.slug, row]));
const base = ui.dataset.base!;
const query = ui.querySelector("input")!;
const group = ui.querySelector("select")!;
const groups = new Map(Array.from(group.options, (option) => [option.value, option]));
const choices = ui.querySelector<HTMLElement>("#choices")!;
const empty = ui.querySelector<HTMLElement>(".no-results")!;
const info = ui.querySelector<HTMLElement>(".info")!;
const title = info.querySelector("h2")!;
const reference = ui.querySelector<HTMLAnchorElement>("#open-reference")!;
const share = ui.querySelector<HTMLButtonElement>("#share")!;
const warning = ui.querySelector<HTMLElement>("#selection-warning")!;
const center = ui.querySelector<HTMLAnchorElement>(".center")!;
const loop = ui.querySelector<HTMLElement>(".recursive")!;
const diagram = ui.querySelector<HTMLElement>(".diagram")!;
const wires = diagram.querySelector("svg")!;
const layer = wires.querySelector("g")!;
const tabs = ui.querySelectorAll<HTMLButtonElement>(".tabs [aria-controls]");
const mobile = matchMedia("(max-width: 880px)");
const initial = new URLSearchParams(location.search).get("pillar");
if (initial && groups.has(initial)) group.value = initial;

function label(text: string, tag = "span") {
  const item = document.createElement(tag);
  item.textContent = text;
  return item;
}

function node(row: RecordRow, detail?: string) {
  const link = document.createElement("a");
  link.href = "#entity=" + row.slug;
  link.style.setProperty("--tint", groups.get(row.pillar)!.dataset.color!);
  link.append(label(row.title));
  if (detail) link.append(label(detail.replaceAll(".", ".\u200b"), "small"));
  return link;
}

function selected() {
  return new URLSearchParams(location.hash.slice(1)).get("entity");
}

let current: RecordRow;
function activeLink(scroll = false) {
  for (const item of choices.querySelectorAll("a")) {
    if (item.hash === "#entity=" + current.slug) {
      item.setAttribute("aria-current", "true");
      if (scroll) choices.scrollTop = item.offsetTop - (choices.clientHeight - item.offsetHeight) / 2;
    } else item.removeAttribute("aria-current");
  }
}

function renderChoices() {
  const rows = searchCatalog(records, query.value).filter(
    (row) => !group.value || row.pillar === group.value,
  );
  choices.replaceChildren(...rows.map((row) => node(row)));
  choices.scrollTop = 0;
  ui.querySelector(".count")!.textContent = rows.length + (rows.length === 1 ? " schema" : " schemas");
  empty.hidden = rows.length !== 0;
  choices.hidden = !rows.length;
  activeLink();
}

query.oninput = renderChoices;
query.onkeydown = (event) => {
  if (event.key === "Enter") choices.querySelector("a")?.click();
  if (event.key === "ArrowDown") {
    event.preventDefault();
    choices.querySelector("a")?.focus();
  }
};
group.onchange = renderChoices;
empty.querySelector("button")!.onclick = () => {
  group.value = "";
  query.value = "";
  renderChoices();
  query.focus();
};
choices.onkeydown = (event) => {
  if (!(event.target instanceof HTMLAnchorElement)) return;
  if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
  event.preventDefault();
  const next =
    event.key === "ArrowUp"
      ? (event.target.previousElementSibling ?? query)
      : event.target.nextElementSibling;
  if (next instanceof HTMLElement) next.focus();
};

// Measure only visible buttons. Lines stay attached when long field names wrap,
// fonts load or the viewport changes. The HTML links work without the SVG.
function draw() {
  layer.replaceChildren();
  if (!wires.clientWidth) return;
  const offset = wires.getBoundingClientRect();
  const mid = center.getBoundingClientRect();
  const y = mid.top + mid.height / 2 - offset.top;
  for (const link of diagram.querySelectorAll(".links a")) {
    const rect = link.getBoundingClientRect();
    const incoming = rect.left < mid.left;
    const x1 = (incoming ? rect.right : mid.right) - offset.left;
    const x2 = (incoming ? mid.left : rect.left) - offset.left - 3;
    const endY = rect.top + rect.height / 2 - offset.top;
    const [y1, y2] = incoming ? [endY, y] : [y, endY];
    const m = (x1 + x2) / 2;
    const curve = document.createElementNS("http://www.w3.org/2000/svg", "path");
    curve.setAttribute("d", `M${x1} ${y1} C${m} ${y1},${m} ${y2},${x2} ${y2}`);
    curve.setAttribute("marker-end", "url(#head)");
    layer.append(curve);
  }
}
const resize = new ResizeObserver(draw);
resize.observe(diagram);
resize.observe(center);
for (const section of diagram.querySelectorAll(".side")) resize.observe(section);

function showSide(direction: "incoming" | "outgoing", links: RelationEdge[]) {
  const side = diagram.querySelector<HTMLElement>("#" + direction)!;
  const pager = side.querySelector<HTMLElement>(".pager")!;
  const [prev, next] = pager.querySelectorAll("button");
  const list = side.querySelector(".links")!;
  const key = direction === "incoming" ? "from" : "to";
  side.querySelector("h3 span")!.textContent = String(links.length);
  const size = 4;
  let start = 0;
  function show() {
    const items = links.slice(start, start + size);
    list.replaceChildren(...items.map((edge) => node(bySlug.get(edge[key])!, edge.label)));
    if (!links.length) list.append(label("No connections", "p"));
    pager.style.visibility = links.length <= size ? "hidden" : "visible";
    prev.disabled = start === 0;
    next.disabled = start + size >= links.length;
    pager.querySelector("span")!.textContent = `${start + 1}–${start + items.length} of ${links.length}`;
    draw();
  }
  prev.onclick = () => {
    start -= size;
    show();
  };
  next.onclick = () => {
    start += size;
    show();
  };
  show();
}

function showRecord() {
  const slug = selected();
  const row = slug && bySlug.get(slug);
  const fallback = records.find((item) =>
    group.value ? item.pillar === group.value : item.slug === "person",
  );
  current = row || fallback || records[0];
  warning.hidden = !slug || !!row;
  warning.textContent = warning.hidden
    ? ""
    : "This schema is unavailable in this version. Showing " + current.title + " instead.";
  const url = base + current.slug + "/";
  reference.href = url;
  share.dataset.copy = location.origin + base + "explore/#entity=" + current.slug;
  info.querySelector("#group")!.textContent = groups.get(current.pillar)!.text + " / " + current.slug;
  title.textContent = current.title;
  info.querySelector("p")!.textContent = current.summary ? current.summary + "." : "";
  center.href = url;
  center.querySelector("strong")!.textContent = current.title;
  center.querySelector("small")!.textContent =
    current.fields.length + " fields · " + current.required + " required";
  const icon = document.getElementById("symbol-" + current.pillar) as HTMLTemplateElement;
  center.querySelector(".symbol")!.replaceChildren(icon.content.cloneNode(true));
  const other = edges.filter((edge) => edge.from !== edge.to);
  showSide(
    "incoming",
    other.filter((edge) => edge.to === current.slug),
  );
  showSide(
    "outgoing",
    other.filter((edge) => edge.from === current.slug),
  );
  const self = edges.find((edge) => edge.from === current.slug && edge.to === current.slug);
  loop.hidden = !self;
  loop.textContent = self ? "References another " + current.title + " record via " + self.label : "";
  tabs[1].querySelector("span")!.textContent = String(current.fields.length);
  ui.querySelector(".field-links")!.replaceChildren(
    ...current.fields.map((name, index) => {
      const link = document.createElement("a");
      link.href = url + "#field-" + name;
      link.append(
        label(name),
        label(current.types[index]),
        label(index < current.required ? "Required" : "Optional", "small"),
      );
      return link;
    }),
  );
  activeLink(true);
}

tabs.forEach(
  (tab) =>
    (tab.onclick = () => {
      for (const button of tabs) {
        button.setAttribute("aria-pressed", String(button === tab));
        document.getElementById(button.getAttribute("aria-controls")!)!.hidden = button !== tab;
      }
      draw();
    }),
);
ui.addEventListener("click", (event) => {
  if (!(event.target instanceof Element) || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
    return;
  const anchor = event.target.closest("a");
  if (!anchor?.hash.startsWith("#entity=")) return;
  if (mobile.matches) info.scrollIntoView({ block: "start" });
  if (!choices.contains(anchor) || mobile.matches) title.focus({ preventScroll: true });
});
window.addEventListener("hashchange", showRecord);
showRecord();
renderChoices();
activeLink(true);
document.fonts.ready.then(draw);
