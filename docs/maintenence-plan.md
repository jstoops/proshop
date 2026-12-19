# Maintenance plan

What has been done to secure and test ProShop, how it was done, and what to do
next. For the practical details needed to pick the work up in a new session
(environment quirks, commands, test helpers), see
[session-handoff.md](session-handoff.md).

## Where things stand

| | Tests | Coverage (lines / branches / functions) | CI minimum |
|---|---|---|---|
| Backend (`node --test`) | 134 | 99.3% / 96.6% / 100% | 99 / 96 / 100 |
| Frontend (Vitest, Vite) | 209 | 97.6% / 93.0% / 96.0% | 97 / 92 / 96 (statements 97), plus ESLint |
| Browser (Playwright) | 1 | full purchase, from browsing to paid | must pass |

- CI (`.github/workflows/ci.yml`) runs all three on every push and on pull
  requests to `main`, and fails if coverage drops below the minimums.
- `npm audit` is clean for both the backend and the frontend.

## What was done

Each line is one merged pull request.

| PR | Area | Summary |
|---|---|---|
| #3 | Security | Upgraded mongoose 7 → 9 to move the MongoDB driver past CVE-2026-126837 (SRV validation redirect). Mongoose 7 pinned a driver with no patched release. |
| #4 | Security | Fixed the remaining npm audit and Dependabot findings (backend and frontend) with in-range updates and `overrides`. |
| #5 | CI and authorization | Added CI with coverage minimums, and fixed four authorization gaps. (1) Shoppers could view or pay other shoppers' orders. (2) Anyone could upload files. (3) An upload with no file crashed the server. (4) A deleted user's token was still accepted. Malformed ids now return 404. |
| #6 | Money correctness | Order creation rejects bad quantities (a negative line could discount another), quantities above stock, duplicate lines and client-supplied names/images. Payments must be in USD (the PayPal order is created in the browser). Already-paid orders are rejected. Status codes are corrected (400/502 instead of 500). Search is matched literally. Partial product updates are safe. Review ratings must be 1–5. |
| #7 | Checkout pages | Tests for shipping, payment and place order. Fixed: product links went to `/product/undefined`; the page crashed when the server was unreachable; error toasts were passed objects; Place Order was never disabled for an empty cart. Sign-in now returns users to the page they started on, and only redirects within the site. |
| #8 | Order page | Tests including a stand-in for the PayPal SDK. Fixed: the page crashed when the server was unreachable; the PayPal order had no explicit currency; Mark As Delivered ignored failures; line totals weren't rounded. Paid and delivered dates are now readable. |
| #9 | Login and register | Tests for both pages. Fields are now required, and have autofill hints and a valid input type. |
| #10 | Product page | Tests for details, add to cart and reviews. Fixed: the review form didn't clear after posting; the sign-in link lost the product; the rating started at `0`; `row` was used instead of `rows`. |
| #11 | Admin pages | Tests for all five admin pages. Fixed: (1) create/delete/update failures were silently ignored, and User Edit reported success when the server had refused the change; (2) two pages crashed when the server was unreachable; (3) cancelling the image picker still sent an upload; (4) duplicate `id="image"`; (5) icon-only buttons had no accessible names. |
| #13 | Home page | Tests for the product grid, carousel, search and paging. Fixed: the heading used `class=`; an empty search or shop showed a blank page (now "No products found"). |
| #14 | Profile page | Tests for the profile form and My Orders. Fixed: password fields weren't cleared after an update; Update could be sent twice; fields had no `required`/autofill hints; status icons had no labels; totals weren't formatted; no message for a shopper with no orders. |
| #15 | Duplicate emails | Changing an email to one already in use (profile or admin user edit) returned a 500 with the raw database message. The error handler now maps MongoDB's duplicate key error (code 11000) to 400 "Email already in use". |
| #16 | Browser test | A Playwright test of a full purchase (register at checkout → shipping → place order → pay), against the built app, an in-memory MongoDB and a fake PayPal. Fixed the frontend build failing with `CI=true` (unused import) and the MongoDB binary cache in CI, which had never been saved. |
| #17 | Vite | Moved the frontend from react-scripts (unmaintained) to Vite and Vitest, clearing the last `npm audit` finding and the dev-server `allowedHosts` error. Added ESLint 10 (with `@eslint-react` and the hooks rules) as a CI step, since Vite doesn't lint; order item lists now use a stable `key`. Removed an invalid Bootstrap 5.3.0-alpha1 CSS rule that browsers ignored and Vite's minifier rejects. |

