import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { JSON_SCHEMA, load } from "js-yaml";
import snapshot from "./simulation-data.json" with { type: "json" };
import { cashCommand, money, month, percent, series } from "./simulations.ts";
import { cashSelection, cashUrl, horizons } from "./cash-scenario.ts";
import { dollars, runwayExample, runwayStep } from "./runway.ts";

const { financing, expansion, consolidation, cashFlow } = snapshot;
const toUsdCents = euroCents => Math.round(euroCents * 11 / 10);

test("the report identifies its inputs and distinguishes dollars, cents and basis points", () => {
  assert.equal(snapshot.format_version, 1);
  assert.equal(snapshot.repository, "https://github.com/CorpoSpec/corpospec");
  assert.match(snapshot.revision, /^[a-f0-9]{40}$/);
  for (const name of ["financing", "expansion", "consolidation"]) {
    assert.match(snapshot.sources[`examples/flows/close/${name}.json`], /^[a-f0-9]{64}$/);
  }
  assert.match(snapshot.sources["examples/flows/subscription.json"], /^[a-f0-9]{64}$/);
  assert.deepEqual(snapshot.units, {
    financing: "USD cents, whole shares, ownership in basis points",
    expansion: "EUR cents except parent_receipt and minimum_receipts in USD cents",
    consolidation: "USD cents except local in EUR cents",
    cashFlow: "USD, monthly closing balances",
    subscription: "Cumulative cash and write-offs in USD cents, total subscriber-months delivered, account and unpaid invoice counts at month end",
  });
});

test("the subscription model separates service, export, erasure and financial close", () => {
  const { scenarios, sunset, checks } = snapshot.subscription;
  assert.equal(checks, 49);
  assert.deepEqual(scenarios.map(row => row.scenario), ["normal", "constrained", "sunset"]);
  const [normal, constrained, retired] = scenarios;
  for (const row of scenarios) {
    assert.equal(row.cash.length, 10);
    assert.equal(row.active.length, 10);
    assert.equal(row.active.reduce((sum, n) => sum + n, 0), row.delivered);
    assert.ok(row.cash.every(n => Number.isInteger(n) && n >= 0 && n <= 120_000));
  }
  assert.equal(normal.active.at(-1), 14);
  assert.equal(constrained.active.at(-1), 14);
  assert.equal(normal.delivered - constrained.delivered, 26);
  assert.equal(normal.cash.at(-1) - constrained.cash.at(-1), 39_000);
  assert.deepEqual(retired.active.slice(4), [0, 0, 0, 0, 0, 0]);
  assert.equal(sunset.length, 10);
  let billed = 0;
  for (const [i, step] of sunset.entries()) {
    assert.equal(step.month, i + 1);
    billed += retired.active[i] * 1500;
    assert.equal(billed, retired.cash[i] + step.written_off + step.unpaid_invoices * 1500);
    if (i > 0) assert.equal(step.erased - sunset[i - 1].erased, sunset[i - 1].awaiting_erasure);
    if (step.month >= 5) assert.equal(step.awaiting_export + step.awaiting_erasure + step.erased, 8);
    assert.equal(step.closed, step.month >= 9);
  }
  assert.deepEqual([billed, retired.cash.at(-1), sunset.at(-1).written_off], [24000, 22500, 1500]);
  assert.deepEqual(sunset.slice(4).map(s => [s.awaiting_export, s.awaiting_erasure, s.unpaid_invoices]),
    [[5, 2, 1], [3, 2, 0], [1, 2, 0], [0, 1, 0], [0, 0, 0], [0, 0, 0]]);
});

test("each ACME projection starts from the published operating balance and excludes restricted cash", () => {
  const file = "examples/acme/financials/actuals/2026-03.yaml";
  const source = readFileSync(new URL("../../content/" + file, import.meta.url), "utf8");
  assert.equal(snapshot.sources[file], createHash("sha256").update(source).digest("hex"));
  assert.equal(`examples/acme/${cashFlow.source}.yaml`, file);
  const actuals = load(source, { schema: JSON_SCHEMA });
  assert.deepEqual(cashFlow.period, actuals.period);
  assert.equal(cashFlow.cash_scope, "operating");
  assert.equal(cashFlow.currency, actuals.currency);
  assert.equal(cashFlow.months.length, 12);
  assert.equal(cashFlow.months[0], "2026-04");
  assert.equal(cashFlow.months[11], "2027-03");
  assert.equal(actuals.currency, "USD");
  assert.equal(cashFlow.total_cash, actuals.balance_sheet.assets.cash_and_equivalents);
  assert.equal(cashFlow.restricted_cash, actuals.custom.cash_split.restricted);
  assert.equal(cashFlow.operating_cash, cashFlow.total_cash - cashFlow.restricted_cash);
  assert.equal(cashFlow.monthly_net_burn, actuals.custom.monthly_net_burn);
  assert.deepEqual(cashFlow.scenarios.map(s => s.extra_burn), [0, 25000, 50000, 75000, 100000, 125000, 150000]);
  for (const scenario of cashFlow.scenarios) {
    assert.equal(scenario.monthly_net_burn, cashFlow.monthly_net_burn + scenario.extra_burn);
    assert.equal(scenario.cash.length, 12);
    scenario.cash.forEach((balance, i) => {
      assert.equal(balance, cashFlow.operating_cash - (i + 1) * scenario.monthly_net_burn, month(i + 1));
    });
  }
});

