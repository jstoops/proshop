/**
 * Returns where to go after signing in. Only paths on this site are allowed:
 * a crafted link such as /login?redirect=//evil.example or
 * ?redirect=https://evil.example must not send a freshly signed-in user to
 * another site.
 *
 * @param {string | null} redirect - the ?redirect= value, already decoded
 * @returns {string} a path starting with a single "/"
 */
export function safeRedirect(redirect) {
  if (
    typeof redirect !== 'string' ||
    !redirect.startsWith('/') ||
    redirect.startsWith('//') ||
    redirect.startsWith('/\\')
  ) {
    return '/';
  }
  return redirect;
}

/** Builds a sign-in URL that returns the user to `path` afterwards */
export function loginUrl(path) {
  return `/login?redirect=${encodeURIComponent(path)}`;
}
