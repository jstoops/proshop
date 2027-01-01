import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { toast } from 'react-toastify';
import PrivateRoute from '../components/PrivateRoute';
import { LocationDisplay, makeStore, mockApi } from '../testUtils';
import CartScreen from './CartScreen';
import LoginScreen from './LoginScreen';
import PaymentScreen from './PaymentScreen';
import PlaceOrderScreen from './PlaceOrderScreen';
import ShippingScreen from './ShippingScreen';

vi.mock('react-toastify', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

const shopper = { _id: 'u1', name: 'Jane', email: 'jane@example.com', isAdmin: false };

const address = {
  address: '1 Main St',
  city: 'Boston',
  postalCode: '02101',
  country: 'USA',
};

const phone = {
  _id: 'p1',
  name: 'Phone',
  image: '/images/phone.jpg',
  price: 40,
  countInStock: 5,
  qty: 2,
};

const cable = {
  _id: 'p2',
  name: 'Cable',
  image: '/images/cable.jpg',
  price: 15.5,
  countInStock: 10,
  qty: 1,
};

// Prices as cartUtils.updateCart stores them: 2 x $40 + 1 x $15.50 = $95.50,
// under $100 so shipping is $10, tax 15%
const pricedCart = {
  cartItems: [phone, cable],
  itemsPrice: '95.50',
  shippingPrice: '10.00',
  taxPrice: '14.33',
  totalPrice: '119.83',
};

function cartState(overrides = {}) {
  return {
    cartItems: [],
    shippingAddress: {},
    paymentMethod: 'PayPal',
    ...overrides,
  };
}

// Renders the checkout routes as the app wires them (behind PrivateRoute),
// with stand-ins for the pages checkout hands off to
function renderCheckout(route, { cart = cartState(), userInfo = shopper } = {}) {
  const store = makeStore({ auth: { userInfo }, cart });

  render(
    <HelmetProvider>
      <Provider store={store}>
        <MemoryRouter initialEntries={[route]}>
          <Routes>
            <Route path='/cart' element={<CartScreen />} />
            <Route path='/' element={<h1>Home page</h1>} />
            <Route path='/login' element={<LoginScreen />} />
            <Route path='' element={<PrivateRoute />}>
              <Route path='/shipping' element={<ShippingScreen />} />
              <Route path='/payment' element={<PaymentScreen />} />
              <Route path='/placeorder' element={<PlaceOrderScreen />} />
              <Route path='/order/:id' element={<h1>Order page</h1>} />
            </Route>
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

function savedCart() {
  return JSON.parse(localStorage.getItem('cart'));
}

let api;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  api = mockApi();
});

afterEach(() => {
  api.restore();
});

async function signIn() {
  fireEvent.change(screen.getByLabelText('Email Address'), {
    target: { value: 'jane@example.com' },
  });
  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: 'password123' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
}

describe('checkout access', () => {
  beforeEach(() => {
    api = mockApi({ 'POST /api/users/auth': { body: shopper } });
  });

  test('sends a signed-out shopper to sign in, then back to shipping', async () => {
    renderCheckout('/shipping', { userInfo: null });

    expect(location()).toBe('/login?redirect=%2Fshipping');
    expect(screen.getByRole('heading', { name: 'Sign In' })).toBeInTheDocument();

    await signIn();

    await waitFor(() => expect(location()).toBe('/shipping'));
    expect(screen.getByRole('heading', { name: 'Shipping' })).toBeInTheDocument();
    expect(api.calls[0].body).toEqual({
      email: 'jane@example.com',
      password: 'password123',
    });
  });

  test('returns to an order page opened from a link while signed out', async () => {
    renderCheckout('/order/order-123', { userInfo: null });

    expect(location()).toBe('/login?redirect=%2Forder%2Forder-123');
    await signIn();

    await waitFor(() => expect(location()).toBe('/order/order-123'));
  });

  test('keeps the way back when switching to the register page', () => {
    renderCheckout('/shipping', { userInfo: null });

    expect(screen.getByRole('link', { name: 'Register' })).toHaveAttribute(
      'href',
      '/register?redirect=%2Fshipping'
    );
  });

  test('ignores a redirect to another site', async () => {
    renderCheckout('/login?redirect=%2F%2Fevil.example', { userInfo: null });

    await signIn();

    await waitFor(() => expect(location()).toBe('/'));
  });

  test('a signed-in shopper goes from the cart straight to shipping', () => {
    renderCheckout('/cart', { cart: cartState({ cartItems: [phone] }) });

    fireEvent.click(screen.getByRole('button', { name: /proceed to checkout/i }));

    // The cart sends shoppers via sign-in, which forwards signed-in ones on
    expect(location()).toBe('/shipping');
    expect(screen.getByRole('heading', { name: 'Shipping' })).toBeInTheDocument();
  });
});

describe('ShippingScreen', () => {
  test('requires every address field', () => {
    renderCheckout('/shipping');

    for (const label of ['Address', 'City', 'Postal Code', 'Country']) {
      expect(screen.getByLabelText(label)).toBeRequired();
    }
  });

  test('limits each field to the length the server accepts', () => {
    renderCheckout('/shipping');

    expect(screen.getByLabelText('Address')).toHaveAttribute('maxlength', '200');
    expect(screen.getByLabelText('City')).toHaveAttribute('maxlength', '100');
    expect(screen.getByLabelText('Postal Code')).toHaveAttribute('maxlength', '20');
    expect(screen.getByLabelText('Country')).toHaveAttribute('maxlength', '100');
  });

  test('saves the address and continues to payment', () => {
    const store = renderCheckout('/shipping');

    fireEvent.change(screen.getByLabelText('Address'), {
      target: { value: address.address },
    });
    fireEvent.change(screen.getByLabelText('City'), {
      target: { value: address.city },
    });
    fireEvent.change(screen.getByLabelText('Postal Code'), {
      target: { value: address.postalCode },
    });
    fireEvent.change(screen.getByLabelText('Country'), {
      target: { value: address.country },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(store.getState().cart.shippingAddress).toEqual(address);
    expect(savedCart().shippingAddress).toEqual(address);
    expect(location()).toBe('/payment');
  });

  test('fills in the address saved earlier', () => {
    renderCheckout('/shipping', { cart: cartState({ shippingAddress: address }) });

    expect(screen.getByLabelText('Address')).toHaveValue('1 Main St');
    expect(screen.getByLabelText('City')).toHaveValue('Boston');
    expect(screen.getByLabelText('Postal Code')).toHaveValue('02101');
    expect(screen.getByLabelText('Country')).toHaveValue('USA');
  });
});

describe('PaymentScreen', () => {
  test('sends the shopper back to shipping when there is no address', () => {
    renderCheckout('/payment');

    expect(location()).toBe('/shipping');
  });

  test('saves PayPal as the payment method and continues', () => {
    const store = renderCheckout('/payment', {
      cart: cartState({ shippingAddress: address, paymentMethod: '' }),
    });

    expect(screen.getByLabelText('PayPal or Credit Card')).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(store.getState().cart.paymentMethod).toBe('PayPal');
    expect(savedCart().paymentMethod).toBe('PayPal');
    expect(location()).toBe('/placeorder');
  });
});

describe('PlaceOrderScreen', () => {
  function readyCart(overrides = {}) {
    return cartState({ ...pricedCart, shippingAddress: address, ...overrides });
  }

  test('sends the shopper back to shipping when there is no address', () => {
    renderCheckout('/placeorder', { cart: cartState(pricedCart) });

    expect(location()).toBe('/shipping');
  });

  test('sends the shopper back to payment when no method is chosen', () => {
    renderCheckout('/placeorder', { cart: readyCart({ paymentMethod: '' }) });

    expect(location()).toBe('/payment');
  });

  test('summarises the address, method, lines, and totals', () => {
    renderCheckout('/placeorder', { cart: readyCart() });

    expect(screen.getByText(/1 Main St, Boston 02101, USA/)).toBeInTheDocument();
    expect(screen.getByText('PayPal')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Phone' })).toHaveAttribute(
      'href',
      '/product/p1'
    );
    expect(screen.getByText('2 x $40.00 = $80.00')).toBeInTheDocument();
    expect(screen.getByText('1 x $15.50 = $15.50')).toBeInTheDocument();
    expect(screen.getByText('$95.50')).toBeInTheDocument();
    expect(screen.getByText('$10.00')).toBeInTheDocument();
    expect(screen.getByText('$14.33')).toBeInTheDocument();
    expect(screen.getByText('$119.83')).toBeInTheDocument();
  });

  test('places the order, empties the cart, and opens the order', async () => {
    api = mockApi({
      'POST /api/orders': { status: 201, body: { _id: 'order-123' } },
    });
    const store = renderCheckout('/placeorder', { cart: readyCart() });

    fireEvent.click(screen.getByRole('button', { name: 'Place Order' }));

    await waitFor(() => expect(location()).toBe('/order/order-123'));
    expect(screen.getByRole('heading', { name: 'Order page' })).toBeInTheDocument();

    expect(api.calls).toHaveLength(1);
    const { body } = api.calls[0];
    expect(body.orderItems.map(({ _id, qty }) => ({ _id, qty }))).toEqual([
      { _id: 'p1', qty: 2 },
      { _id: 'p2', qty: 1 },
    ]);
    expect(body.shippingAddress).toEqual(address);
    expect(body.paymentMethod).toBe('PayPal');

    expect(store.getState().cart.cartItems).toEqual([]);
    expect(savedCart().cartItems).toEqual([]);
    // The address and method are kept for the next order
    expect(savedCart().shippingAddress).toEqual(address);
  });

  test('shows the server message and keeps the cart when the order is refused', async () => {
    api = mockApi({
      'POST /api/orders': {
        status: 400,
        body: { message: 'Not enough stock for Phone' },
      },
    });
    const store = renderCheckout('/placeorder', { cart: readyCart() });

    fireEvent.click(screen.getByRole('button', { name: 'Place Order' }));

    expect(await screen.findByText('Not enough stock for Phone')).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith('Not enough stock for Phone');
    expect(location()).toBe('/placeorder');
    expect(store.getState().cart.cartItems).toHaveLength(2);
  });

  test('stays usable when the server cannot be reached', async () => {
    api = mockApi({ 'POST /api/orders': new TypeError('Failed to fetch') });
    const store = renderCheckout('/placeorder', { cart: readyCart() });

    fireEvent.click(screen.getByRole('button', { name: 'Place Order' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(typeof toast.error.mock.calls[0][0]).toBe('string');
    expect(screen.getByRole('button', { name: 'Place Order' })).toBeInTheDocument();
    expect(location()).toBe('/placeorder');
    expect(store.getState().cart.cartItems).toHaveLength(2);
  });

  test('does not let the shopper place an empty order', () => {
    renderCheckout('/placeorder', {
      cart: readyCart({ cartItems: [], itemsPrice: '0.00', totalPrice: '10.00' }),
    });

    expect(screen.getByText('Your cart is empty')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Place Order' })).toBeDisabled();
  });
});

describe('full checkout', () => {
  test('cart to order page, entering the address and confirming payment', async () => {
    api = mockApi({
      'POST /api/orders': { status: 201, body: { _id: 'order-999' } },
    });
    renderCheckout('/cart', { cart: cartState({ cartItems: [phone] }) });

    fireEvent.click(screen.getByRole('button', { name: /proceed to checkout/i }));

    fireEvent.change(screen.getByLabelText('Address'), {
      target: { value: address.address },
    });
    fireEvent.change(screen.getByLabelText('City'), {
      target: { value: address.city },
    });
    fireEvent.change(screen.getByLabelText('Postal Code'), {
      target: { value: address.postalCode },
    });
    fireEvent.change(screen.getByLabelText('Country'), {
      target: { value: address.country },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(location()).toBe('/payment');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(location()).toBe('/placeorder');
    expect(screen.getByText(/1 Main St, Boston 02101, USA/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Place Order' }));

    await waitFor(() => expect(location()).toBe('/order/order-999'));
    expect(api.calls[0].body.orderItems[0]).toMatchObject({ _id: 'p1', qty: 2 });
  });
});
