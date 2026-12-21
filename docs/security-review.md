# Security review

The record of each security review: what was checked, when, on which commit, by
whom, and what was found, so that the next review can repeat it. A review is
needed before each release to production. What it covers is in "Security review
before any release to production" in the [maintenance plan](maintenance-plan.md).

**The repository is public.** A weakness that isn't fixed yet goes in the
maintainer's private security repository, never here, in a commit or in a pull
request. List it here once it's fixed.

## Reviews

| Started | Finished | Commit | Reviewer | Scope | Result |
|---|---|---|---|---|---|
| 2026-12-20 | | started on `0bec425` | jstoops | first review: all the code, packages, secrets and settings | in progress |

## First review

Started 2026-12-20 by jstoops, the maintainer. Claude Code sessions did the code
review and the checks that can be run from the repository; jstoops reviewed and
merged the fixes, and checks the settings only the maintainer can see.

| Part | Status |
|---|---|
| [1. The code](#1-the-code) | done |
| [2. Packages and versions](#2-packages-and-versions) | done 2026-12-20, verified by jstoops 2026-12-20 |
| [3. Secrets](#3-secrets) | done 2026-12-20 |
| [4. Settings outside the code](#4-settings-outside-the-code) | to do: jstoops |
| [5. Decisions](#5-decisions) | to do: jstoops |

### 1. The code

Checked against the OWASP Top 10 (2025), the OWASP API Security Top 10 (2023),
the OWASP Data Security Top 10, and OWASP's Database Security and NoSQL Security
cheat sheets. Each finding was fixed with a test that fails without the fix:

- sign-in limited per visitor (#31)
- payments that could pay for more than one order (#32) or the wrong order (#33)
- email or password changes without the current password (#34)
- sessions that sign-out didn't end (#35)
- passwords with no rules (#36)
- text with no length limits (#37)
- raw server error messages sent to the browser (#38)
- a `JWT_SECRET` of any length (#39)
- demo accounts created with a password published in the repository (#40). The
  seeder now gives them random ones, and the accounts on QA were changed on
  2026-12-20
- common passwords weren't refused when the server ran on Windows (#45). The
  hosted site runs on Linux, so it wasn't affected
- changes were accepted with the session cookie alone, without a CSRF token
  (#51). The cookie was already `SameSite=Strict`, which stops most cross-site
  requests. Found by CodeQL on #50, where it was reported as new because #50
  changed the line it points at

Security fixes from before the review are under "Security" in the
[release notes](release-notes.md).

### 2. Packages and versions

Done 2026-12-20, and verified by jstoops 2026-12-20: see "Keep the packages up to
date" under "Regular maintenance" in the plan (#41). The upgrades it lists are
their own pull requests, after this review.

### 3. Secrets

Done 2026-12-20.

- **GitHub's secret scanning and push protection are on** (verified by jstoops
  in Settings, Advanced Security, and with the API). There are no secret
  scanning alerts, open or closed.
- **The Git history holds no secrets.** All 98 commits, on every branch, were
  searched for files such as `.env`, database addresses with a password,
  `JWT_SECRET`, PayPal keys, private keys, cloud and API tokens, and passwords in
  code. Only placeholders (`REPLACE_ME`, `<your_secret>`) and the made-up values
  the tests use were found. The old README's example `JWT_SECRET`, `abc123`,
  can't be in use: the server refuses one shorter than 32 bytes in production.
- The one secret ever committed, the demo accounts' old password, no longer works
  (#40).

**To repeat it:**

```bash
# Expect "enabled" for secret_scanning and secret_scanning_push_protection
gh api repos/jstoops/proshop --jq '.security_and_analysis'

# Alerts, without the secrets themselves: expect none open
gh api repos/jstoops/proshop/secret-scanning/alerts \
  --jq '.[] | "\(.number) \(.secret_type_display_name) \(.state)"'

# Files like .env ever committed: expect only .env.example and example.env
git log --all --format='%h %ad' --date=short --name-status -- \
  '.env' '*.env' '.env.*' '**/.env' '**/.env.*'

# Lines ever added that look like secrets, with their commit and file. Check
# that each value is a placeholder or a test's made-up value
git log --all -p --format='COMMIT %h %ad' --date=short \
  -G'mongodb(\+srv)?://[^/:]+:[^@]+@|JWT_SECRET *[=:]|PAYPAL_[A-Z_]* *[=:]|PRIVATE KEY|AKIA[0-9A-Z]{16}|ghp_|github_pat_|[Pp]assword *[:=] *.[^ ]{4,}' \
  | grep -E '^COMMIT|^\+\+\+ |^\+.*(mongodb|JWT_SECRET|PAYPAL_|PRIVATE KEY|AKIA|ghp_|github_pat_|[Pp]assword)'
```

These commands print what they find, so run them on your own computer and don't
paste the output anywhere public. A scanner such as
[gitleaks](https://github.com/gitleaks/gitleaks) recognises more kinds of
secrets: `gitleaks git --redact .` in the project folder.

### 4. Settings outside the code

Only the maintainer can see these. Tick each item when it matches, and add a
note after it. Anything that doesn't match is either fixed or given a decision
in [part 5](#5-decisions). Check QA now, and each production service and
database before its first release.

**MongoDB Atlas,** for each project:

- [ ] **People:** only those who need it are in the organization and project, with
  the lowest role that works, and each has multi-factor authentication on.
- [ ] **Network Access (IP Access List):** only the Render service's outbound
  addresses (Render: the service's Connect, Outbound) and the computers that run
  tests or migrations. No `0.0.0.0/0` ("allow access from anywhere"). Remove
  addresses no longer used, and add one-off ones as temporary.
- [ ] **Database Access, the app's user:** may only read and write the shop's own
  database: the `readWrite` role on that database alone, not
  `readWriteAnyDatabase`, `dbAdmin` or `atlasAdmin`.
- [ ] **One user per environment:** QA and each production database have their own
  user and password, so that `.env` on a PC can never reach production.
- [ ] **Passwords:** generated by Atlas, kept only in Render, `.env` and the
  password manager. No unused or leftover temporary users.
- [ ] **Backups:** look at the cluster's Backup page, since free clusters have
  none. Production needs backups on, and one restore tried. QA's demo data can be
  reloaded with `npm run data:import`.
- [ ] **API keys and service accounts:** none, or only ones in use.
- [x] **MongoDB version:** supported (8.0, checked 2026-12-20).

**Render,** for each service:

- [ ] **People:** two-factor authentication on, and only those who need it in the
  workspace.
- [ ] **GitHub access:** Render's GitHub app can only see the repositories it
  deploys (GitHub, Settings, Applications, Render: "Only select repositories").
- [x] **`PROXY_HOPS` and `JWT_SECRET`:** `3`, and at least 32 bytes (QA, done
  2026-12-20).
- [ ] **The other settings** match the runbook's [Settings](runbook.md#settings)
  table: `NODE_ENV` is `production`, the QA site has sandbox PayPal keys and only
  production has live ones, and `QA_MONGO_URI` and `NODE_VERSION` aren't set.
  Secrets are only set here, never in the build or start command.
- [ ] **Deploys:** auto-deploy only from `main`. The deploy hook URL (Settings,
  Deploy Hook) deploys without signing in, so it isn't written anywhere; make a
  new one if it was.
- [ ] **HTTPS:** the site and any custom domain are served over HTTPS, with a valid
  certificate.
- [ ] **Logs:** a recent log shows no passwords, tokens or full database addresses.

**PayPal,** in the developer dashboard:

- [ ] **People:** two-step verification on the PayPal accounts that own the apps.
- [ ] **Apps:** a sandbox app for QA and development, and a separate live app used
  only by production. Their keys are only in Render, `.env` (sandbox only) and the
  password manager.
- [ ] **Features:** each app has only what the shop uses, accepting payments, and
  the others are off.
- [ ] **Webhooks:** none. The shop checks each payment with PayPal's API, so it
  needs none.
- [ ] **Secret:** a new one, if the current one was ever kept or pasted anywhere
  else. Add the new secret to Render first, then delete the old one.
- [x] **A payment on the QA site** with a sandbox buyer account works (done
  2026-12-20).

**GitHub,** the owner's account and the repository:

- [ ] **Account:** two-factor authentication on. Personal access tokens, SSH keys
  and authorized apps reviewed, and unused ones removed (Settings: Developer
  settings, SSH and GPG keys, Applications).
- [x] **Who can push:** only the maintainer. One collaborator and no deploy keys
  (checked 2026-12-20).
- [ ] **Installed GitHub Apps:** only those in use, such as Render and Claude, each
  limited to the repositories it needs.
- [x] **Secret scanning and push protection:** on, no alerts (see
  [Secrets](#3-secrets)).
- [ ] **More secret patterns:** in Settings, Advanced Security, turn on scanning
  for non-provider patterns (such as private keys and database connection
  strings) if it's offered. Decided 2026-12-20: on. Turning it on through the API
  on 2026-12-20 left it off, so it doesn't seem to be offered for this
  repository: check for the setting on that page.
- [x] **Dependabot alerts:** on, none open (checked 2026-12-20).
- [x] **Malware alerts:** on (2026-12-20).
- [x] **Dependabot security updates:** off, decided 2026-12-20 (see
  [Decisions](#5-decisions)).
- [x] **Code scanning:** CodeQL checks the code and the workflows on each pull
  request, each push to `main` and weekly (`codeql.yml`, added 2026-12-20). Its
  first run (#47) read all the code and found nothing, with 103 checks for the
  JavaScript and 23 for the workflows.
- [ ] **Private vulnerability reporting:** decide whether people can report a
  weakness privately (Settings, Advanced Security). If so, add a `SECURITY.md`
  that says how.
- [x] **A ruleset for `main`** (Settings, Rules): decide whether to block force
  pushes and deleting `main`, and to require the CI checks before merging.
  Decided 2026-12-20: all three. Applied 2026-12-20: the ruleset "main" requires
  Backend tests, Frontend tests and Browser test (full purchase), with no one
  allowed to bypass it.
- [x] **Actions token:** read-only by default, and Actions can't approve pull
  requests (checked 2026-12-20). `ci.yml` also limits it to reading.
- [x] **Actions secrets:** none, since CI needs none (checked 2026-12-20).
- [x] **Which actions may run** (Settings, Actions, General): decide between all of
  them and only GitHub's own and verified creators. The workflows only use
  GitHub's own (`actions/checkout`, `setup-node`, `cache`, `upload-artifact` and
  `github/codeql-action`). Decided and applied 2026-12-20: only GitHub's own.
- [ ] **Pinning:** decide whether to pin the actions to a commit, instead of a
  version tag such as `@v4`.
- [x] **Workflow runs from forks:** decide which outside contributors need
  approval before their pull requests run CI. Decided and applied 2026-12-20: all
  of them.

### 5. Decisions

One line for each finding or setting that is accepted, or fixed later, with why.

| Item | Decision | Why | By | Date |
|---|---|---|---|---|
| Dependabot security updates | off | The shop isn't live and has no team to handle the pull requests. Dependabot alerts and malware alerts are on, and the monthly package run takes the updates | jstoops | 2026-12-20 |

The review is finished when every part is done and nothing critical or high is
open. Then add the date and commit to the [Reviews](#reviews) table.
