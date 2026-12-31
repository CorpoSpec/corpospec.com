import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { evidenceTours } from "./evidence-tours.ts";
import { parseRecord } from "./record-links.ts";

// Recompute each story from its source records, independently of the highlighted
// field and its expected value. A shared customer alone cannot tie out a bill.
function read(company, key) {
  assert.match(key, /^[\w-]+(?:\/[\w-]+)*$/);
  const path = `${key}.yaml`;
  const file = new URL(`../../content/examples/${company}/${path}`, import.meta.url);
  return parseRecord(path, readFileSync(file, "utf8")).value;
}

function steps(company) {
  return evidenceTours[company].steps.map(step => read(company, step.path));
}

function answer(company, ...facts) {
  for (const fact of facts) {
    const text = typeof fact === "number" ? fact.toLocaleString("en-US") : fact;
    assert.ok(evidenceTours[company].answer.includes(text), `${company} answer missing ${text}`);
  }
}

// These examples have one full payment, no VAT, and no currency conversion.
function paid(invoice, bank, currency, date) {
  const supplier = Boolean(invoice.vendor);
  const gross = invoice.lines.reduce((sum, line) => {
    assert.equal(line.total_net, line.quantity * line.unit_price);
    assert.equal(line.vat_amount, 0);
    return sum + line.total_net;
  }, 0);
  assert.equal(invoice.status, "paid");
  assert.equal(invoice.total_gross, gross);
  assert.equal(invoice.total_net, gross);
  assert.equal(invoice.total_vat, 0);
  assert.equal(invoice.currency, currency);
  assert.equal(bank.currency, currency);
  assert.equal(bank.amount, supplier ? -gross : gross);
  assert.equal(bank.counterparty, supplier ? invoice.vendor : invoice.customer);
  assert.equal(bank.reference, supplier ? invoice.supplier_invoice_number : invoice.invoice_number);
  assert.deepEqual(invoice.payments, [{ bank_transaction: bank.id, amount: gross }]);
  assert.deepEqual(bank.reconciled_to, [invoice.id]);
  assert.equal(bank.reconciliation_status, "reconciled");
  assert.equal(bank.booking_date, date);
  assert.equal(bank.value_date, date);
  return gross;
}

test("ACME owes the April credit on availability even after the latency recovery", () => {
  const [route, service, incident, change, sla] = steps("acme");
  assert.equal(route.service, service.id);
  assert.equal(service.sla_ref, sla.id);
  assert.ok(incident.affected_services.includes(service.id));
  assert.equal(incident.created_at, "2026-04-15");
  assert.equal(change.triggering_incident, incident.id);
  assert.equal(change.verified_at.slice(0, 10), incident.created_at);
  assert.ok(change.verified_at > change.implemented_at);
  assert.match(incident.summary, /99th percentile latency of 8\.2 seconds/);
  const recovery = Number(change.impact_assessment.match(/p99 latency fell to (\d+) ms/)[1]);
  assert.match(incident.summary, new RegExp(`restored the route to ${recovery} ms`));
  assert.ok(recovery <= route.p99_latency_target_ms);

  const target = sla.slos.find(s => s.sli_key === "availability" && s.backed_by_sla);
  assert.equal(target.window, "calendar_month");
  assert.equal(sla.slos.find(s => s.sli_key === "latency_p99").backed_by_sla, false);
  const april = sla.period_history.find(row => row.period_start === "2026-04-01");
  assert.equal(april.period_end, "2026-04-30");
  assert.ok(april.breached && april.actual_pct < target.target_pct);
  const credit = Math.max(...sla.credit_tiers.filter(t => april.actual_pct < t.breach_threshold_pct).map(t => t.credit_pct));
  assert.ok(credit > 0 && credit <= sla.credit_cap_pct);
  assert.equal(credit, april.credit_pct_owed);
  assert.equal(credit, incident.sla_credit_pct);
  answer("acme", `${recovery} ms`, `${target.target_pct}%`, `${april.actual_pct}%`, `${credit}%`);
});