test("shareable ACME links distinguish a zero cost, supported plans and unavailable inputs", () => {
  const url = new URL("https://corpospec.com/why/?ref=guide#runway");
  const forecast = params => cashSelection(params, 25000, 150000);
  for (const { extra_burn: extra } of cashFlow.scenarios) {
    for (const months of [3, 6, 9, 12]) {
      const link = cashUrl(url, extra, months);
      assert.equal(link.hash, "#runway");
      assert.equal(link.searchParams.get("ref"), "guide");
      assert.deepEqual(forecast(link.searchParams), { extra, months, unsupported: false });
    }
  }
  const custom = new URLSearchParams("extra=55000&months=9");
  assert.deepEqual(cashSelection(custom, 5000, 150000), { extra: 55000, months: 9, unsupported: false });
  assert.deepEqual(forecast(custom), { extra: 50000, months: 9, unsupported: true });
  for (const input of ["extra=", "extra=-25000", "extra=2.5e4", "extra=250000", "extra=0&extra=25000", "months=8"]) {
    assert.deepEqual(forecast(new URLSearchParams(input)), { extra: 50000, months: 12, unsupported: true });
  }
});

test("the command-line guide matches the forecast and supports intermediate monthly costs", () => {
  const { operating_cash: cash, monthly_net_burn: burn, scenarios } = cashFlow;
  assert.equal(runwayStep, 5000);
  for (let extra = 0; extra <= scenarios.at(-1).extra_burn; extra += runwayStep) {
    const snapshot = scenarios.find(row => row.extra_burn === extra);
    for (const months of horizons) {
      const { result, commands } = runwayExample(cash, burn, extra, months);
      const balance = snapshot?.cash[months - 1] ?? cash - months * (burn + extra);
      assert.ok(result.includes(`After ${months} months, ACME has ${dollars(balance)} left.`));
      assert.ok(commands.endsWith(cashCommand(extra, months)));
      assert.equal(commands.split(`--extra-burn ${extra}`).length, 3);
    }
  }
});

test("each share issue reconciles ownership, valuation and all three month-end cash balances", () => {
  assert.deepEqual(financing.map(row => row.shares), [1, 2, 3, 4].map(n => n * 1_000_000));
  for (const row of financing) {
    assert.equal(row.passed, true);
    assert.equal(row.price_per_share, 75);
    assert.equal(row.opening_shares, 8_000_000);
    assert.equal(row.closing_shares, row.opening_shares + row.shares);
    assert.equal(row.pre_money, row.opening_shares * row.price_per_share);
    assert.equal(row.post_money, row.closing_shares * row.price_per_share);
    // Each holder rounds independently. The three-million-share case totals 9,999 bps.
    const ownership = shares => Math.round(shares * 10_000 / row.closing_shares);
    assert.equal(row.founders_bps, ownership(7_200_000));
    assert.equal(row.employees_bps, ownership(800_000));
    assert.equal(row.investor_bps, ownership(row.shares));
    assert.equal(row.issue_fee, 3_000_000);
    assert.equal(row.principal, 22_500_000);
    // January draw less origination, then equal principal payments and the journal's interest.
    const jan = 20_000_000 + 30_000_000 - 300_000 - 2_500_000 - 242_055;
    const feb = jan + row.shares * row.price_per_share - row.issue_fee - 2_500_000 - 200_411;
    const mar = feb - 2_500_000 - 201_712;
    assert.deepEqual(row.monthly_cash, [jan, feb, mar]);
    assert.equal(row.closing_cash, mar);
    assert.equal(row.runway_months, Math.floor(mar / 12_000_000));
  }
});

