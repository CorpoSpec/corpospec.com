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

// Match the validator's root_for_path order. The first of equally long
// prefixes wins. Inputs are never used as request URLs.
export function matchPath(rules: PathRule[], input: string) {
  const relative = input.trim().replace(/^\.corpospec\//, "");
  if (!relative || /[\\\0?#]/.test(relative) || relative.split("/").some(part => !part || part.startsWith("."))) {
    throw new Error("Use a relative record path without empty or hidden directories.");
  }
  if (!/\.(?:yaml|md)$/.test(relative)) throw new Error("Enter a .yaml or .md filename.");
  const stem = relative.replace(/\.(?:yaml|md)$/, "");
  let best: PathRule | undefined;
  for (const rule of rules) {
    const matches = rule.kind === "singleton" ? stem === rule.path : relative.startsWith(rule.path);
    if (matches && (!best || rule.path.length > best.path.length)) best = rule;
  }
  return best;
}

let pending: Promise<PathIndex> | undefined;
export async function fetchRules(version: string) {
  pending ??= fetch("/schema-paths.json")
    .then(async response => {
      if (!response.ok) throw new Error();
      const data: PathIndex = await response.json();
      if (data.format_version !== 1 || data.version !== version || !Array.isArray(data.rules)) throw new Error();
      return data;
    })
    .catch(() => {
      pending = undefined;
      throw new Error("Path rules unavailable for this release. Reload the page or try again.");
    });
  const result = await pending;
  if (result.version !== version) throw new Error("The requested release has no path index.");
  return result.rules;
}