test("PipelineCo paid for three Q3 placements by the due date, with one common view snapshot", () => {
  const [deal, july, august, september, invoice, bank] = steps("creator-acme");
  const videos = [july, august, september];
  assert.deepEqual(deal.associated_videos, videos.map(video => video.id));
  const dates = videos.map(video => video.published_at.slice(0, 10));
  assert.deepEqual(dates, ["2026-07-08", "2026-08-12", "2026-09-09"]);
  for (const video of videos) {
    assert.equal(video.has_paid_product_placement, true);
    assert.match(video.description, /paid 30-second introduction from PipelineCo Analytics/);
    assert.equal(video.provenance.synced_at.slice(0, 10), "2026-10-01");
  }
  const views = videos.reduce((sum, video) => sum + video.statistics.view_count, 0);
  const contract = read("creator-acme", deal.contract);
  assert.equal(contract.counterparty, invoice.customer);
  assert.equal(deal.sponsor.name, "PipelineCo Analytics");
  assert.match(contract.key_terms.join(" "), /fixed total of USD 18,500/);
  assert.match(contract.key_terms.join(" "), /45 days after publication/);
  assert.match(invoice.lines[0].description, /July 8, August 12 and September 9/);
  assert.equal(invoice.issued_at, dates.at(-1));
  assert.equal((Date.parse(invoice.due_at) - Date.parse(invoice.issued_at)) / 86_400_000, 45);
  assert.ok(invoice.issued_at <= bank.value_date && bank.value_date < invoice.due_at);
  const fee = paid(invoice, bank, "USD", "2026-10-12");
  assert.deepEqual(deal.deal_value, { currency: "USD", amount: fee });
  answer("creator-acme", fee, views, "October 12", "October 1 snapshots");
});

test("Forge counts recovered pieces once, follows the lot and separates the two invoice lines", () => {
  const [metric, run, shipment, delivery, invoice, bank] = steps("forge");
  const release = read("forge", "operations/stock-movements/release");
  const transfer = read("forge", "operations/stock-movements/transfer");
  assert.deepEqual(metric.evidence, [run.id]);
  assert.equal(metric.calculation, "first_pass_yield");
  assert.ok(metric.start <= run.completed_on && run.completed_on <= metric.end);
  for (const q of [run.accepted, run.recovered, run.rejected, shipment.quantity]) {
    assert.deepEqual([q.unit, q.scale], ["piece", 0]);
  }
  const started = run.accepted.units + run.rejected.units;
  const first = run.accepted.units - run.recovered.units;
  assert.deepEqual([started, first, run.recovered.units, run.rejected.units], [400, 386, 10, 4]);
  assert.deepEqual(metric.value, { units: first * 1000 / started, scale: 1, unit: "percentage" });
  assert.deepEqual([release.kind, transfer.kind, shipment.kind], ["produce", "transfer", "ship"]);
  assert.equal(release.execution, run.id);
  assert.equal(release.to, transfer.from);
  assert.equal(transfer.to, shipment.from);
  assert.deepEqual(release.quantity, run.accepted);
  assert.deepEqual(transfer.quantity, release.quantity);
  for (const movement of [release, transfer, shipment]) {
    assert.equal(movement.lot, metric.dimensions.find(d => d.name === "lot").value);
    assert.equal(movement.item, run.item);
  }
  assert.equal(shipment.execution, delivery.id);
  assert.deepEqual(shipment.quantity, delivery.accepted);
  assert.equal(release.quantity.units - shipment.quantity.units, 36);
  assert.equal(shipment.date, "2026-05-21");
  assert.equal(delivery.completed_on, shipment.date);
  assert.ok(delivery.evidence.includes(invoice.id));
  assert.deepEqual(invoice.lines.map(l => [l.quantity, l.unit_price]), [[shipment.quantity.units, 68], [120, 42]]);
  const receipt = paid(invoice, bank, "USD", "2026-05-29");
  const returned = read("forge", "operations/returns/cedar-bend");
  assert.equal(returned.shipment, shipment.id);
  assert.equal(returned.lot, shipment.lot);
  assert.equal(returned.item, shipment.item);
  assert.deepEqual(returned.events.map(event => [event.kind, event.quantity.units]),
    [["receive", 5], ["release", 4], ["write_off", 1]]);
  assert.equal(returned.claim.kind, "credit");
  assert.deepEqual(returned.claim.amount, { currency: "USD", scale: 2, minor: invoice.lines[0].unit_price * 100 });
  assert.match(evidenceTours.forge.limit, /USD 68 credit request/);
  answer("forge", run.accepted.units, started, `${run.recovered.units} after rework`,
    shipment.quantity.units, invoice.lines[0].total_net, receipt);
});

