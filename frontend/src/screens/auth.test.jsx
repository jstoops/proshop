import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { toast } from 'react-toastify';
import { LocationDisplay, makeStore, mockApi } from '../testUtils';
import LoginScreen from './LoginScreen';
import RegisterScreen from './RegisterScreen';
import { NETWORK_ERROR_MESSAGE } from '../utils/errorMessage';

vi.mock('react-toastify', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

const jane = { _id: 'u1', name: 'Jane Doe', email: 'jane@example.com', isAdmin: false };

function renderAuth(route, { userInfo = null } = {}) {
  const store = makeStore({
    auth: { userInfo },
    cart: { cartItems: [], shippingAddress: {}, paymentMethod: 'PayPal' },
  });
  render(
    <HelmetProvider>
      <Provider store={store}>
        <MemoryRouter initialEntries={[route]}>
          <Routes>
            <Route path='/' element={<h1>Home page</h1>} />
            <Route path='/shipping' element={<h1>Shipping page</h1>} />
            <Route path='/login' element={<LoginScreen />} />
            <Route path='/register' element={<RegisterScreen />} />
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

function type(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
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

describe('LoginScreen', () => {
  function signIn(email = 'jane@example.com', password = 'password123') {
    type('Email Address', email);
    type('Password', password);
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
  }

  test('marks both fields as required and helps password managers', () => {
    renderAuth('/login');

    expect(screen.getByLabelText('Email Address')).toBeRequired();
    expect(screen.getByLabelText('Email Address')).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText('Email Address')).toHaveAttribute('autocomplete', 'email');
    expect(screen.getByLabelText('Password')).toBeRequired();
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Password')).toHaveAttribute(
      'autocomplete',
      'current-password'
    );
  });

  test('signs in, remembers the user, and goes home', async () => {
    api = mockApi({ 'POST /api/users/auth': { body: jane } });
    const store = renderAuth('/login');

    signIn();

    await waitFor(() => expect(location()).toBe('/'));
    expect(api.calls[0].body).toEqual({
      email: 'jane@example.com',
      password: 'password123',
    });
    expect(store.getState().auth.userInfo).toEqual(jane);
    expect(JSON.parse(localStorage.getItem('userInfo'))).toEqual(jane);
  });

  test('goes to the redirect after signing in', async () => {
    api = mockApi({ 'POST /api/users/auth': { body: jane } });
    renderAuth('/login?redirect=%2Fshipping');

    signIn();

    await waitFor(() => expect(location()).toBe('/shipping'));
  });

  test("shows the server's message and stays signed out on a wrong password", async () => {
    api = mockApi({
      'POST /api/users/auth': {
        status: 401,
        body: { message: 'Invalid email or password' },
      },
    });
    const store = renderAuth('/login');

    signIn('jane@example.com', 'wrong');

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Invalid email or password')
    );
    expect(location()).toBe('/login');
    expect(store.getState().auth.userInfo).toBeNull();
    expect(localStorage.getItem('userInfo')).toBeNull();
    // The email stays filled in so the shopper only retypes the password
    expect(screen.getByLabelText('Email Address')).toHaveValue('jane@example.com');
  });

  test('reports a network failure', async () => {
    api = mockApi({ 'POST /api/users/auth': new TypeError('Failed to fetch') });
    renderAuth('/login');

    signIn();

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][0]).toBe(NETWORK_ERROR_MESSAGE);
    expect(location()).toBe('/login');
  });

  test('disables the button while signing in, so it is not sent twice', async () => {
    let respond;
    api = mockApi({
      'POST /api/users/auth': () =>
        new Promise((resolve) => {
          respond = () => resolve({ body: jane });
        }),
    });
    renderAuth('/login');

    signIn();

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Sign In' })).toBeDisabled()
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));

    // The request reaches the fake server a moment after the button is disabled
    await waitFor(() => expect(respond).toBeTypeOf('function'));
    // Only one, so the second click sent nothing
    expect(api.calls).toHaveLength(1);
    respond();
    await waitFor(() => expect(location()).toBe('/'));
  });

  test('sends an already signed-in user on to the redirect', () => {
    renderAuth('/login?redirect=%2Fshipping', { userInfo: jane });

    expect(location()).toBe('/shipping');
  });

  test('links to registration, keeping the redirect', () => {
    renderAuth('/login?redirect=%2Fshipping');

    fireEvent.click(screen.getByRole('link', { name: 'Register' }));

    expect(location()).toBe('/register?redirect=%2Fshipping');
    expect(screen.getByRole('heading', { name: 'Register' })).toBeInTheDocument();
  });
});

