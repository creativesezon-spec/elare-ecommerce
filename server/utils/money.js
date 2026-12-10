/**
 * Decimal-safe monetary arithmetic using exact integer centavos (1 PHP = 100 centavos).
 * Avoids binary floating-point rounding drift when reading PostgreSQL NUMERIC strings
 * and computing discounts, subtotals, taxes, and order totals.
 */

export function toCents(value) {
  if (value === null || value === undefined || value === '') {
    return 0;
  }

  let raw = typeof value === 'number' ? value.toString() : String(value).trim();
  if (!raw) return 0;

  // Handle scientific notation if a JS number formatted with e+/e-
  if (/[eE]/.test(raw)) {
    const parsedNum = Number(raw);
    if (!Number.isFinite(parsedNum)) return 0;
    raw = parsedNum.toFixed(4);
  }

  const negative = raw.startsWith('-');
  if (negative || raw.startsWith('+')) {
    raw = raw.slice(1);
  }

  const match = /^(\d+)(?:\.(\d+))?$/.exec(raw);
  if (!match) {
    const fallback = Number(value);
    if (!Number.isFinite(fallback)) return 0;
    return toCents(fallback.toFixed(2));
  }

  const whole = Number.parseInt(match[1], 10);
  const fracRaw = match[2] || '';
  const padded = (fracRaw + '000').slice(0, 3);
  let cents = whole * 100 + Number.parseInt(padded.slice(0, 2), 10);
  if (Number.parseInt(padded[2], 10) >= 5) {
    cents += 1;
  }
  return negative ? -cents : cents;
}

export function centsToFixed(cents) {
  const safe = Math.trunc(Number(cents) || 0);
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${frac}`;
}

export function centsToNumber(cents) {
  return Number(centsToFixed(cents));
}

export function parseMoneyNumber(value) {
  if (value === null || value === undefined || value === '') return 0;
  return centsToNumber(toCents(value));
}

export function parseNullableMoneyNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  return centsToNumber(toCents(value));
}

export function parseRatingNumber(value) {
  if (value === null || value === undefined || value === '') return 0;
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(1));
}

export function multiplyCents(unitCents, quantity) {
  return Math.trunc(unitCents) * Math.trunc(quantity);
}

export function computeDiscountPercent(originalCents, sellingCents) {
  if (!originalCents || originalCents <= sellingCents || originalCents <= 0) {
    return 0;
  }
  return Math.round(((originalCents - sellingCents) * 100) / originalCents);
}

export function applyDiscountToCents(baseCents, discountType, discountValue) {
  if (discountType === 'percentage') {
    const pctBps = Math.max(0, Math.min(10000, Math.round(Number(discountValue || 0) * 100)));
    const discounted = Math.round((baseCents * (10000 - pctBps)) / 10000);
    return Math.max(100, discounted);
  }
  if (discountType === 'fixed_php') {
    const offCents = toCents(discountValue);
    return Math.max(100, baseCents - offCents);
  }
  return baseCents;
}

export function calculateOrderTotals(lineItems, shippingCostPhp, taxRatePercent = 8) {
  let subtotalCents = 0;
  let totalDiscountCents = 0;

  for (const item of lineItems) {
    const qty = Math.trunc(item.quantity);
    const unitCents = toCents(item.unitPrice);
    const baseCents = toCents(item.baseUnitPrice ?? item.unitPrice);
    subtotalCents += multiplyCents(unitCents, qty);
    totalDiscountCents += Math.max(0, multiplyCents(baseCents - unitCents, qty));
  }

  const shippingCents = toCents(shippingCostPhp);
  const taxBps = Math.round(Number(taxRatePercent || 0) * 100);
  const taxCents = Math.round((subtotalCents * taxBps) / 10000);
  const totalCents = subtotalCents + shippingCents + taxCents;

  return {
    subtotalCents,
    totalDiscountCents,
    shippingCents,
    taxCents,
    totalCents,
    subtotalFixed: centsToFixed(subtotalCents),
    discountFixed: centsToFixed(totalDiscountCents),
    shippingFixed: centsToFixed(shippingCents),
    taxFixed: centsToFixed(taxCents),
    totalFixed: centsToFixed(totalCents),
  };
}
