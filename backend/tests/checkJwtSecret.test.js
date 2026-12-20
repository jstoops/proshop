import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import checkJwtSecret from '../utils/checkJwtSecret.js';

// Loads the app in a process of its own, with these settings
function loadApp(env) {
  return spawnSync(
    process.execPath,
    ['--input-type=module', '-e', "await import('./backend/app.js')"],
    {
      env: { PATH: process.env.PATH, PROXY_HOPS: '0', ...env },
      encoding: 'utf8',
    }
  );
}

describe('checkJwtSecret', () => {
  it('must always be set', () => {
    for (const NODE_ENV of ['development', 'production', undefined]) {
      for (const JWT_SECRET of [undefined, '']) {
        assert.throws(
          () => checkJwtSecret({ NODE_ENV, JWT_SECRET }),
          /^Error: Set JWT_SECRET/
        );
      }
    }
  });

  it('must be at least 32 bytes in production', () => {
    for (const JWT_SECRET of ['abc123', 'x'.repeat(31), 'é'.repeat(15)]) {
      assert.throws(
        () => checkJwtSecret({ NODE_ENV: 'production', JWT_SECRET }),
        /JWT_SECRET must be at least 32 bytes in production/
      );
    }
    // 16 two-byte characters are 32 bytes
    for (const JWT_SECRET of ['x'.repeat(32), 'é'.repeat(16)]) {
      assert.doesNotThrow(() =>
        checkJwtSecret({ NODE_ENV: 'production', JWT_SECRET })
      );
    }
  });

  it('accepts a shorter one outside production', () => {
    assert.doesNotThrow(() =>
      checkJwtSecret({ NODE_ENV: 'development', JWT_SECRET: 'dev' })
    );
    assert.doesNotThrow(() => checkJwtSecret({ JWT_SECRET: 'test' }));
  });

  it('reads process.env by default', () => {
    const saved = { ...process.env };
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'short';
    try {
      assert.throws(() => checkJwtSecret(), /at least 32 bytes/);
    } finally {
      process.env.NODE_ENV = saved.NODE_ENV;
      if (saved.JWT_SECRET === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = saved.JWT_SECRET;
    }
  });

  it('stops the app from loading in production with a short secret', () => {
    const short = loadApp({ NODE_ENV: 'production', JWT_SECRET: 'short' });
    assert.notEqual(short.status, 0);
    assert.match(short.stderr, /JWT_SECRET must be at least 32 bytes/);

    const strong = loadApp({
      NODE_ENV: 'production',
      JWT_SECRET: 'x'.repeat(32),
    });
    assert.equal(strong.status, 0, strong.stderr);
  });
});
