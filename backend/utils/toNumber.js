/**
 * Reads a number from a JSON request body value. Form fields in the frontend
 * send numbers as strings, so numeric strings ("42", " 4 ") are accepted.
 * Anything else (blank strings, booleans, null, objects) becomes NaN, so it
 * fails later range checks instead of being coerced to 0 or 1.
 *
 * @param {unknown} value
 * @returns {number}
 */
export default function toNumber(value) {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  return NaN;
}
