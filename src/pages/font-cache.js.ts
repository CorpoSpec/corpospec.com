import type { APIRoute } from "astro";
import inter from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";
import mono from "@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url";
import worker from "../lib/font-cache.js?raw";

// Changing either fingerprint updates the worker and retires the old URL.
export const GET: APIRoute = () =>
  new Response(`const fontPaths = ${JSON.stringify([inter, mono])};\n${worker}`, {
    headers: { "Content-Type": "text/javascript" },
  });
