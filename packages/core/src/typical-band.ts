/**
 * The band "most days" fall in: the 10th to the 90th percentile of a series,
 * nearest-rank, so both ends are values that actually occurred. It gives a
 * bare average something to be compared against when there is no target to
 * compare it with — carbs and fat have none (S25 r4 TB-7: "Averaging 210 g a
 * day" said nothing about whether 210 was usual).
 *
 * Nulls (days with nothing logged) are skipped, never counted as zero. Null
 * below `minDays` values: with two or three days a band is just the data.
 */
export interface TypicalBand {
  readonly low: number;
  readonly high: number;
}

export function typicalBand(values: readonly (number | null | undefined)[], minDays = 5): TypicalBand | null {
  const xs = values.filter((v): v is number => v != null && Number.isFinite(v)).sort((a, b) => a - b);
  if (xs.length < Math.max(1, minDays)) return null;
  const at = (p: number) => xs[Math.min(xs.length - 1, Math.max(0, Math.ceil(p * xs.length) - 1))];
  return { low: at(0.1), high: at(0.9) };
}
