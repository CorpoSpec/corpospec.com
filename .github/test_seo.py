"""Check discovery and indexing in a finished static build, without a network or browser."""
import argparse
from collections import defaultdict
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import unquote, urljoin, urlsplit
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://corpospec.com"
SITEMAP = "/sitemap-index.xml"
SOCIAL = "/brand/corpospec-social.png"
NS = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
VERSION = re.compile(r"v\d+\.\d+\.\d+")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def check_robots(dist):
    directives = defaultdict(list)
    for line in (dist / "robots.txt").read_text().splitlines():
        key, _, value = line.partition("#")[0].partition(":")
        directives[key.strip().lower()].append(value.strip())
    require("*" in directives["user-agent"], "robots.txt needs a wildcard user-agent")
    require(not any(directives["disallow"]), "robots.txt should allow public content")
    require(directives["sitemap"] == [SITE + SITEMAP], "Incorrect robots.txt sitemap")


def sitemap_urls(dist):
    def locations(path, root, entry):
        tree = ET.parse(path).getroot()
        require(tree.tag == NS + root and len(tree), f"Invalid or empty sitemap {path}")
        for node in tree:
            loc = node.findtext(NS + "loc", "")
            require(node.tag == NS + entry and loc.startswith(SITE + "/"),
                    f"Invalid sitemap entry in {path}: {loc}")
            yield loc.removeprefix(SITE)

    urls = set()
    for part in locations(dist / SITEMAP[1:], "sitemapindex", "sitemap"):
        require(re.fullmatch(r"/sitemap-\d+\.xml", part), f"Unexpected sitemap filename {part}")
        for route in locations(dist / part[1:], "urlset", "url"):
            require(route not in urls, f"Duplicate sitemap entry {route}")
            urls.add(route)
    return urls


class Page(HTMLParser):
    """Keep actual links distinct from JS state, head hints and syntax-highlighted examples."""

    def __init__(self, source):
        super().__init__()
        self.fields = defaultdict(list)
        self.alternates = set()
        self.links = set()
        self.capture = None
        self.feed(source)
        self.close()

    def handle_starttag(self, tag, attrs):
        if tag not in ("html", "main", "title", "h1", "meta", "link", "script", "style", "a"):
            return
        attr = dict(attrs)
        if tag == "html":
            self.fields["lang"].append(attr.get("lang", ""))
        elif tag == "main":
            self.fields["main"].append(True)
        elif tag in ("title", "h1", "style") or (tag == "script" and attr.get("type") == "application/ld+json"):
            self.capture = tag
            self.fields[tag].append("")
        elif tag == "meta":
            key = attr.get("name") or attr.get("property") or attr.get("http-equiv") or ""
            self.fields[key.lower()].append(attr.get("content") or "")
        elif tag == "link":
            for rel in (attr.get("rel") or "").lower().split():
                require(rel != "stylesheet", f"External stylesheet {attr.get('href')}")
                if rel == "alternate":
                    self.alternates.add((attr.get("type"), attr.get("href")))
                elif rel in ("canonical", "sitemap", "ai-catalog", "describedby"):
                    self.fields[rel].append(attr.get("href") or "")
        elif tag == "a" and attr.get("href") and "nofollow" not in (attr.get("rel") or "").split():
            self.links.add(attr["href"])

    def handle_data(self, text):
        if self.capture:
            self.fields[self.capture][-1] += text

    def handle_endtag(self, tag):
        if self.capture == tag:
            self.capture = None

    def one(self, key):
        values = self.fields[key]
        require(len(values) == 1 and values[0].strip(), f"Expected one nonempty {key}")
        return values[0].strip()

    def local_links(self, route):
        for href in self.links:
            url = urlsplit(urljoin(SITE + route, href))
            if url.scheme == "https" and url.netloc == "corpospec.com":
                yield unquote(url.path or "/")


