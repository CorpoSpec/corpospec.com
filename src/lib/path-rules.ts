export interface PathRule {
  slug: string;
  kind: "singleton" | "collection" | "prefix";
  path: string;
}

export interface PathIndex {
  format_version: number;
  version: string;
  rules: PathRule[];
}

// Apply the same format checks at sync time, during the build and on a
// browser fetch. A rule slug will become part of a public schema URL.
export function checkPathIndex(data: PathIndex, version: string): PathIndex {
  if (!/^v\d+\.\d+\.\d+$/.test(version) || data?.format_version !== 1 || data.version !== version ||
      !Array.isArray(data.rules) || !data.rules.length || Object.keys(data).length !== 3) {
    throw new Error("Expected schema-paths.json format 1 for " + version);
  }
  const seen = new Set<string>();
  for (const rule of data.rules) {
    if (typeof rule?.slug !== "string" || !/^[a-z0-9-]+$/.test(rule.slug) || Object.keys(rule).length !== 3 ||
        !["singleton", "collection", "prefix"].includes(rule.kind) ||
        typeof rule.path !== "string" || !/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\/?$/.test(rule.path) ||
        (rule.kind === "collection" && !rule.path.endsWith("/")) ||
        (rule.kind === "singleton" && rule.path.endsWith("/")) || seen.has(rule.path)) {
      throw new Error("Unexpected rule in schema-paths.json for " + version);
    }
    seen.add(rule.path);
  }
  return data;
}

function recordPath(input: string) {
  const relative = input.trim().replace(/^\.corpospec\//, "");
  if (!relative || /[\\\0?#]/.test(relative) || relative.split("/").some(part => !part || part.startsWith("."))) {
    throw new Error("This lookup needs a relative path without hidden names, empty segments, backslashes, # or ?.");
  }
  if (!/\.(?:yaml|md)$/.test(relative)) throw new Error("Enter a .yaml record or a .md decision.");
  return relative;
}

// Match the validator's root_for_path order. The first of equally long
// prefixes wins. Inputs are never used as request URLs.
export function matchPath(rules: PathRule[], input: string) {
  return matchRelativePath(rules, recordPath(input));
}

function matchRelativePath(rules: PathRule[], relative: string) {
  const stem = relative.replace(/\.(?:yaml|md)$/, "");
  let best: PathRule | undefined;
  for (const rule of rules) {
    const matches = rule.kind === "singleton" ? stem === rule.path : relative.startsWith(rule.path);
    if (matches && (!best || rule.path.length > best.path.length)) best = rule;
  }
  return best;
}

// A prefix alone can match files that the validator never collects.
export function lookupRecord(rules: PathRule[], input: string) {
  const relative = recordPath(input);
  if (relative.startsWith("schemas/")) throw new Error("The validator skips the schemas/ folder.");
  if (relative.endsWith(".md") && !/^governance\/decisions\/[^/]+\.md$/.test(relative)) {
    throw new Error("For Markdown, use a decision directly inside governance/decisions/. Other records use .yaml.");
  }
  return matchRelativePath(rules, relative);
}

export function pathIndexUrl(version: string) {
  if (!/^v\d+\.\d+\.\d+$/.test(version)) throw new Error("Expected a stable release.");
  return `/schema-paths/${version}.json`;
}

// Two releases can resolve the same filename differently. Never reuse the
// rolling alias or an in-flight response from another version.
const pending = new Map<string, Promise<PathIndex>>();
export async function fetchRules(version: string) {
  const cached = pending.get(version);
  if (cached) return (await cached).rules;
  const request = fetch(pathIndexUrl(version))
    .then(async response => {
      if (!response.ok) throw new Error();
      return checkPathIndex(await response.json(), version);
    })
    .catch(() => {
      pending.delete(version);
      throw new Error("Path rules unavailable for this release. Reload the page or try again.");
    });
  pending.set(version, request);
  return (await request).rules;
}
