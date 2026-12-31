import { recordSearch } from "../../lib/example-search.ts";

export const GET = () => Response.json(recordSearch);