test("each expansion reconciles local euros with US receipts, including the held projection", () => {
  assert.deepEqual(expansion.map(row => [row.id, row.orders, row.passed]), [
    ["launch", 100, true], ["retain", 100, true], ["slow", 30, false],
  ]);
  for (const row of expansion) {
    assert.equal(row.registered, row.orders === 100);
    assert.equal(row.gross_receipts - row.tax, row.orders * 10_000);
    assert.equal(row.contribution, row.gross_receipts - row.tax - row.processor - row.cost);
    assert.equal(row.closing_cash, 1_000_000 + row.contribution - row.fx_fee - row.remitted);
    assert.equal(row.closing_cash, row.id === "retain" ? 1_700_000 : row.reserve);
    assert.equal(row.fx_fee, Math.round((row.remitted + row.fx_fee) / 100));
    assert.equal(row.parent_receipt, toUsdCents(row.remitted));
    assert.equal(row.passed, row.contribution >= row.minimum_contribution && row.parent_receipt >= row.minimum_receipts);
    assert.equal(row.holds.length, row.passed ? 0 : 2);
  }
});

test("the original issue and launch tie to the ledger and eliminations preserve cash and income", () => {
  assert.equal(consolidation.recorded_expansion, "launch");
  assert.equal(consolidation.recorded_issue_shares, 2_000_000);
  assert.equal(consolidation.start, "2026-01-01");
  assert.equal(consolidation.end, "2026-03-31");
  assert.equal(consolidation.reporting_currency, "USD");
  const { parent, local, translated, combined, group, eliminations } = consolidation;
  const issue = financing.find(row => row.shares === 2_000_000);
  const launch = expansion.find(row => row.id === "launch");
  assert.equal(parent.cash, issue.closing_cash + launch.parent_receipt);
  assert.equal(parent.liabilities, issue.principal);
  assert.equal(local.cash, launch.closing_cash);
  for (const statement of [parent, local, translated, combined, group]) {
    assert.equal(statement.assets, statement.liabilities + statement.equity);
    assert.equal(statement.net_income, statement.revenue - statement.expenses);
  }
  for (const key of Object.keys(parent)) {
    assert.equal(translated[key], toUsdCents(local[key]), key);
    assert.equal(combined[key], parent[key] + translated[key], key);
  }
  const removed = Object.fromEntries(eliminations.map(({ id, amount }) => [id, amount]));
  assert.deepEqual(removed, { "eu-current": 110_000, "eu-services": 110_000, "eu-shares": 406_000 });
  assert.deepEqual(group, {
    cash: combined.cash,
    assets: combined.assets - removed["eu-current"] - removed["eu-shares"],
    liabilities: combined.liabilities - removed["eu-current"],
    equity: combined.equity - removed["eu-shares"],
    revenue: combined.revenue - removed["eu-services"],
    expenses: combined.expenses - removed["eu-services"],
    net_income: combined.net_income,
  });
});

test("display values retain signed cents, fractional percentages and the calendar year boundary", () => {
  assert.equal(money(consolidation.group.cash), "$1,904,192.22");
  assert.equal(money(consolidation.group.net_income), "-$1,807.78");
  assert.equal(money(consolidation.local.cash, "EUR"), "€11,000");
  assert.equal(money(581, "EUR"), "€5.81");
  assert.equal(percent(2000), "20%");
  assert.equal(percent(1111), "11.11%");
  assert.deepEqual([0, 1, 9, 10, 12].map(month), ["Mar 2026", "Apr 2026", "Dec 2026", "Jan 2027", "Mar 2027"]);
});

test("the copyable CLI command applies the selected cost and horizon to operating cash", () => {
  for (const [extra, horizon] of [[0, 12], [50000, 3], [150000, 12]]) {
    const command = cashCommand(extra, horizon).replaceAll("\\\n", "").trim().split(/\s+/).join(" ");
    assert.equal(command, "corpospec simulate --corpospec-dir examples/acme " +
      `--cash-basis operating --extra-burn ${extra} --horizon ${horizon} --format json`);
  }
});

test("the chart keeps one dollar scale and ends at the selected month", () => {
  assert.deepEqual(series(6_500_000, [3_250_000, 0, -1], 2), {
    points: [{ x: 0, y: 0 }, { x: 50, y: 50 }, { x: 100, y: 100 }],
    line: "0,0 50,50 100,100",
    area: "0,100 0,0 50,50 100,100 100,100",
  });
  for (const { cash } of cashFlow.scenarios) {
    for (const horizon of [3, 6, 12]) {
      const { points } = series(cashFlow.operating_cash, cash, horizon);
      assert.equal(points.length, horizon + 1);
      assert.equal(points.at(-1).x, 100);
      assert.equal(Math.round((100 - points.at(-1).y) * 65_000), cash[horizon - 1]);
    }
  }
});
