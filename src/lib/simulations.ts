// The Atlas CLI reports integer minor units. ACME reports whole dollars.
export function money(cents: number, currency: "EUR" | "USD" = "USD") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export const percent = (bps: number) => bps / 100 + "%";
export const month = (index: number) =>
  new Date(Date.UTC(2026, 2 + index)).toLocaleDateString("en-US", {
    month: "short", year: "numeric", timeZone: "UTC",
  });

export function cashCommand(extra: number, horizon: number) {
  return `corpospec simulate --corpospec-dir examples/acme \\
  --cash-basis operating --extra-burn ${extra} \\
  --horizon ${horizon} --format json`;
}

// SVG coordinates in a normalized chart with a fixed, zero-based dollar axis.
export const cashAxisMax = 6_500_000;
export function series(opening: number, cash: number[], horizon: number) {
  const values = [opening, ...cash.slice(0, horizon)];
  const points = values.map((v, i) => ({ x: 100 * i / horizon, y: 100 - v * 100 / cashAxisMax }));
  const line = points.map(p => `${p.x},${p.y}`).join(" ");
  return { points, line, area: `0,100 ${line} 100,100` };
}
