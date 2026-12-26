// All the sums are done in centavos, so that they always add up exactly.
export const toCents = (pesos) => Math.round((Number(pesos) || 0) * 100);

/**
 * Shares an amount out by weight. Leftover centavos go to whoever lost most to rounding
 * down, and to the first ones when that is equal: 100 with weights [1, 1, 1] is [34, 33, 33].
 */
export function shareOut(cents, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => cents * (w / sum));
  const shares = exact.map(Math.floor);
  const lost = (i) => exact[i] - shares[i];
  const order = weights.map((_, i) => i).filter((i) => weights[i] > 0)
    // A tiny difference is only floating point noise, so it counts as equal.
    .sort((a, b) => (Math.abs(lost(a) - lost(b)) < 1e-6 ? a - b : lost(b) - lost(a)));
  const left = cents - shares.reduce((a, b) => a + b, 0);
  for (let i = 0; i < left; i++) shares[order[i % order.length]] += 1;
  return shares;
}

/** 100 between [a, b, c] -> { a: "33.34", b: "33.33", c: "33.33" }, ready for form inputs. */
export function distributeEqually(amount, keys) {
  if (toCents(amount) <= 0) return {};
  const shares = shareOut(toCents(amount), keys.map(() => 1));
  return Object.fromEntries(keys.map((key, i) => [key, (shares[i] / 100).toFixed(2)]));
}

/**
 * What each person pays when everyone pays for what they ordered. The service charge, tip
 * and discount are shared in proportion to that. Money in and out is in centavos.
 * @param {{items: {amount: number, people: string[]}[], servicePct?: number, tip?: number, discount?: number}} order
 * @param {string[]} keys - everyone who may be in the split, in the order leftovers are given out
 */
export function splitByItem({ items, servicePct = 0, tip = 0, discount = 0 }, keys) {
  const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
  const service = Math.round((subtotal * servicePct) / 100);
  const total = subtotal + service + tip - discount;
  const ordered = keys.map((key) => items.reduce(
    (sum, item) => sum + (item.people.includes(key) ? item.amount / item.people.length : 0), 0));
  const amounts = shareOut(Math.max(total, 0), ordered);
  const shares = Object.fromEntries(
    keys.map((key, i) => [key, amounts[i]]).filter((_, i) => ordered[i] > 0));
  return { subtotal, service, total, shares };
}
