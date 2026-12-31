import { searchCatalog, type SearchRow } from "./search.ts";

export type ExplorerEdge = [from: number, to: number, label: string];
type Connection = [row: RecordRow, label: string];

interface RecordRow extends SearchRow {
  types: string[];
}
const ui = document.querySelector<HTMLElement>(".explorer")!;
const { records, edges }: { records: RecordRow[]; edges: ExplorerEdge[] } =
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
const shareLink = ui.querySelector<HTMLInputElement>("#explorer-link")!;
const warning = ui.querySelector<HTMLElement>("#selection-warning")!;
const center = ui.querySelector<HTMLAnchorElement>(".center")!;
const loop = ui.querySelector<HTMLElement>(".recursive")!;
const connections = ui.querySelector<HTMLElement>("#connections")!;
const diagram = ui.querySelector<HTMLElement>(".diagram")!;
const wires = diagram.querySelector("svg")!;
const layer = wires.querySelector("g")!;
const tabs = ui.querySelectorAll<HTMLButtonElement>(".tabs [aria-controls]");
const mobile = matchMedia("(max-width: 880px)");
// The diagram stacks and hides #wires below the sidebar breakpoint.
const stacked = matchMedia("(max-width: 675px)");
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
  link.textContent = row.title;
  if (detail) link.append(label(detail.replaceAll(".", ".\u200b"), "small"));
  return link;
}

function selected() {
  return new URLSearchParams(location.hash.slice(1)).get("entity");
}

// Filtering reorders the same records. Reuse their links and keep the current
// selection even when it temporarily falls outside the filtered list.
const choiceLinks = new Map<RecordRow, HTMLAnchorElement>();
let activeChoice: HTMLAnchorElement | undefined;
function choiceLink(row: RecordRow) {
  let link = choiceLinks.get(row);
  if (!link) {
    link = node(row);
    choiceLinks.set(row, link);
  }
  return link;
}

