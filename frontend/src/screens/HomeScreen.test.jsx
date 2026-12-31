import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LocationDisplay, makeStore, mockApi } from '../testUtils';
import HomeScreen from './HomeScreen';
import { NETWORK_ERROR_MESSAGE } from '../utils/errorMessage';

function makeProduct(n, overrides = {}) {
  return {
    _id: `p${n}`,
    name: `Product ${n}`,
    image: `/images/p${n}.jpg`,
    price: 10 * n + 0.99,
    rating: 4,
    numReviews: n,
    countInStock: 5,
    ...overrides,
  };
}

const topProducts = [makeProduct(9, { name: 'Top Pick', price: 199.99 })];

// Answers GET /api/products with one page of `products`
function serveProducts({ products = [makeProduct(1), makeProduct(2)], page = 1, pages = 1, ...extraRoutes } = {}) {
  return mockApi({
    'GET /api/products': () => ({ body: { products, page, pages } }),
    'GET /api/products/top': { body: topProducts },
    ...extraRoutes,
  });
}

function renderHome(route = '/') {
  render(
    <HelmetProvider>
      <Provider
        store={makeStore({
          auth: { userInfo: null },
          cart: { cartItems: [], shippingAddress: {}, paymentMethod: 'PayPal' },
        })}
      >
        <MemoryRouter initialEntries={[route]}>
          <Routes>
            <Route path='/' element={<HomeScreen />} />
            <Route path='/search/:keyword' element={<HomeScreen />} />
            <Route path='/page/:pageNumber' element={<HomeScreen />} />
            <Route path='/search/:keyword/page/:pageNumber' element={<HomeScreen />} />
            <Route path='/product/:id' element={<h1>Product page</h1>} />
          </Routes>
          <LocationDisplay />
        </MemoryRouter>
      </Provider>
    </HelmetProvider>
  );
}

function productRequests(api) {
  return api.calls.filter((c) => c.path === '/api/products');
}

let api;
let consoleError;

beforeEach(() => {
  // Still prints, so other warnings stay visible
  consoleError = vi.spyOn(console, 'error');
});

afterEach(() => {
  api?.restore();
  consoleError.mockRestore();
});

// Kept first: React prints each kind of DOM warning only once per test file
describe('HomeScreen markup', () => {
  test('renders without invalid DOM property warnings (class instead of className)', async () => {
    api = serveProducts();
    renderHome();

    await screen.findByText('Product 1');

    const domWarnings = consoleError.mock.calls.filter(([message]) =>
      String(message).includes('Invalid DOM property')
    );
    expect(domWarnings).toEqual([]);
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass('logo');
  });
});

describe('HomeScreen product grid', () => {
  test('shows each product with its link, price and reviews', async () => {
    api = serveProducts();
    renderHome();

    const title = await screen.findByText('Product 1');
    expect(title.closest('a')).toHaveAttribute('href', '/product/p1');
    expect(screen.getByText('Product 2')).toBeInTheDocument();
    expect(screen.getByText('$10.99')).toBeInTheDocument();
    expect(screen.getByText('$20.99')).toBeInTheDocument();
    expect(screen.getByText('2 reviews')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('JDSCraft');
  });

  test('opens a product when it is clicked', async () => {
    api = serveProducts();
    renderHome();

    fireEvent.click(await screen.findByText('Product 2'));

    expect(screen.getByTestId('location')).toHaveTextContent('/product/p2');
  });

  test('asks for the first page with no keyword', async () => {
    api = serveProducts();
    renderHome();

    await screen.findByText('Product 1');

    const [request] = productRequests(api);
    expect(request.query).toEqual({});
  });

  test('shows the top products carousel and no Go Back link', async () => {
    api = serveProducts();
    renderHome();

    expect(await screen.findByRole('img', { name: 'Top Pick' })).toBeInTheDocument();
    expect(screen.getByText('Top Pick ($199.99)')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Go Back' })).not.toBeInTheDocument();
  });

  test('shows no page links when there is only one page', async () => {
    api = serveProducts({ pages: 1 });
    renderHome();

    await screen.findByText('Product 1');

    expect(screen.queryByRole('link', { name: '1' })).not.toBeInTheDocument();
  });

});

describe('HomeScreen with nothing to list', () => {
  test('says so when a search finds nothing', async () => {
    api = serveProducts({ products: [], page: 1, pages: 0 });
    renderHome('/search/zzz');

    expect(await screen.findByText('No products found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go Back' })).toBeInTheDocument();
  });

  test('says so when the shop has no products', async () => {
    api = serveProducts({ products: [], page: 1, pages: 0 });
    renderHome();

    expect(await screen.findByText('No products found')).toBeInTheDocument();
  });
});

describe('HomeScreen search', () => {
  test('asks for the keyword and shows the results with a Go Back link', async () => {
    api = serveProducts({ products: [makeProduct(3, { name: 'Phone case' })] });
    renderHome('/search/phone');

    expect(await screen.findByText('Phone case')).toBeInTheDocument();
    expect(productRequests(api)[0].query).toEqual({ keyword: 'phone' });
    expect(screen.getByRole('link', { name: 'Go Back' })).toHaveAttribute('href', '/');
  });

  test('does not show or fetch the carousel while searching', async () => {
    api = serveProducts();
    renderHome('/search/phone');

    await screen.findByText('Product 1');

    expect(screen.queryByRole('img', { name: 'Top Pick' })).not.toBeInTheDocument();
    expect(api.calls.some((c) => c.path === '/api/products/top')).toBe(false);
  });

  test('Go Back returns to the home page, which lists all products again', async () => {
    api = serveProducts();
    renderHome('/search/phone');

    fireEvent.click(await screen.findByRole('link', { name: 'Go Back' }));

    expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/);
    expect(await screen.findByRole('img', { name: 'Top Pick' })).toBeInTheDocument();
    await waitFor(() => expect(productRequests(api)).toHaveLength(2));
    expect(productRequests(api)[1].query).toEqual({});
    expect(screen.queryByRole('link', { name: 'Go Back' })).not.toBeInTheDocument();
  });

  test('sends a keyword with spaces or symbols as typed', async () => {
    api = serveProducts();
    renderHome(`/search/${encodeURIComponent('usb c & hdmi')}`);

    await screen.findByText('Product 1');

    expect(productRequests(api)[0].query).toEqual({ keyword: 'usb c & hdmi' });
  });
});