test("Harbor Roast ties wholesale cash and the two forms of closing coffee to September records", () => {
  const [plan, buyer, sale, bank, stock, model] = steps("roastery");
  assert.equal(buyer.pricing_plan_ref, plan.id);
  assert.equal(sale.customer, buyer.id);
  assert.equal(plan.currency, "USD");
  assert.equal(sale.lines[0].unit_price, plan.base_price_per_period);
  assert.match(plan.description, /1 kg bag, ordered in full crates of twelve/);
  const kilos = sale.lines[0].quantity;
  assert.equal(kilos / 12, 20);
  const paidIn = paid(sale, bank, "USD", "2026-09-30");
  const purchase = read("roastery", "financials/subledger/invoices-received/cl-0901");
  assert.equal(purchase.currency, "USD");
  const [green] = purchase.lines;
  const retail = read("roastery", "commercial/plans/pier-retail");
  // Check the note independently against the production and delivery records.
  const [roasted, output] = stock.note.match(/Roasting (\d+) kg yielded (\d+) kg/).slice(1).map(Number);
  const [packed, grams, sold] = stock.note.match(/and (\d+) retail bags of (\d+) g.*?and (\d+) retail sales/).slice(1).map(Number);
  const production = ["0901", "0908", "0915", "0922"];
  const movement = (kind, day) => read("roastery", "operations/stock-movements/" + kind + "-" + day);
  const sum = (rows, units) => rows.reduce((total, row) => total + units(row), 0);
  const charges = production.map(day => movement("charge", day));
  assert.equal(sum(charges, row => row.quantity.units), roasted);
  assert.equal(sum(charges, row => read("roastery", row.execution).accepted.units), output);
  assert.equal(sum(production, day => movement("pack-retail", day).quantity.units), packed);
  const bag = read("roastery", "product/revisions/pier-bag");
  assert.deepEqual(bag.components[0].quantity, { units: grams / 100, scale: 1, unit: "kg" });
  const retailOrder = read("roastery", "market/orders/september-retail");
  const shipments = ["0907", "0914", "0921", "0930"].map(day => movement("retail", day));
  for (const row of shipments) {
    const delivery = read("roastery", row.execution);
    assert.equal(row.kind, "ship");
    assert.equal(row.item, bag.id);
    assert.equal(delivery.order, retailOrder.id);
    assert.deepEqual(delivery.accepted, row.quantity);
  }
  assert.equal(sum(shipments, row => row.quantity.units), sold);
  assert.equal(retailOrder.lines[0].quantity.units, sold);
  assert.deepEqual(retailOrder.net, { minor: sold * retail.base_price_per_period * 100, scale: 2, currency: "USD" });
  const remaining = green.quantity - roasted;
  const bags = packed - sold;
  const conversion = Number(stock.note.match(/conversion of USD (\d+)/)[1]);
  const perKg = (roasted * green.unit_price + conversion) / output;
  assert.deepEqual([remaining, green.unit_price, perKg, sold, retail.base_price_per_period], [180, 9.5, 17, 1200, 16]);
  assert.equal(output * 1000, kilos * 1000 + packed * grams);
  const closing = remaining * green.unit_price + bags * grams * perKg / 1000;
  assert.deepEqual(stock.actual_balance, { amount: closing, currency: "USD" });
  assert.equal(stock.as_of, bank.value_date);
  assert.equal(model.period.end, stock.as_of);
  assert.equal(model.currency, "USD");
  assert.equal(model.currency, retail.currency);
  assert.equal(model.income_statement.revenue, paidIn + sold * retail.base_price_per_period);
  answer("roastery", paidIn, `${remaining} kg`, `${bags} retail bags`, closing);
});