describe('RegisterScreen', () => {
  function fillIn({
    name = 'Jane Doe',
    email = 'jane@example.com',
    password = 'password123',
    confirmPassword = password,
  } = {}) {
    type('Name', name);
    type('Email Address', email);
    type('Password', password);
    type('Confirm Password', confirmPassword);
  }

  function submit() {
    fireEvent.click(screen.getByRole('button', { name: 'Register' }));
  }

  test('marks every field as required, with the right input types', () => {
    renderAuth('/register');

    expect(screen.getByLabelText('Name')).toBeRequired();
    expect(screen.getByLabelText('Name')).toHaveAttribute('type', 'text');
    expect(screen.getByLabelText('Name')).toHaveAttribute('autocomplete', 'name');
    expect(screen.getByLabelText('Email Address')).toBeRequired();
    expect(screen.getByLabelText('Email Address')).toHaveAttribute('autocomplete', 'email');
    for (const label of ['Password', 'Confirm Password']) {
      expect(screen.getByLabelText(label)).toBeRequired();
      expect(screen.getByLabelText(label)).toHaveAttribute('type', 'password');
      expect(screen.getByLabelText(label)).toHaveAttribute('autocomplete', 'new-password');
    }
  });

  test("states the password rules, which the browser checks before the server's", () => {
    renderAuth('/register');

    expect(screen.getByLabelText('Name')).toHaveAttribute('maxlength', '50');
    expect(screen.getByLabelText('Email Address')).toHaveAttribute('maxlength', '254');

    const password = screen.getByLabelText('Password');
    expect(password).toHaveAccessibleDescription('8 to 64 characters. Avoid common passwords');
    expect(password).toHaveAttribute('minlength', '8');
    expect(password).toHaveAttribute('maxlength', '64');
  });

  test('creates the account, signs the user in, and goes home', async () => {
    api = mockApi({ 'POST /api/users': { status: 201, body: jane } });
    const store = renderAuth('/register');

    fillIn();
    submit();

    await waitFor(() => expect(location()).toBe('/'));
    // The confirmation is checked here and never sent
    expect(api.calls[0].body).toEqual({
      name: 'Jane Doe',
      email: 'jane@example.com',
      password: 'password123',
    });
    expect(store.getState().auth.userInfo).toEqual(jane);
    expect(JSON.parse(localStorage.getItem('userInfo'))).toEqual(jane);
  });

  test('goes to the redirect after registering', async () => {
    api = mockApi({ 'POST /api/users': { status: 201, body: jane } });
    renderAuth('/register?redirect=%2Fshipping');

    fillIn();
    submit();

    await waitFor(() => expect(location()).toBe('/shipping'));
  });

  test('stops before sending anything when the passwords differ', () => {
    renderAuth('/register');

    fillIn({ password: 'password123', confirmPassword: 'password124' });
    submit();

    expect(toast.error).toHaveBeenCalledWith('Passwords do not match');
    expect(api.calls).toHaveLength(0);
    expect(location()).toBe('/register');
  });

  test("shows the server's message when the email is taken", async () => {
    api = mockApi({
      'POST /api/users': { status: 400, body: { message: 'User already exists' } },
    });
    const store = renderAuth('/register');

    fillIn();
    submit();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('User already exists'));
    expect(location()).toBe('/register');
    expect(store.getState().auth.userInfo).toBeNull();
  });

  test('sends an already signed-in user on to the redirect', () => {
    renderAuth('/register?redirect=%2Fshipping', { userInfo: jane });

    expect(location()).toBe('/shipping');
  });

  test('links to sign-in, keeping the redirect', () => {
    renderAuth('/register?redirect=%2Fshipping');

    fireEvent.click(screen.getByRole('link', { name: 'Login' }));

    expect(location()).toBe('/login?redirect=%2Fshipping');
    expect(screen.getByRole('heading', { name: 'Sign In' })).toBeInTheDocument();
  });
});
