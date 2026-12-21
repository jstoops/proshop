import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import unpaidOrderHours from '../utils/unpaidOrderHours.js';

describe('unpaidOrderHours', () => {
  it('is 24 hours unless set', () => {
    assert.equal(unpaidOrderHours({}), 24);
    assert.equal(unpaidOrderHours({ UNPAID_ORDER_HOURS: ' ' }), 24);
  });

  it('takes a number of hours from 1 to 100000', () => {
    assert.equal(unpaidOrderHours({ UNPAID_ORDER_HOURS: '48' }), 48);
    assert.equal(unpaidOrderHours({ UNPAID_ORDER_HOURS: '1.5' }), 1.5);
    assert.equal(unpaidOrderHours({ UNPAID_ORDER_HOURS: '100000' }), 100000);
  });

  it('refuses anything else, so the server does not start', () => {
    for (const value of ['0', '0.5', '-1', '100001', 'abc', '1e3', '24h', '0x10']) {
      assert.throws(
        () => unpaidOrderHours({ UNPAID_ORDER_HOURS: value }),
        new RegExp(`UNPAID_ORDER_HOURS must be a number of hours from 1 to 100000, not "${value}"`)
      );
    }
  });
});
