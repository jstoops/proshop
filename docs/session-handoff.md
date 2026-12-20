# Session handoff

Practical notes for picking up the work in [maintenence-plan.md](maintenence-plan.md)
in a new session. Read the plan first: it has the history, the approach and
the next steps.

## Open item: email migration on the real database (start here)

#21 made emails case-insensitive: they are stored trimmed and lowercased, and
sign-in lowercases what is typed. Existing accounts keep whatever case they were
registered with until the one-off migration runs, and **until then an account
stored with capitals (`Jane@Example.com`) can't sign in**. The maintainer runs
the migration and the checks below on their own PC against the real database.
This cloud session can't reach that database (see "Environment quirks"), so the
next session's job is to collect the results, check them against "Done when",
and help with anything left over.

**What the maintainer runs** (from the repo root on the latest `main`, with
`MONGO_URI` in `.env` pointing at the real database):

1. **Dry run:** `npm run data:lowercase-emails -- --dry-run`. Changes nothing.
   The report reads:

   ```text
   Checked 120 users.
   Would update 3:
     <id>: "Jane@Example.com" -> "jane@example.com"
   1 email(s) used by more than one account, left unchanged:
     sam@example.com: <id> ("Sam@Example.com"), <id> ("sam@example.com")
   1 account(s) with no usable email, left unchanged:
     <id>: null
   ```

   The exit code is 1 if any email is used by more than one account, and 0
   otherwise (`echo $?` in bash, `$LASTEXITCODE` in PowerShell).
2. **Real run:** `npm run data:lowercase-emails`. Same report, with
   `Updated` instead of `Would update`. Accounts in a clash or with no usable
   email are left unchanged.
3. **Clashes, if any:** two accounts that differ only by case can't both keep
   the email, so someone decides which one to keep. Look at which has the
   orders (`orders.user`) and reviews (`products.reviews.user`). Move those to
   the account being kept, then delete the other account or give it a
   different email. The script doesn't do this, so that nothing is merged
   without a decision. If the maintainer asks, write a one-off script for it
   in `backend/scripts/` the same way as `lowercaseEmails.js`: a dry run first,
   with tests.
4. **Dry run again** until it prints `Would update 0:` with no clash or
   unusable-email lines, and exits 0.
5. **Database checks** in `mongosh` (or Compass) against the same database:

   ```js
   // Emails not stored trimmed and lowercased: expect 0
   db.users.countDocuments({ $expr: { $ne: ['$email',
     { $toLower: { $trim: { input: { $ifNull: ['$email', ''] } } } }] } })
   // Emails shared by more than one account in any case: expect no results
   db.users.aggregate([
     { $group: { _id: { $toLower: { $trim: { input: { $ifNull: ['$email', ''] } } } },
                 n: { $sum: 1 } } },
     { $match: { n: { $gt: 1 } } }])
   // The unique index on email is still there: expect email_1 with unique: true
   db.users.getIndexes()
   ```

6. **The shop against the real database**, after deploying `main` (or with
   `npm run dev` pointed at it). The Playwright suite (`npm run test:e2e`)
   always uses its own in-memory database and fake PayPal: it's safe to run on
   the PC, but it doesn't touch the real data. These checks do:
   - **Sign in** to an account whose email was stored with capitals (one from
     the report), typing it in a different case. It should work.
   - **Register** with an existing email in a different case. Expect "User
     already exists".
   - **Change a profile email** to another account's email in a different
     case. Expect "Email already in use".
   - **Place an order** for 2 of a product and note its `countInStock` before
     and after. It should go down by 2 when the order is placed, and not again
     when it's paid (PayPal sandbox). Orders placed before #21 were never
     deducted, and the migration doesn't change stock.
   - **Two shoppers, last item:** set a product's stock to 1 and place an
     order for it from two browsers. One succeeds; the other gets "Not enough
     stock for ...".

**How the next session checks afterwards:**

- `git fetch origin main` and read this section and the plan's "Next steps".
  Nothing in the code needs to change for the migration.
- **Ask the maintainer for:**
  - the dry-run and real-run reports, with exit codes
  - the final dry run
  - the three `mongosh` results
  - how each check in step 6 went

  The reports list customer emails and ids: say that counts, exit codes and
  redacted lines are enough, and never ask for `MONGO_URI` or other
  credentials.
