import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { toast } from 'react-toastify';
import { LocationDisplay, makeStore, mockApi } from '../../testUtils';
import OrderListScreen from './OrderListScreen';
import ProductEditScreen from './ProductEditScreen';
import ProductListScreen from './ProductListScreen';
import UserEditScreen from './UserEditScreen';
import UserListScreen from './UserListScreen';
import { NETWORK_ERROR_MESSAGE } from '../../utils/errorMessage';

vi.mock('react-toastify', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

const admin = { _id: 'a1', name: 'Ada Admin', email: 'ada@example.com', isAdmin: true };

function renderAdmin(route) {
  const store = makeStore({
    auth: { userInfo: admin },
    cart: { cartItems: [], shippingAddress: {}, paymentMethod: 'PayPal' },
  });
  render(
    <HelmetProvider>
      <Provider store={store}>
        <MemoryRouter initialEntries={[route]}>
          <Routes>
            <Route path='/admin/orderlist' element={<OrderListScreen />} />
            <Route path='/admin/productlist' element={<ProductListScreen />} />
            <Route path='/admin/productlist/:pageNumber' element={<ProductListScreen />} />
            <Route path='/admin/product/:id/edit' element={<ProductEditScreen />} />
            <Route path='/admin/userlist' element={<UserListScreen />} />
            <Route path='/admin/user/:id/edit' element={<UserEditScreen />} />
            <Route path='/order/:id' element={<h1>Order page</h1>} />
          </Routes>
          <LocationDisplay />
        </MemoryRouter>
      </Provider>
    </HelmetProvider>
  );
}

function location() {
  return screen.getByTestId('location').textContent;
}

function row(text) {
  return screen.getByRole('cell', { name: text }).closest('tr');
}

let api;
let confirmSpy;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => {
  api?.restore();
  confirmSpy.mockRestore();
});

describe('OrderListScreen', () => {
  const orders = [
    {
      _id: 'o1',
      user: { _id: 'u1', name: 'Jane Doe' },
      createdAt: '2024-05-01T09:00:00.000Z',
      totalPrice: 111.26,
      isPaid: true,
      paidAt: '2024-05-01T10:00:00.000Z',
      isDelivered: false,
    },
    {
      _id: 'o2',
      user: null, // the shopper's account was deleted
      createdAt: '2024-05-03T09:00:00.000Z',
      totalPrice: 20,
      isPaid: false,
      isDelivered: false,
    },
  ];

  test('lists every order with its customer, date, total, and status', async () => {
    api = mockApi({ 'GET /api/orders': { body: orders } });
    renderAdmin('/admin/orderlist');

    expect(await screen.findByRole('cell', { name: 'o1' })).toBeInTheDocument();
    const paid = within(row('o1'));
    expect(paid.getByText('Jane Doe')).toBeInTheDocument();
    // Placed and paid on the same day
    expect(paid.getAllByText('May 1, 2024', { selector: 'td' })).toHaveLength(2);
    expect(paid.getByText('$111.26')).toBeInTheDocument();
    expect(paid.getByTitle('Not delivered')).toBeInTheDocument();
    expect(paid.queryByTitle('Not paid')).not.toBeInTheDocument();

    const unpaid = within(row('o2'));
    expect(unpaid.getByTitle('Not paid')).toBeInTheDocument();
    expect(unpaid.getByTitle('Not delivered')).toBeInTheDocument();
  });

  test('shows a cancelled order as cancelled, not unpaid', async () => {
    api = mockApi({
      'GET /api/orders': {
        body: [
          {
            ...orders[1],
            closedAt: '2024-05-04T09:00:00.000Z',
            closedReason: 'cancelled',
          },
        ],
      },
    });
    renderAdmin('/admin/orderlist');

    expect(await screen.findByRole('cell', { name: 'o2' })).toBeInTheDocument();
    const cancelled = within(row('o2'));
    expect(cancelled.getByText('Cancelled May 4, 2024')).toBeInTheDocument();
    expect(cancelled.queryByTitle('Not paid')).not.toBeInTheDocument();
  });

  test('shows a returned order, with its refund due', async () => {
    api = mockApi({
      'GET /api/orders': {
        body: [
          {
            ...orders[0],
            isDelivered: true,
            deliveredAt: '2024-05-02T09:00:00.000Z',
            returnedAt: '2024-05-09T09:00:00.000Z',
            refundDue: true,
          },
        ],
      },
    });
    renderAdmin('/admin/orderlist');

    expect(await screen.findByRole('cell', { name: 'o1' })).toBeInTheDocument();
    const returned = within(row('o1'));
    expect(returned.getByText('Refund due')).toBeInTheDocument();
    expect(returned.getByText('Returned May 9, 2024')).toBeInTheDocument();
  });

  test('opens an order from its Details button', async () => {
    api = mockApi({ 'GET /api/orders': { body: orders } });
    renderAdmin('/admin/orderlist');

    fireEvent.click(within(await screen.findByRole('row', { name: /o1/ })).getByRole('button', { name: 'Details' }));

    expect(location()).toBe('/order/o1');
  });

  test("shows the server's message when orders can't be loaded", async () => {
    api = mockApi({
      'GET /api/orders': { status: 401, body: { message: 'Not authorized as an admin' } },
    });
    renderAdmin('/admin/orderlist');

    expect(await screen.findByText('Not authorized as an admin')).toBeInTheDocument();
  });
});