test("Lantern recognizes two accepted phases and keeps the outstanding design bill out of receipts", () => {
  const [contract, client, survey, bank, design, accounts] = steps("studio");
  const project = read("studio", "product/roadmap/mill-house");
  assert.equal(contract.counterparty, client.id);
  assert.equal(client.master_subscription_agreement, contract.id);
  assert.equal(contract.value.currency, "USD");
  assert.match(contract.key_terms.join(" "), /USD 24,000, USD 38,400 and USD 33,600 on written acceptance/);
  assert.equal(accounts.period.end, "2026-03-31");
  assert.equal(accounts.currency, "USD");
  for (const [phase, invoice] of [["survey", survey], ["design", design]]) {
    const milestone = project.milestones.find(m => m.id === phase);
    assert.equal(milestone.status, "achieved");
    assert.equal(milestone.actual_date, invoice.issued_at);
    assert.equal(invoice.customer, client.id);
    assert.equal(invoice.currency, accounts.currency);
  }
  assert.deepEqual([survey.issued_at, design.issued_at, design.due_at], ["2026-01-30", "2026-03-24", "2026-04-23"]);
  assert.match(design.lines[0].description, /20 sheets accepted/);
  assert.equal(design.status, "issued");
  assert.equal(design.lines[0].quantity * design.lines[0].unit_price, design.total_gross);
  assert.equal(design.payments?.length ?? 0, 0);
  assert.equal(project.milestones.find(m => m.id === "tender").status, "planned");
  const receipts = paid(survey, bank, "USD", "2026-02-20");
  const earned = receipts + design.total_gross;
  assert.equal(accounts.income_statement.revenue, earned);
  assert.equal(accounts.balance_sheet.assets.accounts_receivable, earned - receipts);
  assert.equal(contract.value.amount - earned, 33600);
  answer("studio", earned, contract.value.amount, `${receipts.toLocaleString("en-US")} for the survey`,
    `${design.total_gross.toLocaleString("en-US")} design invoice remained unpaid`);
});

test("Relay balances May rentals per host before adding the two June fee deposits", () => {
  const [copper, first, cash1, second, cash2, review] = steps("relay");
  const reed = read("relay", "legal/partnerships/reed-quay");
  let gross = 0, refunds = 0, settled = 0, fees = 0, hosts = 0;
  for (const [host, bill, bank, captures, returns] of [[copper, first, cash1, 80, 4], [reed, second, cash2, 40, 2]]) {
    const contract = read("relay", host.contract_ref);
    assert.equal(contract.counterparty, bill.customer);
    const [base, hostRate, fee] = contract.key_terms[1].match(/(?<=USD )\d+/g).map(Number);
    assert.deepEqual([base, hostRate, fee], [100, 85, 15]);
    const line = bill.lines[0];
    assert.ok(line.description.includes(`${captures} captures less ${returns} full refunds`));
    assert.equal(bill.issued_at, "2026-05-31");
    assert.equal(line.quantity, captures - returns);
    const delivery = read("relay", "operations/executions/" + bill.id.split("/").at(-1));
    const order = read("relay", delivery.order);
    assert.equal(order.invoice, bill.id);
    assert.equal(order.party, bill.customer);
    assert.deepEqual(order.lines[0].quantity, delivery.accepted);
    assert.equal(delivery.accepted.units, line.quantity);
    assert.equal(hostRate, base * host.revenue_share_pct / 100);
    assert.equal(line.unit_price, base - hostRate);
    const payout = line.quantity * hostRate;
    assert.ok(line.description.includes(`USD ${payout} directly to the host`));
    gross += captures * base;
    refunds += returns * base;
    settled += line.quantity;
    fees += paid(bill, bank, "USD", "2026-06-02");
    hosts += payout;
  }
  assert.equal(review.held_on, "2026-06-03");
  assert.deepEqual([gross, refunds, gross - refunds], [12000, 600, hosts + fees]);
  assert.deepEqual(review.resolutions[0].motion.match(/[\d,]+/g).map(s => Number(s.replaceAll(",", ""))),
    [gross, refunds, gross - refunds, hosts, fees]);
  answer("relay", settled, fees, hosts);
});

