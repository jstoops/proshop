import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ProductCarousel from './ProductCarousel';
import { NETWORK_ERROR_MESSAGE } from '../utils/errorMessage';
import { useGetTopProductsQuery } from '../slices/productsApiSlice';

vi.mock('../slices/productsApiSlice', () => ({
  useGetTopProductsQuery: vi.fn(),
}));

describe('ProductCarousel', () => {
  test('renders nothing while the top products are loading', () => {
    useGetTopProductsQuery.mockReturnValue({ isLoading: true });
    const { container } = render(
      <MemoryRouter>
        <ProductCarousel />
      </MemoryRouter>
    );
    expect(container).toBeEmptyDOMElement();
  });

  test('shows the request error', () => {
    useGetTopProductsQuery.mockReturnValue({
      isLoading: false,
      error: { data: { message: 'Could not load products' } },
    });

    render(
      <MemoryRouter>
        <ProductCarousel />
      </MemoryRouter>
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Could not load products');
  });

  test('shows a readable message, not the technical one, when the server cannot be reached', () => {
    useGetTopProductsQuery.mockReturnValue({
      isLoading: false,
      error: { status: 'FETCH_ERROR', error: 'TypeError: Failed to fetch' },
    });

    render(
      <MemoryRouter>
        <ProductCarousel />
      </MemoryRouter>
    );

    expect(screen.getByRole('alert')).toHaveTextContent(NETWORK_ERROR_MESSAGE);
  });

  test('links each top product to its page', () => {
    useGetTopProductsQuery.mockReturnValue({
      isLoading: false,
      data: [
        { _id: 'p1', name: 'Phone', image: '/images/phone.jpg', price: 100 },
        { _id: 'p2', name: 'Camera', image: '/images/camera.jpg', price: 50 },
      ],
    });

    render(
      <MemoryRouter>
        <ProductCarousel />
      </MemoryRouter>
    );

    expect(screen.getAllByRole('link', { name: /phone/i })[0]).toHaveAttribute(
      'href',
      '/product/p1'
    );
    expect(screen.getAllByRole('img', { name: 'Camera' })[0]).toHaveAttribute(
      'src',
      '/images/camera.jpg'
    );
    expect(screen.getAllByText(/\$50/)[0]).toBeInTheDocument();
  });

  test("moves only when asked to, so that there's time to read each product", async () => {
    useGetTopProductsQuery.mockReturnValue({
      isLoading: false,
      data: [
        { _id: 'p1', name: 'Phone', image: '/images/phone.jpg', price: 100 },
        { _id: 'p2', name: 'Camera', image: '/images/camera.jpg', price: 50 },
      ],
    });
    vi.useFakeTimers();
    try {
      const { container } = render(
        <MemoryRouter>
          <ProductCarousel />
        </MemoryRouter>
      );
      const shown = () => container.querySelector('.carousel-item.active');

      // Looked at every second: two products could be back at the first by the end
      for (let second = 0; second < 20; second += 1) {
        await act(() => vi.advanceTimersByTimeAsync(1_000));
        expect(shown()).toHaveTextContent('Phone');
      }

      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      await act(() => vi.advanceTimersByTimeAsync(2_000));
      expect(shown()).toHaveTextContent('Camera');
    } finally {
      vi.useRealTimers();
    }
  });
});