def check_graph(page, canonical):
    graph = json.loads(page.one("script"))
    require(isinstance(graph, dict) and graph.get("@context") == "https://schema.org",
            "Missing schema.org context")
    nodes = graph.get("@graph", [])
    require(isinstance(nodes, list) and all(isinstance(node, dict) for node in nodes),
            "Malformed JSON-LD graph")
    pages = [node for node in nodes if node.get("@type") in ("WebPage", "TechArticle", "CollectionPage")]
    require(len(pages) == 1 and pages[0].get("url") == canonical, "Incorrect JSON-LD page URL")
    require(pages[0].get("headline") == page.one("title")
            and pages[0].get("description") == page.one("description"), "Stale JSON-LD metadata")
    if canonical == SITE + "/":
        require(any(node.get("@type") == "WebSite" and node.get("url") == canonical for node in nodes),
                "Missing WebSite or wrong home URL")
        return
    crumbs = [node for node in nodes if node.get("@type") == "BreadcrumbList"]
    require(len(crumbs) == 1, "Expected one BreadcrumbList")
    items = crumbs[0].get("itemListElement", [])
    require(isinstance(items, list) and len(items) >= 2 and all(isinstance(item, dict) for item in items)
            and items[-1].get("item") == canonical, "Incorrect breadcrumb destination")
    for i, item in enumerate(items, 1):
        require(item.get("@type") == "ListItem" and item.get("position") == i and item.get("name")
                and item.get("item", "").startswith(SITE + "/"), f"Invalid breadcrumb {i}")


def check_page(page, route, latest, redirects, unique):
    # Astro emits HTML refresh pages for old example paths on static hosts.
    destination = redirects.get(route)
    canonical = SITE + (destination or route)
    require(page.one("canonical") == canonical, f"Expected canonical {canonical}")
    robots = set(re.findall(r"[a-z]+", " ".join(page.fields["robots"]).lower()))
    release = re.match(r"^/schemas/(v[^/]+)/(.*)$", route)
    archived = release and release[1] != latest
    indexable = not (archived or destination or route == "/404.html")
    require(("noindex" in robots) == (not indexable), f"Incorrect indexability: {robots}")
    robots.update(re.findall(r"[a-z]+", " ".join(page.fields["googlebot"] + page.fields["bingbot"]).lower()))
    require(not (indexable and "noindex" in robots), "Unexpected crawler-specific noindex")
    require(not robots.intersection({"none", "nofollow"}), "Unexpected crawling restriction")
    if destination:
        require(page.one("refresh") == "0;url=" + destination and destination in page.links,
                f"Expected immediate redirect and fallback link to {destination}")
        return False
    require(not page.fields["refresh"], "Unrecognized refresh redirect")
    styles = "".join(page.fields["style"])
    require(styles and "@import" not in styles, "Expected inline CSS without blocking imports")
    require("data:font/" not in styles, "Keep fonts separate from page CSS for cache reuse")
    require(page.one("lang") == "en" and len(page.fields["main"]) == 1, "Missing language or main")
    heading = " ".join(page.one("h1").split())
    page.one("viewport")
    title, description = page.one("title"), page.one("description")
    require(page.one("og:url") == canonical and page.one("og:site_name") == "CorpoSpec",
            "Incorrect Open Graph identity")
    require(page.one("og:image:width") == "1200" and page.one("og:image:height") == "630"
            and page.one("twitter:card") == "summary_large_image", "Incorrect social preview dimensions")
    for prefix in ("og:", "twitter:"):
        require(page.one(prefix + "title") == title and page.one(prefix + "description") == description
                and page.one(prefix + "image") == SITE + SOCIAL, f"Inconsistent {prefix} metadata")
        page.one(prefix + "image:alt")
    if route == "/":
        require("/why/" in page.links, "Missing homepage link to the purpose of the standard")
        for key, href in (("sitemap", SITEMAP), ("ai-catalog", "/.well-known/ai-catalog.json"),
                          ("describedby", "/agents.json"), ("describedby", "/llms.txt")):
            require(href in page.fields[key] or SITE + href in page.fields[key],
                    f"Missing discovery hint for {href}")
    if route.startswith("/simulations/"):
        require("/simulations/data.json" in page.fields["describedby"]
                and "/simulations/data.json" in page.links, "Missing scenario data link")
    if release and release[2] not in ("", "explore/"):
        raw = SITE + route.rstrip("/") + ".schema.json"
        require(("application/schema+json", raw) in page.alternates, f"Missing alternate {raw}")
    if route.startswith("/example/"):
        previous = unique.setdefault(("example heading", heading), route)
        require(previous == route, f"Duplicate example heading also used by {previous}")
        require(any(kind in ("application/yaml", "text/markdown") and href
                    and href.startswith(SITE + "/agents/examples/")
                    and (href in page.links or href.removeprefix(SITE) in page.links)
                    for kind, href in page.alternates),
                "Missing alternate or download link to the raw example")
    if indexable:
        for key, value in (("title", title), ("description", description)):
            previous = unique.setdefault((key, value), route)
            require(previous == route, f"Duplicate {key} also used by {previous}")
        check_graph(page, canonical)
    return indexable


