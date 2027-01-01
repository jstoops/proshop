# Release notes

What changed in ProShop, newest first, one entry per merged pull request.
Pull requests that only changed documentation aren't listed. The
[maintenance plan](maintenance-plan.md) has the approach and what's next.

**Adding to them:** when a pull request is merged, add its entries under
"Unreleased", in the section that fits, with a link to the pull request. When a
release goes to production, rename "Unreleased" to its version, date and commit,
and start a new "Unreleased" above it.

## Unreleased

Merged 2026-12-19 to 2026-12-31 ([#3](https://github.com/jstoops/proshop/pull/3)
to [#66](https://github.com/jstoops/proshop/pull/66)). Nothing has been released
to production yet: there is no production database.

### Before deploying

- **Unpaid orders expire** after `UNPAID_ORDER_HOURS` (24 when unset; the server
  won't start with a value outside 1 to 100000). Older unpaid orders expire on the
  first start: on QA, the 5 demo orders from 2024, which give no stock back.
  ([#52](https://github.com/jstoops/proshop/pull/52))
- **Choose where uploaded images are kept,** and set `IMAGE_STORAGE`: `mongodb`
  (the default) or `disk`, with `UPLOADS_DIR` the disk's folder. The server won't
  start with any other value, or with a folder it can't write to. Images aren't
  moved when it changes, so choose before production has any. See "Where
  production keeps images" in the [runbook](runbook.md). Afterwards, upload again
  the images of products given one before this change.
  ([#50](https://github.com/jstoops/proshop/pull/50))
- **Anyone signed in is signed out the first time they change something,** and
  signs in again: their page has no CSRF token yet. Reading pages isn't affected.
  ([#51](https://github.com/jstoops/proshop/pull/51))
- **Node.js 24.** `engines` in `package.json` sets `24.x`, so Render installs the
  newest Node.js 24 release on each deploy, and CI uses the same.
  ([#41](https://github.com/jstoops/proshop/pull/41))
- **`PROXY_HOPS` is required in production:** the number of proxies in front of
  the app, `3` on Render. The server won't start without it.
  ([#31](https://github.com/jstoops/proshop/pull/31))
- **`JWT_SECRET` is required, and in production must be at least 32 bytes.** The
  server won't start otherwise. Changing it signs everyone out.
  ([#39](https://github.com/jstoops/proshop/pull/39))
- **The server builds its indexes before it starts, and stops if one fails.** A
  PayPal transaction may now pay for one order only (a unique index), so a
  database with two orders paid by the same transaction must be fixed first.
  ([#32](https://github.com/jstoops/proshop/pull/32))
- **Emails are stored in lowercase.** For a database with accounts from before
  this change, run `npm run data:lowercase-emails` (with `--dry-run` first). The QA
  database needed no changes. ([#21](https://github.com/jstoops/proshop/pull/21))
- **`npm run data:import` gives the demo accounts random passwords,** which it
  prints once. ([#40](https://github.com/jstoops/proshop/pull/40))

### Security

- **PayPal transaction ids are checked** before the server asks PayPal about them.
  Found by CodeQL. ([#60](https://github.com/jstoops/proshop/pull/60))
- **Order requests are rate-limited:** one address can make 600 in 15 minutes,
  since each reads the database and closes expired orders. Found by CodeQL on
  [#52](https://github.com/jstoops/proshop/pull/52).
  ([#52](https://github.com/jstoops/proshop/pull/52))
- **Uploads must be PNG, JPEG or WebP images by their contents,** not just their
  name, are at most 2 MB, and are served with the type their contents show. One
  address may send 30 uploads in 15 minutes.
  ([#50](https://github.com/jstoops/proshop/pull/50))
- **Changes made with the session cookie need its CSRF token** as well, which
  only the shop's pages have: a signature of the session, sent in `X-CSRF-Token`.
  Signing in, registering and signing out don't. ([#51](https://github.com/jstoops/proshop/pull/51))
- **Orders:** shoppers can no longer view or pay other shoppers' orders.
  ([#5](https://github.com/jstoops/proshop/pull/5))
- **Uploads:** only admins can upload images. An upload without a file no longer
  crashes the server. ([#5](https://github.com/jstoops/proshop/pull/5))
- **Deleted accounts:** a deleted user's sign-in is no longer accepted.
  ([#5](https://github.com/jstoops/proshop/pull/5))
- **Prices come from the database only.** Orders refuse negative quantities (a
  negative line could discount another), quantities above stock, duplicate lines,
  and names or images sent by the browser.
  ([#6](https://github.com/jstoops/proshop/pull/6))
- **Payments:**
  - must be in US dollars, and an order that is already paid is refused
    ([#6](https://github.com/jstoops/proshop/pull/6))
  - two payments arriving at the same moment can no longer pay one order twice,
    or pay for two orders with one PayPal payment
    ([#32](https://github.com/jstoops/proshop/pull/32))
  - a payment is accepted only if it was made for the order being paid
    ([#33](https://github.com/jstoops/proshop/pull/33))
- **Sign-in:**
  - after 10 wrong passwords for an email, sign-in with it is refused for 15
    minutes ([#28](https://github.com/jstoops/proshop/pull/28))
  - after 50 failed sign-ins from one address in 15 minutes, sign-in from it is
    refused ([#31](https://github.com/jstoops/proshop/pull/31))
  - after signing in, the shop only sends users back to its own pages
    ([#7](https://github.com/jstoops/proshop/pull/7))
- **Sessions:** signing out ends all the user's sessions, and changing the
  password ends all but the current one. A copied cookie used to stay valid for 30
  days. ([#35](https://github.com/jstoops/proshop/pull/35))
- **Passwords:**
  - changing the email or password needs the current password, with 10 tries per
    15 minutes ([#34](https://github.com/jstoops/proshop/pull/34))
  - new passwords must be 8 to 64 characters, and not a common password or the
    account's email, following NIST SP 800-63B. Existing passwords keep working.
    ([#36](https://github.com/jstoops/proshop/pull/36))
  - common passwords are refused on Windows too, where the list wasn't read
    correctly ([#45](https://github.com/jstoops/proshop/pull/45))
  - the admin user list no longer includes password hashes
    ([#28](https://github.com/jstoops/proshop/pull/28))
  - the demo accounts no longer share a password published in the repository
    ([#40](https://github.com/jstoops/proshop/pull/40))
- **Security headers:** pages run only the shop's and PayPal's scripts, and other
  sites can't show the shop in a frame.
  ([#28](https://github.com/jstoops/proshop/pull/28))
- **Length limits** on names, emails, reviews, shipping addresses and product
  text, so one request can't store up to 100 kB of text for every visitor to
  download. ([#37](https://github.com/jstoops/proshop/pull/37))
- **Error messages:** in production, an unplanned server error answers a generic
  message and is logged, instead of sending details such as file names or queries
  to the browser. ([#38](https://github.com/jstoops/proshop/pull/38))
- **Secret:** the server refuses to start without a `JWT_SECRET`, or in production
  with one shorter than 32 bytes. ([#39](https://github.com/jstoops/proshop/pull/39))
- **Search** matches the words typed literally, instead of as a pattern.
  ([#6](https://github.com/jstoops/proshop/pull/6))
- **Packages:** mongoose 7 → 9, to move the MongoDB driver past CVE-2026-126837
  (SRV validation redirect) ([#3](https://github.com/jstoops/proshop/pull/3)), and
  the remaining `npm audit` and Dependabot findings fixed
  ([#4](https://github.com/jstoops/proshop/pull/4)).

### Added

- **Returned orders:** an admin can record that a delivered order came back, as a whole.
  Its items go back in stock once, and it's shown as "Refund due" if it was paid, for an
  admin to refund in PayPal. If it wasn't, it can't be paid any more. Both order lists
  show the return. It can't be undone. ([#63](https://github.com/jstoops/proshop/pull/63))
- **Cancelling and expiring unpaid orders:** the shopper or an admin can cancel an
  unpaid order, and it expires after 24 hours. Its stock goes back once, and it
  shows as cancelled or expired on its page and in both order lists. The order
  page checks the order is still open before PayPal takes any money; a payment
  that arrives for a closed order anyway is shown as "Refund due", for an admin to
  refund in PayPal. ([#52](https://github.com/jstoops/proshop/pull/52))
- **Stock is taken when an order is placed,** so two shoppers can't both buy the
  last item. Paying doesn't take it again.
  ([#21](https://github.com/jstoops/proshop/pull/21))
- **`npm run data:lowercase-emails`** lowercases stored emails, and lists accounts
  that would clash. ([#21](https://github.com/jstoops/proshop/pull/21))
- **Indexes** for "My orders" and the top-rated products.
  ([#40](https://github.com/jstoops/proshop/pull/40))
- **Tests:**
  - CI on every push, with coverage minimums
    ([#5](https://github.com/jstoops/proshop/pull/5))
  - tests for every page: checkout ([#7](https://github.com/jstoops/proshop/pull/7)),
    order ([#8](https://github.com/jstoops/proshop/pull/8)), sign-in and register
    ([#9](https://github.com/jstoops/proshop/pull/9)), product
    ([#10](https://github.com/jstoops/proshop/pull/10)), admin
    ([#11](https://github.com/jstoops/proshop/pull/11)), home
    ([#13](https://github.com/jstoops/proshop/pull/13)) and profile
    ([#14](https://github.com/jstoops/proshop/pull/14))
  - a browser test of a full purchase in CI, from registering to paying
    ([#16](https://github.com/jstoops/proshop/pull/16))
  - `npm run test:qa`, browser tests against the QA database and the PayPal
    sandbox, run by hand before a release
    ([#25](https://github.com/jstoops/proshop/pull/25))
  - an accessibility check of every page in CI, on a computer and a phone
    ([#65](https://github.com/jstoops/proshop/pull/65))
  - ESLint as a CI step ([#17](https://github.com/jstoops/proshop/pull/17))

### Changed

- **Every page has a title of its own** in the browser tab, such as "Shopping Cart -
  JDSCraft". Only the product page had one, and the home page's still said ProShop.
  ([#66](https://github.com/jstoops/proshop/pull/66))
- **The shop is easier to see and to use with a screen reader** (WCAG 2.2 level AA). Text,
  links, messages and star ratings are darker, and ratings are read out. The home page's
  carousel moves only when the shopper uses its arrows. ([#65](https://github.com/jstoops/proshop/pull/65))
- **Screen readers can name every control in the cart:** the quantity lists and bin
  buttons say which product they're for. The product page's quantity list and the search
  box have labels too. ([#64](https://github.com/jstoops/proshop/pull/64))
- **An unpaid order needs a justification to be marked delivered.** The order keeps it
  with the admin's name, for admins only. It can still be paid, but it no longer
  expires and can't be cancelled, since its items have gone out. An order can be marked
  delivered only once. ([#61](https://github.com/jstoops/proshop/pull/61))
- **`.env.example` sets `NODE_ENV=development`,** so that sign-in works over plain HTTP
  in development. Check that your own `.env` has it. Hosted sites aren't affected.
  ([#57](https://github.com/jstoops/proshop/pull/57))
- **Dates, prices and errors read the same on every page,** for example "May 1,
  2024" and "$1,234.50", and a readable message when the server can't be reached.
  ([#18](https://github.com/jstoops/proshop/pull/18))
- **Emails in any case are the same account.** They are trimmed and lowercased
  when registering, signing in and editing.
  ([#21](https://github.com/jstoops/proshop/pull/21))
- **Changing page no longer reloads the app.**
  ([#19](https://github.com/jstoops/proshop/pull/19))
- **After signing in, users return to the page they started on.**
  ([#7](https://github.com/jstoops/proshop/pull/7))
- **Form fields** are required where they should be, with autofill hints, on
  sign-in, register and profile.
  ([#9](https://github.com/jstoops/proshop/pull/9),
  [#14](https://github.com/jstoops/proshop/pull/14))
- **Validation errors** name each field, such as "Name must be at most 50
  characters". ([#37](https://github.com/jstoops/proshop/pull/37))
- **Status codes:** the client's mistakes answer 400 and PayPal failures 502,
  instead of 500. A body that isn't valid JSON answers 400.
  ([#6](https://github.com/jstoops/proshop/pull/6),
  [#38](https://github.com/jstoops/proshop/pull/38)) Changing an email to one in
  use answers 400 "Email already in use", instead of 500 with the database's
  message. ([#15](https://github.com/jstoops/proshop/pull/15))
- **Malformed ids** answer 404. ([#5](https://github.com/jstoops/proshop/pull/5))
- **Frontend build:** Vite and Vitest in place of react-scripts, which is no
  longer maintained. ([#17](https://github.com/jstoops/proshop/pull/17))

### Fixed

- **A payment counts even if the order page closes before it tells the shop.** The
  order used to stay unpaid and expire, though the shopper had paid. The server now
  asks PayPal about it when the order is opened, before it's cancelled or expires, and
  every hour. This covers payments started after it's deployed.
  ([#60](https://github.com/jstoops/proshop/pull/60))
- **Orders of a deleted account couldn't be opened:** the order page crashed. It now
  says that the account was deleted, and shows the rest of the order.
  ([#56](https://github.com/jstoops/proshop/pull/56))
- **Uploaded images didn't show in production:** they were saved where they
  weren't served from, on a Render service with no disk. Now kept in MongoDB, or
  on a disk, and an image that isn't there answers 404 rather than the shop's
  page. A cut-off upload gets 400, not 500.
  ([#50](https://github.com/jstoops/proshop/pull/50))
- **Pages crashed when the server was unreachable:** checkout, order and two admin
  pages. ([#7](https://github.com/jstoops/proshop/pull/7),
  [#8](https://github.com/jstoops/proshop/pull/8),
  [#11](https://github.com/jstoops/proshop/pull/11))
- **Admin pages** ignored failed changes, and User Edit reported success when the
  server had refused one. Cancelling the image picker still sent an upload.
  ([#11](https://github.com/jstoops/proshop/pull/11))
- **Checkout:** product links went to `/product/undefined`, and Place Order wasn't
  disabled for an empty cart. ([#7](https://github.com/jstoops/proshop/pull/7))
- **Order page:** the PayPal order had no currency, Mark As Delivered ignored
  failures, and line totals weren't rounded.
  ([#8](https://github.com/jstoops/proshop/pull/8))
- **Product page:** the review form didn't clear after posting, the sign-in link
  lost the product, and a rating could be outside 1 to 5.
  ([#6](https://github.com/jstoops/proshop/pull/6),
  [#10](https://github.com/jstoops/proshop/pull/10))
- **Profile page:** password fields weren't cleared after an update, Update could
  be sent twice, and a shopper with no orders saw no message.
  ([#14](https://github.com/jstoops/proshop/pull/14))
- **Home page:** an empty search or shop showed a blank page; it now says "No
  products found". ([#13](https://github.com/jstoops/proshop/pull/13))
- **Search:** a search containing characters such as `/` reached no page.
  ([#19](https://github.com/jstoops/proshop/pull/19))
- **Product updates** change only the fields sent, and price and stock must be
  valid non-negative numbers. ([#6](https://github.com/jstoops/proshop/pull/6))
- **Image uploads on Windows** returned an address with a backslash.
  ([#26](https://github.com/jstoops/proshop/pull/26))
- **`npm run data:import` and `npm run data:destroy`** did nothing, without an
  error. ([#44](https://github.com/jstoops/proshop/pull/44))
- **Accessibility:** icon-only buttons and status icons have labels.
  ([#11](https://github.com/jstoops/proshop/pull/11),
  [#14](https://github.com/jstoops/proshop/pull/14))

### Removed

- **The project's `uploads/` folder,** no longer used.
  ([#50](https://github.com/jstoops/proshop/pull/50))
- **Unused packages:** `axios`, `web-vitals` and `@types/express`, and the
  `@testing-library/user-event` package.
  ([#20](https://github.com/jstoops/proshop/pull/20),
  [#41](https://github.com/jstoops/proshop/pull/41))
- **`defaultProps`,** which React 19 drops.
  ([#20](https://github.com/jstoops/proshop/pull/20))
- **The generated frontend coverage report** is no longer committed.
  ([#22](https://github.com/jstoops/proshop/pull/22))

### Dependencies

- First monthly package run: in-range updates, and an override that is no longer
  needed removed. ([#41](https://github.com/jstoops/proshop/pull/41))
- Testing Library 13 → 16. ([#20](https://github.com/jstoops/proshop/pull/20))
- ESLint 10, with the React and hooks rules.
  ([#17](https://github.com/jstoops/proshop/pull/17))
