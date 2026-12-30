// @ts-check
import { defineConfig } from "astro/config";
import redirects from "./src/lib/example-redirects.json" with { type: "json" };
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  output: "static",
  site: "https://corpospec.com",
  compressHTML: true,
  redirects,
  build: {
    inlineStylesheets: "auto",
  },
  integrations: [
    sitemap({
      changefreq: "weekly",
      priority: 0.7,
      lastmod: new Date(),
    }),
  ],
});
