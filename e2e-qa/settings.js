const PAYPAL_SANDBOX_URL = 'https://api-m.sandbox.paypal.com';

/**
 * Reads the real-database tests' settings, and refuses to go on unless they
 * are safe to use. The tests create accounts and orders and change stock, so
 * they must never run against a production database, nor in the PR checks (see
 * "Testing against a real database" in docs/maintenence-plan.md).
 *
 * The database address has its own variable, so that the tests can't run
 * against whatever MONGO_URI happens to be.
 *
 * @param {NodeJS.ProcessEnv} env
 */
export function qaSettings(env) {
  if (env.CI) {
    throw new Error(
      'The real-database tests must not run in CI. Run them by hand before a release.'
    );
  }

  const mongoUri = env.QA_MONGO_URI;
  if (!mongoUri) {
    throw new Error(
      'Set QA_MONGO_URI (in .env) to the QA database. Never use a production database: the tests create accounts and orders.'
    );
  }
  // Without a database name MongoDB would quietly use one called "test"
  const [, host, database] =
    mongoUri.match(/^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)\/([^/?]+)/) ?? [];
  if (!database) {
    throw new Error(
      'QA_MONGO_URI must be a MongoDB address that includes the database name.'
    );
  }

  if (env.PAYPAL_API_URL !== PAYPAL_SANDBOX_URL) {
    throw new Error(
      `PAYPAL_API_URL must be the PayPal sandbox (${PAYPAL_SANDBOX_URL}).`
    );
  }
  if (!env.PAYPAL_CLIENT_ID || !env.PAYPAL_APP_SECRET) {
    throw new Error(
      'Set PAYPAL_CLIENT_ID and PAYPAL_APP_SECRET to a PayPal sandbox app.'
    );
  }

  return {
    mongoUri,
    // Safe to print: has no user name or password
    target: `database "${database}" on ${host}`,
    paypal: {
      url: PAYPAL_SANDBOX_URL,
      clientId: env.PAYPAL_CLIENT_ID,
      secret: env.PAYPAL_APP_SECRET,
    },
  };
}
