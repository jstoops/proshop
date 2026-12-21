/**
 * How many hours an order may stay unpaid before it expires, from the
 * UNPAID_ORDER_HOURS setting: 24 when unset. An expired order puts its stock
 * back, so that abandoned orders don't keep items out of stock.
 *
 * @throws {Error} If it isn't a number of hours from 1 to 100000, so that the
 *   server doesn't start
 * @returns {number}
 */
export default function unpaidOrderHours(env = process.env) {
  const value = (env.UNPAID_ORDER_HOURS ?? '').trim();
  if (value === '') return 24;

  const hours = Number(value);
  if (!/^\d+(\.\d+)?$/.test(value) || hours < 1 || hours > 100000) {
    throw new Error(
      `UNPAID_ORDER_HOURS must be a number of hours from 1 to 100000, not "${value}"`
    );
  }
  return hours;
}
