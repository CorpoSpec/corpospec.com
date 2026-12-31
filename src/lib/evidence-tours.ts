export interface EvidenceStep {
  label: string;
  path: string;
  field: string;
  reading: string;
  expect: string | number | boolean;
}

export interface EvidenceTour {
  question: string;
  answer: string;
  limit: string;
  steps: EvidenceStep[];
}

export const evidenceTours: Record<string, EvidenceTour> = {
  acme: {
    question: "Why did customers qualify for a credit after the API recovered?",
    answer: "The route recovered to 320 ms. Enterprise availability for April was 99.92%, below the 99.95% target, triggering a 10% credit.",
    limit: "The service agreement records a credit owed. Check customer invoices to see who received it.",
    steps: [
      {
        label: "Route target",
        path: "operations/api-endpoints/create-run",
        field: "p99_latency_target_ms",
        expect: 350,
        reading: "350 ms is the target for the 99th percentile of requests to start a workflow. Follow the service that handles those requests.",
      },
      {
        label: "Service",
        path: "operations/services/api",
        field: "sla_ref",
        expect: "operations/slas/enterprise-2026",
        reading: "The workflow API links to its enterprise agreement. The April incident lists this same service as affected.",
      },
      {
        label: "Incident",
        path: "operations/incidents/2026-04-015-api-degradation",
        field: "affected_customers",
        expect: 12,
        reading: "12 customers saw delays on April 15. The incident summary puts the 99th percentile at 8.2 seconds.",
      },
      {
        label: "Index change",
        path: "operations/changes/cr-2026-04-001-postgres-index",
        field: "status",
        expect: "verified",
        reading: "Engineers verified the emergency index change. Its impact assessment reports 320 ms, within the route target.",
      },
      {
        label: "April credit",
        path: "operations/slas/enterprise-2026",
        field: "period_history[3].credit_pct_owed",
        expect: 10,
        reading: "10% was owed under the service agreement. Compare April’s 99.92% availability with the monthly credit thresholds.",
      },
    ],
  },
  "creator-acme": {
    question: "Did PipelineCo pay for all three sponsored episodes?",
    answer: "PipelineCo paid USD 18,500 on October 12. The three episodes had 106,049 views in their October 1 snapshots.",
    limit: "Views can include repeat plays. They cannot establish unique viewers or how many people watched the introductions.",
    steps: [
      {
        label: "Sponsorship",
        path: "creator/sponsorships/2026-q3-pipeline-deal",
        field: "deal_value.amount",
        expect: 18500,
        reading: "USD 18,500 covers three introductions for a fixed fee. The sponsorship lists the three episodes in release order.",
      },
      {
        label: "July episode",
        path: "creator/videos/warehouse-lag",
        field: "statistics.view_count",
        expect: 34128,
        reading: "34,128 views went to the July 8 episode on warehouse delays. Its description identifies the paid introduction.",
      },
      {
        label: "August episode",
        path: "creator/videos/refund-ledger",
        field: "statistics.view_count",
        expect: 42107,
        reading: "42,107 views went to the August 12 episode on refunds. Compare this second placement with the first on the same October 1 snapshot date.",
      },
      {
        label: "Final episode",
        path: "creator/videos/trial-cohorts",
        field: "statistics.view_count",
        expect: 29814,
        reading: "29,814 views went to the September 9 episode on trials. Adding all three episode counts gives 106,049 views.",
      },
      {
        label: "Invoice",
        path: "financials/subledger/invoices-issued/pipelineco-q3",
        field: "total_gross",
        expect: 18500,
        reading: "USD 18,500 matches the deal. Compare the three dates in the invoice description with the episode releases, then follow the payment.",
      },
      {
        label: "Receipt",
        path: "financials/subledger/bank-transactions/pipelineco-q3",
        field: "amount",
        expect: 18500,
        reading: "USD 18,500 reached the bank on October 12, before the October 24 due date. The transaction points back to the September invoice.",
      },
    ],
  },
  forge: {
    question: "How many sleeves passed inspection, and what did the customer pay?",
    answer: "396 of 400 sleeves passed inspection, including 10 after rework. The customer paid USD 29,520 in total. The 360 sleeves accounted for USD 24,480.",
    limit: "Dispatch had 36 sleeves left after shipment. In June, four of five returned sleeves went back into stock. The USD 68 credit request for the fifth has no recorded refund.",
    steps: [
      {
        label: "First pass",
        path: "metrics/observations/ff-0507",
        field: "value.units",
        expect: 965,
        reading: "96.5% passed on first inspection. The reading stores 965 with one decimal place and cites the manufacturing run.",
      },
      {
        label: "Inspection",
        path: "operations/executions/ff-0507",
        field: "accepted.units",
        expect: 396,
        reading: "396 accepted sleeves include 10 recovered after rework. Four rejects bring the batch to 400, with 386 passing on the first attempt.",
      },
      {
        label: "Shipment",
        path: "operations/stock-movements/sleeves",
        field: "quantity.units",
        expect: 360,
        reading: "360 sleeves shipped on May 21. Compare lot FF-0507 with the inspection record, then follow the delivery.",
      },
      {
        label: "Delivery",
        path: "operations/executions/sleeves",
        field: "accepted.units",
        expect: 360,
        reading: "360 pieces fulfilled the sleeve line on Cedar Bend’s order. The delivery record cites the invoice covering both products.",
      },
      {
        label: "Sleeve charge",
        path: "financials/subledger/invoices-issued/ff-0521",
        field: "lines[0].total_net",
        expect: 24480,
        reading: "USD 24,480 covers 360 sleeves at USD 68 each. The second line adds 120 rings at USD 42 each, or USD 5,040.",
      },
      {
        label: "Receipt",
        path: "financials/subledger/bank-transactions/ff-0521",
        field: "amount",
        expect: 29520,
        reading: "USD 29,520 cleared on May 29. The receipt matches the two invoice lines together.",
      },
    ],
  },
  roastery: {
    question: "What did the café pay, and what coffee remained at month end?",
    answer: "The café paid USD 7,680. September closed with 180 kg of green coffee and 40 retail bags, together valued at USD 1,914.",
    limit: "The retail order and four deliveries agree on volume. The example has no individual till receipts. The conversion cost comes from the stock note.",
    steps: [
      {
        label: "Café price",
        path: "commercial/plans/cafe-kilo",
        field: "base_price_per_period",
        expect: 32,
        reading: "USD 32 buys a one-kilogram bag. A full crate contains twelve bags and costs USD 384.",
      },
      {
        label: "Buyer",
        path: "commercial/customers/alder-steps",
        field: "pricing_plan_ref",
        expect: "commercial/plans/cafe-kilo",
        reading: "Alder Steps Cafés uses this wholesale plan. The September invoice identifies the same customer.",
      },
      {
        label: "Invoice",
        path: "financials/subledger/invoices-issued/hr-0923",
        field: "lines[0].quantity",
        expect: 240,
        reading: "240 one-kilogram bags fill 20 crates. At USD 32 per bag, the invoice comes to USD 7,680.",
      },
      {
        label: "Receipt",
        path: "financials/subledger/bank-transactions/hr-0923",
        field: "amount",
        expect: 7680,
        reading: "USD 7,680 reached trade clearing on September 30. The bank entry identifies the wholesale invoice.",
      },
      {
        label: "Stock value",
        path: "financials/reconciliations/2026-09-stock",
        field: "actual_balance.amount",
        expect: 1914,
        reading: "USD 1,914 is the separate stock valuation. The note gives 180 kg of green coffee at USD 9.50 per kg plus 12 kg in 40 bags at USD 17 per kg.",
      },
      {
        label: "Sales model",
        path: "financials/model",
        field: "income_statement.revenue",
        expect: 26880,
        reading: "USD 26,880 in modeled sales agrees with the café payment plus 1,200 retail bags at USD 16 each. The order gives the retail sales total. Confirm cash receipts separately.",
      },
    ],
  },
  studio: {
    question: "How much of the Mill House commission had Lantern earned and collected by March 31?",
    answer: "Lantern earned USD 62,400 of the USD 96,000 commission. It collected USD 24,000 for the survey. The USD 38,400 design invoice remained unpaid.",
    limit: "The USD 33,600 tender phase was still pending. Check later bank records to see whether Granite Loom paid the design invoice.",
    steps: [
      {
        label: "Commission",
        path: "legal/contracts/mill-house",
        field: "value.amount",
        expect: 96000,
        reading: "USD 96,000 is the full commission. The contract ties each of three bills to written acceptance of a phase.",
      },
      {
        label: "Client",
        path: "commercial/customers/granite-loom",
        field: "master_subscription_agreement",
        expect: "legal/contracts/mill-house",
        reading: "Granite Loom names Mill House as its agreement. Both the survey and design invoices point to this client.",
      },
      {
        label: "Survey bill",
        path: "financials/subledger/invoices-issued/mill-survey",
        field: "total_gross",
        expect: 24000,
        reading: "USD 24,000 was billed on January 30 for the survey and accepted base plan. Follow the payment to see when the cash arrived.",
      },
      {
        label: "Cash received",
        path: "financials/subledger/bank-transactions/mill-survey",
        field: "amount",
        expect: 24000,
        reading: "USD 24,000 cleared on February 20. The bank entry names the survey invoice as its reconciliation target.",
      },
      {
        label: "Design bill",
        path: "financials/subledger/invoices-issued/mill-design",
        field: "total_gross",
        expect: 38400,
        reading: "USD 38,400 was billed separately on March 24 for 20 accepted design sheets. Payment was due April 23.",
      },
      {
        label: "Q1 accounts",
        path: "financials/actuals/2026-q1",
        field: "balance_sheet.assets.accounts_receivable",
        expect: 38400,
        reading: "USD 38,400 remained receivable at quarter end. Compare the two invoices with revenue of USD 62,400 and the single survey receipt.",
      },
    ],
  },
  relay: {
    question: "How much of May’s USD 12,000 in rentals did Relay keep?",
    answer: "Six refunds left 114 settled rentals. Relay earned USD 1,710 in fees. Its settlement review reports USD 9,690 for the hosts.",
    limit: "Relay’s bank records cover its fees. Host statements and a booking register would verify the reported payouts and refunds.",
    steps: [
      {
        label: "Host share",
        path: "legal/partnerships/copper-yard",
        field: "revenue_share_pct",
        expect: 85,
        reading: "85% goes to Copper Yard. Each settled USD 100 hire leaves Relay USD 15 under the pilot terms.",
      },
      {
        label: "Copper Yard",
        path: "financials/subledger/invoices-issued/may-copper-yard",
        field: "lines[0].quantity",
        expect: 76,
        reading: "76 hires earned commission after four refunds on 80 captures. Compare the invoice rate with the host’s share.",
      },
      {
        label: "First receipt",
        path: "financials/subledger/bank-transactions/may-copper-yard",
        field: "amount",
        expect: 1140,
        reading: "USD 1,140 cleared on June 2 for Copper Yard. That matches 76 hires at USD 15 each.",
      },
      {
        label: "Reed Quay",
        path: "financials/subledger/invoices-issued/may-reed-quay",
        field: "lines[0].quantity",
        expect: 38,
        reading: "38 hires earned commission at the second depot. Its separate invoice records 40 captures and two refunds.",
      },
      {
        label: "Second receipt",
        path: "financials/subledger/bank-transactions/may-reed-quay",
        field: "amount",
        expect: 570,
        reading: "USD 570 cleared on June 2 for Reed Quay. Adding the first deposit brings Relay’s fees to USD 1,710.",
      },
      {
        label: "May close",
        path: "knowledge/meetings/2026-06-03-settlement",
        field: "resolutions[0].outcome",
        expect: "passed",
        reading: "The team approved the close. Compare USD 12,000 less USD 600 in refunds with USD 9,690 to hosts plus USD 1,710 in fees.",
      },
    ],
  },
  fieldwork: {
    question: "How much of the marsh grant went to surveys, and how much land was planted?",
    answer: "The trust spent USD 6,000 of its USD 20,000 survey budget. The field team recorded six planted acres, meeting the March target.",
    limit: "The disclosure is a draft without assurance. The field map is outside this example. Survival requires a later survey.",
    steps: [
      {
        label: "Grant",
        path: "legal/contracts/springwater-award",
        field: "value.amount",
        expect: 120000,
        reading: "USD 120,000 funds the marsh award. Its terms allow USD 100,000 for site work and USD 20,000 for independent surveys.",
      },
      {
        label: "Survey limit",
        path: "legal/agreements/obligations/springwater-monitoring",
        field: "spending_limit.minor",
        expect: 2000000,
        reading: "USD 20,000 is the monitoring limit. The record stores 2,000,000 cents and links the survey obligation to the award.",
      },
      {
        label: "Settlement",
        path: "financials/settlements/baseline-survey",
        field: "amount.minor",
        expect: 600000,
        reading: "USD 6,000 went toward the survey obligation. This approved outflow uses 600,000 cents of the allocation, leaving USD 14,000.",
      },
      {
        label: "Bank debit",
        path: "financials/subledger/bank-transactions/baseline-survey",
        field: "amount",
        expect: -6000,
        reading: "USD 6,000 left the account on March 6. The negative amount matches the settlement direction and links to the supplier invoice.",
      },
      {
        label: "Planted area",
        path: "sustainability/observations/planted-area",
        field: "value.units",
        expect: 60,
        reading: "Six acres were planted on the southern plots. This separate field measurement stores 60 at scale 1, matching the six-acre target.",
      },
      {
        label: "Disclosure",
        path: "sustainability/disclosures/marsh-review",
        field: "status",
        expect: "draft",
        reading: "The draft repeats the planted area. Its biodiversity section describes twelve baseline transects for a future survival estimate.",
      },
    ],
  },
  swim: {
    question: "Did Tidepool deliver the five junior places the club paid for?",
    answer: "The club paid EUR 600 for five places. Tidepool recorded all five as delivered on May 16 after a replacement lesson.",
    limit: "The school reports 64 attendances across 66 booked lesson places. That total cannot establish attendance for each club learner.",
    steps: [
      {
        label: "Tuition",
        path: "market/offers/junior",
        field: "unit_price.minor",
        expect: 12000,
        reading: "EUR 120 buys one junior course place. The offer records the fee as 12,000 cents.",
      },
      {
        label: "Club order",
        path: "market/orders/club",
        field: "lines[0].quantity.units",
        expect: 5,
        reading: "Five places at EUR 120 each produce a EUR 600 order. The order identifies the invoice for those places.",
      },
      {
        label: "Invoice",
        path: "financials/subledger/invoices-issued/spring-learning-club",
        field: "total_gross",
        expect: 600,
        reading: "EUR 600 was billed for the five junior places. The payment entry links to the club’s bank transfer.",
      },
      {
        label: "Receipt",
        path: "financials/subledger/bank-transactions/spring-learning-club",
        field: "amount",
        expect: 600,
        reading: "EUR 600 cleared on March 11. Check delivery separately against the club order.",
      },
      {
        label: "Delivery",
        path: "operations/executions/club",
        field: "accepted.units",
        expect: 5,
        reading: "Five places were accepted on May 16. The delivery record cites both the invoice and the term review.",
      },
      {
        label: "Term review",
        path: "knowledge/meetings/2026-05-18-term-close",
        field: "resolutions[0].outcome",
        expect: "passed",
        reading: "The school approved the term close with twelve classes delivered. May 16 replaced the postponed April 18 lesson and counted once.",
      },
    ],
  },
};
