/**
 * How many proxies sit between visitors and the app, from the PROXY_HOPS
 * setting. Express uses it to find the visitor's address in X-Forwarded-For,
 * which the sign-in limit counts by.
 *
 * Each proxy adds the address it was reached from to the end of the header,
 * so the visitor's is that many places from the end. Anything further left
 * was sent by the visitor and can't be trusted. Too small a number makes
 * visitors share a proxy's address; too large lets them choose their own.
 *
 * Outside production it defaults to 0 (visitors connect directly). In
 * production it must be set, since the app is normally behind proxies.
 *
 * @returns {number}
 */
export default function proxyHops(env = process.env) {
  const value = env.PROXY_HOPS;

  if (value === undefined || value.trim() === '') {
    if (env.NODE_ENV === 'production') {
      throw new Error(
        'Set PROXY_HOPS to the number of proxies in front of the app (see .env.example)'
      );
    }
    return 0;
  }

  if (!/^\d+$/.test(value.trim()) || Number(value) > 10) {
    throw new Error(
      `PROXY_HOPS must be a whole number from 0 to 10, not "${value}"`
    );
  }
  return Number(value);
}
