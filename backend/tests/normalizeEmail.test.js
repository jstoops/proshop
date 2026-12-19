import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import normalizeEmail from '../utils/normalizeEmail.js';

describe('normalizeEmail', () => {
  it('trims and lowercases', () => {
    assert.equal(normalizeEmail('  Jane.Doe@Example.COM '), 'jane.doe@example.com');
    assert.equal(normalizeEmail('jane@example.com'), 'jane@example.com');
  });

  it('keeps an empty string empty, so a required check still fails', () => {
    assert.equal(normalizeEmail('   '), '');
  });

  it('turns anything but a string into undefined, so it cannot become a query operator', () => {
    for (const value of [{ $gt: '' }, { $ne: null }, ['a@b.c'], 42, null, undefined, true]) {
      assert.equal(normalizeEmail(value), undefined, JSON.stringify(value));
    }
  });
});
