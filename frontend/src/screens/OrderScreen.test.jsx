import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { toast } from 'react-toastify';
import { makeStore, mockApi } from '../testUtils';
import { formatDateTime } from '../utils/formatDate';
import OrderScreen from './OrderScreen';
import { NETWORK_ERROR_MESSAGE } from '../utils/errorMessage';

vi.mock('react-toastify', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

// Stand-in for the PayPal SDK. The real buttons load a script from PayPal;
// this one renders a placeholder and keeps the props so tests can play the
// parts PayPal would (creating the order, approving, failing).
const mockPayPal = {
  isPending: false,
  isRejected: false,
  dispatch: vi.fn(),
  buttonProps: null,
};
vi.mock('@paypal/react-paypal-js', () => ({
  PayPalButtons: (props) => {
    mockPayPal.buttonProps = props;
    return <div data-testid='paypal-buttons' />;
  },
  usePayPalScriptReducer: () => [
    { isPending: mockPayPal.isPending, isRejected: mockPayPal.isRejected },
    mockPayPal.dispatch,
  ],
}));

const shopper = { _id: 'u1', name: 'Jane', email: 'jane@example.com', isAdmin: false };
const admin = { _id: 'a1', name: 'Ada', email: 'ada@example.com', isAdmin: true };

// An order as GET /api/orders/:id returns it (user populated)
function makeOrder(overrides = {}) {
  return {
    _id: 'order-1',
    user: { _id: 'u1', name: 'Jane Doe', email: 'jane@example.com' },
    orderItems: [
      { _id: 'line-1', name: 'Phone', qty: 2, price: 40, image: '/p.jpg', product: 'p1' },
      { _id: 'line-2', name: 'Cable', qty: 7, price: 1.15, image: '/c.jpg', product: 'p2' },
    ],
    shippingAddress: {
      address: '1 Main St',
      city: 'Boston',
      postalCode: '02101',
      country: 'USA',
    },
    paymentMethod: 'PayPal',
    itemsPrice: 88.05,
    shippingPrice: 10,
    taxPrice: 13.21,
    totalPrice: 111.26,
    isPaid: false,
    isDelivered: false,
    ...overrides,
  };
}

// Fake server holding one order; pay and deliver update it so a refetch sees
// the change, as with the real API
function serveOrder(order, extraRoutes = {}) {
  const state = { order };
  const api = mockApi({
    'GET /api/orders/order-1': () => ({ body: state.order }),
    'GET /api/config/paypal': { body: { clientId: 'paypal-client-id' } },
    'PUT /api/orders/order-1/paypal-order': { body: { message: 'PayPal order saved' } },
    'PUT /api/orders/order-1/pay': ({ body }) => {
      state.order = {
        ...state.order,
        isPaid: true,
        paidAt: '2024-05-01T10:00:00.000Z',
        paymentResult: { id: body.id },
      };
      return { body: state.order };
    },
    'PUT /api/orders/order-1/deliver': () => {
      state.order = {
        ...state.order,
        isDelivered: true,
        deliveredAt: '2024-05-02T10:00:00.000Z',
      };
      return { body: state.order };
    },
    ...extraRoutes,
  });
  return { api, state };
}

function renderOrder({ userInfo = shopper } = {}) {
  const store = makeStore({
    auth: { userInfo },
    cart: { cartItems: [], shippingAddress: {}, paymentMethod: 'PayPal' },
  });
  render(
    <HelmetProvider>
      <Provider store={store}>
        <MemoryRouter initialEntries={['/order/order-1']}>
          <Routes>
            <Route path='/order/:id' element={<OrderScreen />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    </HelmetProvider>
  );
}

// What PayPal hands to createOrder/onApprove
function paypalActions({ capture } = {}) {
  return {
    order: {
      create: vi.fn(async () => 'PAYPAL-ORDER-ID'),
      capture: vi.fn(
        capture ??
          (async () => ({
            id: 'CAPTURE-1',
            status: 'COMPLETED',
            update_time: '2024-05-01T10:00:00Z',
            payer: { email_address: 'buyer@example.com' },
          }))
      ),
    },
  };
}

let api;

beforeEach(() => {
  vi.clearAllMocks();
  mockPayPal.isPending = false;
  mockPayPal.isRejected = false;
  mockPayPal.buttonProps = null;
  delete window.paypal;
});

afterEach(() => {
  api?.restore();
});

describe('OrderScreen details', () => {
  test('shows the customer, address, items, and totals', async () => {
    ({ api } = serveOrder(makeOrder()));
    renderOrder();

    expect(await screen.findByRole('heading', { name: 'Order order-1' })).toBeInTheDocument();
    expect(screen.getByText('Jane Doe')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'jane@example.com' })).toHaveAttribute(
      'href',
      'mailto:jane@example.com'
    );
    expect(screen.getByText(/1 Main St, Boston 02101, USA/)).toBeInTheDocument();
    expect(screen.getByText('PayPal')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Phone' })).toHaveAttribute('href', '/product/p1');
    expect(screen.getByText('2 x $40.00 = $80.00')).toBeInTheDocument();
    // 7 x 1.15 is 8.049999999999999 in floating point
    expect(screen.getByText('7 x $1.15 = $8.05')).toBeInTheDocument();

    expect(screen.getByText('$88.05')).toBeInTheDocument();
    // Whole amounts show cents too, as on the place order page
    expect(screen.getByText('$10.00')).toBeInTheDocument();
    expect(screen.getByText('$13.21')).toBeInTheDocument();
    expect(screen.getByText('$111.26')).toBeInTheDocument();
  });

  test('shows the order of an account that has been deleted, which can still be delivered', async () => {
    // The server has no account to fill in, and answers with a null user
    const order = makeOrder({ user: null, isPaid: true, paidAt: '2024-05-01T10:00:00.000Z' });
    ({ api } = serveOrder(order));
    renderOrder({ userInfo: admin });

    expect(await screen.findByRole('heading', { name: 'Order order-1' })).toBeInTheDocument();
    expect(screen.getByText('The account that placed this order has been deleted.')).toBeInTheDocument();
    expect(screen.queryByText('Name:')).not.toBeInTheDocument();
    expect(screen.queryByText('Email:')).not.toBeInTheDocument();
    expect(screen.getByText(/1 Main St, Boston 02101, USA/)).toBeInTheDocument();
    expect(screen.getByText('$111.26')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Mark As Delivered' }));
    expect(await screen.findByText(/^Delivered on/)).toBeInTheDocument();
  });

  test('shows an unpaid, undelivered order with the PayPal buttons', async () => {
    ({ api } = serveOrder(makeOrder()));
    renderOrder();

    expect(await screen.findByText('Not Paid')).toBeInTheDocument();
    expect(screen.getByText('Not Delivered')).toBeInTheDocument();
    expect(await screen.findByTestId('paypal-buttons')).toBeInTheDocument();
  });

  test('shows when a paid order was paid and delivered, without PayPal', async () => {
    ({ api } = serveOrder(
      makeOrder({
        isPaid: true,
        paidAt: '2024-05-01T10:00:00.000Z',
        isDelivered: true,
        deliveredAt: '2024-05-02T10:00:00.000Z',
      })
    ));
    renderOrder();

    // Shown in the viewer's time zone, e.g. "May 1, 2024, 10:00 AM" in UTC
    expect(
      await screen.findByText(`Paid on ${formatDateTime('2024-05-01T10:00:00.000Z')}`)
    ).toBeInTheDocument();
    expect(
      screen.getByText(`Delivered on ${formatDateTime('2024-05-02T10:00:00.000Z')}`)
    ).toBeInTheDocument();
    expect(screen.queryByText(/T10:00:00/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('paypal-buttons')).not.toBeInTheDocument();
    expect(mockPayPal.dispatch).not.toHaveBeenCalled();
  });

  test('shows a loader while PayPal is still loading', async () => {
    mockPayPal.isPending = true;
    ({ api } = serveOrder(makeOrder()));
    renderOrder();

    await screen.findByText('Not Paid');
    expect(screen.queryByTestId('paypal-buttons')).not.toBeInTheDocument();
  });

  // PayPal refuses its script to a client id it doesn't know, for one. Its
  // buttons are then empty, so without this there is no sign of a problem
  test.each([
    ["PayPal's script doesn't load", { isRejected: true }, {}],
    [
      "the shop can't be asked for its client id",
      {},
      { 'GET /api/config/paypal': { status: 500, body: { message: 'Broken' } } },
    ],
    ['the shop has no client id', {}, { 'GET /api/config/paypal': { body: {} } }],
  ])("says that it can't be paid now when %s", async (_, script, routes) => {
    Object.assign(mockPayPal, script);
    ({ api } = serveOrder(makeOrder(), routes));
    renderOrder();

    expect(await screen.findByText(/^PayPal didn't load/)).toBeInTheDocument();
    expect(screen.queryByTestId('paypal-buttons')).not.toBeInTheDocument();
    // The order can still be cancelled
    expect(screen.getByRole('button', { name: 'Cancel Order' })).toBeInTheDocument();
  });

  test("shows the server's message when the order can't be opened", async () => {
    ({ api } = serveOrder(makeOrder(), {
      'GET /api/orders/order-1': { status: 404, body: { message: 'Order not found' } },
    }));
    renderOrder();

    expect(await screen.findByText('Order not found')).toBeInTheDocument();
  });

  test('shows an error instead of crashing when the server cannot be reached', async () => {
    ({ api } = serveOrder(makeOrder(), {
      'GET /api/orders/order-1': new TypeError('Failed to fetch'),
    }));
    renderOrder();

    expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeInTheDocument();
  });
});

describe('OrderScreen PayPal payment', () => {
  test('loads the PayPal script with the store client id in USD', async () => {
    ({ api } = serveOrder(makeOrder()));
    renderOrder();

    await waitFor(() =>
      expect(mockPayPal.dispatch).toHaveBeenCalledWith({
        type: 'resetOptions',
        value: { 'client-id': 'paypal-client-id', currency: 'USD' },
      })
    );
    expect(mockPayPal.dispatch).toHaveBeenCalledWith({
      type: 'setLoadingStatus',
      value: 'pending',
    });
  });

  test('does not reload the PayPal script once it is on the page', async () => {
    window.paypal = {};
    ({ api } = serveOrder(makeOrder()));
    renderOrder();

    await screen.findByTestId('paypal-buttons');
    expect(mockPayPal.dispatch).not.toHaveBeenCalled();
  });

  test('creates the PayPal order for this order, its exact total, in US dollars', async () => {
    ({ api } = serveOrder(makeOrder({ totalPrice: 56 })));
    renderOrder();
    await screen.findByTestId('paypal-buttons');

    const actions = paypalActions();
    const id = await mockPayPal.buttonProps.createOrder({}, actions);

    expect(id).toBe('PAYPAL-ORDER-ID');
    expect(actions.order.create).toHaveBeenCalledWith({
      purchase_units: [
        { custom_id: 'order-1', amount: { currency_code: 'USD', value: '56.00' } },
      ],
    });
    // The server can look for the payment even if this page closes
    const saved = api.calls.find((c) => c.method === 'PUT');
    expect(saved.path).toBe('/api/orders/order-1/paypal-order');
    expect(saved.body).toEqual({ id: 'PAYPAL-ORDER-ID' });
  });

  test("doesn't let PayPal go on if the server can't save the PayPal order", async () => {
    ({ api } = serveOrder(makeOrder(), {
      'PUT /api/orders/order-1/paypal-order': {
        status: 500,
        body: { message: 'db down' },
      },
    }));
    renderOrder();
    await screen.findByTestId('paypal-buttons');

    await expect(
      mockPayPal.buttonProps.createOrder({}, paypalActions())
    ).rejects.toThrow('db down');
  });

  test('records an approved payment and shows the order as paid', async () => {
    let paid;
    ({ api, state: paid } = serveOrder(makeOrder()));
    renderOrder();
    await screen.findByTestId('paypal-buttons');

    await mockPayPal.buttonProps.onApprove({}, paypalActions());

    expect(await screen.findByText(/^Paid on May 1, 2024/)).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith('Order is paid');
    const payCall = api.calls.find((c) => c.method === 'PUT');
    expect(payCall.path).toBe('/api/orders/order-1/pay');
    expect(payCall.body).toMatchObject({
      id: 'CAPTURE-1',
      status: 'COMPLETED',
      payer: { email_address: 'buyer@example.com' },
    });
    expect(paid.order.isPaid).toBe(true);
    expect(screen.queryByTestId('paypal-buttons')).not.toBeInTheDocument();
  });

  test('shows why the server refused a payment and leaves the order unpaid', async () => {
    ({ api } = serveOrder(makeOrder(), {
      'PUT /api/orders/order-1/pay': {
        status: 400,
        body: { message: 'Incorrect amount paid' },
      },
    }));
    renderOrder();
    await screen.findByTestId('paypal-buttons');

    await mockPayPal.buttonProps.onApprove({}, paypalActions());

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Incorrect amount paid')
    );
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByText('Not Paid')).toBeInTheDocument();
  });

  test.each([
    [502, { message: 'Could not verify payment with PayPal' }],
    [500, { message: 'db down' }],
  ])("says not to pay again when the shop can't confirm the payment (%i)", async (status, body) => {
    ({ api } = serveOrder(makeOrder(), {
      'PUT /api/orders/order-1/pay': { status, body },
    }));
    renderOrder();
    await screen.findByTestId('paypal-buttons');

    await mockPayPal.buttonProps.onApprove({}, paypalActions());

    expect(toast.error).toHaveBeenCalledWith(
      expect.stringMatching(/^PayPal took your payment.*Don't pay again/)
    );
  });

  test('reports a PayPal error', async () => {
    ({ api } = serveOrder(makeOrder()));
    renderOrder();
    await screen.findByTestId('paypal-buttons');

    mockPayPal.buttonProps.onError(new Error('Card declined'));

    expect(toast.error).toHaveBeenCalledWith('Card declined');
  });
});

describe('OrderScreen delivery', () => {
  const paidOrder = () =>
    makeOrder({ isPaid: true, paidAt: '2024-05-01T10:00:00.000Z' });

  test('lets an admin mark a paid order as delivered', async () => {
    ({ api } = serveOrder(paidOrder()));
    renderOrder({ userInfo: admin });

    fireEvent.click(await screen.findByRole('button', { name: 'Mark As Delivered' }));

    expect(await screen.findByText(/^Delivered on May 2, 2024/)).toBeInTheDocument();
    expect(api.calls.some((c) => c.method === 'PUT' && c.path === '/api/orders/order-1/deliver')).toBe(true);
    expect(toast.success).toHaveBeenCalledWith('Order delivered');
    expect(screen.queryByRole('button', { name: 'Mark As Delivered' })).not.toBeInTheDocument();
  });

  test('reports a failed delivery update instead of ignoring it', async () => {
    ({ api } = serveOrder(paidOrder(), {
      'PUT /api/orders/order-1/deliver': {
        status: 500,
        body: { message: 'Database unavailable' },
      },
    }));
    renderOrder({ userInfo: admin });

    fireEvent.click(await screen.findByRole('button', { name: 'Mark As Delivered' }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Database unavailable')
    );
    expect(screen.getByText('Not Delivered')).toBeInTheDocument();
  });

  test('hides the delivery button from shoppers', async () => {
    ({ api } = serveOrder(paidOrder()));
    renderOrder({ userInfo: shopper });

    await screen.findByText(/^Paid on/);
    expect(screen.queryByRole('button', { name: 'Mark As Delivered' })).not.toBeInTheDocument();
  });

  test('hides the delivery button until the order is paid', async () => {
    ({ api } = serveOrder(makeOrder()));
    renderOrder({ userInfo: admin });

    await screen.findByText('Not Paid');
    expect(screen.queryByRole('button', { name: 'Mark As Delivered' })).not.toBeInTheDocument();
  });

  test('lets an admin deliver an unpaid order, with a justification', async () => {
    ({ api } = serveOrder(makeOrder()));
    renderOrder({ userInfo: admin });

    fireEvent.click(await screen.findByRole('button', { name: 'Deliver Without Payment' }));
    const submit = screen.getByRole('button', { name: 'Mark As Delivered Unpaid' });
    const field = screen.getByLabelText('Why is it delivered without being paid?');
    expect(submit).toBeDisabled();
    fireEvent.change(field, { target: { value: '   ' } });
    expect(submit).toBeDisabled();
    expect(field).toHaveAttribute('maxlength', '500');
    fireEvent.change(field, { target: { value: 'Paid in cash' } });
    fireEvent.click(submit);

    expect(await screen.findByText(/^Delivered on/)).toBeInTheDocument();
    const call = api.calls.find((c) => c.path === '/api/orders/order-1/deliver');
    expect(call.body).toEqual({ justification: 'Paid in cash' });
    // It can still be paid, but not cancelled or delivered again
    expect(screen.getByTestId('paypal-buttons')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel Order' })).not.toBeInTheDocument();
    expect(submit).not.toBeInTheDocument();
  });

  test('shows why an order was delivered unpaid, when the server says', async () => {
    ({ api } = serveOrder(
      makeOrder({
        isDelivered: true,
        deliveredAt: '2024-05-02T10:00:00.000Z',
        unpaidDelivery: { justification: 'Paid in cash', by: 'a1', name: 'Ada' },
      })
    ));
    renderOrder({ userInfo: admin });

    expect(
      await screen.findByText('Marked delivered before it was paid, by Ada: Paid in cash')
    ).toBeInTheDocument();
  });

  test.each([
    ['a shopper', shopper, {}],
    ['a paid order', admin, { isPaid: true, paidAt: '2024-05-01T10:00:00.000Z' }],
    ['a closed order', admin, { closedAt: '2024-05-02T10:00:00.000Z', closedReason: 'expired' }],
  ])("offers no delivery without payment: %s", async (_, userInfo, overrides) => {
    ({ api } = serveOrder(makeOrder(overrides)));
    renderOrder({ userInfo });

    await screen.findByText('Not Delivered');
    expect(
      screen.queryByRole('button', { name: 'Deliver Without Payment' })
    ).not.toBeInTheDocument();
  });

  test('hides the delivery button once the order is delivered', async () => {
    ({ api } = serveOrder(
      makeOrder({
        isPaid: true,
        paidAt: '2024-05-01T10:00:00.000Z',
        isDelivered: true,
        deliveredAt: '2024-05-02T10:00:00.000Z',
      })
    ));
    renderOrder({ userInfo: admin });

    await screen.findByText(/^Delivered on/);
    expect(screen.queryByRole('button', { name: 'Mark As Delivered' })).not.toBeInTheDocument();
  });
});

describe('OrderScreen returns', () => {
  const returnedAt = '2024-05-09T10:00:00.000Z';
  const delivered = (overrides) =>
    makeOrder({
      isPaid: true,
      paidAt: '2024-05-01T10:00:00.000Z',
      paymentResult: { id: 'PAY-1' },
      isDelivered: true,
      deliveredAt: '2024-05-02T10:00:00.000Z',
      ...overrides,
    });
  const button = () => screen.queryByRole('button', { name: 'Mark As Returned' });

  test('lets an admin record that a delivered order was returned, after confirming', async () => {
    const state = { order: delivered() };
    ({ api } = serveOrder(state.order, {
      'GET /api/orders/order-1': () => ({ body: state.order }),
      'PUT /api/orders/order-1/return': () => {
        state.order = {
          ...state.order,
          returnedAt,
          refundDue: true,
          returnRecordedBy: { by: 'a1', name: 'Ada' },
        };
        return { body: state.order };
      },
    }));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderOrder({ userInfo: admin });
    await screen.findByText(/^Delivered on/);

    fireEvent.click(button());

    expect(
      await screen.findByText(`Returned on ${formatDateTime(returnedAt)}, recorded by Ada`)
    ).toBeInTheDocument();
    expect(window.confirm).toHaveBeenCalledWith(
      "Was the whole order returned? Its items go back on sale, and its payment is marked as due for a refund. This can't be undone."
    );
    expect(toast.success).toHaveBeenCalledWith('Order returned');
    expect(
      screen.getByText(
        /^The order was returned, and its payment will be\s+refunded \(PayPal transaction PAY-1\)/
      )
    ).toBeInTheDocument();
    expect(screen.getByText(/^Paid on/)).toBeInTheDocument();
    expect(button()).not.toBeInTheDocument();
  });

  test('sends nothing when the admin changes their mind', async () => {
    ({ api } = serveOrder(delivered({ isPaid: false })));
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderOrder({ userInfo: admin });
    await screen.findByText(/^Delivered on/);

    fireEvent.click(button());

    // Nothing to refund
    expect(window.confirm).toHaveBeenCalledWith(
      "Was the whole order returned? Its items go back on sale. This can't be undone."
    );
    expect(api.calls.some((c) => c.path.endsWith('/return'))).toBe(false);
  });

  test("shows why the server didn't record it", async () => {
    ({ api } = serveOrder(delivered(), {
      'PUT /api/orders/order-1/return': {
        status: 400,
        body: { message: 'This order was returned' },
      },
    }));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderOrder({ userInfo: admin });
    await screen.findByText(/^Delivered on/);

    fireEvent.click(button());

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('This order was returned')
    );
  });

  test.each([
    ['a shopper', shopper, {}],
    ['an order not delivered yet', admin, { isDelivered: false }],
    ['an order already returned', admin, { returnedAt }],
  ])('offers no return: %s', async (_, userInfo, overrides) => {
    ({ api } = serveOrder(delivered(overrides)));
    renderOrder({ userInfo });

    await screen.findByText(/^Paid on/);
    expect(button()).not.toBeInTheDocument();
  });

  test('shows a returned, unpaid order to its shopper, with no way to pay it', async () => {
    ({ api } = serveOrder(delivered({ isPaid: false, returnedAt })));
    renderOrder();

    expect(
      await screen.findByText(`Returned on ${formatDateTime(returnedAt)}`)
    ).toBeInTheDocument();
    expect(
      screen.getByText('Not Paid. The order was returned, so it can no longer be paid.')
    ).toBeInTheDocument();
    expect(screen.queryByTestId('paypal-buttons')).not.toBeInTheDocument();
    expect(screen.queryByText(/refunded/)).not.toBeInTheDocument();
  });

  test('says when a payment arrived after the return', async () => {
    ({ api } = serveOrder(delivered({ isPaid: false, returnedAt, refundDue: true })));
    renderOrder();

    expect(
      await screen.findByText(/^A payment arrived after the order was returned, and will be/)
    ).toBeInTheDocument();
  });

  test('stops a payment if the order was returned since the page loaded', async () => {
    const { api: served, state } = serveOrder(delivered({ isPaid: false }));
    api = served;
    renderOrder();
    await screen.findByTestId('paypal-buttons');
    const { createOrder } = mockPayPal.buttonProps;
    state.order = { ...state.order, returnedAt };
    const actions = paypalActions();

    await expect(createOrder({}, actions)).rejects.toThrow('This order was returned');
    expect(actions.order.create).not.toHaveBeenCalled();
  });
});

describe('OrderScreen cancelling and expiry', () => {
  const closedAt = '2024-05-03T10:00:00.000Z';
  const cancelRoute = (state) => ({
    'PUT /api/orders/order-1/cancel': () => {
      state.order = { ...state.order, closedAt, closedReason: 'cancelled' };
      return { body: state.order };
    },
  });

  test('says by when an unpaid order must be paid', async () => {
    const expiresAt = '2024-05-02T10:00:00.000Z';
    ({ api } = serveOrder(makeOrder({ expiresAt })));
    renderOrder();

    expect(
      await screen.findByText(
        `Not Paid. Pay by ${formatDateTime(expiresAt)}, or the order is cancelled.`
      )
    ).toBeInTheDocument();
  });

  test('lets the shopper cancel an unpaid order, after confirming', async () => {
    const state = { order: makeOrder() };
    ({ api } = serveOrder(state.order, {
      'GET /api/orders/order-1': () => ({ body: state.order }),
      ...cancelRoute(state),
    }));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderOrder();
    await screen.findByTestId('paypal-buttons');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel Order' }));

    expect(
      await screen.findByText(/^Cancelled on .*It\s+can no longer be paid/)
    ).toBeInTheDocument();
    expect(window.confirm).toHaveBeenCalledWith('Cancel this order? Its items go back on sale.');
    expect(toast.success).toHaveBeenCalledWith('Order cancelled');
    expect(screen.queryByTestId('paypal-buttons')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel Order' })).not.toBeInTheDocument();
  });

  test('sends nothing when the shopper changes their mind', async () => {
    ({ api } = serveOrder(makeOrder()));
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderOrder();

    fireEvent.click(await screen.findByRole('button', { name: 'Cancel Order' }));

    expect(api.calls.some((c) => c.path.endsWith('/cancel'))).toBe(false);
  });

  test("shows why the server didn't cancel it", async () => {
    ({ api } = serveOrder(makeOrder(), {
      'PUT /api/orders/order-1/cancel': {
        status: 400,
        body: { message: "A paid order can't be cancelled" },
      },
    }));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderOrder();

    fireEvent.click(await screen.findByRole('button', { name: 'Cancel Order' }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("A paid order can't be cancelled")
    );
  });

  test('shows an expired order, with no way to pay or cancel it', async () => {
    ({ api } = serveOrder(makeOrder({ closedAt, closedReason: 'expired' })));
    renderOrder();

    expect(
      await screen.findByText(`Expired on ${formatDateTime(closedAt)}`, { exact: false })
    ).toBeInTheDocument();
    expect(screen.queryByTestId('paypal-buttons')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel Order' })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Not Paid/)).not.toBeInTheDocument();
  });

  test('hides the cancel button from a paid order', async () => {
    ({ api } = serveOrder(makeOrder({ isPaid: true, paidAt: '2024-05-01T10:00:00.000Z' })));
    renderOrder();

    await screen.findByText(/^Paid on/);
    expect(screen.queryByRole('button', { name: 'Cancel Order' })).not.toBeInTheDocument();
  });

  test('says when a payment arrived too late and is to be refunded', async () => {
    ({ api } = serveOrder(
      makeOrder({
        closedAt,
        closedReason: 'cancelled',
        refundDue: true,
        paymentResult: { id: 'PAY-LATE' },
      })
    ));
    renderOrder();

    expect(
      await screen.findByText(/will be\s+refunded \(PayPal transaction PAY-LATE\)/)
    ).toBeInTheDocument();
  });

  test('checks with the server before PayPal creates the payment', async () => {
    const state = { order: makeOrder() };
    ({ api } = serveOrder(state.order, {
      'GET /api/orders/order-1': () => ({ body: state.order }),
    }));
    renderOrder();
    await screen.findByTestId('paypal-buttons');
    // Cancelled in another tab since the page loaded
    state.order = { ...state.order, closedAt, closedReason: 'cancelled' };

    const actions = paypalActions();
    await expect(mockPayPal.buttonProps.createOrder({}, actions)).rejects.toThrow(
      'This order was cancelled'
    );
    expect(actions.order.create).not.toHaveBeenCalled();
  });

  test('checks again before PayPal takes the money', async () => {
    const state = { order: makeOrder() };
    ({ api } = serveOrder(state.order, {
      'GET /api/orders/order-1': () => ({ body: state.order }),
    }));
    renderOrder();
    await screen.findByTestId('paypal-buttons');
    // Expired while the shopper was in PayPal's window
    state.order = { ...state.order, closedAt, closedReason: 'expired' };

    const actions = paypalActions();
    await mockPayPal.buttonProps.onApprove({}, actions);

    expect(actions.order.capture).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('This order has expired');
    expect(api.calls.some((c) => c.path.endsWith('/pay'))).toBe(false);
  });

  test('stops if the order cannot be checked', async () => {
    let fail = false;
    ({ api } = serveOrder(makeOrder(), {
      'GET /api/orders/order-1': () =>
        fail ? { status: 500, body: { message: 'Down' } } : { body: makeOrder() },
    }));
    renderOrder();
    await screen.findByTestId('paypal-buttons');
    fail = true;

    const actions = paypalActions();
    await expect(mockPayPal.buttonProps.createOrder({}, actions)).rejects.toThrow('Down');
    expect(actions.order.create).not.toHaveBeenCalled();
  });
});
