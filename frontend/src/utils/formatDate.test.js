import { formatDateTime } from './formatDate';

describe('formatDateTime', () => {
  test('shows the date and time in a readable form', () => {
    expect(formatDateTime('2024-05-01T10:00:00.000Z', { timeZone: 'UTC' })).toBe(
      'May 1, 2024, 10:00 AM'
    );
    expect(formatDateTime('2024-12-31T23:59:00.000Z', { timeZone: 'UTC' })).toBe(
      'Dec 31, 2024, 11:59 PM'
    );
  });

  test("uses the viewer's time zone", () => {
    expect(
      formatDateTime('2024-05-01T10:00:00.000Z', { timeZone: 'America/New_York' })
    ).toBe('May 1, 2024, 6:00 AM');
  });

  test('accepts Date objects and epoch milliseconds', () => {
    const iso = '2024-05-01T10:00:00.000Z';
    expect(formatDateTime(new Date(iso), { timeZone: 'UTC' })).toBe('May 1, 2024, 10:00 AM');
    expect(formatDateTime(Date.parse(iso), { timeZone: 'UTC' })).toBe('May 1, 2024, 10:00 AM');
  });

  test('returns an empty string instead of "Invalid Date"', () => {
    for (const value of [undefined, null, '', 'not a date']) {
      expect(formatDateTime(value)).toBe('');
    }
  });
});
