/** Small helpers shared by the SVG charts. */

/** Round `max` up to a "nice" axis maximum (1, 2, 2.5, 5, 10 x 10^n) and return evenly spaced ticks from 0. */
export function niceTicks(max: number, target = 4, integer = false): { max: number; ticks: number[] } {
  if (!(max > 0)) return { max: 1, ticks: [0, 1] };
  const rough = max / target;
  const pow = 10 ** Math.floor(Math.log10(rough));
  let step = ([1, 2, 2.5, 5, 10].find((m) => m * pow >= rough) ?? 10) * pow;
  if (integer) step = Math.max(1, Math.ceil(step)); // counts never get fractional gridlines
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 1000; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { max: top, ticks };
}

const trim = (n: number) => String(Math.round(n * 10) / 10);

/** $950, $40k, $1.2m: compact money for axis labels. */
export function compactMoney(n: number): string {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `$${trim(n / 1_000_000)}m`;
  if (a >= 1_000) return `$${trim(n / 1_000)}k`;
  return `$${Math.round(n)}`;
}

/** 1200 -> 1.2k for count axes (small counts stay exact). */
export function compactCount(n: number): string {
  return Math.abs(n) >= 1_000 ? `${trim(n / 1_000)}k` : String(Math.round(n));
}
