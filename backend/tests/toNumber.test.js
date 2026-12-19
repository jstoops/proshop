import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import toNumber from '../utils/toNumber.js';

describe('toNumber', () => {
  it('passes numbers through unchanged', () => {
    assert.equal(toNumber(4), 4);
    assert.equal(toNumber(-1.5), -1.5);
    assert.equal(toNumber(0), 0);
  });

  it('reads numeric strings sent by form fields', () => {
    assert.equal(toNumber('42'), 42);
    assert.equal(toNumber(' 4 '), 4);
    assert.equal(toNumber('19.99'), 19.99);
  });

  it('turns everything else into NaN instead of 0 or 1', () => {
    for (const value of ['', '   ', 'abc', null, undefined, true, false, {}, [], [3]]) {
      assert.ok(Number.isNaN(toNumber(value)), `expected NaN for ${JSON.stringify(value)}`);
    }
  });
});
