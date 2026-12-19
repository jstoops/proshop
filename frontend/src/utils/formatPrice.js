const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/**
 * Formats an amount in dollars for display: 27 -> "$27.00",
 * "109.9" -> "$109.90", 1234.5 -> "$1,234.50". The API sends amounts as
 * numbers, and the cart keeps them as strings ("27.00"); both are accepted.
 * Returns an empty string for a missing or unreadable value rather than
 * "$NaN".
 *
 * @param {number | string | null | undefined} value
 * @returns {string}
 */
export function formatPrice(value) {
  if (value == null || value === '') return '';
  const amount = Number(value);
  return Number.isFinite(amount) ? usd.format(amount) : '';
}
