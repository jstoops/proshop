# Architecture

How ProShop fits together: what people do with it, which parts it's made of, where they
run, and why it was built this way. It describes the shop as it was on 2026-12-22.

What the shop must do is in the [specification](specification.md), whose IDs (`BR`, `FR`,
`NFR`) are used here. How to build it is in the
[implementation plan](implementation-plan.md), and how to run it in the
[runbook](runbook.md).

**The repository is public.** Name the services here, but never their addresses,
accounts or keys, and never a weakness that isn't fixed yet.

## Contents

- [Business architecture](#business-architecture)
  - [Who does what](#who-does-what)
  - [The life of an order](#the-life-of-an-order)
- [Logical architecture](#logical-architecture)
  - [The parts](#the-parts)
  - [How a request is handled](#how-a-request-is-handled)
  - [The data](#the-data)
  - [Signing in](#signing-in)
  - [Paying](#paying)
- [Physical architecture](#physical-architecture)
  - [The hosted site](#the-hosted-site)
  - [Development and testing](#development-and-testing)
  - [Limits of this setup](#limits-of-this-setup)
- [Design decision log](#design-decision-log)

## Business architecture

### Who does what

```mermaid
flowchart LR
  shopper(["Shopper"])
  admin(["Admin"])
  maintainer(["Maintainer"])

  subgraph shop["ProShop"]
    browse["Find and compare products"]
    account["Have an account"]
    order["Order and check out"]
    pay["Pay"]
    follow["Follow orders"]
    catalog["Manage products and stock"]
    fulfil["Deliver orders, and record returns"]
    users["Manage accounts"]
  end

  release["Test, release and run the shop"]
  paypal[["PayPal"]]

  shopper --> browse & account & order & pay & follow
  admin --> catalog & fulfil & users
  maintainer --> release
  release -.-> shop
  pay --> paypal
  admin -- "refunds" --> paypal
```

**Shoppers** find products, order, pay and follow their orders. **Admins** run the shop:
its products and stock, its orders and its accounts. Refunds are made in PayPal, not in the
shop. The **maintainer** releases the shop and looks after it. An admin is a shopper's
account with more rights, so an admin can also shop.

| Capability | Business requirements | Functional requirements |
|---|---|---|
| Find and compare products | BR-01 | FR-01 to FR-05 |
| Have an account | BR-02 | FR-10 to FR-16 |
| Order and check out | BR-03, BR-05 | FR-20 to FR-27 |
| Pay | BR-04 | FR-30 to FR-35 |
| Follow orders | BR-06 | FR-40 to FR-44 |
| Manage products, orders and accounts | BR-07 | FR-50 to FR-56 |
| Test, release and run the shop | BR-10 | none: NFR-50 to NFR-54 |

### The life of an order

```mermaid
stateDiagram-v2
  state "In the cart" as Cart
  state "Unpaid, items reserved" as Unpaid
  state "Refund due" as Refund
  state "Delivered, not paid" as DeliveredUnpaid
  state "Returned, never paid" as Returned

  [*] --> Cart: shopper adds products
  Cart --> Unpaid: shopper places the order
  Unpaid --> Paid: PayPal confirms the payment
  Unpaid --> Cancelled: shopper or admin cancels
  Unpaid --> Expired: not paid within 24 hours
  Paid --> Delivered: admin marks it delivered
  Unpaid --> DeliveredUnpaid: admin delivers it with a justification
  DeliveredUnpaid --> Delivered: PayPal confirms the payment
  Cancelled --> Refund: a payment arrives late
  Expired --> Refund: a payment arrives late
  Delivered --> Refund: admin records its return
  DeliveredUnpaid --> Returned: admin records its return
  Returned --> Refund: a payment arrives late
  Delivered --> [*]
  Returned --> [*]
  Cancelled --> [*]
  Expired --> [*]
  Refund --> [*]: admin refunds it in PayPal
```

Placing an order takes its items out of stock. Paying and delivering don't change the
stock again. Cancelling, expiring or returning puts the items back, once. A paid order can't
be cancelled in the shop, and a cancelled or expired one can't be paid or delivered. If a
payment still arrives for one, the order stays closed and says "Refund due". It goes on
saying so after the refund, since the shop isn't told about it.

- The 24 hours are a setting, `UNPAID_ORDER_HOURS`.
- An admin can also mark an unpaid order delivered, by giving a justification, which only
  admins see (DD-26). It can still be paid, but it no longer expires and can't be cancelled,
  since its items have gone out.
- An admin can record that a delivered order came back, as a whole (DD-29). It then says
  "Refund due" if it was paid. If it wasn't, it can't be paid any more.

## Logical architecture

### The parts

```mermaid
flowchart TB
  subgraph browser["Browser: React app (frontend/src)"]
    screens["Screens and components"]
    store["Redux store: cart and signed-in user"]
    query["API slices (RTK Query)"]
    storage[("Local storage")]
    sdk["PayPal's buttons"]
  end

  subgraph server["Server: Node.js and Express (backend)"]
    static["Built React app"]
    routes["Routes and middleware"]
    controllers["Controllers"]
    utils["Rules: prices, unpaid orders, passwords, payments"]
    images["Image storage"]
    models["Models (Mongoose)"]
    sweep["Hourly check of unpaid orders"]
  end

  db[("MongoDB")]
  disk[("Disk, optional")]
  paypal[["PayPal API"]]

  static -- "loads the app" --> screens
  screens --> store & query & sdk
  store <--> storage
  query -- "JSON over HTTPS" --> routes
  sdk -- "create and take the payment" --> paypal
  routes --> controllers
  routes --> images
  controllers --> utils & models
  utils --> models
  utils -- "check the payment" --> paypal
  sweep --> utils
  images --> models
  images -.-> disk
  models --> db
```

**In the browser,** the React app has a screen for each page. The cart and the signed-in
user are in a Redux store, and saved in local storage. All other data comes from the
server, through the API slices.

**On the server,** one Express app serves both the API and the built React app. Controllers
handle requests, rules shared between them are in `backend/utils`, and only the models talk
to MongoDB. Uploaded pictures are kept in MongoDB or on a disk, depending on
`IMAGE_STORAGE`.

**The browser is never trusted** with prices, stock, payments or who may do what. It shows
them, and the server decides (NFR-04, NFR-20).

| Part | Where |
|---|---|
| Screens, components | [`frontend/src/screens`](../frontend/src/screens), [`components`](../frontend/src/components) |
| Store, API slices | [`store.js`](../frontend/src/store.js), [`frontend/src/slices`](../frontend/src/slices) |
| Express app, start-up | [`app.js`](../backend/app.js), [`server.js`](../backend/server.js) |
| Routes, middleware | [`backend/routes`](../backend/routes), [`backend/middleware`](../backend/middleware) |
| Controllers, rules | [`backend/controllers`](../backend/controllers), [`backend/utils`](../backend/utils) |
| Models | [`backend/models`](../backend/models) |

### How a request is handled

```mermaid
flowchart TB
  request(["Request"]) --> headers["Security headers"]
  headers --> parse["Read the body and cookies"]
  parse --> csrf{"CSRF token, for a change?"}
  csrf -- "valid, or not needed" --> limit{"Within the limits?"}
  limit -- "yes" --> auth{"Signed in, and an admin if needed?"}
  auth -- "yes" --> controller["Controller"]
  controller --> model["Model: checks the data"]
  model --> answer(["Answer as JSON"])

  csrf -- "missing or wrong: 401" --> error["Error handler"]
  limit -- "no: 429" --> error
  auth -- "no: 401" --> error
  controller -- "refused: 4xx" --> error
  model -- "invalid: 400" --> error
  error --> answer
```

Each request passes these checks in this order, and any of them can stop it. (The limit on
wrong current passwords comes after signing in, since it counts by account.) The error
handler turns every failure into JSON with a message, and in production hides the details of
unexpected ones. Not every route has every check: products can be read by anyone, and only
signing in, changing a profile, orders and uploads are limited. When an API answer is 401,
the page signs the user out.

### The data

```mermaid
erDiagram
  USER ||--o{ ORDER : places
  USER ||--o{ REVIEW : writes
  USER ||--o{ PRODUCT : creates
  USER ||--o{ IMAGE : uploads
  PRODUCT ||--o{ REVIEW : contains
  ORDER ||--|{ ORDER_ITEM : contains
  PRODUCT ||--o{ ORDER_ITEM : "is copied to"

  USER {
    ObjectId _id
    string name
    string email UK "lowercase"
    string password "bcrypt hash"
    boolean isAdmin
    number sessionVersion "ends older sessions"
  }
  PRODUCT {
    ObjectId _id
    string name
    string image "address"
    string brand
    string category
    string description
    number price
    number countInStock
    number rating "average"
    number numReviews
  }
  REVIEW {
    string name
    number rating "1 to 5"
    string comment
  }
  ORDER {
    ObjectId _id
    object shippingAddress
    number itemsPrice
    number shippingPrice
    number taxPrice
    number totalPrice
    boolean isPaid
    object paymentResult "its PayPal id is unique"
    array paypalOrderIds "payments started"
    boolean checkPayments "one may be unreported"
    boolean isDelivered
    object unpaidDelivery "why, and who"
    date returnedAt
    object returnRecordedBy "who"
    boolean stockReserved
    date closedAt
    string closedReason "cancelled or expired"
    boolean refundDue
  }
  ORDER_ITEM {
    string name
    string image
    number price
    number qty
  }
  IMAGE {
    string name UK
    string contentType
    binary data
  }
```

There are four collections: users, products, orders and images. Reviews are stored inside
their product, and order items inside their order. An order item is a **copy** of the
product's name, picture and price, so an order stays as it was when the product changes or is
deleted. Deleting a user leaves their orders and reviews. The images collection is only used
when `IMAGE_STORAGE` is `mongodb`.

The diagram leaves out some fields, such as dates. The full list is in
[`backend/models`](../backend/models).

### Signing in

```mermaid
sequenceDiagram
  actor User
  participant Page as React app
  participant Server as Express server
  participant DB as MongoDB

  User->>Page: email and password
  Page->>Server: POST /api/users/auth
  Server->>Server: check the limits on wrong passwords
  Server->>DB: find the user by lowercase email
  DB-->>Server: user, with the password's hash
  Server->>Server: compare with bcrypt
  alt wrong email or password
    Server-->>Page: 401
    Page-->>User: Invalid email or password
  else right
    Server-->>Page: name, email and CSRF token, and a session cookie
    Page->>Page: save them, but it can't read the cookie
    Page-->>User: signed in
  end

  Note over Page,DB: Later, for each change
  Page->>Server: request with the cookie and the CSRF token
  Server->>Server: check both
  Server->>DB: load the user
  DB-->>Server: user, with their session number
  Server->>Server: refuse if the session has ended
  Server-->>Page: answer
```

The session is a signed token (JWT) in a cookie that scripts can't read. It holds the user's
id and a session number, and lasts 30 days. Signing out or changing the password raises the
number stored for the user, which ends every session that has an older one. The CSRF token is
a signature of the session, and the page sends it with each change, to show that the request
came from the shop's own page. Reading needs only the cookie.

### Paying

```mermaid
sequenceDiagram
  actor Shopper
  participant Page as Order page
  participant PayPal
  participant Server as Express server
  participant DB as MongoDB

  Page->>Server: GET /api/config/paypal
  Server-->>Page: client id
  Page->>PayPal: load the buttons
  Shopper->>Page: choose PayPal or card
  Page->>Server: can the order still be paid?
  Server-->>Page: yes
  Page->>PayPal: create a payment: order id, exact total, USD
  PayPal-->>Page: payment id
  Page->>Server: PUT /api/orders/:id/paypal-order
  Server->>DB: save the payment id on the order
  Shopper->>PayPal: approve it
  Page->>Server: can the order still be paid?
  Server-->>Page: yes
  Page->>PayPal: take the money
  PayPal-->>Page: done
  Page->>Server: PUT /api/orders/:id/pay
  Server->>PayPal: look up the payment
  PayPal-->>Server: status, amount, currency, order id
  Server->>Server: check all four, and that it's not used before
  Server->>DB: mark it paid, only if it's still unpaid and open
  alt marked paid
    Server-->>Page: paid
    Page-->>Shopper: Order is paid
  else closed in the meantime
    Server->>DB: keep the payment, mark it refund due
    Server-->>Page: 409
    Page-->>Shopper: your payment will be refunded
  end
```

The shopper pays PayPal directly, so the shop never sees a card number. The page says which
payment was made, and the server asks PayPal whether it's true before it marks the order paid
(FR-31). Marking it is one step in the database that only matches an unpaid, open order, so two
payments, or a payment and a cancellation, can't both succeed (NFR-21).

The page may close, or lose its connection, after PayPal takes the money and before it tells
the server. So it saves each PayPal payment on the order before any money can be taken, and the
server asks PayPal about them itself (FR-35):

- when the order is opened, and before it's cancelled or expires
- every hour
- once more after the order has closed or been returned, in case PayPal was taking the money at that moment. That
  payment is marked "Refund due"

While PayPal can't be reached, an order that may have been paid waits instead of expiring.

## Physical architecture

The environments are listed in the [runbook](runbook.md#environments), and their settings in
[Settings](runbook.md#settings). There is no production site yet.

### The hosted site

```mermaid
flowchart TB
  device["Shopper's or admin's browser"]

  subgraph render["Render"]
    edge["Proxies: HTTPS (3 hops)"]
    service["Web service: Node.js 24, Express and the built React app"]
    disk[("Disk, optional")]
  end

  subgraph pp["PayPal"]
    paypal["Payment window and API"]
  end

  subgraph atlas["MongoDB Atlas"]
    db[("Database: MongoDB 8.0")]
  end

  github["GitHub: main branch"]

  github -- "deploys each merge" --> service
  device -- "HTTPS" --> edge --> service
  service -.-> disk
  service -- "HTTPS" --> paypal
  service -- "TLS, from allowed addresses only" --> db
  device -- "HTTPS" --> paypal
```

The QA site is one web service on Render, one database on MongoDB Atlas, and PayPal's
sandbox. Render builds and deploys each merge to `main`. The service is behind three proxies,
which `PROXY_HOPS` must match, so that the limits count each visitor's own address. Atlas only
accepts connections from the addresses on its list. The disk is only for `IMAGE_STORAGE=disk`;
QA keeps its pictures in the database.

Production is planned as the same setup, with its own service, its own database and PayPal's
live API. There may be several production sites, all running this code. Where production keeps
its pictures is still open (DD-27).

### Development and testing

```mermaid
flowchart LR
  subgraph pc["Maintainer's PC"]
    vite["Vite, port 3000"]
    express["Express, port 5000"]
    qatests["Real-database tests"]
  end

  subgraph gh["GitHub"]
    repo["Repository"]
    ci["CI: backend, frontend and browser tests"]
    codeql["CodeQL"]
  end

  subgraph fake["Inside CI"]
    memory[("In-memory MongoDB")]
    fakepaypal["Fake PayPal"]
  end

  qadb[("QA database on Atlas")]
  sandbox["PayPal sandbox"]

  vite -- "/api and /uploads" --> express
  express --> qadb
  express --> sandbox
  qatests --> qadb
  qatests --> sandbox
  pc -- "push" --> repo
  repo --> ci & codeql
  ci --> memory & fakepaypal
```

In development, Vite serves the React app and passes API requests on to Express, so the browser
sees one site. Development uses the QA database and PayPal's sandbox. CI uses neither: it makes
a new database in memory for each run, and a stand-in for PayPal. The real-database tests are
only run by hand (DD-11).

### Limits of this setup

- **One server.** The limits on sign-ins, orders and uploads are counted in its memory, so a
  restart clears them, and a second server would count separately. Images on a Render disk also
  need a single server.
- **Each part is needed.** If Render or Atlas is down, so is the shop. If PayPal is down, shoppers
  can still order, but not pay.
- **Backups and speed** have no targets yet, and haven't been tested (NFR-25, NFR-41).

## Design decision log

Every decision that shapes the shop, and why. **Add new ones in the pull request that makes
them,** with the next number. A number is never used again: when a decision is replaced, keep the
row, change its status to "Replaced by DD-..", and add the new one.

"Original" decisions are from when the shop was first built, before its changes went through pull
requests. The other dates are when the pull request was merged. "Not recorded" means that nobody
wrote it down at the time, and it isn't guessed here.

| Status | Means |
|---|---|
| In use | decided and built |
| Planned | decided, not built yet |
| To confirm | built, but the maintainer hasn't confirmed it |
| Open | not decided |

| ID | Date | Decision | Why | Other options | What it means for the shop | Status | Source |
|---|---|---|---|---|---|---|---|
| DD-01 | Original | MongoDB, Express, React and Node.js | A common choice, and a way to gain experience of building and maintaining a shop with it (the maintainer, 2026-12-22) | Other common stacks, which may suit another client better | JavaScript everywhere. Related changes to several documents need care, see DD-09 | In use | [README](../README.md#technologies) |
| DD-02 | Original | One Express server serves the API and the built React app | Not recorded | Not recorded | One service to host, and the browser sees one site, so there are no cross-site requests to allow | In use | [`app.js`](../backend/app.js) |
| DD-03 | Original | State in Redux Toolkit, with RTK Query for requests | Several pages need the same state | Not recorded | Each request is an endpoint in a slice | In use | [Plan, step 10](implementation-plan.md#10-state-with-redux-toolkit) |
| DD-04 | Original | The session is a JWT in an HTTP-only cookie | A script injected into the page can't read it | Local storage, which scripts can read | The browser sends it by itself, so changes need CSRF protection (DD-23) | In use | [Plan, step 12](implementation-plan.md#12-sign-in-the-backend) |
| DD-05 | Original | PayPal takes all payments, by account or card | As for DD-01: a common choice, and experience of using it (the maintainer, 2026-12-22) | Other common payment providers, which may suit another client better | The shop never handles card numbers. Refunds are made in PayPal | In use | [Plan, step 16](implementation-plan.md#16-paypal-payments) |
| DD-06 | 2026-12-19 | Prices, names, pictures and stock for an order come only from the database | The browser's figures can be changed by the shopper | None recorded | The cart's prices are only for show, and are worked out twice, in the browser and on the server | In use | [#6](https://github.com/jstoops/proshop/pull/6) |
| DD-07 | 2026-12-19 | CI runs every automated test on each push, with coverage minimums that only go up | The tests with a database had never been run automatically | None recorded | A change can't be merged with a failing test | In use | [#5](https://github.com/jstoops/proshop/pull/5), [#16](https://github.com/jstoops/proshop/pull/16) |
| DD-08 | 2026-12-19 | Vite and Vitest in place of Create React App | It's no longer maintained, and caused the last `npm audit` finding | None recorded | Lint is a CI step of its own. jsdom waits for Vitest | In use | [#17](https://github.com/jstoops/proshop/pull/17) |
| DD-09 | 2026-12-20 | Stock is taken when an order is placed, one product at a time, and put back if one sells out | Two shoppers could both buy the last item | A database transaction, which needs MongoDB to run as a replica set | Unpaid orders hold stock, so they have to end (DD-24) | In use | [#21](https://github.com/jstoops/proshop/pull/21) |
| DD-10 | 2026-12-20 | Emails are stored in lowercase | One person could have two accounts, and sign-in needed the exact case | None recorded | Accounts from before it needed a migration | In use | [#21](https://github.com/jstoops/proshop/pull/21) |
| DD-11 | 2026-12-20 | Tests on the real QA database and PayPal's sandbox are run by hand, never in CI | To show that changes work with a real MongoDB. CI must not have the QA database's address | None recorded | They have to be remembered before each release | In use | [#25](https://github.com/jstoops/proshop/pull/25) |
| DD-12 | 2026-12-20 | Wrong passwords are limited by email and by address, counted in memory | By email alone, one password could be tried on many accounts | Only by email, as first built (#28) | `PROXY_HOPS` must be right. A restart clears the counts | In use | [#28](https://github.com/jstoops/proshop/pull/28), [#31](https://github.com/jstoops/proshop/pull/31) |
| DD-13 | 2026-12-20 | Pages may only run scripts from the shop and PayPal | An injected script doesn't run | None recorded | Any new outside service must be added to the security headers | In use | [#28](https://github.com/jstoops/proshop/pull/28) |
| DD-14 | 2026-12-20 | The database itself allows a PayPal payment on one order only, and the server waits for its indexes before it starts | Two requests at the same moment could both pass a check in the code | Checking in the code, as before | Data that breaks an index stops the server, so a new unique index needs a check first | In use | [#32](https://github.com/jstoops/proshop/pull/32) |
| DD-15 | 2026-12-20 | Each PayPal payment names the order it's for | A payment for the same total could pay for another order | None recorded | A payment made outside the order page isn't accepted | In use | [#33](https://github.com/jstoops/proshop/pull/33) |
| DD-16 | 2026-12-20 | A session number on each user ends their other sessions | A copied cookie stayed valid for 30 days after signing out | A stored list of sessions, which could end only one | Signing out signs the user out on every device | In use | [#35](https://github.com/jstoops/proshop/pull/35) |
| DD-17 | 2026-12-20 | Passwords have 8 to 64 characters and aren't common, with no rules about mixing kinds | It follows NIST SP 800-63B | None recorded | The list of common passwords is a file in the repository. Older passwords keep working | In use | [#36](https://github.com/jstoops/proshop/pull/36) |
| DD-18 | 2026-12-20 | The server refuses to start with unsafe or wrong settings | A wrong setting would otherwise go unnoticed | None recorded | A deploy with a missing setting fails, rather than running unsafely | In use | [#31](https://github.com/jstoops/proshop/pull/31), [#39](https://github.com/jstoops/proshop/pull/39), [#50](https://github.com/jstoops/proshop/pull/50) |
| DD-19 | 2026-12-20 | Node.js 24, set in `package.json` for both Render and CI | Nothing set it, so Render stayed on an old release | Node.js 22, whose security fixes end in April 2027 | To move to the next long-term version before April 2028 | In use | [#41](https://github.com/jstoops/proshop/pull/41) |
| DD-20 | 2026-12-20 | Major package upgrades each get their own pull request, after the security review. Express 5 waits until 2027 | Express 4 gets security fixes until 31 December 2027 | None recorded | React 18 and others stay a major version behind for now | Planned | [#41](https://github.com/jstoops/proshop/pull/41) |
| DD-21 | 2026-12-20 | Dependabot's automatic updates are off, its alerts are on | The shop isn't live, and has no team to handle the pull requests | Turning them on | Updates come from the monthly package run | In use | [#47](https://github.com/jstoops/proshop/pull/47) |
| DD-22 | 2026-12-21 | Where pictures are kept is a setting: MongoDB, the default, or a disk | They were lost on Render, which deletes files saved without a disk | An outside service, which can be added as a third kind | MongoDB needs nothing set up, but pictures fill the database. A picture stays when its product is deleted, since orders show it | In use | [#50](https://github.com/jstoops/proshop/pull/50) |
| DD-23 | 2026-12-21 | A CSRF token that is a signature of the session | The cookie's own protection doesn't cover another site on the same domain, or old browsers | Relying on the cookie's `SameSite=Strict` alone, as before | No new package or setting. Tools that use the API must send the token too | In use | [#51](https://github.com/jstoops/proshop/pull/51) |
| DD-24 | 2026-12-21 | Unpaid orders expire after 24 hours. This is checked when orders are used, and every hour | They kept their items out of stock for ever | Only a timer, which a stopped server would miss | A closed order is kept, not deleted | In use | [#52](https://github.com/jstoops/proshop/pull/52) |
| DD-25 | 2026-12-21 | A payment for a closed order is refused, and marked "Refund due" | Its items may have been sold to someone else | Reopening the order | An admin has to refund it by hand | To confirm | [#52](https://github.com/jstoops/proshop/pull/52) |
| DD-26 | 2026-12-22 | An unpaid order can't be marked delivered, unless an admin gives a justification | Decided by the maintainer. The reason wasn't recorded | Leaving it to the page, as before | The justification is kept on the order, for admins only. An order delivered unpaid never expires or gets cancelled, which would put items that have gone out back in stock. Returned orders: DD-29 | In use | [#58](https://github.com/jstoops/proshop/pull/58), [#61](https://github.com/jstoops/proshop/pull/61) |
| DD-27 | | Where production keeps its pictures | | MongoDB, a Render disk or an outside service: compared in the [runbook](runbook.md#where-production-keeps-images) | To decide before the first release, since pictures aren't moved when the setting changes | Open | [Decisions](maintenance-plan.md#decisions-for-the-maintainer) |
| DD-28 | 2026-12-22 | The page saves each PayPal payment on the order before it can be paid, and the server asks PayPal about them | A shopper could pay and still have the order expire, if the page closed at the wrong moment | PayPal notifying the shop (a webhook), which needs setting up in PayPal for each site and can also be missed. Creating and taking payments on the server, a bigger change | No new setting. Opening or cancelling an unpaid order that has payments started waits for PayPal, for up to about 20 seconds if it doesn't answer. An unpaid order may have 20 payments started | In use | [#60](https://github.com/jstoops/proshop/pull/60) |
| DD-29 | 2026-12-22 | The shop records a returned order: its items go back in stock, and it's marked "Refund due" | Decided by the maintainer. The reason wasn't recorded | Leaving returns outside the shop, as now | Only a whole, delivered order can be returned, and it can't be undone. An admin refunds it by hand in PayPal, as for a late payment (DD-25). One that was never paid can't be paid afterwards. Only admins see who recorded it | In use | [#61](https://github.com/jstoops/proshop/pull/61), [#63](https://github.com/jstoops/proshop/pull/63), [plan, task 10](maintenance-plan.md#10-close-the-gaps-found-by-the-specification) |
| DD-30 | 2026-12-31 | The pages follow WCAG 2.2 level AA, checked in CI with axe | A common choice of standard, suggested during the work and agreed by the maintainer | No standard, as before | The theme's paler colors are overridden in `index.css`. A page or color that fails the check fails CI. A new page has to be added to the list in `e2e/accessibility.spec.js`. The check can't find every problem, so some is checked by hand. The carousel no longer moves by itself, which would need a pause button | In use | [#65](https://github.com/jstoops/proshop/pull/65), [plan, task 10](maintenance-plan.md#10-close-the-gaps-found-by-the-specification) |

The other open questions, such as targets for speed and backups, are under
[Decisions for the maintainer](maintenance-plan.md#decisions-for-the-maintainer) in the plan.
