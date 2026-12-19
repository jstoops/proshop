import { loginUrl, safeRedirect } from './safeRedirect';

describe('safeRedirect', () => {
  test('keeps paths on this site', () => {
    expect(safeRedirect('/shipping')).toBe('/shipping');
    expect(safeRedirect('/order/abc?x=1')).toBe('/order/abc?x=1');
    expect(safeRedirect('/')).toBe('/');
  });

  test('falls back to the home page when there is no redirect', () => {
    expect(safeRedirect(null)).toBe('/');
    expect(safeRedirect(undefined)).toBe('/');
    expect(safeRedirect('')).toBe('/');
  });

  test('refuses redirects that leave the site', () => {
    for (const target of [
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      'shipping',
    ]) {
      expect(safeRedirect(target)).toBe('/');
    }
  });
});

describe('loginUrl', () => {
  test('encodes the way back so its own query string survives', () => {
    expect(loginUrl('/shipping')).toBe('/login?redirect=%2Fshipping');
    expect(loginUrl('/page?a=1&b=2')).toBe('/login?redirect=%2Fpage%3Fa%3D1%26b%3D2');
  });
});