describe('ProductListScreen', () => {
  const page = (n, products) => ({ products, page: n, pages: 2 });
  const airpods = { _id: 'p1', name: 'Airpods', price: 89.99, category: 'Electronics', brand: 'Apple' };
  const camera = { _id: 'p2', name: 'Camera', price: 929.99, category: 'Electronics', brand: 'Canon' };

  function serveProducts(extra = {}) {
    return mockApi({
      'GET /api/products': ({ query }) => ({
        body: query.pageNumber === '2' ? page(2, [camera]) : page(1, [airpods]),
      }),
      ...extra,
    });
  }

  test('lists products with links to edit each one', async () => {
    api = serveProducts();
    renderAdmin('/admin/productlist');

    expect(await screen.findByRole('cell', { name: 'Airpods' })).toBeInTheDocument();
    const airpodsRow = within(row('Airpods'));
    expect(airpodsRow.getByText('$89.99')).toBeInTheDocument();
    expect(airpodsRow.getByText('Apple')).toBeInTheDocument();
    expect(airpodsRow.getByRole('button', { name: 'Edit Airpods' })).toHaveAttribute(
      'href',
      '/admin/product/p1/edit'
    );
  });

  test('loads the page in the address and links to the other pages', async () => {
    api = serveProducts();
    renderAdmin('/admin/productlist/2');

    expect(await screen.findByRole('cell', { name: 'Camera' })).toBeInTheDocument();
    expect(api.calls[0].query).toEqual({ pageNumber: '2' });
    await waitFor(() => expect(document.title).toBe('Products, Page 2 - JDSCraft'));
    expect(screen.getByRole('link', { name: '1' })).toHaveAttribute('href', '/admin/productlist/1');
  });

  test('changes page inside the app, without reloading it', async () => {
    api = serveProducts();
    renderAdmin('/admin/productlist/2');

    await screen.findByRole('cell', { name: 'Camera' });
    fireEvent.click(screen.getByRole('link', { name: '1' }));

    expect(location()).toBe('/admin/productlist/1');
    await waitFor(() => expect(api.calls).toHaveLength(2));
    expect(api.calls[1].query).toEqual({ pageNumber: '1' });
  });

  test('creates a sample product after confirming, then reloads the list', async () => {
    api = serveProducts({ 'POST /api/products': { status: 201, body: { _id: 'p3' } } });
    renderAdmin('/admin/productlist');
    await screen.findByRole('cell', { name: 'Airpods' });

    fireEvent.click(screen.getByRole('button', { name: /create product/i }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Product created'));
    expect(confirmSpy).toHaveBeenCalled();
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(1);
    await waitFor(() =>
      expect(api.calls.filter((c) => c.method === 'GET').length).toBeGreaterThan(1)
    );
  });

  test('creates nothing when the confirmation is cancelled', async () => {
    confirmSpy.mockReturnValue(false);
    api = serveProducts();
    renderAdmin('/admin/productlist');
    await screen.findByRole('cell', { name: 'Airpods' });

    fireEvent.click(screen.getByRole('button', { name: /create product/i }));

    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0);
  });

  test('reports a failure to create a product instead of ignoring it', async () => {
    api = serveProducts({
      'POST /api/products': { status: 500, body: { message: 'Database unavailable' } },
    });
    renderAdmin('/admin/productlist');
    await screen.findByRole('cell', { name: 'Airpods' });

    fireEvent.click(screen.getByRole('button', { name: /create product/i }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Database unavailable'));
    expect(toast.success).not.toHaveBeenCalled();
  });

  test('deletes a product after confirming', async () => {
    api = serveProducts({ 'DELETE /api/products/p1': { body: { message: 'Product removed' } } });
    renderAdmin('/admin/productlist');

    fireEvent.click(await screen.findByRole('button', { name: 'Delete Airpods' }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Product deleted'));
    expect(api.calls.some((c) => c.method === 'DELETE' && c.path === '/api/products/p1')).toBe(true);
  });

  test('deletes nothing when the confirmation is cancelled', async () => {
    confirmSpy.mockReturnValue(false);
    api = serveProducts();
    renderAdmin('/admin/productlist');

    fireEvent.click(await screen.findByRole('button', { name: 'Delete Airpods' }));

    expect(api.calls.some((c) => c.method === 'DELETE')).toBe(false);
  });

  test('reports a failed delete instead of ignoring it', async () => {
    api = serveProducts({
      'DELETE /api/products/p1': { status: 404, body: { message: 'Product not found' } },
    });
    renderAdmin('/admin/productlist');

    fireEvent.click(await screen.findByRole('button', { name: 'Delete Airpods' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Product not found'));
    expect(toast.success).not.toHaveBeenCalled();
  });

  test('shows an error instead of crashing when the server cannot be reached', async () => {
    api = mockApi({ 'GET /api/products': new TypeError('Failed to fetch') });
    renderAdmin('/admin/productlist');

    expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeInTheDocument();
  });
});

describe('ProductEditScreen', () => {
  const product = {
    _id: 'p1',
    name: 'Airpods',
    price: 89.99,
    image: '/images/airpods.jpg',
    brand: 'Apple',
    category: 'Electronics',
    countInStock: 10,
    description: 'Bluetooth',
  };

  function serveProduct(extra = {}) {
    return mockApi({ 'GET /api/products/p1': { body: product }, ...extra });
  }

  function type(label, value) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }

  function chooseFile(files) {
    fireEvent.change(screen.getByLabelText('Choose image file'), { target: { files } });
  }

  test('fills the form with the current product', async () => {
    api = serveProduct();
    renderAdmin('/admin/product/p1/edit');

    expect(await screen.findByDisplayValue('Airpods')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveAttribute('type', 'text');
    expect(screen.getByLabelText('Price')).toHaveValue(89.99);
    expect(screen.getByLabelText('Image')).toHaveValue('/images/airpods.jpg');
    expect(screen.getByLabelText('Brand')).toHaveValue('Apple');
    expect(screen.getByLabelText('Count In Stock')).toHaveValue(10);
    expect(screen.getByLabelText('Category')).toHaveValue('Electronics');
    expect(screen.getByLabelText('Description')).toHaveValue('Bluetooth');
  });

  test('limits each text field to the length the server accepts', async () => {
    api = serveProduct();
    renderAdmin('/admin/product/p1/edit');
    await screen.findByDisplayValue('Airpods');

    for (const [label, max] of [
      ['Name', 200],
      ['Image', 500],
      ['Brand', 100],
      ['Category', 100],
      ['Description', 5000],
    ]) {
      expect(screen.getByLabelText(label)).toHaveAttribute('maxlength', String(max));
    }
  });

  test('saves the changes and returns to the product list', async () => {
    api = serveProduct({ 'PUT /api/products/p1': ({ body }) => ({ body: { ...product, ...body } }) });
    renderAdmin('/admin/product/p1/edit');
    await screen.findByDisplayValue('Airpods');

    type('Name', 'Airpods Pro');
    type('Price', '199.99');
    type('Count In Stock', '4');
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));

    await waitFor(() => expect(location()).toBe('/admin/productlist'));
    expect(toast.success).toHaveBeenCalledWith('Product updated');
    const put = api.calls.find((c) => c.method === 'PUT');
    expect(put.body).toMatchObject({
      name: 'Airpods Pro',
      price: '199.99',
      countInStock: '4',
      brand: 'Apple',
      image: '/images/airpods.jpg',
    });
  });

  test("shows the server's reason and stays when a change is refused", async () => {
    api = serveProduct({
      'PUT /api/products/p1': {
        status: 400,
        body: { message: 'Price must be a number of at least 0' },
      },
    });
    renderAdmin('/admin/product/p1/edit');
    await screen.findByDisplayValue('Airpods');

    type('Price', '-5');
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Price must be a number of at least 0')
    );
    expect(location()).toBe('/admin/product/p1/edit');
  });

  test('uploads an image and puts its path in the form', async () => {
    api = serveProduct({
      'POST /api/upload': {
        body: { message: 'Image uploaded successfully', image: '/uploads/image-1.png' },
      },
    });
    renderAdmin('/admin/product/p1/edit');
    await screen.findByDisplayValue('Airpods');

    chooseFile([new File(['png'], 'new.png', { type: 'image/png' })]);

    await waitFor(() =>
      expect(screen.getByLabelText('Image')).toHaveValue('/uploads/image-1.png')
    );
    expect(toast.success).toHaveBeenCalledWith('Image uploaded successfully');
    expect(api.calls.some((c) => c.method === 'POST' && c.path === '/api/upload')).toBe(true);
  });

  test('keeps the old image when an upload is refused', async () => {
    api = serveProduct({
      'POST /api/upload': { status: 400, body: { message: 'Images only!' } },
    });
    renderAdmin('/admin/product/p1/edit');
    await screen.findByDisplayValue('Airpods');

    chooseFile([new File(['txt'], 'notes.txt', { type: 'text/plain' })]);

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Images only!'));
    expect(screen.getByLabelText('Image')).toHaveValue('/images/airpods.jpg');
  });

  test('refuses an image over 2 MB without sending it', async () => {
    api = serveProduct();
    renderAdmin('/admin/product/p1/edit');
    await screen.findByDisplayValue('Airpods');

    const large = new File(['png'], 'large.png', { type: 'image/png' });
    Object.defineProperty(large, 'size', { value: 2 * 1024 * 1024 + 1 });
    chooseFile([large]);

    expect(toast.error).toHaveBeenCalledWith('Images can be at most 2 MB');
    expect(api.calls.some((c) => c.path === '/api/upload')).toBe(false);
    expect(screen.getByLabelText('Image')).toHaveValue('/images/airpods.jpg');
  });

  test('takes an image of exactly 2 MB', async () => {
    api = serveProduct({
      'POST /api/upload': {
        body: { message: 'Image uploaded successfully', image: '/uploads/image-2.png' },
      },
    });
    renderAdmin('/admin/product/p1/edit');
    await screen.findByDisplayValue('Airpods');

    const largest = new File(['png'], 'largest.png', { type: 'image/png' });
    Object.defineProperty(largest, 'size', { value: 2 * 1024 * 1024 });
    chooseFile([largest]);

    await waitFor(() =>
      expect(screen.getByLabelText('Image')).toHaveValue('/uploads/image-2.png')
    );
  });

  test('sends nothing when the file picker is cancelled', async () => {
    api = serveProduct();
    renderAdmin('/admin/product/p1/edit');
    await screen.findByDisplayValue('Airpods');

    chooseFile([]);

    expect(api.calls.some((c) => c.path === '/api/upload')).toBe(false);
    expect(toast.error).not.toHaveBeenCalled();
  });

  test('shows an error instead of crashing when the server cannot be reached', async () => {
    api = mockApi({ 'GET /api/products/p1': new TypeError('Failed to fetch') });
    renderAdmin('/admin/product/p1/edit');

    expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeInTheDocument();
  });

  test('links back to the product list', async () => {
    api = serveProduct();
    renderAdmin('/admin/product/p1/edit');

    expect(screen.getByRole('link', { name: 'Go Back' })).toHaveAttribute('href', '/admin/productlist');
  });
});

describe('UserListScreen', () => {
  const users = [
    { _id: 'a1', name: 'Ada Admin', email: 'ada@example.com', isAdmin: true },
    { _id: 'u1', name: 'Jane Doe', email: 'jane@example.com', isAdmin: false },
  ];

  function serveUsers(extra = {}) {
    return mockApi({ 'GET /api/users': { body: users }, ...extra });
  }

  test('lists users, marks admins, and only offers edit or delete for shoppers', async () => {
    api = serveUsers();
    renderAdmin('/admin/userlist');

    expect(await screen.findByRole('cell', { name: 'Jane Doe' })).toBeInTheDocument();
    const jane = within(row('Jane Doe'));
    expect(jane.getByRole('link', { name: 'jane@example.com' })).toHaveAttribute(
      'href',
      'mailto:jane@example.com'
    );
    expect(jane.getByTitle('Not an admin')).toBeInTheDocument();
    expect(jane.getByRole('button', { name: 'Edit Jane Doe' })).toHaveAttribute(
      'href',
      '/admin/user/u1/edit'
    );
    expect(jane.getByRole('button', { name: 'Delete Jane Doe' })).toBeInTheDocument();

    const ada = within(row('Ada Admin'));
    expect(ada.getByTitle('Admin')).toBeInTheDocument();
    expect(ada.queryByRole('button')).not.toBeInTheDocument();
  });

  test('deletes a shopper after confirming, then reloads the list', async () => {
    api = serveUsers({ 'DELETE /api/users/u1': { body: { message: 'User removed' } } });
    renderAdmin('/admin/userlist');

    fireEvent.click(await screen.findByRole('button', { name: 'Delete Jane Doe' }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('User deleted'));
    expect(api.calls.some((c) => c.method === 'DELETE' && c.path === '/api/users/u1')).toBe(true);
    await waitFor(() =>
      expect(api.calls.filter((c) => c.method === 'GET').length).toBeGreaterThan(1)
    );
  });

  test('deletes nothing when the confirmation is cancelled', async () => {
    confirmSpy.mockReturnValue(false);
    api = serveUsers();
    renderAdmin('/admin/userlist');

    fireEvent.click(await screen.findByRole('button', { name: 'Delete Jane Doe' }));

    expect(api.calls.some((c) => c.method === 'DELETE')).toBe(false);
  });

  test('reports a refused delete instead of ignoring it', async () => {
    api = serveUsers({
      'DELETE /api/users/u1': { status: 400, body: { message: 'Can not delete admin user' } },
    });
    renderAdmin('/admin/userlist');

    fireEvent.click(await screen.findByRole('button', { name: 'Delete Jane Doe' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Can not delete admin user'));
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe('UserEditScreen', () => {
  const jane = { _id: 'u1', name: 'Jane Doe', email: 'jane@example.com', isAdmin: false };

  function serveUser(extra = {}) {
    return mockApi({ 'GET /api/users/u1': { body: jane }, ...extra });
  }

  test('fills the form with the current user', async () => {
    api = serveUser();
    renderAdmin('/admin/user/u1/edit');

    expect(await screen.findByDisplayValue('Jane Doe')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveAttribute('type', 'text');
    expect(screen.getByLabelText('Email Address')).toHaveValue('jane@example.com');
    expect(screen.getByLabelText('Is Admin')).not.toBeChecked();
  });

  test('limits the name and email to the length the server accepts', async () => {
    api = serveUser();
    renderAdmin('/admin/user/u1/edit');
    await screen.findByDisplayValue('Jane Doe');

    expect(screen.getByLabelText('Name')).toHaveAttribute('maxlength', '50');
    expect(screen.getByLabelText('Email Address')).toHaveAttribute('maxlength', '254');
  });

  test('saves the changes and returns to the user list', async () => {
    api = serveUser({ 'PUT /api/users/u1': ({ body }) => ({ body: { ...jane, ...body } }) });
    renderAdmin('/admin/user/u1/edit');
    await screen.findByDisplayValue('Jane Doe');

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Jane Smith' } });
    fireEvent.click(screen.getByLabelText('Is Admin'));
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));

    await waitFor(() => expect(location()).toBe('/admin/userlist'));
    expect(toast.success).toHaveBeenCalledWith('User updated');
    const put = api.calls.find((c) => c.method === 'PUT');
    expect(put.body).toMatchObject({
      name: 'Jane Smith',
      email: 'jane@example.com',
      isAdmin: true,
    });
  });

  test('stays and reports the reason when the server refuses the change', async () => {
    api = serveUser({
      'PUT /api/users/u1': { status: 400, body: { message: 'Email already in use' } },
    });
    renderAdmin('/admin/user/u1/edit');
    await screen.findByDisplayValue('Jane Doe');

    fireEvent.click(screen.getByRole('button', { name: 'Update' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Email already in use'));
    expect(toast.success).not.toHaveBeenCalled();
    expect(location()).toBe('/admin/user/u1/edit');
  });

  test("shows the server's message for a missing user", async () => {
    api = serveUser({
      'GET /api/users/u1': { status: 404, body: { message: 'User not found' } },
    });
    renderAdmin('/admin/user/u1/edit');

    expect(await screen.findByText('User not found')).toBeInTheDocument();
  });
});
