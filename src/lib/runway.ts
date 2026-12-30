// Constant monthly net outflow, rounded only for display.
export function estimateRunway(cash: number, monthlyBurn: number) {
  if (!Number.isFinite(cash) || cash < 0 || !Number.isFinite(monthlyBurn) || monthlyBurn <= 0) {
    throw new Error("Runway needs a nonnegative balance and positive monthly burn");
  }
  return Number((cash / monthlyBurn).toFixed(2));
}

export function dollars(value: number) {
  return "$" + value.toLocaleString("en-US");
}
