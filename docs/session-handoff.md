# Session handoff

Practical notes for picking up the work in [maintenance-plan.md](maintenance-plan.md)
in a new session. Read the plan first: it has the approach and the next steps.
What changed is in [release-notes.md](release-notes.md). Releasing to production,
tasks run against a database and common problems are in [runbook.md](runbook.md):
add a line to its log for anything done by hand to a hosted site or a database.

## Where things stand (2026-12-22)

All finished work is merged, and all tests pass in CI. There is no production
database yet. Since the last handoff, the review of the code for task 5 found and
fixed ten security problems (#31 to #40), and the plan gained "Regular
maintenance": keeping the packages up to date, and checking the database's
indexes.

**Task 5,** the first security review recorded in
[security-review.md](security-review.md), is on hold: the code, the packages (#41)
and the secrets are done, and the maintainer will finish the rest (the checklist
of settings outside the code, and a decision for each item left open) later. The
package upgrades that #41 listed wait until the review is finished, each in its
own PR. Tasks 1 to 4 and 6 to 9 are done. **Next: task 10,** the gaps found by the
specification. The lost payments and the delivery rule are done; next are
returned orders, which the maintainer has now decided, and then the cart labels. Done so far:

- **Uploaded images (task 1):** done (#50). QA, demos and development keep them in
  MongoDB; `IMAGE_STORAGE=disk` keeps them in `UPLOADS_DIR` instead.
- **Unpaid orders (task 2):** done (#52). The shopper or an admin can cancel one,
  and it expires after `UNPAID_ORDER_HOURS` (24). Order requests are limited to
  600 per address in 15 minutes.
- **The implementation plan (task 3):** done. It's now an ordered guide to building
  the shop, and links to the code.
- **The UAT script (task 4):** done, in [uat-script.md](uat-script.md). Update it when
  a change to the shop alters a step or its wording.
- **The specification (task 8):** done, in [specification.md](specification.md).
- **The architecture document (task 9):** done, in [architecture.md](architecture.md).
- **Lost payments (task 10):** done (#60). The order page saves each PayPal order on the shop's
  order before it can be paid, and the server asks PayPal about them
  (`backend/utils/orderPayments.js`).
- **The delivery rule (task 10):** done (#61). An unpaid order needs a justification
  (`unpaidDelivery` on the order). Queries leave that field out unless they ask for it,
  and only an admin's order page does.

**Not decided yet:** whether production keeps images on a disk, in an outside service
or in MongoDB. The maintainer has to choose before the first release to production:
see "Where production keeps images" in the [runbook](runbook.md).

Most tests for tasks 1 and 2 need a database, so in a cloud session they only run in CI.

**Only the maintainer can do these,** so ask when the time comes:

- **For task 5:** go through "Settings outside the code" in
  [security-review.md](security-review.md), and decide each item left open.
- **Before deploying to a new Render service, such as production:** set
  `PROXY_HOPS` to `3`, and make sure `JWT_SECRET` is at least 32 bytes. Without
  either, the server won't start. Changing `JWT_SECRET` signs everyone out.
- **After tasks 1 and 2 (#50, #52):** run `npm run test:qa` again. It now uploads
  an image, and cancels and expires an order.
- **After task 2 (#52), confirm the late-payment decision:** a payment that arrives
  after its order was cancelled or expired is refused (409), and the order keeps
  the payment's details and shows "Refund due", for an admin to refund in PayPal
  (see the payment rows in the [runbook](runbook.md)). If that's not what you want,
  say what should happen instead, and it gets its own PR.
- **After task 1:** upload the images again for products added before the fix.
  `npm run test:qa` now uploads an image as well.

- **After task 4:** do the UAT script once on the QA site before the first release (see
  "Run the UAT script" in the [runbook](runbook.md)), and correct what isn't clear.
- **Open decisions:** they're listed in "Decisions for the maintainer" at the end of the
  [plan](maintenance-plan.md#decisions-for-the-maintainer). Add new ones there.
- **After task 7 (#57):** check that the `.env` on your PC has `NODE_ENV=development`,
  and add it if it doesn't.

Done by the maintainer on 2026-12-20, and logged in the runbook: `PROXY_HOPS` and
`JWT_SECRET` on the QA site, `npm run test:qa`, the newest Node.js 24 on Render
and on their PC, a sandbox payment on the QA site, and checking secret scanning.

The maintainer changed or removed the QA site's demo accounts, which had the
password that used to be in `backend/data/users.js` (2026-12-20). `npm run
data:import` now gives them new random passwords, which it prints once.

## Workflow the maintainer expects

- **One area per pull request**, on its own `claude/...` branch. (A cloud session
  is assigned one to start with.) The maintainer is the only person managing the
  repo. They review and merge the PRs themselves, and do not want the PRs
  watched.
- **Open a PR only when asked.** After finishing an area, push, check CI, report
  back and ask whether to open the PR. See "Pull requests" below for branches
  and merging.
- **Commit messages:** write them to a file and use `git commit -F <file>`.
  Messages with double quotes break when passed inline.
- **PR descriptions** cover what changed, the bugs found, how the tests were
  checked against the old code, behaviour changes and coverage. When
  coverage goes up, raise the minimums.
- **Specification:** a PR that changes what the shop does also updates
  [specification.md](specification.md). Requirement IDs never change and are never used
  again. Renaming a test it names means changing the name there too.
- **Design decisions:** a PR that makes one adds it to the log in
  [architecture.md](architecture.md#design-decision-log), and changes its diagrams if the
  parts, data or flows change. Check that a changed diagram still shows on GitHub.
- **Release notes:** each PR that changes more than documentation adds its
  entries under "Unreleased" in [release-notes.md](release-notes.md). The PR
  number is only known once it's open, so add them in a commit after opening it.
- **The repository is public.** Never commit passwords, keys or database
  addresses, or describe a security weakness that isn't fixed yet: tell the
  maintainer, who tracks it in a private repository.

## Pull requests: squash-merge, then delete the branch

A ruleset on `main` blocks force pushes and deleting it, and a PR can only be
merged once Backend tests, Frontend tests and Browser test (full purchase) pass.
Renaming one of those jobs in `ci.yml` means changing the ruleset too.

The maintainer merges with **Squash and merge** and deletes the branch, so
`main` gets one commit per PR and no leftover branches. Work so that this never
causes conflicts:

- **One branch per PR, cut from the latest `main`:** `claude/<topic>-<unique
  suffix>`. Push the branch, check CI, report, and open the PR only when asked.
- **Prefer one open PR at a time.** If the next area doesn't depend on the
  open PR, base it on `main` as well, and the PRs can merge in any order.
- **Stack only when the next area builds on the unmerged one** (for example,
  both change the coverage minimums or the same files). Base the second PR on
  the first PR's branch. When the first is squash-merged and its branch
  deleted, GitHub moves the second PR to `main`. That PR then shows
  conflicts, because it still carries the first PR's original commits, which
  `main` has as one squashed commit with the same content. Fix it by merging
  `main` in, never by rebasing or force-pushing an open PR:

  ```bash
  B=claude/<second PR's branch>
  git fetch -q origin main $B
  git diff --quiet origin/main <first PR's last commit> && echo "main == first PR"
  git checkout -q -B fix origin/$B
  git merge --no-edit origin/main     # conflicts are expected here
  # main holds exactly what this branch was built on, so every conflict
  # resolves to this branch's version
  git checkout --ours -- . && git add -A
  git diff --cached --quiet origin/$B && echo "same content as before: safe"
  git commit -F <message file> && git push origin fix:$B
  ```

  Only take `--ours` everywhere when the first check printed `main == first
  PR`. If `main` has other changes too, resolve those files by hand. Once
  merged, the merge commit disappears into the squash, so `main` stays one
  commit per PR. Do this after each merge in a stack (#19–#21 were updated
  this way).
- **A PR that deletes files** (such as #22) conflicts with any open PR that
  changed them. Resolve those conflicts by keeping the deletion
  (`git rm -r --cached <path>`).
- **After a PR is merged**, update `main` and delete the local branch. Git doesn't
  see a squashed branch as merged, so check that the content matches first:

  ```bash
  B=claude/<merged branch>
  git fetch -q --prune origin && git switch main && git merge --ff-only origin/main
  git diff --quiet main $B && git branch -D $B
  ```

- **In a cloud session**, restart the session's branch from `main` instead.
  The remote branch is sometimes deleted after merging, and sometimes left
  holding the old pre-squash commits. Replace it only after checking that its
  content matches `main`:

  ```bash
  B=claude/<session branch>
  git fetch -q --prune origin
  git checkout -q -B $B origin/main
  if git ls-remote --exit-code origin refs/heads/$B >/dev/null; then
    git diff --quiet origin/$B origin/main && \
      git push --force-with-lease=$B:$(git rev-parse origin/$B) -u origin $B
  else
    git push -u origin $B
  fi
  ```

## On the maintainer's PC (Windows)

- **Everything runs here:** all the tests, including those that need MongoDB (the
  first run downloads it), and `gh pr`.
- **Install frontend packages from inside `frontend`:** `cd frontend && npm
  install`. On Windows, `npm install --prefix frontend` adds the root project to
  `frontend/package.json` as a dependency called `proshop2`. The root `npm run
  build` runs that command too, so check `git status` afterwards. To only build,
  use `npm run build --prefix frontend`.
- **`.env` points at the QA database**, which holds the demo data, so `npm run
  dev` changes it. `npm run data:import` and `npm run data:destroy` delete every
  order, product and user in it without asking: never run them here unless the
  maintainer asks.
- **Don't block a script that started an in-memory MongoDB** (for example with
  `spawnSync`). Nothing then reads MongoDB's log output, and after a while the
  database stops answering.

## In a cloud session

- **The maintainer's database can't be reached from here** (the network
  allows only listed hosts, and its credentials must never be pasted into the
  chat). It is for QA and demos only, not production. Anything against it is run
  by the maintainer, or on their computer if the session is attached to it. See
  "Testing against a real database" in the plan for when, and the rules.
- **MongoDB can't run here.** `mongodb-memory-server` downloads its binary from
  `fastdl.mongodb.org`, which the network blocks, and running a downloaded
  mongod binary is not allowed. The backend tests that need a database are
  cancelled there and **only run in CI**. Unit tests (middleware, utils,
  upload with `User.findById` mocked) do run.
- **Use CI to run database tests.** Push, wait for the run, then read the log:

  ```bash
  # Look the run up by commit: filtering by branch misses runs on other
  # branches (a PR's own branch) and waits for ever
  rid=$(gh api "repos/jstoops/proshop/actions/runs?head_sha=$(git rev-parse HEAD)" \
    --jq '.workflow_runs[0].id')
  gh api repos/jstoops/proshop/actions/runs/$rid --jq '.status+" "+(.conclusion//"")'
  gh api repos/jstoops/proshop/actions/runs/$rid/jobs --jq '.jobs[] | .name+": "+.conclusion+" "+(.id|tostring)'
  gh api repos/jstoops/proshop/actions/jobs/<job id>/logs | grep -E "# (tests|pass|fail)|all files|not ok"
  ```

- **Only `gh api` (REST) works.** `gh pr` and GraphQL don't. Open a PR with
  `gh api repos/jstoops/proshop/pulls -f title=... -f head=$B -f base=main -F body=@file.md`.
- **The frontend dev server** (`npm start`, Vite on port 3000) proxies `/api`
  and `/uploads` to the backend on port 5000. The backend can't connect to
  MongoDB here, but for a smoke test you can import `backend/app.js` and
  `listen()` without `connectDB()`: routes that don't touch the database
  (such as `/api/config/paypal`) work.

## Commands

```bash
# Backend (in a cloud session, the tests that need a database only run in CI)
node --test backend/tests/*.test.js
node --test backend/tests/upload.test.js          # one file

# Frontend (Vite + Vitest)
cd frontend
npx vitest run src/screens/ProductScreen.test.jsx  # one file
npm test -- --coverage                              # enforces the CI minimums
npm run lint                                        # ESLint, fails on warnings
npm run build                                       # to frontend/build

# Browser test (in a cloud session, only runs in CI)
npx playwright install chromium                     # once, and after upgrading Playwright
npm run build --prefix frontend && npm run test:e2e
npx playwright test --list                          # checks the config loads

# Real-database tests: by hand before a release, never in CI. Need
# QA_MONGO_URI in .env (see "Real-database tests" below)
npm run test:qa
npm run test:qa -- orders                           # one file

# Check new tests catch the bug: swap the original back in, run, restore
cp src/screens/X.jsx /tmp/X.new.jsx && git show HEAD:frontend/src/screens/X.jsx > src/screens/X.jsx
npx vitest run src/screens/X.test.jsx
cp /tmp/X.new.jsx src/screens/X.jsx
```

Coverage minimums are in two places: `frontend/vite.config.js`
(`test.coverage.thresholds`), and the `--test-coverage-*` flags in
`.github/workflows/ci.yml` for the backend.

## Frontend test toolkit (`frontend/src/testUtils.jsx`)

- **`makeStore(preloadedState)`:** a Redux store with the real API slice, cart
  and auth reducers.
- **`mockApi(routes)`:** replaces `fetch` with a fake API.
  - Each key is `"METHOD /path"`, and maps to `{ status, body }`, or to a
    function `({ body, query }) => ({ status, body })`.
  - An `Error` value simulates a network failure.
  - Requests with no matching route get a 501 response.
  - It records `api.calls` (`method`, `path`, `query`, `body`).
  - Call `api.restore()` in `afterEach`.
  - Keep server state in a closure, so pay/deliver/review updates show up on refetch.
- **`LocationDisplay`:** renders the current path and query string, for
  asserting navigation.
- **Patterns used in every screen test:**
  - `vi.mock('react-toastify', ...)`, then assert on `toast.error` and `toast.success`.
  - `vi.spyOn(window, 'confirm')` for delete/create confirmations.
  - Wrap with `<HelmetProvider>` when the page renders `Meta`.
  - PayPal stand-in: see `OrderScreen.test.jsx`, which mocks
    `@paypal/react-paypal-js` and keeps the button props so tests can call
    `createOrder`, `onApprove` and `onError`.
  - Each test file renders the real screens inside `<Routes>`, with simple
    stand-ins for the pages they navigate to.

## Browser test (`e2e/`)

- **`e2e/server.js`** starts an in-memory MongoDB with the seed data
  (`backend/data`), a fake PayPal API (`e2e/fakePayPal.js`, port 5056) and the
  real backend in production mode on port 5055, serving `frontend/build`.
  Playwright starts it through `webServer` in `playwright.config.js`.
- **It never touches the QA database.** Tests that do are kept separate and
  never run in CI: see "Testing against a real database" in the plan.
- **PayPal is stubbed at both ends.** The test serves `e2e/paypalSdkStub.js`
  in place of `https://www.paypal.com/sdk/js`; its "Pay with PayPal" button
  runs the page's `createOrder` and `onApprove`, creating and capturing the
  order on the fake API, where the backend then verifies it. Every other
  outside request is refused.
- **A failure prints the page text and the browser log** (console messages,
  failed requests, 4xx/5xx responses with their bodies) to the CI log.
  Screenshots are uploaded as an artifact, but artifacts can't be downloaded
  from a cloud session, so the log is what to read.
- **Locally with a different Chromium:** set `CHROMIUM_PATH` (in a cloud
  session, `/opt/pw-browsers/chromium`).
- **Lint runs as its own CI step** (`npm run lint` in `frontend/`). Vite
  doesn't lint while building, as react-scripts did.

## Real-database tests (`e2e-qa/`)

When to run them, and the rules, are in "Testing against a real database" in
the plan. How they work:

- **They run the real server** (`backend/server.js`, in production mode on port
  5065) with `QA_MONGO_URI` as its database. `playwright.qa.config.js` starts it.
- **Everything belongs to a test account.** Those have an email on
  `qa-e2e.example`, a domain no real account can have. Cleaning up removes the
  run's test accounts, with the orders and products that are theirs. So a test
  must only order, review and change products made with `createProduct`.
- **A run that was killed leaves its data behind.** The next run removes it once
  it's an hour old (sooner could disturb a run someone else has in progress).
- **Payments are real PayPal sandbox orders**, paid with PayPal's test card
  through its API, because the popup needs a person to sign in. The page's
  PayPal button is the same stand-in that the CI browser test uses.
- **The safety checks have their own tests**, on an in-memory database, in
  `backend/tests/qaTestData.test.js`. Those do run in CI.
- **To try changes to the suite without touching the QA database**, point
  `QA_MONGO_URI` at a local or in-memory MongoDB.

## Display helpers (`frontend/src/utils`)

Use these rather than formatting inline, so every page reads the same:
- `formatDate` ("May 1, 2024") and `formatDateTime` ("May 1, 2024, 10:00 AM"),
  in the viewer's time zone.
- `formatPrice` ("$27.00", "$1,234.50"), for numbers and the cart's numeric
  strings.
- `errorMessage(err)` for any failed API request: the server's message, or a
  readable one for a network failure (`NETWORK_ERROR_MESSAGE`, which tests
  assert on) or a non-JSON answer.

## Gotchas found along the way

- **Pages can only load from the shop and PayPal.** The security headers
  (`backend/middleware/securityHeaders.js`) block scripts, requests and frames
  from anywhere else; images may come from any HTTPS site. If a page needs
  another service, add it there. The frontend dev server doesn't send these
  headers, so check in production mode (the browser tests do).
- **10 wrong passwords block an email for 15 minutes, and 50 block a visitor's
  address** (`backend/middleware/loginLimiter.js`). The counts are kept in
  memory and aren't cleared with the test database, so tests that get
  passwords wrong on purpose need an email of their own. All the tests in a file
  share one address (localhost), so keep the wrong passwords in
  `backend/tests/api.test.js` well under 50.
- **Uploaded images are served at `/uploads/<name>` in every mode,** from MongoDB
  or `UPLOADS_DIR` (`backend/utils/imageStorage.js`), never from the project
  folder. The server checks the bytes are a PNG, JPEG or WebP and names the file
  by what they are, whatever the browser said. Uploads are held in memory, at
  most 2 MB, and one address may send 30 in 15 minutes. The counts are kept in
  memory, so keep each upload test file well under 30; the limit itself is
  tested on an app of its own (`uploadLimiter.test.js`). `upload.test.js` uses
  `disk` and runs anywhere; `upload.mongodb.test.js` needs MongoDB, so only runs
  in CI.
- **Changes made with the session cookie need its CSRF token**
  (`backend/middleware/csrfProtection.js`): any request but GET, HEAD and
  OPTIONS, except signing in, registering and signing out, must send the
  `X-CSRF-Token` header. The server gives the token with the user on signing
  in, registering and updating the profile, and the frontend sends it from
  `userInfo` (`prepareHeaders` in `apiSlice.js`). Without it the answer is 401,
  which signs the page out. In backend tests, sign in with `login()` or use
  `browser()` in `api.test.js`, which keep the token; a hand-made cookie needs
  `csrfTokenFor(token)` too. In `e2e-qa`, `openShop`'s `api` sends it.
- **Closing an order and paying it each match only an unpaid, open order**
  (`OPEN_AND_UNPAID` in `backend/utils/orderPayments.js`). A new change to an
  order's payment or delivery must use it too, or it could act on a closed one.
  Closing also skips a delivered order: an admin can deliver one that isn't paid.
  Tests make an order look older with `Order.collection.updateOne`: the model
  doesn't let `createdAt` change.
- **`PROXY_HOPS` must match the proxies in front of the app.** It's how Express
  finds the visitor's address, which the sign-in limit counts by, and the
  server refuses to start in production without it. On Render it's 3, checked
  on the hosted QA site on 2026-12-20. Render keeps whatever the visitor sends
  in `X-Forwarded-For` and adds the visitor's address (twice), Cloudflare's and
  its own, and the app is reached from a local proxy. So `trust proxy: true`
  would let visitors choose their address. If Render changes this, the test
  "counts by the visitor's own address behind Render's 3 proxies" in
  `backend/tests/loginLimiter.test.js` shows the header to check against: log
  `req.get('x-forwarded-for')` on the sign-in route for one request, as was
  done then.
- **The server builds its indexes before it starts, and stops if one fails**
  (`backend/config/db.js`). Each PayPal transaction id may be on one order
  only (a unique index in `orderModel.js`); the pay route relies on it when
  two payments arrive at once. Data that breaks an index, such as two orders
  with the same transaction, stops the server with MongoDB's E11000 error.
  A new unique index needs a check of each database's data before release.
- **The Node.js version is set in one place:** `engines` in `package.json`
  (`24.x`). Render installs the newest matching release on each deploy, and CI
  reads it with `node-version-file`. Keep a range with an upper bound: Render
  warns that one such as `>=24` always takes the newest Node.js, whatever its
  major version.
- **pnpm lockfile:** `pnpm-lock.yaml` is v6 format. Regenerate it with
  `npx -y pnpm@8 install --lockfile-only` (pnpm 10 would rewrite it as v9).
- **`findByText` can match an input's own text.** After typing into a
  `<textarea>`, `findByText` matches the textarea itself. Add
  `{ selector: 'p' }` (or similar) when waiting for content to appear on the page.
- **A refetch can render before the code after `unwrap()` runs.** The refetched
  data can appear before the rest of the handler (for example, clearing a form)
  has run. Use `waitFor` for state that changes after the request.
- **Upload bodies can't be read back.** jsdom's `FormData` can't be read as
  text from a `Request`. `mockApi` records it as `'[unreadable body]'`.
- **Mutations need `.unwrap()`.** RTK Query mutations only reach a `catch`
  block when unwrapped; this is how the admin-page bugs happened.
- **Frontend forms send numbers as strings.** The backend parses numbers with
  `backend/utils/toNumber.js`, which accepts numeric strings and rejects
  everything else as `NaN`.
- **Node's coverage only counts files a test loads.** Check backend coverage
  minimums with a test that loads `app.js`, not a single-utility test.
- **Frontend tests run in UTC** (`test.env` in `frontend/vite.config.js`), since
  the pages show dates in the viewer's time zone. To test another zone, pass
  `timeZone` to `formatDate` or `formatDateTime`, as their tests do.
- **The frontend coverage report isn't committed.** `npm test -- --coverage`
  writes it to `frontend/coverage` (open `index.html` there); it's in
  `.gitignore`. It used to be tracked, so every PR rewrote about 60 report
  files and stacked PRs conflicted in them.
- **Mocked PayPal fetches must include the currency.** Payments must report
  `currency_code: 'USD'`; the `mockPayPal` helper in `backend/tests/api.test.js`
  does this.
- **Playwright's `getByTitle` misses react-icons labels.** The `title` prop
  renders an SVG `<title>` element, not a `title` attribute. Use
  `locator('svg title')`. (Testing Library's `getByTitle` finds both.)
- **Vitest keeps Node's `fetch` and `Request`**, which reject relative URLs
  such as `/api/orders`. `setupTests.js` makes `Request` resolve them against
  the page, as a browser does.
- **`mockApi` records a call only after reading its body**, which with Node's
  `Request` happens a moment after the request starts. To test something
  while a request is in flight, wait for the route to be reached (see
  "disables the button while signing in" in `auth.test.jsx`) before checking
  `api.calls`.
- **jsdom is pinned to 30.1.** Vitest 5.1 reads jsdom internals to send
  `FormData` uploads and can't with jsdom 31 ("Vitest cannot read the bytes
  of a jsdom Blob"). Try upgrading jsdom when Vitest is upgraded.
- **Use `vi.resetModules()` and `await import()`** to load a fresh copy of a
  module (in place of Jest's `isolateModules`), e.g. to re-read localStorage.