test("Fieldwork matches the survey outflow to the grant limit and checks the planting target separately", () => {
  const [grant, obligation, settlement, bank, plot, disclosure] = steps("fieldwork");
  const approval = read("fieldwork", settlement.approval);
  const bill = read("fieldwork", obligation.evidence[0]);
  assert.equal(obligation.agreement, grant.id);
  assert.equal(grant.value.currency, "USD");
  assert.match(grant.key_terms.join(" "), /USD 100,000 for site work and USD 20,000 for independent surveys/);
  assert.deepEqual(obligation.spending_limit, { minor: 2000000, currency: "USD", scale: 2 });
  assert.equal(settlement.obligation, obligation.id);
  assert.equal(settlement.direction, "outflow");
  assert.equal(settlement.value_date, bank.value_date);
  assert.deepEqual([bill.lines[0].quantity, bill.lines[0].unit_price], [12, 500]);
  assert.equal(settlement.bank_transaction, bank.id);
  assert.equal(approval.outcome, "approved");
  assert.equal(approval.subject, settlement.id);
  assert.deepEqual(approval.amount, settlement.amount);
  const spent = paid(bill, bank, "USD", "2026-03-06");
  assert.deepEqual(settlement.amount, { minor: spent * 100, currency: "USD", scale: 2 });
  assert.equal((obligation.spending_limit.minor - settlement.amount.minor) / 100, 14000);
  assert.equal(plot.disclosure, disclosure.id);
  assert.equal(plot.period_end, "2026-03-31");
  assert.equal(plot.target.due_on, plot.period_end);
  assert.equal(plot.target.direction, "at_least");
  assert.equal(plot.value.unit, "acre");
  assert.deepEqual(plot.target.value, { units: 6, scale: 0, unit: "acre" });
  assert.equal(plot.value.units / 10 ** plot.value.scale, plot.target.value.units);
  assert.equal(disclosure.assurance_level, "none");
  assert.match(disclosure.material_topics[0].rationale, /six acres.*Twelve baseline transects/);
  answer("fieldwork", spent, obligation.spending_limit.minor / 100, "six planted acres");
});

test("Tidepool separates paid club places from attendance across the whole school", () => {
  const [offer, order, invoice, bank, delivery, review] = steps("swim");
  const [line] = order.lines;
  assert.equal(line.offer, offer.id);
  assert.equal(order.invoice, invoice.id);
  assert.equal(order.party, invoice.customer);
  assert.deepEqual(offer.unit_price, { minor: 12000, scale: 2, currency: "EUR" });
  assert.deepEqual(line.quantity, { units: 5, scale: 0, unit: "place" });
  assert.deepEqual(delivery.accepted, line.quantity);
  assert.equal(delivery.order, order.id);
  assert.deepEqual(delivery.evidence, [review.id, invoice.id]);
  assert.equal(delivery.completed_on, "2026-05-16");
  const fees = paid(invoice, bank, "EUR", "2026-03-11");
  assert.equal(fees * 100, offer.unit_price.minor * line.quantity.units);
  assert.equal(invoice.lines[0].quantity, line.quantity.units);
  assert.match(invoice.lines[0].description, /six Saturday sessions per learner/);
  assert.match(review.agenda[0], /six junior and five adult bookings/);
  assert.deepEqual(order.net, { minor: fees * 100, scale: 2, currency: "EUR" });
  const incident = read("swim", "operations/incidents/2026-04-18-roster");
  assert.equal(incident.created_at, "2026-04-18");
  assert.equal(incident.resolved_at, delivery.completed_on);
  assert.match(review.agenda[1], /replacement on 16 May in place of the postponed 18 April/);
  assert.match(review.resolutions[0].motion, /twelve classes delivered/);
  const [junior, adult, booked] = review.agenda[2].match(/\d+/g).map(Number);
  assert.deepEqual([junior, adult, booked], [35, 29, (6 + 5) * 6]);
  const series = ["junior", "adult"].map(group => read("swim", "operations/service-series/spring-" + group));
  const cancelled = series[0].sessions.find(day => day.cancellation?.incident === incident.id);
  assert.ok(cancelled);
  assert.equal(series[0].sessions.find(day => day.replaces === cancelled.key).delivery.recorded_on, delivery.completed_on);
  assert.equal(series[0].bookings.find(slot => slot.invoice === invoice.id).execution, delivery.id);
  const visits = series.map(group => group.sessions.filter(day => day.delivery).map(day => day.delivery));
  assert.deepEqual(visits.map(days => days.reduce((sum, day) => sum + day.attended, 0)), [junior, adult]);
  assert.equal(visits.flat().reduce((sum, day) => sum + day.register.length, 0), booked);
  assert.ok(evidenceTours.swim.limit.includes(`${junior + adult} attendances across ${booked} booked`));
  answer("swim", fees, "five", "May 16");
});
