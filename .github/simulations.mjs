// Run the installed CLI from a verified release or a reviewed source checkout.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { guideReports } from "./guide-reports.mjs";

const [, , checkout, ...flags] = process.argv;
const released = flags[0] === "--release";
const pin = released ? flags.splice(0, 2)[1] : undefined;
const [option] = flags;
if (!checkout || (option !== undefined && option !== "--write") || flags.length > 1) {
  throw new Error("Usage: node .github/simulations.mjs <directory> [--release <commit>] [--write]");
}
const cwd = path.resolve(checkout);
const output = new URL("../src/lib/simulation-data.json", import.meta.url);
const run = (command, ...args) => execFileSync(command, args, { cwd, encoding: "utf8" }).trim();
const revision = released ? pin : run("git", "rev-parse", "HEAD");
assert.match(revision, /^[0-9a-f]{40}$/);
if (!option) {
  assert.equal(revision, JSON.parse(fs.readFileSync(output, "utf8")).revision,
    "Use the pinned revision or review the changes before using --write.");
}
if (!released) {
  assert.equal(run("git", "status", "--porcelain"), "", "Use a clean public CorpoSpec checkout.");
  run("cargo", "build", "--locked", "-p", "corpospec-cli", "--target-dir", "target");
}
const binary = released ? "installed/bin/corpospec" : "target/debug/corpospec";
const cli = (...args) => JSON.parse(run(binary, ...args, "--format", "json"));

const financeFile = "examples/flows/close/financing.json";
const expansionFile = "examples/flows/close/expansion.json";
const groupFile = "examples/flows/close/consolidation.json";
const actualsFile = "examples/acme/financials/actuals/2026-03.yaml";
const subscriptionFile = "examples/flows/subscription.json";
const read = file => fs.readFileSync(path.join(cwd, file));
const sources = Object.fromEntries([financeFile, expansionFile, groupFile, actualsFile, subscriptionFile].map(file =>
  [file, createHash("sha256").update(read(file)).digest("hex")]));
const units = {
  financing: "USD cents, whole shares, ownership in basis points",
  expansion: "EUR cents except parent_receipt and minimum_receipts in USD cents",
  consolidation: "USD cents except local in EUR cents",
  cashFlow: "USD, monthly closing balances",
  subscription: "Cumulative cash and write-offs in USD cents, total subscriber-months delivered, account and unpaid invoice counts at month end",
};

function pick(record, ...keys) {
  return Object.fromEntries(keys.map(key => {
    assert.ok(Object.hasOwn(record, key), `Missing CLI field: ${key}`);
    return [key, record[key]];
  }));
}

// Keep the original price, fees and loan. Only the original share issue ties to the ledger.
function issues() {
  const plan = JSON.parse(read(financeFile));
  const issue = plan.events.find(event => event.kind === "issue");
  assert.equal(plan.currency, "USD");
  assert.equal(issue.shares, 2_000_000);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-"));
  const file = path.join(temp, "financing.json");
  try {
    return [1, 2, 3, 4].map(million => {
      issue.shares = million * 1_000_000;
      fs.writeFileSync(file, JSON.stringify(plan));
      const report = cli("finance", file);
      assert.equal(report.months.length, 3);
      const bps = id => report.ownership.find(row => row.holder === id).closing_bps;
      return {
        ...pick(report.issuances[0], "shares", "price_per_share", "pre_money", "post_money"),
        ...pick(report, "opening_shares", "closing_shares", "closing_cash", "principal", "passed"),
        issue_fee: issue.fee,
        founders_bps: bps("founders"),
        employees_bps: bps("employees"),
        investor_bps: bps(issue.investor),
        runway_months: report.months.at(-1).runway_months,
        monthly_cash: report.months.map(row => row.closing_cash),
      };
    });
  } finally {
    fs.rmSync(temp, { recursive: true });
  }
}

const financing = issues();
const targets = JSON.parse(read(expansionFile)).scenarios;
const market = cli("expand", expansionFile);
assert.equal(market.parent.currency, "USD");
assert.equal(market.local.currency, "EUR");
assert.equal(market.selected, "launch");
const expansion = market.scenarios.map(row => {
  assert.equal(row.periods.length, 1);
  return {
    ...pick(row, "id", "passed", "holds"),
    ...pick(targets.find(target => target.id === row.id), "minimum_contribution", "minimum_receipts", "reserve"),
    ...pick(row.periods[0], "orders", "registered", "gross_receipts", "tax", "processor", "cost",
      "contribution", "fx_fee", "remitted", "parent_receipt", "closing_cash"),
  };
});

