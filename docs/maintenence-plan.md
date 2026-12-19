# Maintenance plan

What has been done to secure and test ProShop, how it was done, and what to do
next. For the practical details needed to pick the work up in a new session
(environment quirks, commands, test helpers), see
[session-handoff.md](session-handoff.md).

## Where things stand

| | Tests | Coverage (lines / branches / functions) | CI minimum |
|---|---|---|---|
| Backend (`node --test`) | 128 | 99.2% / 96.5% / 100% | 99 / 95 / 100 |
| Frontend (Jest, react-scripts) | 178 | 91.3% / 83.9% / 89.6% | 91 / 83 / 89 (statements 91) |

- CI (`.github/workflows/ci.yml`) runs both suites on every push and on pull
  requests to `main`, and fails if coverage drops below the minimums.
- `npm audit` is clean for the backend. The frontend has one remaining moderate
  finding, `glob` 7 inside react-scripts (see next steps).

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

## Approach

The same loop was used for every area:

1. **Read the code first, then write tests for what it *should* do**, not for
   what it currently does. Several older tests had locked in buggy behaviour,
   for example asserting a 500 or a `null` user. Those were rewritten.
2. **Prove each test catches its bug.** Swap the original file back in with
   `git show HEAD:<path> > <path>`, run the tests, confirm the new ones fail,
   then restore the fix. Tests that couldn't be run against the old code are
   noted in their PR (for example, backend tests that need MongoDB).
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

### 1. Home page tests (`frontend/src/screens/HomeScreen.jsx`, 0%)
- The product grid, search results (`/search/:keyword`, with Go Back) and paging
  (`/page/:n`, `/search/:keyword/page/:n`; check the request's `keyword` and
  `pageNumber`).
- The carousel shows only when not searching. `ProductCarousel` is already
  tested on its own.
- The server's error message, and a network failure.
- Known issue: the heading uses `class=` instead of `className=`, which makes
  React warn. Fix it with the tests.
- `Meta` needs `<HelmetProvider>` in the test render (see `ProductScreen.test.jsx`).

### 2. Profile page tests (`frontend/src/screens/ProfileScreen.jsx`, 0%)
- The form is pre-filled from `userInfo`. Updating name/email calls
  `PUT /api/users/profile`, updates the stored user and shows a success toast.
- Mismatched passwords are rejected before sending. The password fields should
  probably clear after a successful update; check and fix.
- The "My Orders" table shows the date, total, paid/delivered status (icons
  need `title` labels, as on the admin pages) and a Details link. Also test the
  error and network-failure states.
- Fields likely need `required` and `autoComplete`, as on the login/register pages.

### 3. Backend: email already in use returns 500
`PUT /api/users/profile` and the admin `PUT /api/users/:id` don't check for an
existing email. MongoDB's duplicate-key error (`E11000 ...`) reaches the error
handler as a 500, with the raw database message. Registration already checks
for this. Add a test first, then either check in the controllers or map error
code `11000` to 400 "Email already in use" in `errorMiddleware.js`. This pairs
naturally with the profile page tests.

### 4. Browser test of a full purchase (optional)
A single Playwright test: register → add to cart → checkout → order page, with
PayPal stubbed. Run it in CI against the built app and an in-memory MongoDB.

### 5. Move the frontend off react-scripts
react-scripts 5 is unmaintained. It is the source of the last `npm audit`
finding (`glob` 7, moderate, build tooling only), and of the dev-server error
"allowedHosts[0] should be a non-empty string" on machines without a LAN IP.
Moving to Vite (with Vitest) would fix both. The tests use Testing Library and
`mockApi`, so they should carry over with little change.

### 6. Smaller follow-ups
- **Stock is never decremented** when an order is placed or paid, so the stock
  check added in #6 compares against the figure set by hand. Decide whether
  stock should go down on payment.
- **Date formats differ between pages.** The profile, admin order list and
  reviews show `2024-05-01` (a UTC date cut from the timestamp), while the order
  page uses `formatDateTime`. Consider using `utils/formatDate.js` everywhere.
- **Network errors show a technical message.** A network failure shows
  `TypeError: Failed to fetch`; a friendlier message could be shared across pages.
