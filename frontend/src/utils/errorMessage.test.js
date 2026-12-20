import {
  BAD_RESPONSE_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  UNKNOWN_ERROR_MESSAGE,
  errorMessage,
} from './errorMessage';

describe('errorMessage', () => {
  test("shows the server's message", () => {
    expect(errorMessage({ status: 400, data: { message: 'Email already in use' } })).toBe(
      'Email already in use'
    );
  });

  test('replaces a network failure with a readable message', () => {
    expect(errorMessage({ status: 'FETCH_ERROR', error: 'TypeError: Failed to fetch' })).toBe(
      NETWORK_ERROR_MESSAGE
    );
    expect(errorMessage({ status: 'TIMEOUT_ERROR', error: 'AbortError' })).toBe(
      NETWORK_ERROR_MESSAGE
    );
  });

  test('replaces an answer that is not JSON', () => {
    expect(
      errorMessage({
        status: 'PARSING_ERROR',
        originalStatus: 502,
        data: '<html>Bad Gateway</html>',
        error: 'SyntaxError: Unexpected token <',
      })
    ).toBe(BAD_RESPONSE_MESSAGE);
  });

  test('falls back to a general message', () => {
    for (const err of [undefined, null, {}, { status: 500 }, { status: 500, data: {} }, { data: { message: '' } }]) {
      expect(errorMessage(err)).toBe(UNKNOWN_ERROR_MESSAGE);
    }
  });
});
