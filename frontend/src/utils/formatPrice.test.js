import { formatPrice } from './formatPrice';

describe('formatPrice', () => {
  test('always shows cents', () => {
    expect(formatPrice(27)).toBe('$27.00');
    expect(formatPrice(0)).toBe('$0.00');
    expect(formatPrice(109.9)).toBe('$109.90');
    expect(formatPrice(89.99)).toBe('$89.99');
  });

  test('accepts the numeric strings the cart keeps', () => {
    expect(formatPrice('27.00')).toBe('$27.00');
    expect(formatPrice('206.98')).toBe('$206.98');
  });

  test('separates thousands', () => {
    expect(formatPrice(1234.5)).toBe('$1,234.50');
  });

  test('rounds to the cent', () => {
    expect(formatPrice(26.997)).toBe('$27.00');
  });

  test('returns an empty string instead of "$NaN"', () => {
    for (const value of [undefined, null, '', 'abc', NaN]) {
      expect(formatPrice(value)).toBe('');
    }
  });
});
