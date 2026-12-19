import * as webVitals from 'web-vitals';
import reportWebVitals from './reportWebVitals';

vi.mock('web-vitals', () => ({
  getCLS: vi.fn(),
  getFID: vi.fn(),
  getFCP: vi.fn(),
  getLCP: vi.fn(),
  getTTFB: vi.fn(),
}));

describe('reportWebVitals', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('ignores a missing or non-function callback', async () => {

    expect(reportWebVitals()).toBeUndefined();
    expect(reportWebVitals('not a function')).toBeUndefined();
    await Promise.resolve();

    expect(webVitals.getCLS).not.toHaveBeenCalled();
    expect(webVitals.getFID).not.toHaveBeenCalled();
    expect(webVitals.getFCP).not.toHaveBeenCalled();
    expect(webVitals.getLCP).not.toHaveBeenCalled();
    expect(webVitals.getTTFB).not.toHaveBeenCalled();
  });

  test('loads web-vitals and forwards the callback', async () => {
    const callback = vi.fn();

    await reportWebVitals(callback);

    expect(webVitals.getCLS).toHaveBeenCalledWith(callback);
    expect(webVitals.getFID).toHaveBeenCalledWith(callback);
    expect(webVitals.getFCP).toHaveBeenCalledWith(callback);
    expect(webVitals.getLCP).toHaveBeenCalledWith(callback);
    expect(webVitals.getTTFB).toHaveBeenCalledWith(callback);
  });
});