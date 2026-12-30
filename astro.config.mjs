// @ts-check
import { defineConfig } from "astro/config";
import redirects from "./src/lib/example-redirects.json" with { type: "json" };
import { latestVersion } from "./src/lib/schemas.ts";
import { indexable } from "./src/lib/metadata.ts";
import sitemap from "@astrojs/sitemap";

const latest = latestVersion();

export default defineConfig({
  output: "static",
  site: "https://corpospec.com",
  compressHTML: true,
  redirects,
  build: {
    inlineStylesheets: "always",
  },
  vite: {
    // Keep even the smaller unicode subsets out of each page's inline CSS.
    build: { assetsInlineLimit: 0 },
  },
  integrations: [
    sitemap({
      filter: (url) => indexable(new URL(url).pathname, latest),
    }),
  ],
});
