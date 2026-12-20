// HS256, which signs the session tokens, needs a key of at least 256 bits
export const MIN_JWT_SECRET_BYTES = 32;

/**
 * Checks the JWT_SECRET setting, which signs every session token: anyone
 * who knows or guesses it can sign in as any user, admins included.
 *
 * It must always be set. In production it must also be at least 32 bytes,
 * such as the output of
 * `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
 * Tests and development may use shorter ones.
 *
 * @throws {Error} If it isn't, so that the server doesn't start
 */
export default function checkJwtSecret(env = process.env) {
  const secret = env.JWT_SECRET;
  if (!secret) {
    throw new Error('Set JWT_SECRET (see .env.example)');
  }
  if (
    env.NODE_ENV === 'production' &&
    Buffer.byteLength(secret) < MIN_JWT_SECRET_BYTES
  ) {
    throw new Error(
      `JWT_SECRET must be at least ${MIN_JWT_SECRET_BYTES} bytes in production (see .env.example)`
    );
  }
}
