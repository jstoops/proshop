import { configureStore } from '@reduxjs/toolkit';
import { render } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { apiSlice } from './slices/apiSlice';
import authReducer from './slices/authSlice';
import cartReducer from './slices/cartSlice';

export function makeStore(preloadedState) {
  return configureStore({
    reducer: {
      [apiSlice.reducerPath]: apiSlice.reducer,
      cart: cartReducer,
      auth: authReducer,
    },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().concat(apiSlice.middleware),
    preloadedState,
  });
}

export function renderWithProviders(
  ui,
  { preloadedState, route = '/', store = makeStore(preloadedState) } = {}
) {
  const result = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
    </Provider>
  );

  return { store, ...result };
}

// Shows the current location so tests can assert where a screen navigated to
export function LocationDisplay() {
  const location = useLocation();
  return (
    <div data-testid='location'>{`${location.pathname}${location.search}`}</div>
  );
}

/**
 * Replaces fetch with a fake API. `routes` maps "METHOD /path" to either a
 * response ({ status, body }) or a function that receives the parsed request
 * `body` and the `query` string parameters and returns one. Unmatched requests answer 501 so a missing mock is
 * obvious. Every request is recorded in `calls` with its query parameters and
 * body (parsed when it is JSON).
 *
 *   const api = mockApi({
 *     'POST /api/orders': ({ body }) => ({ status: 201, body: { _id: 'o1' } }),
 *   });
 *   ...
 *   expect(api.calls[0].body.orderItems).toHaveLength(1);
 *   api.restore();
 */
export function mockApi(routes = {}) {
  const calls = [];
  const originalFetch = global.fetch;

  const fetchMock = jest.fn(async (input, init) => {
    const request = typeof input === 'string' ? new Request(input, init) : input;
    const url = new URL(request.url, 'http://localhost');
    const path = url.pathname;
    const query = Object.fromEntries(url.searchParams);
    let body;
    try {
      const text = await request.clone().text();
      try {
        body = text ? JSON.parse(text) : undefined;
      } catch {
        // Not JSON: keep the raw text
        body = text;
      }
    } catch {
      // jsdom's FormData (an image upload) can't be read back as text here
      body = '[unreadable body]';
    }
    calls.push({ method: request.method, path, query, body });

    const route = routes[`${request.method} ${path}`];
    if (route instanceof Error) {
      // Simulates the network failing (server down, offline)
      throw route;
    }
    const { status = 200, body: responseBody = {} } =
      typeof route === 'function'
        ? await route({ body, query })
        : route ?? {
            status: 501,
            body: { message: `No mock for ${request.method} ${path}` },
          };

    return new Response(JSON.stringify(responseBody), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  global.fetch = fetchMock;
  window.fetch = fetchMock;

  return {
    calls,
    fetchMock,
    restore() {
      global.fetch = originalFetch;
      window.fetch = originalFetch;
    },
  };
}
