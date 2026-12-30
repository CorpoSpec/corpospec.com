import type { APIRoute } from "astro";
import { exampleIndex } from "../../../../lib/agents.ts";
import { examples } from "../../../../lib/example.ts";

// Only publish files already selected by the public example browser.
// Request parameters never become filesystem paths.
export function getStaticPaths() {
  return examples.flatMap((company) => [
    {
      params: { company: company.id, path: "index.json" },
      props: { body: JSON.stringify(exampleIndex(company)), type: "application/json" },
    },
    ...company.files.map((file) => ({
      params: { company: company.id, path: file.path },
      props: {
        body: file.source,
        type: file.path.endsWith(".md") ? "text/markdown" : "application/yaml",
      },
    })),
  ]);
}

export const GET: APIRoute = ({ props }) =>
  new Response(props.body, { headers: { "Content-Type": props.type + "; charset=utf-8" } });
