// The site renders the same arguments that the reviewed checkout runs.
// Expectations select public facts. No CLI output or signed material goes to the browser.
export type Review = {
  company: string;
  report: string;
  options: string;
  record: string;
  question: string;
  reading: string;
  expect: Record<string, string | boolean | number>;
};

export function argumentsFor(company: string, report: string, options: string) {
  return ["report", report, ".", "--corpospec-dir", "examples/" + company, ...options.split(" ")];
}

export function measuresFor(company: string) {
  return argumentsFor(company, "measures", `--plan examples/flows/measures/${company}.json --check`);
}

const survey = "--plan examples/flows/measures/fieldwork.json --as-of 2026-04-07 " +
  "--policy examples/flows/confirmations/fieldwork/policy.json --evidence examples/flows/confirmations/fieldwork/";
const march = "--from 2026-03-01 --as-of 2026-03-31 --known-on ";

export const reviews: Review[] = [
  {
    company: "acme", report: "subscriptions", options: march + "2026-03-31",
    record: "commercial/subscriptions/havel-druck",
    question: "Can the team close March on March 31?",
    reading: "Three workspaces account for 93 active days. None yet have the linked readings and invoice evidence required by this check.",
    expect: { passed: false, active_days: 93, observed_days: 0, billed_days: 0, "subscriptions.length": 3 },
  },
  {
    company: "acme", report: "subscriptions", options: march + "2026-04-01 --check",
    record: "metrics/observations/havel-druck-march",
    question: "What changes with evidence available on April 1?",
    reading: "All 93 days now have usage and billing evidence. The service period stays in March. Check payment separately.",
    expect: { passed: true, active_days: 93, observed_days: 93, billed_days: 93, "monthly.EUR": "3000" },
  },
  {
    company: "acme", report: "imports", options: "--manifest examples/flows/imports/acme.json --check",
    record: "integrations/runs/havel-druck-march",
    question: "Did every expected customer reading arrive?",
    reading: "The three accepted rows match the reviewed manifest. Check the original customer list separately for omissions.",
    expect: { passed: true, expected: 3, accepted: 3, missing: 0, rejections: 0 },
  },
  {
    company: "acme", report: "confirmations",
    options: "--subscriptions --as-of 2026-04-01 --policy examples/flows/confirmations/acme/policy.json " +
      "--evidence examples/flows/confirmations/acme/evidence.json --check",
    record: "metrics/observations/mur-atelier-march",
    question: "Do the sources agree for each customer?",
    reading: "Two synthetic sources confirm each of the three readings. Swapping two customers’ usage would preserve the total and break this agreement.",
    expect: { passed: true, source_checks: true, quorum: 2, confirmed: 3, "readings.length": 3 },
  },
  {
    company: "acme", report: "trial-balance", options: "--check",
    record: "financials/trial-balances/2026-03",
    question: "Can the March balances be reconstructed?",
    reading: "Five journal entries, including the opening entry, reconcile with the USD trial balance. The EUR subscription pilot is a separate review.",
    expect: { reconciled: true, "trials.length": 1, "trials.0.currency": "USD", "trials.0.journals": 5 },
  },
  {
    company: "acme", report: "transition",
    options: "--entity entity/company-eu-gmbh --as-of 2025-09-18 --known-on 2025-09-19 --check",
    record: "entity/lifecycle/berlin-entry",
    question: "When did the subsidiary become active?",
    reading: "The registry entry took effect on September 18. The team recorded it on September 19.",
    expect: { passed: true, "entities.0.status": "active", "entities.0.events.0.effective_date": "2025-09-18",
      "entities.0.events.0.recorded_date": "2025-09-19" },
  },
  {
    company: "acme", report: "workforce", options: "--as-of 2026-01-26",
    record: "people/onboarding/platform-operations",
    question: "Was the new operator ready on January 26?",
    reading: "One onboarding task was overdue. A funded appointment alone cannot establish readiness.",
    expect: { passed: false, active: 1, ready: 0, overdue: 1 },
  },
  {
    company: "acme", report: "workforce", options: "--as-of 2026-02-13 --check",
    record: "people/hiring/entries/platform-operations",
    question: "Did the operator catch up by February 13?",
    reading: "The active appointment meets the readiness checks. A late task can be complete by a later review.",
    expect: { passed: true, active: 1, ready: 1, overdue: 0 },
  },
  {
    company: "acme", report: "population", options: "--plan examples/flows/population/acme.json --check",
    record: "people/payroll/payslips/2026-03-platform",
    question: "Does the March payslip match the sample?",
    reading: "All 19 comparisons pass. The plan expects one payslip and checks its recipient, gross pay, net pay and currency. That sample cannot establish payroll completeness.",
    expect: { passed: true, "comparisons.length": 19, "comparisons.5.schema": "payslip",
      "comparisons.5.expected": 1, "comparisons.5.matched": 1 },
  },
  {
    company: "acme", report: "population", options: "--plan examples/flows/population/payroll-sample.json",
    record: "people/payroll/batches/2026-03",
    question: "Is there a payslip for every recipient?",
    reading: "The batch records a count of 47 recipients. The same payslip matches, leaving 46 recipients without a payslip in this example. Check payment separately.",
    expect: { passed: false, "comparisons.0.schema": "payslip", "comparisons.0.matched": 1,
      "comparisons.0.control.schema": "payroll-batch", "comparisons.0.control.short": 46 },
  },
  {
    company: "acme", report: "meetings", options: "--as-of 2026-04-30 --entity entity/company --check",
    record: "knowledge/meetings/2026-04-29-run-creation",
    question: "Which review actions were due?",
    reading: "One action was complete. Two remained open with future deadlines, so neither was overdue on April 30.",
    expect: { passed: true, "actions.completed": 1, "actions.open": 2, "actions.upcoming": 2, "actions.overdue": 0 },
  },
  {
    company: "acme", report: "readiness", options: "--as-of 2026-07-15 --from knowledge/artefacts/run-creation-review",
    record: "operations/runbooks/postgres-failover",
    question: "Can the incident review support a recovery drill?",
    reading: "The article is current on July 15. The linked failover runbook needed a new drill by July 1.",
    expect: { passed: false, "records.0.timing": "current", "records.1.schema": "runbook",
      "records.1.due": "2026-07-01", "records.1.timing": "overdue" },
  },
  {
    company: "acme", report: "register", options: "--schema incident",
    record: "operations/incidents/2026-04-015-api-degradation",
    question: "What does the incident register reveal?",
    reading: "Of 33 field paths, the register summarizes 17, indicates presence for 15 and withholds one. Inspect the source before sharing a report.",
    expect: { records: 1, field_paths: 33, summarized: 17, presence: 15, withheld: 1 },
  },
  {
    company: "creator-acme", report: "imports", options: "--manifest examples/flows/imports/creator-acme.json --check",
    record: "metrics/observations/subscribers-october",
    question: "Did the expected channel reading arrive?",
    reading: "The October 31 import matches the single expected channel observation. It says nothing about sponsorship revenue.",
    expect: { passed: true, as_of: "2026-10-31", expected: 1, accepted: 1, missing: 0 },
  },
  {
    company: "creator-acme", report: "collections", options: "--as-of 2026-10-12 --check",
    record: "financials/subledger/invoices-issued/pipelineco-q3",
    question: "Did the sponsor pay for the September placement?",
    reading: "The bank entry supports USD 18,500 applied to the invoice by October 12.",
    expect: { passed: true, "books.0.currency": "USD", "books.0.receivables.supported": "18500",
      "books.0.receivables.outstanding": "0" },
  },
  {
    company: "forge", report: "links",
    options: "--from metrics/observations/ff-0507 --to operations/incidents/2026-05-07-reference-drift --check",
    record: "operations/executions/ff-0507",
    question: "How is yield linked to the incident?",
    reading: "Two typed references connect the measurement to the incident through the production run. Investigate causation separately.",
    expect: { broken: 0, "scope.route.1": "operations/executions/ff-0507.yaml", "links.length": 2 },
  },
  {
    company: "forge", report: "stock",
    options: "--as-of 2026-06-10 --counts examples/flows/inventory/dispatch-hold.json --check",
    record: "operations/returns/cedar-bend",
    question: "Can dispatch use the five returned sleeves?",
    reading: "The June 10 count agrees with 41 pieces in stock. Five are on hold, leaving 36 usable.",
    expect: { status: "matched", "positions.0.lot": "FF-0507", "positions.0.counted": "41",
      "positions.0.held": "5", "positions.0.usable": "36" },
  },
  {
    company: "forge", report: "stock",
    options: "--as-of 2026-06-12 --counts examples/flows/inventory/dispatch-inspected.json --check",
    record: "operations/returns/cedar-bend",
    question: "What did the inspection release?",
    reading: "Four sleeves returned to usable stock. One was written off. On June 12 the lot has 40 usable pieces.",
    expect: { status: "matched", "returns.0.released": "4", "returns.0.written_off": "1", "positions.0.usable": "40" },
  },
  {
    company: "roastery", report: "distributions", options: "--as-of 2026-10-21",
    record: "entity/equity/dividends/2026-10-interim",
    question: "Did the approved distribution reach its recipients?",
    reading: "The resolution allocates USD 2,000. The file supplies no record-date ownership snapshot or dated payment by October 21.",
    expect: { passed: false, "distributions.0.status_now": "approved", "distributions.0.ownership": "no_snapshot",
      "distributions.0.currency": "USD", "distributions.0.total.net": "2000", "distributions.0.dated_net": "0" },
  },
  {
    company: "studio", report: "collections", options: "--as-of 2026-04-24",
    record: "financials/subledger/invoices-issued/mill-design",
    question: "How much was overdue on April 24?",
    reading: "The bank records support USD 24,000 of USD 62,400 billed. The USD 38,400 design invoice was one day overdue.",
    expect: { passed: false, "books.0.currency": "USD", "books.0.receivables.gross": "62400",
      "books.0.receivables.supported": "24000", "books.0.receivables.overdue": "38400" },
  },
  {
    company: "relay", report: "collections", options: "--as-of 2026-06-02 --check",
    record: "financials/subledger/invoices-issued/may-copper-yard",
    question: "What reached the marketplace account?",
    reading: "Two invoices tie to USD 1,710 in fees. The marketplace records alone cannot confirm payments to hosts.",
    expect: { passed: true, "books.0.currency": "USD", "books.0.receivables.count": 2,
      "books.0.receivables.supported": "1710", "books.0.receivables.outstanding": "0" },
  },
  {
    company: "fieldwork", report: "confirmations", options: survey + "disagreement.json",
    record: "sustainability/observations/planted-area",
    question: "Can the planting calculation pass despite a dispute?",
    reading: "The plan’s arithmetic passes. The landholder contradicts the six-acre observation, so the confirmation fails.",
    expect: { passed: false, source_checks: true, "readings.0.value": "6.0", "readings.0.unit": "acre",
      "readings.0.state": "contradicted", "readings.0.contradicted_by.0": "landholder" },
  },
  {
    company: "fieldwork", report: "confirmations", options: survey + "evidence.json --check",
    record: "sustainability/observations/planted-area",
    question: "What if both sources agree?",
    reading: "Only the evidence file changes. Both sources now confirm six planted acres. Survival needs a later survey.",
    expect: { passed: true, source_checks: true, confirmed: 1, "readings.0.state": "confirmed",
      "readings.0.confirmed_by.length": 2 },
  },
  {
    company: "fieldwork", report: "disclosure",
    options: "--as-of 2026-04-09 --sum-impact metrics/observations/volunteer-hours-march --check",
    record: "sustainability/disclosures/marsh-review",
    question: "Do the four shifts add up?",
    reading: "The shift records total 288 volunteer hours in March. The disclosure is still a draft without assurance.",
    expect: { passed: true, "impact.unit": "hours", "impact.parts.length": 4, "impact.sum": "288",
      "impact.recorded": "288", "disclosures.0.declared_status": "draft", "disclosures.0.assurance.level": "none" },
  },
  {
    company: "swim", report: "sessions", options: "--as-of 2026-05-09",
    record: "operations/service-series/spring-junior",
    question: "Was every booked visit delivered by May 9?",
    reading: "Six visits were outstanding after a cancellation. A scheduled replacement does not count as delivered.",
    expect: { passed: false, "totals.outstanding_visits": 6, "totals.cancelled_sessions": 1, "totals.replacements_delivered": 0 },
  },
  {
    company: "swim", report: "sessions", options: "--as-of 2026-05-18 --check",
    record: "knowledge/meetings/2026-05-18-term-close",
    question: "Did every learner attend after the replacement?",
    reading: "The school delivered all 66 booked visits. The register shows 64 attendances and two absences.",
    expect: { passed: true, "totals.replacements_delivered": 1, "totals.delivered_visits": 66,
      "totals.attended": 64, "totals.absent": 2 },
  },
  {
    company: "swim", report: "training", options: "--as-of 2026-06-01 --check",
    record: "people/training/admission-rehearsal",
    question: "Did staff meet training requirements?",
    reading: "All four current requirements were complete on June 1. The check covers 12 delivered sessions and does not authenticate receipts.",
    expect: { passed: true, "current.required": 4, "current.completed": 4, delivered_sessions: 12, receipts_verified: false },
  },
  {
    company: "swim", report: "training", options: "--as-of 2026-09-13",
    record: "people/training/admission-rehearsal",
    question: "What expired before the next term?",
    reading: "Two requirements had expired by September 13. Training still covered all 12 past sessions on the dates taught.",
    expect: { passed: false, "current.expired": 2, delivered_sessions: 12, "delivered.completed": 12 },
  },
  {
    company: "swim", report: "retention", options: "--as-of 2026-06-01 --check",
    record: "privacy/retention-actions/withdrawal-evidence",
    question: "Should the school already have erased the withdrawal receipt?",
    reading: "The action is pending and due April 10, 2027. A current schedule cannot prove future deletion.",
    expect: { passed: true, "actions.0.state": "pending", "actions.0.due_on": "2027-04-10" },
  },
];