describe('HomeScreen paging', () => {
  test('changes page inside the app, without reloading it', async () => {
    api = serveProducts({ page: 1, pages: 2 });
    renderHome('/');

    await screen.findByText('Product 1');
    // A plain href would make the browser load the whole app again; jsdom
    // ignores it, so the address would not change here
    fireEvent.click(screen.getByRole('link', { name: '2' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/page/2');
    await waitFor(() => expect(productRequests(api)).toHaveLength(2));
    expect(productRequests(api)[1].query).toEqual({ pageNumber: '2' });
  });

  test('keeps a search keyword with spaces or slashes intact across pages', async () => {
    api = serveProducts({ page: 1, pages: 2 });
    renderHome(`/search/${encodeURIComponent('usb c/hdmi')}`);

    await screen.findByText('Product 1');
    fireEvent.click(screen.getByRole('link', { name: '2' }));

    await waitFor(() => expect(productRequests(api)).toHaveLength(2));
    expect(productRequests(api)[1].query).toEqual({ keyword: 'usb c/hdmi', pageNumber: '2' });
  });

  test('asks for the page in the address', async () => {
    api = serveProducts({ page: 2, pages: 3 });
    renderHome('/page/2');

    await screen.findByText('Product 1');

    expect(productRequests(api)[0].query).toEqual({ pageNumber: '2' });
  });

  test('links to every page and marks the current one', async () => {
    api = serveProducts({ page: 2, pages: 3 });
    renderHome('/page/2');

    await screen.findByText('Product 1');

    const pager = screen.getByRole('list');
    expect(within(pager).getByRole('link', { name: '1' })).toHaveAttribute('href', '/page/1');
    expect(within(pager).getByRole('link', { name: '3' })).toHaveAttribute('href', '/page/3');
    // react-bootstrap renders the active page as a span, not a link
    const current = within(pager).getByText('2').closest('li');
    expect(current).toHaveClass('active');
  });

  test('asks for the keyword and page together, and keeps the keyword in page links', async () => {
    api = serveProducts({ page: 2, pages: 2 });
    renderHome('/search/phone/page/2');

    await screen.findByText('Product 1');

    expect(productRequests(api)[0].query).toEqual({ keyword: 'phone', pageNumber: '2' });
    expect(screen.getByRole('link', { name: '1' })).toHaveAttribute(
      'href',
      '/search/phone/page/1'
    );
    expect(screen.getByRole('link', { name: 'Go Back' })).toBeInTheDocument();
  });
});

describe('HomeScreen errors', () => {
  test("shows the server's message", async () => {
    api = serveProducts({
      'GET /api/products': { status: 500, body: { message: 'Database unavailable' } },
    });
    renderHome();

    expect(await screen.findByText('Database unavailable')).toBeInTheDocument();
    expect(screen.queryByText('Product 1')).not.toBeInTheDocument();
  });

  test('shows an error instead of crashing when the server cannot be reached', async () => {
    api = serveProducts({
      'GET /api/products': new TypeError('Failed to fetch'),
    });
    renderHome('/search/phone');

    expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go Back' })).toBeInTheDocument();
  });
});

describe('HomeScreen title', () => {
  test.each([
    ['/', 'Welcome To JDSCraft Shop!'],
    ['/page/2', 'Page 2 - JDSCraft'],
    ['/search/phone', 'Search: phone - JDSCraft'],
    ['/search/phone/page/2', 'Search: phone, Page 2 - JDSCraft'],
  ])('says which page it is: %s', async (route, title) => {
    api = serveProducts();
    renderHome(route);

    await waitFor(() => expect(document.title).toBe(title));
  });
});
