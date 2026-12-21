# Maintenance plan

How ProShop is being secured and tested, and what to do next. What has been
done is in the [release notes](release-notes.md), and how to release and run the
shop in the [runbook](runbook.md). For the practical details needed to pick the
work up in a new session (environment quirks, commands, test helpers), see
[session-handoff.md](session-handoff.md).

## Where things stand

| | Tests | Coverage (lines / branches / functions) | CI minimum |
|---|---|---|---|
| Backend (`node --test`) | 301 | 99.6% / 98.5% / 100% | 99 / 98 / 100 |
| Frontend (Vitest, Vite) | 246 | 98.0% / 98.0% / 96.2% | 97 / 97 / 96 (statements 98), plus ESLint |
| Browser (Playwright) | 1 | full purchase, from browsing to paid | must pass |
| Real database (Playwright) | 19 | accounts, sessions, orders, cancelling and expiring them, payments, products and image uploads | not in CI: run by hand before a release |

- CI (`.github/workflows/ci.yml`) runs the first three on every push and on pull
  requests to `main`, and fails if coverage drops below the minimums.
- CodeQL (`.github/workflows/codeql.yml`) looks for security problems in the code
  and the workflows on pull requests to `main`, on pushes to it, and weekly.
- `npm audit` is clean for both the backend and the frontend (checked 2026-12-20).

## What was done

Every merged pull request is listed, by kind of change and with what to do before
deploying, in the [release notes](release-notes.md).

## Approach

The same loop was used for every area:

1. **Read the code first, then write tests for what it *should* do**, not for
   what it currently does. Several older tests had locked in buggy behaviour,
   for example asserting a 500 or a `null` user. Those were rewritten.
