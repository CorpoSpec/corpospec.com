import { createHash } from "node:crypto";
import { connections, examples } from "./example.ts";
import { hasContext, latestVersion, listSlugs, listVersions, readPathIndex } from "./schemas.ts";
import { pathIndexUrl } from "./path-rules.ts";

type Company = (typeof examples)[number];

const absolute = (path: string) => new URL(path, "https://corpospec.com").href;

export function rawExampleUrl(companyId: string, path: string) {
  const segments = [companyId, ...path.split("/")];
  if (segments.some((part) => !part || part.startsWith("."))) {
    throw new Error("Expected a public example path");
  }
  return absolute(`/agents/examples/${segments.map(encodeURIComponent).join("/")}`);
}

export function exampleIndexUrl(companyId: string) {
  return rawExampleUrl(companyId, "index.json");
}

function describeExample(company: Company) {
  return {
    id: company.id,
    name: company.label,
    industry: company.industry,
    version: company.version,
    record_count: company.files.length,
    index_url: exampleIndexUrl(company.id),
    manifest_url: rawExampleUrl(company.id, "manifest.yaml"),
    browse_url: absolute(company.href),
    question: company.question,
    answer: company.answer,
    limit: company.limit,
    tour: company.tour.map(({ label, sample, field, line, reading, expect, next }) => ({
      label, path: sample.path, field, line, reading, value: expect, next,
    })),
  };
}

export function exampleIndex(company: Company) {
  return {
    format_version: 1,
    ...describeExample(company),
    files: company.files.map((file) => ({
      path: file.path,
      id: file.id,
      references: connections(company, file).outgoing.map(link => ({
        path: link.file.path,
        fields: link.fields,
      })),
      local_references: connections(company, file).local.map(link => ({
        path: link.file.path,
        fields: link.fields,
      })),
      artifact_fields: connections(company, file).artifacts.map(artifact => artifact.field),
      schema: file.schema?.slug ?? null,
      schema_url: file.schema
        ? absolute(`/schemas/${file.schema.version}/${file.schema.slug}.schema.json`)
        : null,
      url: rawExampleUrl(company.id, file.path),
      browse_url: absolute(file.href),
      sha256: createHash("sha256").update(file.source).digest("hex"),
    })),
  };
}

export function agentCatalog() {
  return {
    format_version: 1,
    latest_version: latestVersion(),
    release_field: "corpospec_version",
    docs: {
      why: absolute("/why/"),
      agents: absolute("/agents/"),
      verification_example: absolute("/agents/verify-forge.mjs"),
      review_skill: absolute("/skills/corpospec-review/SKILL.md"),
      quickstart: absolute("/guide/"),
      pillars: absolute("/guide/pillars/"),
      specification: absolute("/spec/"),
      flows: absolute("/guide/flows/"),
      lifecycle: absolute("/guide/lifecycle/"),
      reviews: absolute("/guide/reviews/"),
      close: absolute("/guide/close/"),
      group_reporting: absolute("/guide/group-reporting/"),
      simulations: absolute("/simulations/"),
      financing: absolute("/simulations/financing/"),
      expansion: absolute("/simulations/expansion/"),
      consolidation: absolute("/simulations/consolidation/"),
      subscription: absolute("/guide/lifecycle/#subscription"),
      simulation_data: absolute("/simulations/data.json"),
      releases: absolute("/schemas/"),
      llms: absolute("/llms.txt"),
      llms_full: absolute("/llms-full.txt"),
      source: "https://github.com/CorpoSpec/corpospec",
    },
    releases: listVersions().map((version) => {
      const index_url = absolute(`/schemas/${version}/`);
      return {
        version,
        schema_count: listSlugs(version).length,
        index_url,
        paths_url: readPathIndex(version) ? absolute(pathIndexUrl(version)) : null,
        search_url: index_url + "search.json",
        context_url: hasContext(version) ? index_url + "context.jsonld" : null,
        schema_url_template: index_url + "{slug}.schema.json",
      };
    }),
    examples: examples.map(describeExample),
  };
}
