// Money helpers. Amounts are stored as integer cents; decimals appear only at the edges.

/** Converts a euro amount (e.g. 12.5) to integer cents (1250). Rounds half away from zero. */
export function eurosToCents(euros: number): number {
  if (!Number.isFinite(euros)) throw new RangeError('amount must be a finite number');
  const sign = euros < 0 ? -1 : 1;
  // toPrecision(15) strips float noise such as 100.49999999999999 before rounding.
  return sign * Math.round(Number((Math.abs(euros) * 100).toPrecision(15)));
}

/** Converts integer cents to a euro number for display or JSON at the API edge. */
export function centsToEuros(cents: number): number {
  return Math.round(cents) / 100;
}

/** Formats cents as a euro string with the € sign, e.g. 1250 -> "€12.50". */
export function formatEuro(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}€${whole.toLocaleString('en-US')}.${frac}`;
}