2. **Prove each test catches its bug.** Swap the original file back in with
   `git show HEAD:<path> > <path>`, run the tests, confirm the new ones fail,
   then restore the fix. In a cloud session, backend tests that need MongoDB only
   run in CI: push the tests in a commit without the fix, confirm CI fails on
   exactly the new tests, then push the fix (done in #15).
3. **Fix the smallest thing that makes the test pass.** Keep each fix in the
   area being tested, and list anything else found as a follow-up.
4. **Check the frontend still talks to the backend correctly.** For example,
   the frontend forms send numbers as strings (`"4"`), so the backend accepts
   numeric strings rather than breaking the forms.
5. **Ratchet coverage:** after each area, raise the CI minimums to the new
   level, rounded down, so coverage can only go up.
6. **One pull request per area.** The description covers what changed, which
   bugs were found, how the tests were verified, and any behaviour changes.
   PRs are squash-merged and their branches deleted; see "Pull requests" in
   the handoff for how branches are set up so that works without conflicts.

Principles behind the fixes:

- **Trust only the database for money.** Prices, names, images and stock come
  from the database, never from the client.
- **Check before acting.** Ownership, "already paid" and missing transaction
  ids are checked before PayPal is contacted.
- **Return 4xx for the client's mistakes** and 5xx only for the server's.
  Model validation errors map to 400.
- **Pages must not crash on a network failure.** Read errors as
  `errorMessage(err)` (`utils/errorMessage.js`), and `.unwrap()` every mutation whose
  failure must be reported.

## Testing against a real database

The shop is still in development. The database in the maintainer's `.env` is for
QA and demos only, not production, so end-to-end tests can run against it. They
show that changes work with a real MongoDB, not only the in-memory one the PR
checks use.

| | When | Database | PayPal |
|---|---|---|---|
| PR checks (CI) | every push and pull request | in-memory | fake |
| Real-database tests | before a change is approved for release to a production database | QA | sandbox |

**Running them:** set `QA_MONGO_URI` in `.env` to the QA database, then:

```bash
npx playwright install chromium   # once, and after Playwright is upgraded
npm run test:qa                   # builds the frontend first; takes about 20 seconds
```

- **Never add real-database tests to the PR checks.** Keep them out of
  `.github/workflows/ci.yml`, and don't give CI the QA database's address.
  Someone starts them by hand. They refuse to start when `CI` is set.
- **They must pass before a release to a production database is approved**, on
  the commit being released.
- **Never run them against a production database.** They create accounts and
  orders, and change stock. They read the address only from `QA_MONGO_URI`,
  never `MONGO_URI`, and print which database they are using.
- **Leave the demo data as it was.** Tests create their own accounts and
  products, and everything is removed at the end, also when tests fail. Their
  products show up in the shop while the tests run. Don't run `npm run data:import`
  or `npm run data:destroy` to reset it: both delete every order, product and
  user, without asking.

**What they check** (`e2e-qa/`):

- **Emails in a different case:** signing in works; registering, or changing a
  profile to, another account's email is refused. Two registrations at the same
  moment make one account.
- **A full purchase:** search, register, order 2 and pay, then an admin marks it
  delivered. Stock goes down by 2 when the order is placed, and not again when
  it's paid.
- **The last item:** two shoppers order it at once and only one gets it. Eight
  orders at once for 3 items sell exactly 3.
- **Payments:** the server checks each one with the PayPal sandbox, and refuses
  one that is unpaid, too small, or already used.
- **Privacy:** other shoppers can't see or pay someone's order.
- **Products:** an admin creates, edits and deletes one; a shopper reviews it
  once; search takes special characters literally, and runs over two pages.

When a release changes something that depends on the database, add a test here.

**Before releasing to a production database,** follow "Releasing to production" in
the [runbook](runbook.md). There are no production databases yet, and there may
be several later, all running this codebase.

No migration is waiting. The email one (#21) is finished: the QA database, the
only one with data from before #21, had nothing to change (checked 2026-12-19),
and any new database stores emails lowercased from the start.

## Security review before any release to production

Review all the code before the first release to production. For later releases,
review what changed since the last review, and repeat the package and version
checks in full.

**Check the code against** the latest edition of each:

- [OWASP Top 10](https://owasp.org/www-project-top-ten/) (2025): the most
  critical web application security risks
- [OWASP API Security Top 10](https://owasp.org/www-project-api-security/)
  (2023): risks in insecure APIs
- [OWASP Data Security Top 10](https://owasp.org/www-project-data-security-top-10/):
  the most common data security risks. It's an early-stage (incubator) project,
  so expect it to change
- [Database Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Database_Security_Cheat_Sheet.html),
  and the [NoSQL Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/NoSQL_Security_Cheat_Sheet.html)
  it points to for MongoDB

Look hardest at sign-in and sessions, who can see or change which records, what
the API returns, prices, stock and payments, image uploads, and search.

**Check the packages and technology:**

- **Security patches, versions, languages and platforms:** do "Keep the
  packages up to date" under "Regular maintenance" below, in full.
- **Settings outside the code:** MongoDB Atlas (who can connect, what the app's
  database user may do, backups), Render, PayPal and GitHub Actions.
- **Secrets:** check that GitHub's secret scanning and push protection are still on
  (they were enabled on 2026-12-19), and that there are no open alerts:

  ```bash
  gh api repos/jstoops/proshop --jq '.security_and_analysis'
  gh api repos/jstoops/proshop/secret-scanning/alerts \
    --jq '.[] | "\(.number) \(.secret_type_display_name) \(.state)"'
  ```

  They only recognise known kinds of keys, so also check the Git history for
  others, such as `JWT_SECRET` and passwords (the commands are in
  [security-review.md](security-review.md)). Change any secret that was ever
  committed: deleting it from the code isn't enough.

**Record the result:**

- Add `docs/security-review.md`: the checklist, date, version (commit) and
  reviewer, so that the next review can repeat it.
- **Keep weaknesses that aren't fixed yet out of the repository, which is
  public.** The maintainer tracks them in a private repository until they are.
- Critical and high findings block the release. Give each of the others a
  decision: fix it by a date, or accept it and say why.
- Fix each finding with a test that fails without the fix.

## Regular maintenance

Work that is never finished: repeat it on a schedule, and before each release to
production. Each run is its own pull request, like any other change, and adds an
entry to the [release notes](release-notes.md) only if something changed.

### Keep the packages up to date
**Monthly, and before each release.**

- **Security patches:** `npm audit` in the root and in `frontend/`, and GitHub's
  Dependabot alerts. Include the versions pinned in `overrides` (both the npm and
  the pnpm ones in `package.json`), and remove any that are no longer needed.
- **Versions:** `npm outdated` in both. Take minor and patch updates. `npm audit`
  only reports known problems, so for each package that is a major version behind
  (such as Express 4 and React 18), check that it still gets security fixes, or
  upgrade it in a pull request of its own. Remove packages that aren't used.
- **Languages and platforms:** known vulnerabilities and end-of-support dates for
  Node.js, MongoDB, Express, React and Vite. Take the newest release of the
  Node.js version in `engines` in `package.json`, which sets it for both CI and
  Render (see the handoff), and check it in the Render deploy log.
- **Workflow actions:** the actions the workflows in `.github/workflows/` use,
  which npm doesn't see. List them with
  `grep -ho 'uses: [^ ]*' .github/workflows/*.yml | sort -u`, and compare each
  with its latest release:
  `gh api repos/<owner>/<action>/releases/latest --jq .tag_name`. Move to the
  latest major version, after reading its release notes, and look at the
  warnings on a recent CI run, such as an action that runs on a version of
  Node.js GitHub no longer supports. Only GitHub's own actions may run (see the
  [security review](security-review.md)), so using anyone else's means changing
  that setting first. Keep the names of the three CI jobs the ruleset on `main`
  requires.
- **Lockfiles:** update `package-lock.json` in both folders, and `pnpm-lock.yaml`
  as the handoff describes.
- **Afterwards:** the PR checks pass, and `npm run test:qa` before a release.

Last run 2026-12-20, the first one:

- **Security patches:** `npm audit` is clean in both folders, and there are no
  Dependabot alerts (checked by the maintainer, since a cloud session can't read
  them).
- **Overrides:** `nodemon>minimatch` (11.0.19) is still needed, since nodemon asks
  for `minimatch` 10, which has two moderate advisories. `nodemon>chokidar` was
  removed: nodemon's own `chokidar` 3.6.0 has none.
- **Removed, unused:** `axios`, `web-vitals` (with the `reportWebVitals` file Create
  React App left behind, which was called without a callback, so it never loaded
  anything) and `@types/express` (the project has no TypeScript).
- **Minor and patch updates:** `supertest` 7.3.2, and the packages they bring in,
  such as the MongoDB driver that `mongodb-memory-server` uses.
- **Major versions behind,** each to upgrade in a pull request of its own:

  | Package | Now → latest | Still gets security fixes? | Decision |
  |---|---|---|---|
  | `express` | 4 → 5 | Yes, until 31 December 2027 ([announced](https://expressjs.com/en/support) 2026-12-11) | Upgrade during 2027 |
  | `react`, `react-dom` | 18 → 19 | No releases since 18.3.1 (April 2024); no promise of fixes | Upgrade, with `@reduxjs/toolkit` 1 → 2, `react-redux` 8 → 9 and `react-helmet-async` 1 → 3, whose old versions don't support React 19 |
  | `@paypal/react-paypal-js` | 7 → 11 | No 7.x release since March 2023 | Upgrade, then check a sandbox payment by hand |
  | `react-toastify`, `react-icons` | 9 → 11, 4 → 5 | No releases on the old lines since 2023 | Upgrade with React 19 |
  | `bcryptjs` | 2 → 3 | No 2.x release since 2017 | Upgrade; existing password hashes stay valid |
  | `dotenv` | 16 → 18 | No 16.x release since June 2025 | Upgrade |
  | `concurrently` | 7 → 10 | Development only (`npm run dev`) | Upgrade |
  | `helmet` | 8 → 9 | Yes, 8.3.1 came out 2026-12-08 | Upgrade: 9 needs Node 22 or later, and Render and CI now use 24 |
  | `jsdom` | 30 → 31 | Tests only | Stay on 30.1 until Vitest is upgraded (see the handoff) |
  | `actions/checkout`, `actions/setup-node`, `actions/upload-artifact`, `actions/cache` in `ci.yml` | 4 → 7 (`cache` 4 → 6) | Only `checkout` (4.4.0, July 2026); the others have had no 4.x release since 2025. All four run on Node.js 20, which GitHub no longer supports: CI warns that it forces them onto Node.js 24 | Upgrade all four in one pull request. Found 2026-12-20, when workflow actions were added to the run; `codeql.yml` already uses the latest |

- **Languages and platforms:**
  - **Node.js:** moved from 22, which gets security fixes only until 30 April
    2027, to 24, supported until 30 April 2028. Nothing used to pin the version,
    so Render ran its default for the date the service was created, a release
    that doesn't move on. Now `engines` in `package.json` (`24.x`) sets it for
    both: Render installs the newest 24 release on each deploy, and CI reads it
    with `node-version-file`. Check the version in the Render deploy log after
    deploying. Plan the move to the next LTS line before April 2028.
  - **MongoDB:** Atlas runs 8.0 (8.0.40), a supported version. Mongoose 9.13.6 and
    its driver 7.9.1 are the latest.
  - **Vite 8, Vitest 5 and ESLint 10** are the latest major versions.

### Check the database's indexes
**Every few months, and whenever a change adds or changes a query.**

MongoDB keeps every index up to date itself as data is written, so nothing needs
re-indexing on a schedule. What can fall behind is *which* indexes exist: a new
query, or more data, can make MongoDB read a whole collection where an index would
let it read a few documents. And every index slows writes down and takes space, so
one that nothing uses should go.

1. **List the queries** the code runs: `find`, `findOne`, `countDocuments`,
   `updateOne`, `findOneAndUpdate`, `sort` and `populate` in `backend/controllers`,
   `backend/middleware` and `backend/utils`. Note what each filters and sorts by.
2. **Compare them with the indexes,** which are declared in `backend/models`
   (`index:`, `unique:` and `schema.index(...)`). The `_id` index is always there.
   A query that filters or sorts by a field with no index reads every document.
3. **Check what MongoDB actually does,** on the QA database or a copy of
   production, in `mongosh` or Atlas's Data Explorer: run the query with
   `.explain('executionStats')`. `IXSCAN` means it used an index; `COLLSCAN` means it
   read the whole collection. Compare `totalDocsExamined` with `nReturned`. If the
   Atlas cluster's tier offers them, the Performance Advisor suggests indexes for
   slow queries, and the Query Profiler lists them.
4. **Find unused indexes:** `db.<collection>.aggregate([{ $indexStats: {} }])`
   counts how often each has been used since the server started.
5. **Change them in the models,** with a test in `backend/tests/models.test.js`
   ("has the indexes the shop queries by"). The server builds new indexes when it
   starts, and stops if one can't be built (see the handoff). A new **unique**
   index needs each database's data checked for duplicates first. Mongoose doesn't
   drop an index that's removed from a model: drop it by hand on each database.

Checked 2026-12-20. Added indexes for a shopper's orders (`orders.user`) and the
top rated products (`products.rating`). Known and accepted for now:

- **Search** (`name` matched case-insensitively anywhere in it) can't use an
  ordinary index, so it reads every product. Fine for a few thousand products;
  beyond that, use a text index or Atlas Search.
- **The admin order and user lists** load every record, with no paging.

## Next steps

In rough priority order:

### 1. Uploaded images don't show in production
**Done** (see the [release notes](release-notes.md)). Uploads used to be saved
where production didn't serve them from, on a Render service with no disk, which
deletes such files on each deploy. Now `IMAGE_STORAGE` sets where images are
kept: `mongodb`, the default, in their own collection, or `disk`, in
`UPLOADS_DIR`. Both serve them at `/uploads/<name>`, and the server won't start
if the setting is wrong. The code is in `backend/utils/imageStorage.js`.

**Left for the maintainer:**

- **Choose where production keeps images** before its first release: see "Where
  production keeps images" in the [runbook](runbook.md#where-production-keeps-images).
- **Upload the images again** for products on the QA site that were given one
  before the fix, then run `npm run test:qa`, which now uploads an image too.

### 2. Cancel and expire unpaid orders
**Done** (see the [release notes](release-notes.md)). The shopper who placed an
unpaid order, or an admin, can cancel it from its order page, and it expires
after `UNPAID_ORDER_HOURS` (24 by default). A closed order keeps its record and
date, gives its stock back once, and can't be paid or delivered. The code is in
`backend/utils/unpaidOrders.js`.

- **Exactly once:** closing and paying each change the order in one step that
  only matches an unpaid, open order, so only one of them happens. The stock is
  given back by claiming the order's `stockReserved` flag in one step too, so
  never twice. Orders from before this recorded no stock, and give none back.
- **Not only a timer:** orders also expire when the server starts, every hour,
  and when an order is placed, opened, listed or paid. The hourly sweep also gives
  back the stock of a closed order that still holds it, if the server stopped in
  between.
- **Payments:** the order page checks with the server before PayPal creates the
  payment and again before it takes the money. A payment that still arrives for a
  closed order is refused and kept on the order as "Refund due", and logged, for
  an admin to refund in PayPal (see "A payment fails" in the
  [runbook](runbook.md)). The order isn't reopened, since its items may have been
  sold since.
- **`npm run test:qa`** runs the server with `UNPAID_ORDER_HOURS` at 100000 (about
  11 years), so the demo orders never expire there. Its expiry test makes its own
  order older than that.

**Left for the maintainer:**

- **Run `npm run test:qa`**, which now cancels and expires an order too.
- **Confirm the late-payment decision** above: refuse the payment and mark the
  order "Refund due", rather than reopening it. Anything else gets its own PR.

### 3. Clean up `docs/implementation-plan.md`
The maintainer's notes on building the site from scratch: about 960 lines, hard
to follow, and out of date in places.

- **Fix the Markdown.** Headings have no space after the `#`, so they show as
  plain text. No code is in a code block, so GitHub hides JSX such as `<Form>`.
  Use one title, `##` sections, a table of contents and real lists; some
  numbering skips steps.
- **Make it concise.** Put the steps in the order they're done, with the general
  JavaScript and React tips in a section at the end or removed. Link to the code
  instead of repeating long examples. The tools list is already in the README:
  keep it in one place. Give every troubleshooting entry the same layout
  (problem, cause, fix).
- **Match the code as it is now**, or say what changed since:
  - Vite, not Create React App; its proxy is in `vite.config.js`
  - React Router 7 without `react-router-bootstrap` (`LinkContainer`)
  - no `defaultProps`; `dotenv` is a normal dependency, not a dev one
  - the addresses are `POST /api/users` and `/api/upload`, not
    `/api/users/register` and `/api/uploads`
  - sign-in lasts 30 days, not 30 minutes
  - the payment, search and upload examples are from before the fixes in #5 and
    #6
- **Keep passwords, keys and database addresses out of it.** The repository is
  public. None were found when it was added (2026-12-19).

### 4. Write a UAT script for a QA tester
Add `docs/uat-script.md`: the steps a person follows on the hosted QA site before
a release to production is approved. It's a smoke test, short enough to finish in
one sitting, and doesn't repeat every case the automated tests cover.

**What it covers:**

- **Major features and anything that would be a priority 1 incident if it
  broke:** the site loads; browse, search and open a product; register, sign in
  and sign out; cart and checkout; pay, and the order shows as paid; an admin
  edits a product and its stock, sees the order and marks it delivered.
- **What the automated tests can't check:**
  - PayPal's own window: sign in with a sandbox buyer account and pay, pay by
    card, and cancel part-way. The tests use a stand-in button and pay through
    PayPal's API
  - an uploaded product image shows on the hosted site, and is still there after
    a redeploy (needs task 1)
  - the hosted site itself: HTTPS, its settings, and that it runs the version
    being released
  - how it looks and works on a phone, and in Safari, Firefox and Edge. The
    tests only use Chromium

**How it's written:**

- Numbered steps for someone who doesn't know the code, each with what to do,
  what should happen, and a pass/fail box. Mark which steps are priority 1.
- At the top, space for the date, tester, site address, version (commit) and
  browser. At the end, the result and who approved it.
- If a priority 1 step fails, the release isn't approved. Say how to report it.
- Say which accounts to use and who to ask for the passwords, never the passwords
  themselves: the repository is public. Use only the PayPal sandbox.
- Finish by putting the demo data back, such as a product's stock. The shop has
  no way to delete an order, so test orders stay.

**When it's done,** add it to "Releasing to production" in the runbook, after
`npm run test:qa`.

### 5. Finish the first security review
Follow "Security review before any release to production" above, and record it
in `docs/security-review.md`.

**Done: the review of the code.** Findings fixed:

- sign-in limited per visitor (#31)
- payments that could pay for more than one order (#32) or the wrong order (#33)
- email or password changes without the current password (#34)
- sessions that sign-out didn't end (#35)
- passwords with no rules (#36)
- text with no length limits (#37)
- raw server error messages sent to the browser (#38)
- a `JWT_SECRET` of any length (#39)
- demo accounts created with a password published in the repository (#40). The
  seeder now gives them random ones

**Still to do:**

1. **Packages and versions:** done 2026-12-20, and verified by the maintainer,
   see "Keep the packages up to date" under "Regular maintenance". The upgrades
   it lists are their own pull requests, after this review.
2. **Secrets:** done 2026-12-20. Scanning and push protection are on with no
   alerts, and the Git history holds no secrets.
3. **Settings outside the code,** which only the maintainer can see: MongoDB
   Atlas, Render, PayPal and GitHub. The checklist is in
   [security-review.md](security-review.md), for them to go through.
4. **`docs/security-review.md`:** started 2026-12-20, with the findings and the
   results so far. Finish it after step 3, with a decision for anything left
   open.
