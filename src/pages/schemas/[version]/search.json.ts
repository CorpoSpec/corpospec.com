import { listVersions } from "../../../lib/schemas.ts";
import { catalog } from "../../../lib/catalog.ts";
import type { APIRoute } from "astro";

export function getStaticPaths() {
  return listVersions().map((version) => ({ params: { version } }));
}
export const GET: APIRoute = ({ params }) => Response.json(catalog(params.version!));