## Approach

The same loop was used for every area:

1. **Read the code first, then write tests for what it *should* do**, not for
   what it currently does. Several older tests had locked in buggy behaviour,
   for example asserting a 500 or a `null` user. Those were rewritten.
2. **Prove each test catches its bug.** Swap the original file back in with
   `git show HEAD:<path> > <path>`, run the tests, confirm the new ones fail,
   then restore the fix. Backend tests that need MongoDB only run in CI: push
   the tests in a commit without the fix, confirm CI fails on exactly the new
   tests, then push the fix (done in #15).
3. **Fix the smallest thing that makes the test pass.** Keep each fix in the
   area being tested, and list anything else found as a follow-up.
4. **Check the frontend still talks to the backend correctly.** For example,
   the frontend forms send numbers as strings (`"4"`), so the backend accepts
   numeric strings rather than breaking the forms.
5. **Ratchet coverage:** after each area, raise the CI minimums to the new
   level, rounded down, so coverage can only go up.
6. **One pull request per area.** The description covers what changed, which
   bugs were found, how the tests were verified, and any behaviour changes.

Principles behind the fixes:

- **Trust only the database for money.** Prices, names, images and stock come
  from the database, never from the client.
- **Check before acting.** Ownership, "already paid" and missing transaction
  ids are checked before PayPal is contacted.
- **Return 4xx for the client's mistakes** and 5xx only for the server's.
  Model validation errors map to 400.
- **Pages must not crash on a network failure.** Read errors as
  `err?.data?.message || err.error`, and `.unwrap()` every mutation whose
  failure must be reported.

## Next steps

In rough priority order:

### 1. Smaller follow-ups
- **Stock is never decremented** when an order is placed or paid, so the stock
  check added in #6 compares against the figure set by hand. Decide whether
  stock should go down on payment.
- **Date formats differ between pages.** The profile, admin order list and
  reviews show `2024-05-01` (a UTC date cut from the timestamp), while the order
  page uses `formatDateTime`. Consider using `utils/formatDate.js` everywhere.
- **Network errors show a technical message.** A network failure shows
  `TypeError: Failed to fetch`; a friendlier message could be shared across pages.
- **Page links reload the app.** `Paginate` uses plain `href`s rather than
  router links, so changing page (home and admin product list) reloads
  everything. Use `Link` (`as={Link}` on `Pagination.Item`).
- **Emails are case-sensitive.** `Jane@example.com` and `jane@example.com` can
  be two accounts, and signing in needs the exact case used at registration.
  Consider `lowercase: true, trim: true` on `User.email` (existing data would
  need a one-off migration and a duplicate check).
- **Order page amounts aren't formatted.** The order summary shows `$0` and
  `$27` for shipping and tax (raw numbers), while the place order page shows
  `$0.00` and `$27.00`. Format them as the profile page does since #14.
- **Effects that copy fetched data into form state.** The profile, product
  edit and user edit pages fill their forms with `setState` inside
  `useEffect`. Newer React lint rules flag this
  (`@eslint-react/set-state-in-effect`, off in `eslint.config.js`); the
  suggested fix is to key the form on the loaded record, or derive initial
  state from it.
- **Testing Library is on old majors** (`@testing-library/react` 13,
  `user-event` 13), kept as they were during the Vite move. Upgrading
  removes the `ReactDOMTestUtils.act` deprecation path.
- **`defaultProps` on function components** (`Message`, `Rating`, `Meta`)
  logs a deprecation warning in development; React 19 drops it. Use default
  parameters.
