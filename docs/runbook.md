# Runbook

How to run ProShop: what to do before and during a release to production, the
tasks that are run by hand against a database, and the common problems, with
how to spot and fix them. Every run of a task here goes in the [log](#log) at the
end.

The [maintenance plan](maintenance-plan.md) has the work still to do, the
[release notes](release-notes.md) what changed, and the
[session handoff](session-handoff.md) how to work on the code.

**The repository is public.** Never write passwords, keys, database addresses or
account emails here, in the log included. Name a database (such as "QA") rather
than giving its address. A weakness that isn't fixed yet goes in the maintainer's
private security repository, not here.

## Contents

- [Environments](#environments)
- [Settings](#settings)
- [Releasing to production](#releasing-to-production)
- [Tasks](#tasks)
- [Common problems](#common-problems)
- [Log](#log)

## Environments

| | Site | Database | PayPal |
|---|---|---|---|
| Development | the maintainer's PC (`npm run dev`) | QA, from `.env` | sandbox |
| QA and demos | the hosted QA site on Render | QA (MongoDB Atlas) | sandbox |
| Production | none yet | none yet; there may be several later, all running this code | live |
| CI | GitHub Actions | in-memory, made for each run | fake |

- **The QA database holds the demo data,** so development, the hosted QA site and
  `npm run test:qa` all change it. It is never used for production.
- **Production databases** are only changed through the tasks below, each run
  first on QA, and logged.

## Settings

Set on the Render service (Environment), and in `.env` for development. Listed in
`.env.example`.

| Setting | What it is | In production |
|---|---|---|
| `NODE_ENV` | `production` serves the built shop and turns on the production checks | `production` |
| `MONGO_URI` | the database | that production database's own |
| `JWT_SECRET` | signs the sign-in tokens; anyone who has it can sign in as anyone | at least 32 bytes; the server won't start otherwise. See [Change a secret](#change-a-secret) |
| `PROXY_HOPS` | how many proxies are in front of the app, so the sign-in limit counts each visitor's own address | `3` on Render (checked 2026-12-20); the server won't start without it |
| `PAYPAL_CLIENT_ID`, `PAYPAL_APP_SECRET` | the PayPal app | the live app's |
| `PAYPAL_API_URL` | PayPal's API | `https://api-m.paypal.com` (the sandbox one has `sandbox` in it) |
| `IMAGE_STORAGE` | where uploaded product images are kept: `mongodb` (the default) or `disk` | see [Where production keeps images](#where-production-keeps-images); the server won't start with any other value |
| `UPLOADS_DIR` | with `disk`, the folder for the images, such as a Render disk at `/var/data/uploads` | only with `disk`; the folder must exist and be writable, or the server won't start |
| `UNPAID_ORDER_HOURS` | hours an order may stay unpaid before it expires and its items go back on sale | optional; 24 when unset. From 1 to 100000, or the server won't start |
| `PAGINATION_LIMIT` | products per page | optional; 8 when unset |
| `PORT` | set by Render | leave unset |
| `QA_MONGO_URI` | only for `npm run test:qa` | **never set** |

The Render service:

- **Build command:** `npm run build`. **Start command:** `node backend/server.js`.
- **Node.js** comes from `engines` in `package.json` (`24.x`): Render installs the
  newest matching release on each deploy. Don't set `NODE_VERSION` on the service,
  which would override it.
- **MongoDB Atlas** only accepts connections from the addresses in its IP Access
  List. Add the service's outbound addresses (Render: the service's Connect,
  Outbound) to it.

## Releasing to production

Do every step for each production database, on the commit being released.

**Before:**

1. The PR checks pass on the commit.
2. `npm run test:qa` passes on the same commit (see
   [Run the real-database tests](#run-the-real-database-tests)).
3. A person has done the [UAT script](uat-script.md) on the hosted QA site, running
   the same commit, and it's approved (see [Run the UAT script](#run-the-uat-script)).
4. The security review has been done for the release (see "Security review before
   any release to production" in the plan), and nothing critical or high is open.
5. Read "Before deploying" in the [release notes](release-notes.md) for everything
   since the last release, and do what it says: new settings, migrations, indexes.
6. If the release changes the database schema or existing data, its migration has
   had a dry run against **each** production database, then been run there for
   real (see [Run a data migration](#run-a-data-migration)). A clean result on one
   database says nothing about the others.
7. If the release adds a unique index, each database has been checked for
   duplicates (see [Add a unique index](#add-a-unique-index)).
8. Before the first release: it's decided where production keeps uploaded images,
   and its `IMAGE_STORAGE` is set (see
   [Where production keeps images](#where-production-keeps-images)).

**Deploy:** merge to `main` (Render deploys it), or use Manual Deploy on the
service with that commit.

**After:**

1. **The deploy log** shows the newest Node.js 24 release (not "(default)"),
   "MongoDB Connected" and "Server running in production mode". If the server
   stopped instead, see [The server won't start](#the-server-wont-start). If it
   shows another Node.js version, look for a `NODE_VERSION` setting or a
   `.node-version` file, which override `engines`.
2. **The site works:** the home page shows products, a product page opens, and
   signing in works.
3. **The images still show** for a product with an uploaded image.
4. **Log the release:** date, commit, which databases, and who did it. In the
   release notes, rename "Unreleased" to the release.

**To roll back:** on the Render service, Events, choose the previous deploy and
Rollback. A migration or index isn't undone by this: check the release notes for
what the release changed in the database.

### Where production keeps images

**Not decided yet.** Choose before the first release to production, since images
aren't moved when `IMAGE_STORAGE` changes. QA, demos and development keep them in
MongoDB, the default.

| | For | Against |
|---|---|---|
| MongoDB (`IMAGE_STORAGE=mongodb`) | nothing to set up; works with more than one server | images fill up the database, and every one goes through the app |
| Render disk (`IMAGE_STORAGE=disk`) | simple; the database stays small | needs a paid service; one server only; each deploy stops the site briefly |
| Outside service (such as S3 or Cloudinary) | suits thousands of images and more than one server | another account and keys; needs its own code, as a third kind in `backend/utils/imageStorage.js` |

With a Render disk, mount it at `/var/data/uploads`, and set `IMAGE_STORAGE=disk`
and `UPLOADS_DIR=/var/data/uploads`. Images saved anywhere else on Render are
deleted on each deploy or restart.

## Tasks

Each says when to run it. Run it on QA first, then on each production database,
and log every run.

### Run the real-database tests

**When:** before each release to production, on the commit being released, and
after changes that the plan says need it.

On the maintainer's PC, with `QA_MONGO_URI` in `.env` pointing at the QA database:

```bash
npx playwright install chromium   # once, and after Playwright is upgraded
npm run test:qa
```

They create their own accounts, products and orders, and remove them at the end.
**Never** point `QA_MONGO_URI` at a production database. A run that was killed
leaves its data behind; the next run removes it once it's an hour old. More in
"Testing against a real database" in the plan.

### Run the UAT script

**When:** before each release to production, on the commit being released, after the
real-database tests pass.

A tester follows the [UAT script](uat-script.md) on the hosted QA site. For them:

1. Deploy the commit being released to the QA site, and tell the tester which it is.
2. Give them, privately, an admin account for QA, a PayPal sandbox buyer account
   (PayPal's developer dashboard: Testing Tools, Sandbox Accounts) and a sandbox test
   card (Testing Tools, Credit Card Generator).
3. When they reach step 25, redeploy the same commit (Render: Manual Deploy).
4. Decide the result with them, and **log** it, with the commit.

It checks uploaded images the way QA keeps them. If production keeps them elsewhere
(`IMAGE_STORAGE`), check one there too after the first release and its next deploy.

### Run a data migration

**When:** a release's notes say it needs one.

Migrations are scripts in `backend/scripts`. Write each like
`backend/scripts/lowercaseEmails.js`: a `--dry-run` option, a report of what would
change, safe to run again, and with tests. With `MONGO_URI` set to the database:

1. **Dry run:** `node backend/scripts/<script>.js --dry-run`. Read what it would
   change, and anything it can't (such as accounts that would clash).
2. Sort out anything it can't change, then **run it** without `--dry-run`.
3. **Run the dry run again:** it should find nothing to change.
4. **Log** each database's result.

For example `npm run data:lowercase-emails` lowercases stored emails and lists
accounts that would clash (from #21). The QA database needed no changes
(2026-12-19); databases created after #21 never do.

### Add a unique index

**When:** a release adds a unique index to a model.

The server builds the indexes before it starts, and stops if one can't be built,
so duplicates must go first. In `mongosh` or Atlas's Data Explorer, look for
documents that share the value, for example for the PayPal transaction index:

```js
db.orders.aggregate([
  { $match: { 'paymentResult.id': { $type: 'string' } } },
  { $group: { _id: '$paymentResult.id', count: { $sum: 1 }, orders: { $push: '$_id' } } },
  { $match: { count: { $gt: 1 } } },
])
```

No results means it's safe. Otherwise decide with the maintainer which documents
to fix before deploying.

### Remove an index

**When:** a release removes an index from a model. Mongoose doesn't drop it.

```js
db.<collection>.getIndexes()            // find its name
db.<collection>.dropIndex('<name>')
```

### Check the database's indexes

**When:** every few months, and when a change adds a query. The steps are in
"Check the database's indexes" in the plan; run step 3 (`explain`) and step 4
(`$indexStats`) on QA or a copy of production.

### Keep the packages up to date

**When:** monthly, and before each release. The steps are in "Keep the packages
up to date" in the plan. Each run is its own pull request.

### Change a secret

**When:** a secret may have leaked (it was ever committed, shown, or someone who
had it left), and on a schedule if the maintainer sets one.

| Secret | Where to make a new one | Effect of changing it |
|---|---|---|
| `JWT_SECRET` | `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` | everyone is signed out |
| `PAYPAL_APP_SECRET` | the app in PayPal's developer dashboard | none, once both ends match |
| Database password | Atlas, Database Access, the app's user | the app can't connect until `MONGO_URI` has it |

Set the new value on the Render service (and in `.env` if it's the one used there),
then redeploy, and check the site works. Then revoke the old one where it was made.
Log it without the value.

### End a user's sessions

**When:** someone may be using another person's account.

The user can do it themselves: signing out ends all their sessions, and changing
their password ends all but the current one. Otherwise raise their session number
in `mongosh`, which signs them out everywhere:

```js
db.users.updateOne({ email: '<their email, lowercase>' }, { $inc: { sessionVersion: 1 } })
```

To sign **everyone** out, change `JWT_SECRET`. Log it, without the email.

### Reset the demo data

**When:** only on QA, and only if the maintainer asks.

`npm run data:import` deletes **every** order, product and user in the database in
`MONGO_URI`, without asking, then loads the demo data. The demo accounts get new
random passwords, printed once: hand them to the maintainer, never commit them.
`npm run data:destroy` deletes everything and loads nothing. **Never run either
against production.**

## Common problems

### The server won't start

The deploy log ends with one of these, and Render shows the deploy as failed:

| Log message | Cause | Fix |
|---|---|---|
| `Set JWT_SECRET (see .env.example)` | `JWT_SECRET` isn't set | set it ([Change a secret](#change-a-secret)) |
| `JWT_SECRET must be at least 32 bytes in production` | it's too short | make a new one; everyone is signed out |
| `Set PROXY_HOPS to the number of proxies in front of the app` | `PROXY_HOPS` isn't set | `3` on Render |
| `PROXY_HOPS must be a whole number from 0 to 10` | a typo | fix the value |
| `UNPAID_ORDER_HOURS must be a number of hours from 1 to 100000` | a typo | fix the value, or remove it for 24 |
| `IMAGE_STORAGE must be mongodb or disk` | a typo | fix the value, or remove it for `mongodb` |
| `Set UPLOADS_DIR to the folder for uploaded images` | `IMAGE_STORAGE` is `disk` without `UPLOADS_DIR` | set it to the disk's folder |
| `UPLOADS_DIR must be a folder the app can write to` | the folder isn't there: on Render, the disk isn't mounted at that path | check the disk's mount path on the service (Disks) matches `UPLOADS_DIR` |
| `Error: E11000 duplicate key error ... index: ...` | the data breaks a unique index the server builds at start | find the duplicates ([Add a unique index](#add-a-unique-index)), fix them, redeploy |
| `Error: ...` with `MongoServerSelectionError`, `ENOTFOUND` or `bad auth` | the database can't be reached: the Atlas IP Access List, a wrong `MONGO_URI`, or a changed password | check each; Atlas shows whether the cluster is up |

### A user can't sign in

| They see | Cause | Fix |
|---|---|---|
| `Too many failed sign-ins with this email. Please try again in 15 minutes` | 10 wrong passwords for that email in 15 minutes | wait 15 minutes. The counts are kept in memory, so a restart also clears them |
| `Too many failed sign-ins from your network. Please try again in 15 minutes` | 50 failures from one address in 15 minutes | wait. If many different users see it at once, `PROXY_HOPS` is probably too small, so everyone shares a proxy's address. See "`PROXY_HOPS` must match the proxies" in the handoff |
| Signed out when saving a change (`Not authorized, please sign in again`) | the change was sent without the session's CSRF token: they signed in before the shop sent one, or another site sent it | sign in again |
| `Not authorized, session ended` | they signed out or changed their password elsewhere, or their sessions were ended | sign in again |
| Everyone is signed out at once | `JWT_SECRET` changed | expected after changing it |
| `Too many wrong passwords. Please try again in 15 minutes` (profile page) | 10 wrong current passwords | wait 15 minutes |
| `Too many requests. Please try again in 15 minutes` (orders) | one address made 600 order requests in 15 minutes: placing, viewing, paying, cancelling or listing orders | wait. A shopper or admin shouldn't get near it, so look for a script. If many different users see it at once, `PROXY_HOPS` is probably too small |

### A payment fails

| They see | Cause | Fix |
|---|---|---|
| `Could not verify payment with PayPal` (log: `Failed to get access token` or `Failed to verify payment`) | the server can't reach PayPal, or its PayPal settings are wrong: the client id and secret must be from the same app, and `PAYPAL_API_URL` live or sandbox to match | check the settings; PayPal's status page for outages |
| `Payment not verified` | PayPal hasn't completed the payment | the shopper pays again |
| `Incorrect amount paid` or `Payment is for a different order` | the payment doesn't match the order | look up the PayPal transaction before refunding; it may be an attempt to pay with another order's payment |
| `Transaction has been used before` | the payment already paid an order | as above |
| `This order was cancelled`, `This order has expired` or `This order was returned` | the order was closed or returned before they paid; nothing was taken | they order again |
| `... before your payment arrived. Your payment will be refunded` (log: `A payment arrived for closed order ...: refund it in PayPal`, or `returned order`) | the order was cancelled, expired or was returned while they were paying, so PayPal took the money but the order's items may have been sold | refund the transaction in PayPal (the order page shows its id, and the admin order list says "Refund due"), and log it. The order stays closed or returned |
| `PayPal took your payment, but the shop couldn't confirm it yet. Don't pay again ...` | the page couldn't reach the server, or the server couldn't reach PayPal, after PayPal took the money | nothing, usually: the server finds the payment when the order is opened, or within the hour (log: `Found the payment for order ...`). If the order still isn't paid, look for `Could not look for payments` in the log |
| `Too many attempts to pay for this order. Cancel it and place a new one` | PayPal's button was pressed 20 times for one order | cancel the order, and order again |

**An unpaid order doesn't expire** if the log says `Could not look for payments of order ...`:
PayPal can't be reached, and the shopper may have paid. It's checked again every hour, and
when it's opened.

A refund is made in PayPal; the shop has no refunds.

### "Something went wrong on our side. Please try again"

An error the code didn't plan for. Production doesn't send the details to the
browser: find them in the Render service's Logs, at the time it happened. Fix the
cause in a pull request with a test.

### A page is blank, or PayPal's button doesn't show

**`PayPal didn't load, so this order can't be paid right now`** on the order page: PayPal
refused to send its script, or something blocked it. Open the order page with the browser's
developer tools on the Network tab, and find the request to `www.paypal.com/sdk/js`:

- **It answers 400:** PayPal doesn't know `PAYPAL_CLIENT_ID`. Compare it with the app in
  PayPal's developer dashboard, and check that the app is still there.
- **It's blocked:** an ad blocker or the security headers, as below.
- **It isn't there:** the service has no `PAYPAL_CLIENT_ID`.

The browser's console shows `Refused to load` or `Content Security Policy`. The
security headers (`backend/middleware/securityHeaders.js`) only let pages load from
the shop and PayPal; a new outside service must be added there. If it's PayPal
itself, PayPal may have changed its addresses.

### Uploaded images don't show

The image's address (`/uploads/<name>`) answers 404:

- **The product was given its image before the fix,** when uploads on the hosted
  site were lost. Upload the image again and save the product.
- **`IMAGE_STORAGE` was changed** since the image was uploaded. Images aren't moved
  between places: change it back, or upload the image again.
- **With `disk`,** the disk was replaced or emptied. Images saved without a disk are
  deleted on each deploy or restart, which is why the server won't start without
  `UPLOADS_DIR`.

An upload is refused with `Images can be at most 2 MB`: make the image smaller.
With `Too many uploads. Please try again in 15 minutes`: one address sent 30
uploads in 15 minutes; wait, or restart the service, which clears the counts.
With `Images only!`: the file isn't a PNG, JPEG or WebP image, whatever its name
says.

### An order went out without being paid in the shop

For example, the shopper paid in cash. Open it as an admin, select **Deliver Without
Payment**, and say why. The order keeps the reason and your name, which shoppers don't see.
It goes on saying "Not Paid", and the shopper can still pay it with PayPal: the shop can't
record a payment made another way. It can't be undone in the shop.

### A delivered order came back

1. Check that the whole order is back and can be sold again: the shop puts all its items
   back on sale, and can't record a part of an order.
2. Open it as an admin, select **Mark As Returned**, and confirm. It can't be undone.
3. If it says that its payment will be refunded, refund that transaction in PayPal (the
   page shows its id), and log it. The order goes on saying "Refund due" afterwards, so
   check the log before refunding one.

An order that wasn't paid in the shop has nothing to refund there: if the shopper paid in
cash, give it back the same way. If only a part came back, or an item can't be sold again,
don't use the button for that part: correct the stock by editing the product, refund in
PayPal, and log it.

An order placed before the shop recorded which orders took stock gives none back when it's
returned: correct the stock by editing the product.

### A product shows out of stock with no sales

Placing an order takes the stock. An unpaid order gives it back when it's
cancelled or expires (after `UNPAID_ORDER_HOURS`, 24 by default), so look for
recent unpaid orders of that product in the admin order list; an admin can
cancel one from its order page. Orders placed before the shop recorded which
orders took stock give none back: correct the stock by editing the product, and
log it.

## Log

Newest first. One line for each run of a task above, each release, and anything
else done by hand to a hosted site or a database. Never a password, key, address
or account email.

| Date | What | Where | Commit | Who | Result |
|---|---|---|---|---|---|
| 2026-12-20 | Applied the GitHub settings decided in the security review: a ruleset for `main`, only GitHub's own actions, approval for all outside contributors' workflow runs, more secret patterns | GitHub | | a Claude Code session, for the maintainer | done, except more secret patterns, which stayed off |
| 2026-12-20 | Turned on malware alerts | GitHub | | maintainer | on |
| 2026-12-20 | Checked secret scanning, push protection and their alerts; searched the Git history for secrets | GitHub | `0bec425` | maintainer; the search by a Claude Code session | on; no alerts; no secrets in the history |
| 2026-12-20 | A payment with a PayPal sandbox buyer account | QA site | | maintainer | done |
| 2026-12-20 | `npm run test:qa` | QA | | maintainer | passed |
| 2026-12-20 | Checked the Node.js version in the deploy log | QA site (Render) | | maintainer | the newest Node.js 24 |
| 2026-12-20 | Set `PROXY_HOPS` to `3` and a new `JWT_SECRET` of at least 32 bytes, and deployed | QA site (Render) | | maintainer | done; the admin was signed out at the next admin page |
| 2026-12-20 | Reset the demo data (`data:destroy`, `data:import`) | QA | #44 | maintainer | done; the demo accounts have new passwords |
| 2026-12-20 | Changed or removed the demo accounts that had the password published in the repository | QA | | maintainer | done; `data:import` now gives random ones |
| 2026-12-20 | Checked how many proxies are in front of the app | QA site (Render) | | not recorded | 3; `PROXY_HOPS=3` |
| 2026-12-19 | Email migration (`data:lowercase-emails --dry-run`) | QA | | not recorded | nothing to change |
| 2026-12-19 | Turned on GitHub secret scanning and push protection | GitHub | | not recorded | on |
