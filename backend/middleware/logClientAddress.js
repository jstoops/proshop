// TEMPORARY: remove once the sign-in limit per visitor is built.
//
// Logs how the host passes on the visitor's address, so that Express's
// `trust proxy` setting can be chosen to match. Only in production, where the
// app runs behind the host's proxies. Logs no email or password.

const HEADERS = [
  'x-forwarded-for',
  'x-real-ip',
  'true-client-ip',
  'cf-connecting-ip',
  'forwarded',
];

export default function logClientAddress(req, res, next) {
  if (process.env.NODE_ENV === 'production') {
    const seen = { socket: req.socket.remoteAddress };
    for (const name of HEADERS) {
      const value = req.get(name);
      // Limited in length, and JSON-encoded so it can't add lines to the log
      if (value !== undefined) seen[name] = value.slice(0, 500);
    }
    console.log(`[client-address] ${JSON.stringify(seen)}`);
  }
  next();
}
