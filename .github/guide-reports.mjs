import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import path from "node:path";
import { load } from "js-yaml";
import { records, recordDigest } from "./example-records.mjs";
import { profiles } from "../src/lib/example-profiles.ts";
import { argumentsFor, measuresFor, reviews } from "../src/lib/review-cases.ts";

export function reviewDigest() {
  const plans = profiles.map(({ id }) => measuresFor(id));
  const cases = reviews.map(row => [argumentsFor(row.company, row.report, row.options), row]);
  return createHash("sha256").update(JSON.stringify([plans, cases])).digest("hex");
}

export function reviewReports(cli) {
  for (const { company, report, options, expect, question } of reviews) {
    const result = cli(...argumentsFor(company, report, options));
    for (const [field, expected] of Object.entries(expect)) {
      const actual = field.split(".").reduce((value, key) => value?.[key], result);
      assert.equal(actual, expected, question + " Review " + field);
    }
  }
  const measures = {};
  for (const { id } of profiles) {
    const { start, end, as_of, checks, passed } = cli(...measuresFor(id));
    assert.equal(passed, true, id);
    assert.ok(checks.length && checks.every(check => check.passed === true), id);
    assert.ok(start <= end && end <= as_of, id);
    measures[id] = { start, end, as_of, checks: checks.length };
  }
  return { cases_sha256: reviewDigest(), measures };
}

// Use the report command that readers run. Keep only the totals the guides
// need, without machine-specific paths, timestamps or the full inventory.
export function guideReports(cli, revision, checkout) {
  const files = records(path.join(checkout, "examples"));
  const [first, ...others] = profiles.map(company => company.id);
  const fields = cli("report", "fields", "examples", "--corpospec-dir", first,
    ...others.flatMap(company => ["--also", company]));
  assert.equal(fields.directories, profiles.length);
  assert.equal(fields.invalid, 0);

  const companies = {};
  const qualifying = {};
  let operations;
  for (const { id } of profiles) {
    const report = cli("report", "pillars", ".", "--corpospec-dir", "examples/" + id, "--check");
    assert.equal(report.model_present, true, id);
    assert.equal(report.validation_errors, 0, id);
    assert.equal(report.invalid_records, 0, id);
    assert.equal(report.requirements_met, true, id);
    // Keep only aggregate counts, in declaration order. The browser never
    // needs to implement field presence, collection or reference rules.
    const model = files.get(path.join(id, "governance", "model.yaml")).toString();
    const plans = load(model).pillars;
    assert.equal(plans.length, Object.keys(report.pillars).length, id);
    qualifying[id] = Object.fromEntries(plans.map(({ pillar, requirements = [] }) => {
      const checks = report.pillars[pillar].checks;
      assert.equal(checks.length, requirements.length, id + "/" + pillar);
      return [pillar, checks.map((check, i) => {
        const rule = requirements[i];
        assert.equal(check.schema, rule.schema);
        assert.equal(check.minimum, rule.minimum);
        assert.equal(check.entity_scoped, Boolean(rule.entity));
        assert.deepEqual(check.fields, rule.fields ?? []);
        assert.ok(Number.isSafeInteger(check.qualifying) && check.qualifying >= check.minimum);
        return check.qualifying;
      })];
    }));
    const pillars = Object.values(report.pillars);
    const requirements = pillars.flatMap(pillar => pillar.checks);
    assert.ok(requirements.every(check => check.passed === true), id);
    companies[id] = {
      requirements: requirements.length,
      records: pillars.reduce((sum, pillar) => sum + pillar.records, 0),
    };
    if (id === "forge") {
      const { types_used, types_available, checks } = report.pillars.operations;
      const executions = checks.filter(check => check.schema === "execution");
      assert.equal(executions.length, 1);
      assert.equal(executions[0].entity_scoped, false);
      assert.equal(executions[0].minimum, 4, "Review the original execution minimum in the pillar guide");
      assert.equal(executions[0].qualifying, 4, "Review the stricter execution example in the pillar guide");
      assert.equal(model.match(/schema: execution, minimum: 4/g)?.length, 1, "Review the sed example");
      operations = { types_used, types_available, checks: checks.length };
    }
  }
  assert.ok(operations, "Missing Forge operations report");
  return { revision, examples_sha256: recordDigest(files), usage: fields.usage, companies, operations,
    qualifying, ...reviewReports(cli) };
}
