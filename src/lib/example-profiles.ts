// Public navigation metadata shared by the example browser and the agent catalog.
interface Profile {
  id: string;
  label: string;
  industry: string;
  icon: string;
  color: string;
  story: string;
  topics: string[];
}

export const profiles: Profile[] = [
  {
    id: "acme",
    label: "ACME",
    industry: "B2B software",
    icon: "code",
    color: "entity",
    story: "Follow a slow API request from the first alert to the database change that restored service.",
    topics: ["Service", "Incident", "Index change", "Review"],
  },
  {
    id: "creator-acme",
    label: "Creator ACME",
    industry: "Digital media",
    icon: "video",
    color: "creator",
    story: "Trace three sponsored episodes through an $18,500 campaign, an invoice and the October payment.",
    topics: ["Sponsorship", "Episode", "Invoice", "Payment"],
  },
  {
    id: "forge",
    label: "Fallow Forge",
    industry: "Manufacturing",
    icon: "factory",
    color: "operations",
    story:
      "See how a pump parts manufacturer checks a batch, investigates a measurement error and bills the order.",
    topics: ["Production", "Quality check", "Incident", "Invoice"],
  },
  {
    id: "roastery",
    label: "Harbor Roast",
    industry: "Coffee retail",
    icon: "coffee",
    color: "financials",
    story:
      "Follow a coffee roaster from a holiday stock decision through wholesale pricing, roasting and inventory counts.",
    topics: ["Stock decision", "Café pricing", "Roasting", "Stock count"],
  },
  {
    id: "studio",
    label: "Lantern Studio",
    industry: "Architecture",
    icon: "brand",
    color: "brand",
    story:
      "Track a $96,000 design commission through delivery milestones, progress billing and staff utilization.",
    topics: ["Fees", "Design milestones", "Invoice", "Utilization"],
  },
  {
    id: "relay",
    label: "Relay Market",
    industry: "Rental marketplace",
    icon: "market",
    color: "governance",
    story:
      "Reconcile 120 equipment rentals, six refunds and the split between host payouts and platform fees.",
    topics: ["Pricing", "Host agreement", "Fee invoice", "Settlement"],
  },
  {
    id: "fieldwork",
    label: "Fieldwork Trust",
    industry: "Nonprofit",
    icon: "sustainability",
    color: "sustainability",
    story:
      "Follow a $120,000 marsh restoration grant from board approval to restricted funds and field results.",
    topics: ["Approval", "Grant terms", "Spending", "Field results"],
  },
  {
    id: "swim",
    label: "Tidepool Swim",
    industry: "Swim school",
    icon: "waves",
    color: "metrics",
    story:
      "See how a swim school sets class limits, manages a rescheduled lesson and records a withdrawal of photo consent.",
    topics: ["Class size", "Tuition", "Rescheduling", "Consent"],
  },
];

export function exampleHref(id: string) {
  return id === "acme" ? "/example/" : `/example/${id}/`;
}

// Use the same URL for server-rendered records and the interactive route.
export function exampleFileHref(id: string, path: string) {
  if (path === "manifest.yaml") return exampleHref(id);
  return `/example/${id}/${path.replace(/\.(yaml|md)$/, "")}/`;
}