function renderChoices() {
  const rows = searchCatalog(records, query.value).filter(
    (row) => !group.value || row.pillar === group.value,
  );
  choices.replaceChildren(...rows.map(choiceLink));
  ui.querySelector(".count")!.textContent = rows.length + (rows.length === 1 ? " schema" : " schemas");
  empty.hidden = rows.length !== 0;
  choices.hidden = !rows.length;
  if (activeChoice) choices.scrollTop = 0;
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

// Both sides can change together. Read their geometry in one frame, then
// replace the paths in one write. The stacked layout uses just the HTML links.
let drawPending = false;
function scheduleDraw() {
  if (drawPending || stacked.matches || connections.hidden) return;
  drawPending = true;
  requestAnimationFrame(draw);
}
function draw() {
  drawPending = false;
  if (stacked.matches || connections.hidden) return;
  const offset = wires.getBoundingClientRect();
  if (!offset.width) return;
  const mid = center.getBoundingClientRect();
  const y = mid.top + mid.height / 2 - offset.top;
  const bounds = Array.from(diagram.querySelectorAll(".links a"), (link) => link.getBoundingClientRect());
  const paths = bounds.map((rect) => {
    const incoming = rect.left < mid.left;
    const x1 = (incoming ? rect.right : mid.right) - offset.left;
    const x2 = (incoming ? mid.left : rect.left) - offset.left - 3;
    const endY = rect.top + rect.height / 2 - offset.top;
    const [y1, y2] = incoming ? [endY, y] : [y, endY];
    const m = (x1 + x2) / 2;
    const curve = document.createElementNS("http://www.w3.org/2000/svg", "path");
    curve.setAttribute("d", `M${x1} ${y1} C${m} ${y1},${m} ${y2},${x2} ${y2}`);
    curve.setAttribute("marker-end", "url(#head)");
    return curve;
  });
  layer.replaceChildren(...paths);
}
stacked.addEventListener("change", scheduleDraw);
const resize = new ResizeObserver(scheduleDraw);
resize.observe(diagram);
resize.observe(center);
for (const section of diagram.querySelectorAll(".side")) resize.observe(section);

function showSide(direction: "incoming" | "outgoing", links: Connection[]) {
  const side = diagram.querySelector<HTMLElement>("#" + direction)!;
  const pager = side.querySelector<HTMLElement>(".pager")!;
  const [prev, next] = pager.querySelectorAll("button");
  const list = side.querySelector(".links")!;
  side.querySelector("h3 span")!.textContent = String(links.length);
  const size = 4;
  let start = 0;
  function show() {
    const items = links.slice(start, start + size);
    list.replaceChildren(...items.map(([row, detail]) => node(row, detail)));
    if (!links.length) list.append(label("No connections", "p"));
    pager.style.visibility = links.length <= size ? "hidden" : "visible";
    prev.disabled = start === 0;
    next.disabled = start + size >= links.length;
    pager.querySelector("span")!.textContent = `${start + 1}–${start + items.length} of ${links.length}`;
    scheduleDraw();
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

let displayedSlug: string | null;
function showRecord() {
  const slug = selected();
  displayedSlug = slug;
  const row = slug && bySlug.get(slug);
  const fallback = records.find((item) =>
    group.value ? item.pillar === group.value : item.slug === "person",
  );
  const current = row || fallback || records[0];
  warning.hidden = !slug || !!row;
  warning.textContent = warning.hidden
    ? ""
    : "This schema is unavailable in this version. Showing " + current.title + " instead.";
  const url = base + current.slug + "/";
  reference.href = url;
  info.querySelector("#group")!.textContent = groups.get(current.pillar)!.text + " / " + current.slug;
  title.textContent = current.title;
  info.querySelector("p")!.textContent = current.summary ? current.summary + "." : "";
  center.href = url;
  center.querySelector("strong")!.textContent = current.title;
  center.querySelector("small")!.textContent =
    current.fields.length + " fields · " + current.required + " required";
  const icon = document.getElementById("symbol-" + current.pillar) as HTMLTemplateElement;
  center.querySelector(".symbol")!.replaceChildren(icon.content.cloneNode(true));
  const incoming: Connection[] = [];
  const outgoing: Connection[] = [];
  let self: string | undefined;
  for (const [from, to, detail] of edges) {
    if (records[from] === current && records[to] === current) self = detail;
    else if (records[to] === current) incoming.push([records[from], detail]);
    else if (records[from] === current) outgoing.push([records[to], detail]);
  }
  showSide("incoming", incoming);
  showSide("outgoing", outgoing);
  loop.hidden = self === undefined;
  loop.textContent = self === undefined
    ? ""
    : "References another " + current.title + " record" + (self ? " via " + self : "");
  tabs[1].querySelector("span")!.textContent = String(current.fields.length);
  pendingFields = current;
  activeChoice?.removeAttribute("aria-current");
  activeChoice = choiceLink(current);
  activeChoice.setAttribute("aria-current", "true");
  showView();
  if (activeChoice.isConnected) {
    choices.scrollTop = activeChoice.offsetTop - (choices.clientHeight - activeChoice.offsetHeight) / 2;
  }
}

// Only build the field list when visible. Switching views can reuse it
// until a different schema is selected.
let pendingFields: RecordRow | undefined;
function renderFields() {
  if (!pendingFields || !connections.hidden) return;
  const current = pendingFields;
  pendingFields = undefined;
  const url = base + current.slug + "/";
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
}

function showView() {
  if (!activeChoice) return;
  const fields = new URLSearchParams(location.search).get("view") === "fields";
  for (const button of tabs) {
    const id = button.getAttribute("aria-controls")!;
    const visible = id === (fields ? "columns" : "connections");
    button.setAttribute("aria-pressed", String(visible));
    document.getElementById(id)!.hidden = !visible;
  }
  // Share the displayed record and view, excluding filters and unrelated query parameters.
  shareLink.value = location.origin + base + "explore/" + (fields ? "?view=fields" : "") + activeChoice.hash;
  shareLink.hidden = true;
  share.dataset.copy = shareLink.value;
  renderFields();
  scheduleDraw();
}

for (const tab of tabs) {
  tab.onclick = () => {
    // Schema links change only the hash. Keep the view when navigating between them.
    const url = new URL(location.href);
    if (tab.getAttribute("aria-controls") === "columns") url.searchParams.set("view", "fields");
    else url.searchParams.delete("view");
    history.replaceState(history.state, "", url);
    showView();
  };
}
ui.addEventListener("click", (event) => {
  if (!(event.target instanceof Element) || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
    return;
  const anchor = event.target.closest("a");
  if (!anchor?.hash.startsWith("#entity=")) return;
  if (mobile.matches) info.scrollIntoView({ block: "start" });
  if (!choices.contains(anchor) || mobile.matches) title.focus({ preventScroll: true });
});
// Back and Forward can restore both the query and the fragment. In that case
// the browser can fire popstate without a hashchange.
window.addEventListener("popstate", showRecord);
window.addEventListener("hashchange", () => {
  if (selected() !== displayedSlug) showRecord();
});
renderChoices();
showRecord();
document.fonts.ready.then(scheduleDraw);
