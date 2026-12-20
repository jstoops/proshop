import helmet from 'helmet';

const PAYPAL = ['https://*.paypal.com', 'https://*.paypalobjects.com'];

/**
 * Tells browsers what the shop's pages may do: run only its own scripts and
 * PayPal's, and never be shown inside another site. Anything else a page is to
 * load from another site has to be added here.
 *
 * Browsers log one blocked inline script on the order page. It is from the
 * placeholder PayPal shows while its buttons load, which work without it.
 */
export default helmet({
  contentSecurityPolicy: {
    directives: {
      'script-src': ["'self'", ...PAYPAL],
      'connect-src': ["'self'", ...PAYPAL],
      'frame-src': PAYPAL,
      // Admins can give a product an image from any site
      'img-src': ["'self'", 'data:', 'https:'],
      'frame-ancestors': ["'none'"],
      // Would break the production build on http://localhost in some browsers
      'upgrade-insecure-requests': null,
    },
  },
  // PayPal's payment window reports back to the page that opened it
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  // This site only: others on the same domain may not use HTTPS
  strictTransportSecurity: { includeSubDomains: false },
  xFrameOptions: { action: 'deny' },
});
