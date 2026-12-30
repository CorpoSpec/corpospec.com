import { fetchRules, matchPath } from "./path-rules.ts";
import { searchCatalog, type SearchRow } from "./search.ts";

interface BrowserTool {
  name: string;
  description: string;
  inputSchema: object;
  annotations: { readOnlyHint: true };
  execute(input: Record<string, unknown>): Promise<{ content: { type: "text"; text: string }[] }>;
}

export interface BrowserTools {
  registerTool(tool: BrowserTool): void | Promise<void>;
}

// Read-only WebMCP integration. All requests are for fixed public indexes.
// Query terms and record paths stay in memory and never enter a request.
export async function register(manager: BrowserTools, version: string, latest: string) {
  const base = "/schemas/" + version + "/";
  function links(slug: string) {
    const url = "https://corpospec.com" + base + slug;
    return { slug, schema_url: url + ".schema.json", reference_url: url + "/" };
  }

  function tool(name: string, description: string, field: string, help: string,
    run: (text: string) => Promise<object>): BrowserTool {
    return {
      name, description,
      annotations: { readOnlyHint: true },
      inputSchema: {
        type: "object",
        properties: { [field]: { type: "string", description: help, minLength: 1, maxLength: 512 } },
        required: [field],
        additionalProperties: false,
      },
      async execute(input) {
        const value = input[field];
        if (typeof value !== "string" || !value.trim() || value.length > 512) {
          throw new TypeError("Provide a nonempty " + field + " of at most 512 characters.");
        }
        const data = await run(value);
        return { content: [{ type: "text", text: JSON.stringify({ version, ...data }) }] };
      },
    };
  }

  const tools = [tool("search_corpospec_schemas",
    `Find up to eight CorpoSpec ${version} schemas and their URLs by name, pillar or field.`,
    "query", "A schema name or field, such as employer.", async query => {
      const response = await fetch(base + "search.json");
      if (!response.ok) throw new Error("Schema index unavailable.");
      const rows: SearchRow[] = await response.json();
      return { results: searchCatalog(rows, query).slice(0, 8).map(row => ({
        ...links(row.slug), title: row.title, pillar: row.pillar, summary: row.summary,
      })) };
    })];
  if (version === latest) {
    tools.push(tool("resolve_corpospec_path",
      `Look up a relative .corpospec record path in the ${version} validator registry. This does not read or validate a file.`,
      "path", "Relative path such as people/team/alex.yaml.", async path => {
        const rule = matchPath(await fetchRules(version), path);
        return { match: rule ? { ...links(rule.slug), kind: rule.kind, path: rule.path } : null };
      }));
  }
  await Promise.all(tools.map(t => manager.registerTool(t)));
}
