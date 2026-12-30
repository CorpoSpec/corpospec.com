// Match the version in the URL, including prerelease identifiers.
export function indexable(path: string, latest: string) {
  const release = path.match(/^\/schemas\/(v[^/]+)\//)?.[1];
  return !path.startsWith("/404") && (!release || release === latest);
}

export function structuredData(url: string, title: string, description: string) {
  const { pathname, origin } = new URL(url);
  const home = origin + "/";
  const site = home + "#website";
  const page = url + "#page";
  const name = title.split(" · CorpoSpec")[0];
  const parent = [{ name: "CorpoSpec", item: home }];
  const [, area, version, slug] = pathname.split("/");
  if (area === "schemas" && version) {
    parent.push({ name: "Schema versions", item: home + "schemas/" });
    if (slug) parent.push({ name: version, item: home + "schemas/" + version + "/" });
  } else if (area === "example" && version) {
    parent.push({ name: "Example companies", item: home + "example/" });
  } else if (area === "guide" && version) {
    parent.push({ name: "Quickstart", item: home + "guide/" });
  } else if (area === "simulations" && version) {
    parent.push({ name: "Financial simulations", item: home + "simulations/" });
  }
  const collection = (area === "schemas" && !slug) || pathname === "/example/";
  const article = area === "guide" || area === "agents" || area === "spec" ||
    (area === "schemas" && slug && slug !== "explore");
  const graph: object[] = [{
    "@type": collection ? "CollectionPage" : "WebPage",
    "@id": page, url, name, headline: title, description, inLanguage: "en",
    isPartOf: { "@id": site },
    ...(area ? { breadcrumb: { "@id": url + "#breadcrumb" } } : {}),
    ...(article ? {
      mainEntity: {
        "@type": "TechArticle", "@id": url + "#article", headline: title, description,
        mainEntityOfPage: { "@id": page }, inLanguage: "en",
        author: { "@type": "Organization", name: "CorpoSpec", url: home },
      },
    } : {}),
  }];
  if (!area) {
    graph.push({
      "@type": "WebSite", "@id": site, url: home, name: "CorpoSpec", inLanguage: "en",
      description, sameAs: "https://github.com/CorpoSpec/corpospec",
    });
  } else {
    graph.push({
      "@type": "BreadcrumbList", "@id": url + "#breadcrumb",
      itemListElement: [...parent, { name, item: url }].map((crumb, index) => ({
        "@type": "ListItem", position: index + 1, ...crumb,
      })),
    });
  }
  // Neither schema descriptions nor example titles may terminate the script.
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replaceAll("<", "\\u003c");
}
