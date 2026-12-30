import type { APIRoute } from "astro";
import { agentCatalog } from "../lib/agents.ts";

export const GET: APIRoute = () => Response.json(agentCatalog());
