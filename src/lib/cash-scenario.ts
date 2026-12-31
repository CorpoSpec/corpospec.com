// The CLI accepts the calculator's finer steps. The forecast offers precomputed spending levels.
export const horizons = [3, 6, 9, 12];
export const standardCost = 50_000;

export function cashSelection(params: URLSearchParams, step: number, max: number) {
  const amounts = params.getAll("extra");
  const periods = params.getAll("months");
  const extra = Number(amounts[0]);
  const months = Number(periods[0]);
  const validCost = amounts.length === 1 && String(extra) === amounts[0] &&
    extra >= 0 && extra <= max && extra % step === 0;
  const validPeriod = periods.length === 1 && String(months) === periods[0] && horizons.includes(months);
  return {
    extra: validCost ? extra : standardCost,
    months: validPeriod ? months : 12,
    unsupported: (amounts.length > 0 && !validCost) || (periods.length > 0 && !validPeriod),
  };
}

export function cashUrl(url: URL, extra: number, months: number) {
  const next = new URL(url);
  next.searchParams.delete("extra");
  next.searchParams.delete("months");
  if (extra !== standardCost) next.searchParams.set("extra", String(extra));
  if (months !== 12) next.searchParams.set("months", String(months));
  return next;
}

export function bindCashScenario(
  slider: HTMLInputElement,
  render: (extra: number, months: number) => void,
  periods: HTMLInputElement[] = [],
) {
  const warning = document.querySelector<HTMLElement>("[data-cash-warning]")!;
  let months = 12;

  function restore() {
    const saved = cashSelection(new URLSearchParams(location.search), Number(slider.step), Number(slider.max));
    months = saved.months;
    slider.value = String(saved.extra);
    for (const radio of periods) radio.checked = Number(radio.value) === months;
    warning.hidden = !saved.unsupported;
    render(saved.extra, months);
  }

  function preview() {
    months = Number(periods.find(radio => radio.checked)?.value ?? months);
    warning.hidden = true;
    render(slider.valueAsNumber, months);
  }

  for (const control of [slider, ...periods]) {
    control.addEventListener("input", preview);
    // Let a drag finish before writing the new URL to the browser history.
    control.addEventListener("change", () => {
      const url = cashUrl(new URL(location.href), slider.valueAsNumber, months);
      history.replaceState(history.state, "", url);
    });
  }
  window.addEventListener("pageshow", restore);
  window.addEventListener("popstate", restore);
  restore();
}