const book = cli("consolidate", groupFile);
assert.equal(book.passed, true);
assert.equal(book.reporting_currency, "USD");
assert.equal(book.entities.length, 2);
const statement = row => pick(row, "cash", "assets", "liabilities", "revenue", "expenses", "net_income", "equity");
const parent = statement(book.entities.find(row => row.entity === book.parent).translated);
const subsidiary = book.entities.find(row => row.entity !== book.parent);
assert.equal(subsidiary.currency, "EUR");
const translated = statement(subsidiary.translated);
const consolidation = {
  ...pick(book, "start", "end", "reporting_currency"),
  recorded_issue_shares: JSON.parse(read(financeFile)).events.find(e => e.kind === "issue").shares,
  recorded_expansion: market.selected,
  parent,
  local: statement(subsidiary.native),
  translated,
  combined: Object.fromEntries(Object.keys(parent).map(key => [key, parent[key] + translated[key]])),
  group: statement(book.statements),
  eliminations: book.eliminations.map(row => pick(row, "id", "amount")),
};

const projections = Array.from({ length: 7 }, (_, i) => {
  const report = cli("simulate", "--corpospec-dir", "examples/acme", "--cash-basis", "operating",
    "--extra-burn", String(i * 25_000), "--horizon", "12");
  assert.equal(`examples/acme/${report.source}.yaml`, actualsFile);
  assert.equal(report.currency, "USD");
  assert.equal(report.period.end, "2026-03-31");
  assert.equal(report.cash_scope, "operating");
  assert.equal(report.months.length, 12);
  return report;
});
const cashFlow = {
  ...pick(projections[0], "source", "entity", "period", "currency", "cash_scope",
    "total_cash", "restricted_cash", "operating_cash", "monthly_net_burn"),
  months: projections[0].months.map(({ month }) =>
    new Date(Date.UTC(2026, 3 + month)).toISOString().slice(0, 7)),
  scenarios: projections.map(report => ({
    ...pick(report, "extra_burn", "monthly_net_burn"),
    cash: report.months.map(month => month.cash_position),
  })),
};
function subscriptionComparison() {
  const { period_unit, units, runs } = cli("flow", "compare", subscriptionFile);
  assert.equal(period_unit, "month");
  assert.equal(units.cash, "USD-cent");
  assert.equal(units["written-off"], "USD-cent");
  assert.equal(units.delivered, "subscriber-months");
  assert.equal(units.outstanding, "invoices");
  for (const key of ["active", "exiting", "export-queue", "erased"]) assert.equal(units[key], "accounts");
  assert.deepEqual(runs.map(run => run.scenario), ["normal", "constrained", "sunset"]);
  const checks = runs.flatMap(run => run.checks);
  assert.ok(checks.every(check => check.passed === true));
  const scenarios = runs.map(({ scenario, periods }) => {
    assert.deepEqual(periods.map(p => p.period), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    return {
      scenario,
      cash: periods.map(p => p.balances.cash),
      active: periods.map(p => p.balances.active),
      delivered: periods.at(-1).balances.delivered,
    };
  });
  const sunset = runs[2].periods.map(({ period, balances }) => {
    // Exiting includes both queues. An export schedules erasure one month later.
    const waiting = balances["export-queue"];
    assert.ok(waiting >= 0 && waiting <= balances.exiting);
    assert.equal(balances.churned + balances.retired, balances.exiting + balances.erased);
    assert.ok([0, 1].includes(balances.closed));
    return {
      month: period, awaiting_export: waiting, awaiting_erasure: balances.exiting - waiting,
      unpaid_invoices: balances.outstanding, written_off: balances["written-off"],
      erased: balances.erased, closed: balances.closed === 1,
    };
  });
  return { checks: checks.length, scenarios, sunset };
}

const data = {
  format_version: 1, repository: "https://github.com/CorpoSpec/corpospec", revision,
  sources, units, financing, expansion, consolidation, cashFlow,
  subscription: subscriptionComparison(),
};
const reports = guideReports(cli, revision, cwd);
for (const [file, contents] of [[output, data], [new URL("guide-reports.json", output), reports]]) {
  const json = JSON.stringify(contents, null, 2) + "\n";
  if (option === "--write") fs.writeFileSync(file, json);
  else if (fs.readFileSync(file, "utf8") !== json) {
    throw new Error(`${path.basename(file.pathname)} differs from the reference CLI.`);
  }
}
console.log(`${option ? "Updated" : "Verified"} simulations and guide reports at ${revision}`);
