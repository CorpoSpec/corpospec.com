// Public navigation metadata only. The YAML and Markdown stay on the build server.
interface Profile {
  id: string;
  label: string;
  industry: string;
  icon: string;
  color: string;
  story: string;
  steps: [label: string, path: string][];
}

export const profiles: Profile[] = [
  {
    id: "acme",
    label: "ACME",
    industry: "B2B software",
    icon: "code",
    color: "entity",
    story: "Follow a slow API request from the first alert to the database change that restored service.",
    steps: [
      ["Service", "operations/services/api"],
      ["Incident", "operations/incidents/2026-04-015-api-degradation"],
      ["Index change", "operations/changes/cr-2026-04-001-postgres-index"],
      ["Review", "governance/decisions/0032-run-latency-check"],
    ],
  },
  {
    id: "creator-acme",
    label: "Creator ACME",
    industry: "Digital media",
    icon: "video",
    color: "creator",
    story: "Trace three sponsored episodes through an $18,500 campaign, an invoice and the October payment.",
    steps: [
      ["Sponsorship", "creator/sponsorships/2026-q3-pipeline-deal"],
      ["Episode", "creator/videos/refund-ledger"],
      ["Invoice", "financials/subledger/invoices-issued/pipelineco-q3"],
      ["Payment", "financials/subledger/bank-transactions/pipelineco-q3"],
    ],
  },
  {
    id: "forge",
    label: "Fallow Forge",
    industry: "Manufacturing",
    icon: "factory",
    color: "operations",
    story:
      "See how a pump parts manufacturer checks a batch, investigates a measurement error and bills the order.",
    steps: [
      ["Production", "operations/processes/sleeve-lot"],
      ["Quality check", "operations/sops/sleeve-release"],
      ["Incident", "operations/incidents/2026-05-07-reference-drift"],
      ["Invoice", "financials/subledger/invoices-issued/ff-0521"],
    ],
  },
  {
    id: "roastery",
    label: "Harbor Roast",
    industry: "Coffee retail",
    icon: "coffee",
    color: "financials",
    story:
      "Follow a coffee roaster from a holiday stock decision through wholesale pricing, roasting and inventory counts.",
    steps: [
      ["Stock decision", "governance/decisions/0002-holiday-reserve"],
      ["Café pricing", "commercial/plans/cafe-kilo"],
      ["Roasting", "operations/processes/roast-to-order"],
      ["Stock count", "financials/reconciliations/2026-09-stock"],
    ],
  },
  {
    id: "studio",
    label: "Lantern Studio",
    industry: "Architecture",
    icon: "brand",
    color: "brand",
    story:
      "Track a $96,000 design commission through delivery milestones, progress billing and staff utilization.",
    steps: [
      ["Fees", "market/services-pricing"],
      ["Design milestones", "product/roadmap/mill-house"],
      ["Invoice", "financials/subledger/invoices-issued/mill-design"],
      ["Utilization", "metrics/definitions/utilization"],
    ],
  },
  {
    id: "relay",
    label: "Relay Market",
    industry: "Rental marketplace",
    icon: "market",
    color: "governance",
    story:
      "Reconcile 120 equipment rentals, six refunds and the split between host payouts and platform fees.",
    steps: [
      ["Pricing", "market/services-pricing"],
      ["Host agreement", "legal/partnerships/copper-yard"],
      ["Fee invoice", "financials/subledger/invoices-issued/may-copper-yard"],
      ["Settlement", "knowledge/meetings/2026-06-03-settlement"],
    ],
  },
  {
    id: "fieldwork",
    label: "Fieldwork Trust",
    industry: "Nonprofit",
    icon: "sustainability",
    color: "sustainability",
    story:
      "Follow a $120,000 marsh restoration grant from board approval to restricted funds and field results.",
    steps: [
      ["Approval", "governance/resolutions/2025-12-marsh"],
      ["Grant terms", "legal/contracts/springwater-award"],
      ["Spending", "financials/actuals/2026-q1"],
      ["Field results", "sustainability/disclosures/marsh-review"],
    ],
  },
  {
    id: "swim",
    label: "Tidepool Swim",
    industry: "Swim school",
    icon: "waves",
    color: "metrics",
    story:
      "See how a swim school sets class limits, manages a rescheduled lesson and records a withdrawal of photo consent.",
    steps: [
      ["Class size", "governance/decisions/0001-cohort-cap"],
      ["Tuition", "market/services-pricing"],
      ["Rescheduling", "operations/incidents/2026-04-18-roster"],
      ["Consent", "privacy/consents/guardian-17"],
    ],
  },
];

export function exampleHref(id: string) {
  return id === "acme" ? "/example/" : `/example/${id}/`;
}
