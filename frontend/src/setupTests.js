// jest-dom adds matchers for asserting on DOM nodes, such as
// expect(element).toHaveTextContent(/react/i)
// https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom/vitest';

// jsdom has no matchMedia

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});

// In a browser, Request resolves a relative URL ("/api/orders") against the
// page. Node's Request, which Vitest's jsdom environment keeps, rejects it, so
// resolve it here as the browser would
const NodeRequest = globalThis.Request;
globalThis.Request = class Request extends NodeRequest {
  constructor(input, init) {
    super(typeof input === 'string' ? new URL(input, window.location.href) : input, init);
  }
};
