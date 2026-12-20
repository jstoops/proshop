export const NETWORK_ERROR_MESSAGE =
  "Can't reach the shop right now. Check your connection and try again.";
export const BAD_RESPONSE_MESSAGE =
  'The shop sent an unexpected response. Please try again.';
export const UNKNOWN_ERROR_MESSAGE = 'Something went wrong. Please try again.';

/**
 * The message to show for a failed API request (an RTK Query error, or the
 * error an unwrapped mutation throws). The server's own message wins, since it
 * says what to fix ("Email already in use"). Otherwise RTK Query's technical
 * text, such as "TypeError: Failed to fetch", is replaced with a readable one.
 *
 * @param {unknown} err
 * @returns {string}
 */
export function errorMessage(err) {
  const serverMessage = err?.data?.message;
  if (typeof serverMessage === 'string' && serverMessage !== '') {
    return serverMessage;
  }
  switch (err?.status) {
    // The request never got an answer: offline, server down, timed out
    case 'FETCH_ERROR':
    case 'TIMEOUT_ERROR':
      return NETWORK_ERROR_MESSAGE;
    // An answer that isn't JSON, e.g. a proxy's HTML error page
    case 'PARSING_ERROR':
      return BAD_RESPONSE_MESSAGE;
    default:
      return UNKNOWN_ERROR_MESSAGE;
  }
}
