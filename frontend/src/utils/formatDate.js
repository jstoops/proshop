function format(value, defaults, options) {
  if (value == null || value === '') return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', { ...defaults, ...options }).format(date);
}

/**
 * Formats a timestamp from the API (e.g. "2024-05-01T10:00:00.000Z") for
 * display, such as "May 1, 2024, 10:00 AM", in the viewer's time zone.
 * Returns an empty string for a missing or unreadable value rather than
 * "Invalid Date".
 *
 * @param {string | number | Date | null | undefined} value
 * @param {Intl.DateTimeFormatOptions} [options] - e.g. { timeZone: 'UTC' }
 * @returns {string}
 */
export function formatDateTime(value, options = {}) {
  return format(value, { dateStyle: 'medium', timeStyle: 'short' }, options);
}

/**
 * Like formatDateTime, without the time: "May 1, 2024", in the viewer's time
 * zone. For tables and lists, where the time would be noise.
 *
 * @param {string | number | Date | null | undefined} value
 * @param {Intl.DateTimeFormatOptions} [options] - e.g. { timeZone: 'UTC' }
 * @returns {string}
 */
export function formatDate(value, options = {}) {
  return format(value, { dateStyle: 'medium' }, options);
}
