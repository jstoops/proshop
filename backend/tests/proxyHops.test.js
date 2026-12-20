import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import proxyHops from '../utils/proxyHops.js';

describe('proxyHops', () => {
  it('reads the number of proxies', () => {
    assert.equal(proxyHops({ PROXY_HOPS: '3', NODE_ENV: 'production' }), 3);
    assert.equal(proxyHops({ PROXY_HOPS: ' 0 ', NODE_ENV: 'production' }), 0);
    assert.equal(proxyHops({ PROXY_HOPS: '10' }), 10);
  });

  it('defaults to no proxies outside production', () => {
    assert.equal(proxyHops({}), 0);
    assert.equal(proxyHops({ NODE_ENV: 'development', PROXY_HOPS: '' }), 0);
  });

  it('must be set in production', () => {
    for (const PROXY_HOPS of [undefined, '', '  ']) {
      assert.throws(
        () => proxyHops({ NODE_ENV: 'production', PROXY_HOPS }),
        /Set PROXY_HOPS/
      );
    }
  });

  it('refuses anything but a whole number from 0 to 10', () => {
    for (const PROXY_HOPS of [
      'true',
      '-1',
      '1.5',
      '3 proxies',
      '11',
      'loopback',
    ]) {
      assert.throws(
        () => proxyHops({ PROXY_HOPS }),
        /whole number from 0 to 10/
      );
    }
  });

  it('reads process.env by default', () => {
    const saved = process.env.PROXY_HOPS;
    process.env.PROXY_HOPS = '2';
    try {
      assert.equal(proxyHops(), 2);
    } finally {
      if (saved === undefined) delete process.env.PROXY_HOPS;
      else process.env.PROXY_HOPS = saved;
    }
  });
});
