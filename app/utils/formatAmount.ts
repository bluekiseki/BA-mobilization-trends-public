export function roundTo(n: number, digits = 0) {
  const factor = 10 ** digits;
  return Math.round(n * factor) / factor;
}

// numeric abbreviation helper
export const formatAmount = (amount: number, forceDecimal: boolean = false, decimalPlaces?: number): string => {
  // Negative values (e.g. shortfall diffs with fractional expected income) get the same rounding
  if (amount < 0) return `-${formatAmount(-amount, forceDecimal, decimalPlaces)}`;
  if (amount >= 10_000_000) {
    return (amount / 1_000_000).toFixed(0).replace(/\.0$/, '') + 'M';
  }
  if (amount >= 10_000) {
    return (amount / 1_000).toFixed(0).replace(/\.0$/, '') + 'k';
  }

  if (amount >= 1_000) return amount.toFixed(0);
  if (amount >= 1_00) return amount.toFixed(0);
  if (amount >= 1_0) return `${roundTo(amount, 1)}`;
  if (amount >= 1) return `${roundTo(amount, 2)}`;

  if (amount < 1 && forceDecimal) {
    return roundTo(amount, decimalPlaces ?? 2).toString();
  }

  if (amount < 1 && amount > 0.01) return `${roundTo(amount * 100, 1)}%`;
  return amount.toLocaleString();
};
