import type { APIRoute } from "astro";
import data from "../../lib/simulation-data.json";

export const GET: APIRoute = () => Response.json(data);