- **If the session is attached to the maintainer's computer** (Remote
  Control), it can run the dry run and the `mongosh` checks there itself,
  with their approval. Run the real migration only if they ask for it.
- **Done when:**
  - the final dry run says `Would update 0:`, lists no clashes or unusable
    emails, and exits 0
  - the first `mongosh` query returns 0 and the second returns nothing
  - `email_1` is still unique
  - the sign-in, register and stock checks behaved as described

  Then remove "0. Open" from the plan's next steps and this section, in a
  docs PR.
- **If something is off:**
  - **A user still can't sign in:** run `db.users.find({ email: /^jane/i })`
    and look for stray spaces or a second account.
  - **The real run reports an error mid-way:** it is safe to re-run, because
    updated accounts are already lowercase and are skipped.
  - **Stock didn't go down:** check the server is running a build from after
    #21 (`git log -1` on the deployed code).
  - **Anything else:** write a failing test for it first, as in the plan's
    "Approach".

## Workflow the maintainer expects

- **One area per pull request**, on the `claude/...` branch the session is
  assigned (each new session gets its own; set `B` to it in the commands
  below). The maintainer is the only person managing the repo. They review and
  merge the PRs themselves, and do not want the PRs watched.
- **Open a PR only when asked.** After finishing an area, push, check CI, report
  back and ask whether to open the PR. See "Pull requests" below for branches
  and merging.
- **Commit messages:** write them to a file and use `git commit -F <file>`.
  Messages with double quotes break when passed inline.
- **PR descriptions** cover what changed, the bugs found, how the tests were
  checked against the old code, behaviour changes and coverage. Each area so
  far raised the coverage minimums.

## Pull requests: squash-merge, then delete the branch

The maintainer merges with **Squash and merge** and deletes the branch, so
`main` gets one commit per PR and no leftover branches. Turning on
"Automatically delete head branches" (repository Settings → General → Pull
Requests) does the deleting. Work so that this never causes conflicts:

- **One branch per PR, cut from the latest `main`:** `claude/<topic>-<unique
  suffix>`. The session's own branch can carry the first one. Push the
  branch, check CI, report, and open the PR only when asked.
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
- **After the last PR is merged**, restart the session branch from `main`.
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

## Environment quirks (cloud session)

- **The maintainer's database can't be reached from here** (the network
  allows only listed hosts, and its credentials must never be pasted into the
  chat). Anything against real data is run by the maintainer, or on their
  computer if the session is attached to it.
- **MongoDB can't run here.** `mongodb-memory-server` downloads its binary from
  `fastdl.mongodb.org`, which the network blocks, and running a downloaded
  mongod binary is not allowed. The 49+ backend tests that need a database are
  cancelled locally and **only run in CI**. Unit tests (middleware, utils,
  upload with `User.findById` mocked) do run locally.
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
- **pnpm lockfile:** `pnpm-lock.yaml` is v6 format. Regenerate it with
  `npx -y pnpm@8 install --lockfile-only` (pnpm 10 would rewrite it as v9).

## Commands

```bash
# Backend (unit tests run locally; database tests need CI)
node --test backend/tests/*.test.js
node --test backend/tests/upload.test.js          # one file

# Frontend (Vite + Vitest)
cd frontend
npx vitest run src/screens/ProductScreen.test.jsx  # one file
npm test -- --coverage                              # enforces the CI minimums
npm run lint                                        # ESLint, fails on warnings
npm run build                                       # to frontend/build

# Browser test (needs MongoDB, so CI only in a cloud session)
npm run build --prefix frontend && npm run test:e2e
npx playwright test --list                          # checks the config loads

# Check new tests catch the bug: swap the original back in, run, restore
cp src/screens/X.jsx /tmp/X.new.jsx && git show HEAD:frontend/src/screens/X.jsx > src/screens/X.jsx
npx vitest run src/screens/X.test.jsx
cp /tmp/X.new.jsx src/screens/X.jsx

# One-off: lowercase stored emails (#21). Dry run first; exits 1 and lists
# the accounts if two would end up with the same email (merge those by hand)
npm run data:lowercase-emails -- --dry-run
npm run data:lowercase-emails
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
