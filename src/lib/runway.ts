import { cashCommand } from "./simulations.ts";

export const runwayStep = 5_000;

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

export function runwayExample(available: number, burn: number, extra: number, months: number) {
  const monthly = burn + extra;
  const runway = estimateRunway(available, monthly).toFixed(2);
  const ending = dollars(available - monthly * months);
  return {
    assumption: `${dollars(extra)} in extra monthly spending for ${months} months`,
    result: `Operating cash lasts ${runway} months at this rate. After ${months} months, ACME has ${ending} left.`,
    commands: `corpospec runway --corpospec-dir examples/acme
corpospec runway --corpospec-dir examples/acme --cash-basis operating
corpospec runway --corpospec-dir examples/acme \\
  --cash-basis operating --extra-burn ${extra}
${cashCommand(extra, months)}`,
  };
}