def verify(dist):
    check_robots(dist)
    worker = (dist / "font-cache.js").read_text()
    home = (dist / "index.html").read_text()
    for family in ("inter", "jetbrains-mono"):
        font, = (dist / "_astro").glob(f"{family}-latin-wght-normal.*.woff2")
        url = "/_astro/" + font.name
        require(url in worker and url in home, f"Missing fingerprinted font {url}")
    sitemap = sitemap_urls(dist)
    versions = [p.name for p in (dist / "schemas").iterdir() if VERSION.fullmatch(p.name) and p.is_dir()]
    require(versions, "Missing stable releases")
    latest = max(versions, key=lambda v: tuple(map(int, v[1:].split("."))))
    redirects = json.loads((ROOT / "src/lib/example-redirects.json").read_text())
    routes = {"/" + p.relative_to(dist).as_posix().removesuffix("index.html"): p
              for p in dist.rglob("*.html")}
    for old, new in redirects.items():
        require(old in routes and new in routes and new not in redirects, f"Broken redirect {old} -> {new}")
    expected = {"/", "/why/", "/guide/", "/guide/flows/", "/guide/lifecycle/", "/guide/close/",
                "/simulations/", "/simulations/financing/", "/simulations/expansion/", "/simulations/consolidation/",
                "/guide/pillars/", "/guide/group-reporting/", "/spec/", "/example/", "/agents/", "/schemas/",
                f"/schemas/{latest}/", f"/schemas/{latest}/explore/"}
    missing = (expected | {"/404.html"}) - routes.keys()
    require(not missing, f"Missing primary pages: {sorted(missing)}")
    graph, unique = {}, {}
    for route, path in sorted(routes.items()):
        try:
            page = Page(path.read_text(encoding="utf-8"))
            if check_page(page, route, latest, redirects, unique):
                graph[route] = set(page.local_links(route))
        except ValueError as exc:
            raise ValueError(f"{route}: {exc}") from exc
    require(sitemap == graph.keys(), f"Sitemap mismatch. Unexpected: {sorted(sitemap - graph.keys())[:5]}. "
            f"Missing: {sorted(graph.keys() - sitemap)[:5]}")

    # Do not let a sitemap, a redirect or an archived version hide an orphan.
    pending, reached = ["/"], set()
    while pending:
        route = pending.pop()
        if route not in reached:
            reached.add(route)
            pending.extend(graph[route].intersection(graph) - reached)
    require(reached == sitemap, f"Not reachable from the homepage: {sorted(sitemap - reached)[:5]}")
    require(json.loads((dist / "simulations/data.json").read_bytes())
            == json.loads((ROOT / "src/lib/simulation-data.json").read_bytes()), "Stale scenario results")
    for resource in ("/agents.json", "/llms.txt", "/llms-full.txt", "/simulations/data.json"):
        require((dist / resource[1:]).is_file() and any(resource in links for links in graph.values()),
                f"Missing or unlinked discovery resource {resource}")
    print(f"Verified SEO for {len(routes)} pages, {len(sitemap)} discoverable URLs and {len(redirects)} redirects")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dist", nargs="?", type=Path, default=ROOT / "dist")
    try:
        verify(parser.parse_args().dist)
    except (ValueError, OSError, ET.ParseError) as error:
        raise SystemExit(f"SEO check failed: {error}") from error
