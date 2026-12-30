import type { APIRoute } from "astro";
import { textResponse } from "../lib/agent-text.ts";

export const GET: APIRoute = () => textResponse(true);
