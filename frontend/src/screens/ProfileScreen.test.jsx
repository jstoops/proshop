import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { toast } from 'react-toastify';
import { LocationDisplay, makeStore, mockApi } from '../testUtils';
import ProfileScreen from './ProfileScreen';
import { NETWORK_ERROR_MESSAGE } from '../utils/errorMessage';

vi.mock('react-toastify', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

const jane = { _id: 'u1', name: 'Jane Doe', email: 'jane@example.com', isAdmin: false };

// Orders as GET /api/orders/mine returns them
const unpaidOrder = {
  _id: 'o1',
  createdAt: '2024-05-01T10:00:00.000Z',
  totalPrice: 109.9,
  isPaid: false,
  isDelivered: false,
};
const deliveredOrder = {
  _id: 'o2',
  createdAt: '2024-04-01T10:00:00.000Z',
  totalPrice: 25,
  isPaid: true,
  paidAt: '2024-04-02T10:00:00.000Z',
  isDelivered: true,
  deliveredAt: '2024-04-05T10:00:00.000Z',
};

// Fake server: the profile update echoes the new name and email back, as the
// real API does
function serveProfile(extraRoutes = {}) {
  return mockApi({
    'GET /api/orders/mine': { body: [unpaidOrder, deliveredOrder] },
    'PUT /api/users/profile': ({ body }) => ({
      body: { _id: 'u1', name: body.name, email: body.email, isAdmin: false },
    }),
    ...extraRoutes,
  });
}

function renderProfile({ userInfo = jane } = {}) {
  const store = makeStore({
    auth: { userInfo },
    cart: { cartItems: [], shippingAddress: {}, paymentMethod: 'PayPal' },
  });
  render(
    <HelmetProvider>
      <Provider store={store}>
        <MemoryRouter initialEntries={['/profile']}>
          <Routes>
            <Route path='/profile' element={<ProfileScreen />} />
            <Route path='/order/:id' element={<h1>Order page</h1>} />
          </Routes>
          <LocationDisplay />
        </MemoryRouter>
      </Provider>
    </HelmetProvider>
  );
  return store;
}

// For tests about the form: waits for the order list too, so it doesn't load
// after the test has finished
async function renderProfileAndOrders(options) {
  const store = renderProfile(options);
  await screen.findByRole('table');
  return store;
}

function type(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function update() {
  fireEvent.click(screen.getByRole('button', { name: 'Update' }));
}

function profileRequests() {
  return api.calls.filter((c) => c.path === '/api/users/profile');
}

let api;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

afterEach(() => {
  api?.restore();
});

describe('ProfileScreen form', () => {
  test('is filled in from the signed-in user, with empty password fields', async () => {
    api = serveProfile();
    await renderProfileAndOrders();

    expect(screen.getByLabelText('Name')).toHaveValue('Jane Doe');
    expect(screen.getByLabelText('Email Address')).toHaveValue('jane@example.com');
    expect(screen.getByLabelText('Password')).toHaveValue('');
    expect(screen.getByLabelText('Confirm Password')).toHaveValue('');
    expect(screen.getByLabelText('Current Password')).toHaveValue('');
  });

  test('requires a name and email, but not a new password', async () => {
    api = serveProfile();
    await renderProfileAndOrders();

    expect(screen.getByLabelText('Name')).toBeRequired();
    expect(screen.getByLabelText('Email Address')).toBeRequired();
    expect(screen.getByLabelText('Password')).not.toBeRequired();
    expect(screen.getByLabelText('Confirm Password')).not.toBeRequired();
    // Only needed to change the email or password, which the server checks
    expect(screen.getByLabelText('Current Password')).not.toBeRequired();
    expect(screen.getByLabelText('Current Password')).toHaveAccessibleDescription(
      'Needed to change your email or password'
    );
  });

  test('has autofill hints so password managers fill the current password in its own field only', async () => {
    api = serveProfile();
    await renderProfileAndOrders();

    expect(screen.getByLabelText('Name')).toHaveAttribute('autocomplete', 'name');
    expect(screen.getByLabelText('Email Address')).toHaveAttribute('autocomplete', 'email');
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.getByLabelText('Confirm Password')).toHaveAttribute(
      'autocomplete',
      'new-password'
    );
    expect(screen.getByLabelText('Current Password')).toHaveAttribute(
      'autocomplete',
      'current-password'
    );
  });

  test('states the rules for a new password', async () => {
    api = serveProfile();
    await renderProfileAndOrders();

    expect(screen.getByLabelText('Name')).toHaveAttribute('maxlength', '50');
    expect(screen.getByLabelText('Email Address')).toHaveAttribute('maxlength', '254');

    const password = screen.getByLabelText('Password');
    expect(password).toHaveAccessibleDescription('8 to 64 characters. Avoid common passwords');
    expect(password).toHaveAttribute('minlength', '8');
    expect(password).toHaveAttribute('maxlength', '64');
  });
});

describe('ProfileScreen update', () => {
  test('sends the new name and email, stores the updated user and confirms', async () => {
    api = serveProfile();
    const store = renderProfile();

    type('Name', 'Jane Smith');
    type('Email Address', 'jane.smith@example.com');
    type('Current Password', 'oldSecret1');
    update();

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Profile updated successfully'));
    expect(profileRequests()).toHaveLength(1);
    expect(profileRequests()[0].body).toEqual({
      name: 'Jane Smith',
      email: 'jane.smith@example.com',
      password: '',
      currentPassword: 'oldSecret1',
    });
    const updated = { _id: 'u1', name: 'Jane Smith', email: 'jane.smith@example.com', isAdmin: false };
    expect(store.getState().auth.userInfo).toEqual(updated);
    expect(JSON.parse(localStorage.getItem('userInfo'))).toEqual(updated);
    expect(screen.getByLabelText('Name')).toHaveValue('Jane Smith');
    expect(toast.error).not.toHaveBeenCalled();
  });

  test('shows the name and email as the server saved them', async () => {
    api = serveProfile({
      'PUT /api/users/profile': ({ body }) => ({
        body: { _id: 'u1', name: body.name.trim(), email: body.email.trim().toLowerCase(), isAdmin: false },
      }),
    });
    await renderProfileAndOrders();

    type('Name', '  Jane Smith ');
    type('Email Address', 'Jane.Smith@Example.com');
    update();

    await waitFor(() => expect(screen.getByLabelText('Email Address')).toHaveValue('jane.smith@example.com'));
    expect(screen.getByLabelText('Name')).toHaveValue('Jane Smith');
  });

  test('sends a new password and clears the password fields afterwards', async () => {
    api = serveProfile();
    renderProfile();

    type('Password', 'newSecret1');
    type('Confirm Password', 'newSecret1');
    type('Current Password', 'oldSecret1');
    update();

    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(profileRequests()[0].body.password).toBe('newSecret1');
    expect(profileRequests()[0].body.currentPassword).toBe('oldSecret1');
    await waitFor(() => expect(screen.getByLabelText('Password')).toHaveValue(''));
    expect(screen.getByLabelText('Confirm Password')).toHaveValue('');
    expect(screen.getByLabelText('Current Password')).toHaveValue('');
  });

  test('shows a wrong current password and keeps what was typed', async () => {
    api = serveProfile({
      'PUT /api/users/profile': { status: 400, body: { message: 'Current password is incorrect' } },
    });
    const store = renderProfile();

    type('Password', 'newSecret1');
    type('Confirm Password', 'newSecret1');
    type('Current Password', 'wrong');
    update();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Current password is incorrect'));
    expect(store.getState().auth.userInfo).toEqual(jane);
    expect(screen.getByLabelText('Current Password')).toHaveValue('wrong');
    expect(screen.getByLabelText('Password')).toHaveValue('newSecret1');
  });

  test('rejects mismatched passwords without sending anything', async () => {
    api = serveProfile();
    const store = await renderProfileAndOrders();

    type('Password', 'newSecret1');
    type('Confirm Password', 'newSecret2');
    update();

    expect(toast.error).toHaveBeenCalledWith('Passwords do not match');
    expect(profileRequests()).toHaveLength(0);
    expect(store.getState().auth.userInfo).toEqual(jane);
    // What was typed is kept so it can be corrected
    expect(screen.getByLabelText('Password')).toHaveValue('newSecret1');
  });

  test('disables Update while the change is being saved', async () => {
    let respond;
    api = serveProfile({
      'PUT /api/users/profile': () =>
        new Promise((resolve) => {
          respond = () => resolve({ body: jane });
        }),
    });
    renderProfile();

    update();

    await waitFor(() => expect(screen.getByRole('button', { name: 'Update' })).toBeDisabled());
    // The request reaches the fake server a moment after the button is disabled
    await waitFor(() => expect(respond).toBeTypeOf('function'));
    respond();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Update' })).toBeEnabled());
  });

  test("shows the server's message and keeps the stored user when the update is refused", async () => {
    api = serveProfile({
      'PUT /api/users/profile': { status: 400, body: { message: 'Email already in use' } },
    });
    const store = renderProfile();

    type('Email Address', 'taken@example.com');
    type('Password', 'newSecret1');
    type('Confirm Password', 'newSecret1');
    update();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Email already in use'));
    expect(toast.success).not.toHaveBeenCalled();
    expect(store.getState().auth.userInfo).toEqual(jane);
    expect(localStorage.getItem('userInfo')).toBeNull();
    // The form keeps what was typed so it can be corrected and resent
    expect(screen.getByLabelText('Email Address')).toHaveValue('taken@example.com');
    expect(screen.getByLabelText('Password')).toHaveValue('newSecret1');
  });

  test('reports a network failure', async () => {
    api = serveProfile({
      'PUT /api/users/profile': new TypeError('Failed to fetch'),
    });
    renderProfile();

    update();

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(NETWORK_ERROR_MESSAGE)
    );
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe('ProfileScreen orders', () => {
  test('lists each order with its date, total and status', async () => {
    api = serveProfile();
    renderProfile();

    const unpaidRow = (await screen.findByText('o1')).closest('tr');
    expect(within(unpaidRow).getByText('May 1, 2024')).toBeInTheDocument();
    expect(within(unpaidRow).getByText('$109.90')).toBeInTheDocument();
    expect(within(unpaidRow).getByTitle('Not paid')).toBeInTheDocument();
    expect(within(unpaidRow).getByTitle('Not delivered')).toBeInTheDocument();

    const deliveredRow = screen.getByText('o2').closest('tr');
    expect(within(deliveredRow).getByText('$25.00')).toBeInTheDocument();
    expect(within(deliveredRow).getByText('Apr 2, 2024')).toBeInTheDocument();
    expect(within(deliveredRow).getByText('Apr 5, 2024')).toBeInTheDocument();
    expect(within(deliveredRow).queryByTitle('Not paid')).not.toBeInTheDocument();
  });

  test('shows cancelled and expired orders, and a refund due', async () => {
    const closed = (id, closedReason, extra = {}) => ({
      ...unpaidOrder,
      _id: id,
      closedAt: '2024-05-03T10:00:00.000Z',
      closedReason,
      ...extra,
    });
    api = serveProfile({
      'GET /api/orders/mine': {
        body: [
          closed('o3', 'cancelled'),
          closed('o4', 'expired'),
          closed('o5', 'expired', { refundDue: true }),
        ],
      },
    });
    renderProfile();

    const cancelled = within((await screen.findByText('o3')).closest('tr'));
    expect(cancelled.getByText('Cancelled May 3, 2024')).toBeInTheDocument();
    expect(cancelled.queryByTitle('Not paid')).not.toBeInTheDocument();
    const expired = within(screen.getByText('o4').closest('tr'));
    expect(expired.getByText('Expired May 3, 2024')).toBeInTheDocument();
    const refund = within(screen.getByText('o5').closest('tr'));
    expect(refund.getByText('Refund due')).toBeInTheDocument();
  });

  test('shows a returned order, and that its payment is to be refunded', async () => {
    const returned = { ...deliveredOrder, returnedAt: '2024-04-09T10:00:00.000Z' };
    api = serveProfile({
      'GET /api/orders/mine': {
        body: [
          { ...returned, _id: 'o6', refundDue: true },
          { ...returned, _id: 'o7', isPaid: false, paidAt: undefined },
        ],
      },
    });
    renderProfile();

    const paid = within((await screen.findByText('o6')).closest('tr'));
    expect(paid.getByText('Refund due')).toBeInTheDocument();
    expect(paid.getByText('Returned Apr 9, 2024')).toBeInTheDocument();
    const unpaid = within(screen.getByText('o7').closest('tr'));
    expect(unpaid.getByTitle('Not paid')).toBeInTheDocument();
    expect(unpaid.getByText('Returned Apr 9, 2024')).toBeInTheDocument();
  });

  test('opens an order from its Details button', async () => {
    api = serveProfile();
    renderProfile();

    const row = (await screen.findByText('o2')).closest('tr');
    fireEvent.click(within(row).getByRole('button', { name: 'Details' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/order/o2');
  });

  test('says so when there are no orders yet', async () => {
    api = serveProfile({ 'GET /api/orders/mine': { body: [] } });
    renderProfile();

    expect(await screen.findByText('You have no orders yet')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  test("shows the server's message when orders cannot be loaded", async () => {
    api = serveProfile({
      'GET /api/orders/mine': { status: 500, body: { message: 'Database unavailable' } },
    });
    renderProfile();

    expect(await screen.findByText('Database unavailable')).toBeInTheDocument();
    // The profile form still works
    expect(screen.getByRole('button', { name: 'Update' })).toBeEnabled();
  });

  test('shows an error instead of crashing when the server cannot be reached', async () => {
    api = serveProfile({
      'GET /api/orders/mine': new TypeError('Failed to fetch'),
    });
    renderProfile();

    expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeInTheDocument();
  });
});
