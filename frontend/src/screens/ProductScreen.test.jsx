import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { toast } from 'react-toastify';
import { LocationDisplay, makeStore, mockApi } from '../testUtils';
import ProductScreen from './ProductScreen';
import { NETWORK_ERROR_MESSAGE } from '../utils/errorMessage';

vi.mock('react-toastify', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

const jane = { _id: 'u1', name: 'Jane Doe', email: 'jane@example.com', isAdmin: false };

// A product as GET /api/products/:id returns it
function makeProduct(overrides = {}) {
  return {
    _id: 'p1',
    user: 'admin-1',
    name: 'Airpods Wireless',
    image: '/images/airpods.jpg',
    brand: 'Apple',
    category: 'Electronics',
    description: 'Bluetooth technology',
    price: 89.99,
    countInStock: 3,
    rating: 4.5,
    numReviews: 2,
    reviews: [
      {
        _id: 'r1',
        name: 'Sam',
        rating: 5,
        comment: 'Great sound',
        user: 'u2',
        createdAt: '2024-04-01T12:00:00.000Z',
      },
      {
        _id: 'r2',
        name: 'Alex',
        rating: 4,
        comment: 'Comfortable',
        user: 'u3',
        createdAt: '2024-04-03T12:00:00.000Z',
      },
    ],
    ...overrides,
  };
}

// Fake server holding one product; a posted review is added so a refetch
// shows it, as with the real API
function serveProduct(product, extraRoutes = {}) {
  const state = { product };
  const api = mockApi({
    'GET /api/products/p1': () => ({ body: state.product }),
    'POST /api/products/p1/reviews': ({ body }) => {
      const reviews = [
        ...state.product.reviews,
        {
          _id: 'r-new',
          name: 'Jane Doe',
          rating: Number(body.rating),
          comment: body.comment,
          user: 'u1',
          createdAt: '2024-05-01T12:00:00.000Z',
        },
      ];
      state.product = { ...state.product, reviews, numReviews: reviews.length };
      return { status: 201, body: { message: 'Review added' } };
    },
    ...extraRoutes,
  });
  return { api, state };
}

function renderProduct({ userInfo = null, cartItems = [] } = {}) {
  const store = makeStore({
    auth: { userInfo },
    cart: { cartItems, shippingAddress: {}, paymentMethod: 'PayPal' },
  });
  render(
    <HelmetProvider>
      <Provider store={store}>
        <MemoryRouter initialEntries={['/product/p1']}>
          <Routes>
            <Route path='/product/:id' element={<ProductScreen />} />
            <Route path='/cart' element={<h1>Cart page</h1>} />
            <Route path='/login' element={<h1>Login page</h1>} />
            <Route path='/' element={<h1>Home page</h1>} />
          </Routes>
          <LocationDisplay />
        </MemoryRouter>
      </Provider>
    </HelmetProvider>
  );
  return store;
}

function location() {
  return screen.getByTestId('location').textContent;
}

let api;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

afterEach(() => {
  api?.restore();
});

describe('ProductScreen details', () => {
  test('shows the product, its price, rating, and stock', async () => {
    ({ api } = serveProduct(makeProduct()));
    renderProduct();

    expect(
      await screen.findByRole('heading', { name: 'Airpods Wireless' })
    ).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Airpods Wireless' })).toHaveAttribute(
      'src',
      '/images/airpods.jpg'
    );
    expect(screen.getByText('Price: $89.99')).toBeInTheDocument();
    expect(screen.getByText('$89.99')).toBeInTheDocument();
    expect(screen.getByText('2 reviews')).toBeInTheDocument();
    expect(screen.getByText('Description: Bluetooth technology')).toBeInTheDocument();
    expect(screen.getByText('In Stock')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go Back' })).toHaveAttribute('href', '/');
    await waitFor(() => expect(document.title).toBe('Airpods Wireless - JDSCraft'));
  });

  test("shows the server's message for a missing product", async () => {
    ({ api } = serveProduct(makeProduct(), {
      'GET /api/products/p1': { status: 404, body: { message: 'Product not found' } },
    }));
    renderProduct();

    expect(await screen.findByText('Product not found')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Product - JDSCraft'));
    expect(screen.queryByRole('button', { name: 'Add To Cart' })).not.toBeInTheDocument();
  });

  test('shows an error instead of crashing when the server cannot be reached', async () => {
    ({ api } = serveProduct(makeProduct(), {
      'GET /api/products/p1': new TypeError('Failed to fetch'),
    }));
    renderProduct();

    expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeInTheDocument();
  });
});

describe('ProductScreen add to cart', () => {
  test('offers quantities up to the number in stock', async () => {
    ({ api } = serveProduct(makeProduct({ countInStock: 3 })));
    renderProduct();

    const qty = await screen.findByRole('combobox', { name: 'Qty' });
    expect(within(qty).getAllByRole('option').map((o) => o.value)).toEqual([
      '1',
      '2',
      '3',
    ]);
    expect(qty).toHaveValue('1');
  });

  test('adds the chosen quantity to the cart and opens the cart', async () => {
    ({ api } = serveProduct(makeProduct()));
    const store = renderProduct();

    fireEvent.change(await screen.findByRole('combobox'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add To Cart' }));

    expect(location()).toBe('/cart');
    const [item] = store.getState().cart.cartItems;
    expect(item).toMatchObject({ _id: 'p1', name: 'Airpods Wireless', price: 89.99, qty: 2 });
    // The cart keeps only what it needs, not the reviews
    expect(item.reviews).toBeUndefined();
    expect(store.getState().cart.itemsPrice).toBe('179.98');
    expect(JSON.parse(localStorage.getItem('cart')).cartItems[0].qty).toBe(2);
  });

  test('replaces the quantity when the product is already in the cart', async () => {
    ({ api } = serveProduct(makeProduct()));
    const store = renderProduct({
      cartItems: [{ _id: 'p1', name: 'Airpods Wireless', price: 89.99, qty: 1 }],
    });

    fireEvent.change(await screen.findByRole('combobox'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add To Cart' }));

    expect(store.getState().cart.cartItems).toHaveLength(1);
    expect(store.getState().cart.cartItems[0].qty).toBe(3);
  });

  test('cannot add an out-of-stock product', async () => {
    ({ api } = serveProduct(makeProduct({ countInStock: 0 })));
    const store = renderProduct();

    expect(await screen.findByText('Out Of Stock')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Add To Cart' });
    expect(button).toBeDisabled();

    fireEvent.click(button);
    expect(store.getState().cart.cartItems).toEqual([]);
    expect(location()).toBe('/product/p1');
  });
});

describe('ProductScreen reviews', () => {
  test('lists the reviews with name, date, and comment', async () => {
    ({ api } = serveProduct(makeProduct()));
    renderProduct();

    expect(await screen.findByText('Great sound')).toBeInTheDocument();
    expect(screen.getByText('Sam')).toBeInTheDocument();
    expect(screen.getByText('Apr 1, 2024')).toBeInTheDocument();
    expect(screen.getByText('Comfortable')).toBeInTheDocument();
    expect(screen.queryByText('No Reviews')).not.toBeInTheDocument();
  });

  test('says when there are no reviews yet', async () => {
    ({ api } = serveProduct(makeProduct({ reviews: [], numReviews: 0, rating: 0 })));
    renderProduct();

    expect(await screen.findByText('No Reviews')).toBeInTheDocument();
  });

  test('asks signed-out shoppers to sign in, then brings them back here', async () => {
    ({ api } = serveProduct(makeProduct()));
    renderProduct();

    await screen.findByText('Great sound');
    expect(screen.queryByLabelText('Rating')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'sign in' })).toHaveAttribute(
      'href',
      '/login?redirect=%2Fproduct%2Fp1'
    );
  });

  test('starts with no rating chosen and a required comment box', async () => {
    ({ api } = serveProduct(makeProduct()));
    renderProduct({ userInfo: jane });

    const rating = await screen.findByLabelText('Rating');
    expect(rating).toHaveValue('');
    expect(rating).toBeRequired();
    const comment = screen.getByLabelText('Comment');
    expect(comment).toBeRequired();
    expect(comment).toHaveAttribute('rows', '3');
    // As long as the server accepts
    expect(comment).toHaveAttribute('maxlength', '1000');
  });

  test('posts a review, shows it, and clears the form', async () => {
    let server;
    ({ api, state: server } = serveProduct(makeProduct()));
    renderProduct({ userInfo: jane });

    fireEvent.change(await screen.findByLabelText('Rating'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Comment'), {
      target: { value: 'Battery lasts all day' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    // Look in the review list (a <p>), not the comment box that still holds the text
    expect(
      await screen.findByText('Battery lasts all day', { selector: 'p' })
    ).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith('Review created successfully');

    const post = api.calls.find((c) => c.method === 'POST');
    expect(post.path).toBe('/api/products/p1/reviews');
    expect(post.body).toMatchObject({ rating: '4', comment: 'Battery lasts all day' });
    expect(server.product.reviews).toHaveLength(3);

    // Cleared, so a second click can't post the same review again
    await waitFor(() => expect(screen.getByLabelText('Rating')).toHaveValue(''));
    expect(screen.getByLabelText('Comment')).toHaveValue('');
  });

  test("shows the server's reason when a review is refused", async () => {
    ({ api } = serveProduct(makeProduct(), {
      'POST /api/products/p1/reviews': {
        status: 400,
        body: { message: 'Product already reviewed' },
      },
    }));
    renderProduct({ userInfo: jane });

    fireEvent.change(await screen.findByLabelText('Rating'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Comment'), { target: { value: 'Again' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Product already reviewed')
    );
    expect(toast.success).not.toHaveBeenCalled();
    // Kept, so the shopper doesn't lose what they typed
    expect(screen.getByLabelText('Comment')).toHaveValue('Again');
  });
});
