import { tourSearch } from "../../lib/example-search.ts";

export const GET = () => Response.json(tourSearch);
