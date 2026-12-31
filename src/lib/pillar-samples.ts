// One question per pillar. The example browser and schema registry supply
// the linked record and its type. Keep file keys relative to the company.
export const pillarSamples = [
  ["entity", "acme", "entity/ownership/eu-subsidiary", "Who holds the voting and economic rights in the subsidiary?"],
  ["people", "acme", "people/assignments/finance-lead", "Who held the finance role on the payroll date?"],
  ["governance", "acme", "governance/approvals/march-payroll", "Who approved the March payroll, under which delegation?"],
  ["product", "forge", "product/revisions/m42", "Which revision of the sleeve uses one blank per piece?"],
  ["market", "forge", "market/orders/cedar-bend", "What quantities did the customer order at the agreed prices?"],
  ["operations", "forge", "operations/stock-movements/sleeves", "Which lot left the dispatch area on May 21?"],
  ["metrics", "forge", "metrics/observations/ff-0507", "What share of the lot passed on its first inspection?"],
  ["legal", "fieldwork", "legal/agreements/obligations/springwater-monitoring", "What does the grant agreement allow the team to spend on surveys?"],
  ["financials", "fieldwork", "financials/settlements/baseline-survey", "Which account funded the survey and who approved the payment?"],
  ["sustainability", "fieldwork", "sustainability/observations/planted-area", "How much of the marsh did the team plant?"],
  ["brand", "creator-acme", "brand/uses/course-letter", "When could the newsletter use this masthead?"],
  ["creator", "creator-acme", "creator/publications/week-one", "When did the first issue go out, and how many deliveries were confirmed?"],
  ["integrations", "creator-acme", "integrations/runs/channel-october", "Which import produced the October subscriber count?"],
  ["knowledge", "acme", "knowledge/terms/annual-recurring-revenue", "Which fees does the team exclude from recurring revenue?"],
  ["privacy", "swim", "privacy/retention-actions/withdrawal-evidence", "When does the school’s retention period for withdrawal evidence end?"],
] as const;
