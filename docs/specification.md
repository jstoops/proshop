# Specification

What ProShop is for, what it must do, and how each requirement is tested. It
describes the shop as it is now, written from the code and the tests on 2026-12-22.

How the shop is built is in the [implementation plan](implementation-plan.md), how it's
run in the [runbook](runbook.md), and what's next in the
[maintenance plan](maintenance-plan.md).

**The repository is public.** A security requirement that isn't met yet goes to the
maintainer, not here.

## Contents

- [The problem](#the-problem)
- [Out of scope](#out-of-scope)
- [How to read and change this](#how-to-read-and-change-this)
- [Business requirements](#business-requirements)
- [Functional requirements](#functional-requirements)
- [Non-functional requirements](#non-functional-requirements)
- [Traceability](#traceability)
- [Gaps](#gaps)
- [For the maintainer to decide](#for-the-maintainer-to-decide)

## The problem

A small shop wants to sell its products online. To do that by hand, it would have to
show what it sells, keep count of its stock, take orders and payments, and tell each
customer how their order is going. Mistakes cost money: an item sold twice, a wrong
price, or goods sent for a payment that never arrived.

ProShop does this in one website:

| Who | What they need |
|---|---|
| **Shoppers** | to find a product, trust what they're told about it, pay safely, and know when it comes |
| **Admins,** who run the shop | to keep products, prices and stock right, and see which orders to send, without a developer |
| **The maintainer** | to change, release and look after the site alone, without breaking it |

## Out of scope

The shop doesn't do these today:

- **Refunds.** An admin makes them in PayPal.
- **Emails,** such as order confirmations, and checking that an email address is real.
- **Resetting a forgotten password.**
- **Shipping:** couriers, tracking, and parts of an order. An order is only
  marked delivered.
- **Other currencies, languages, and tax or shipping prices by country.**
- **Product options** such as sizes, and discounts or vouchers.
- **Limiting reviews to buyers.** Any signed-in shopper can review any product.

## How to read and change this

- **IDs** are `BR` for business, `FR` for functional (what the shop does) and `NFR` for
  non-functional (how well it does it). Use them in tests, pull requests and other
  documents.
- **An ID never changes, and is never used again.** For a new requirement, take the next
  free number in its group. For one that's dropped, keep the row and say "Dropped", with
  the pull request.
- **Each requirement** says which business requirement it's for, and links to the file of
  each test, with the test's name to search for. These are the tests that show it best,
  not all of them.
- **A pull request that changes what the shop does** changes this page too.

The kinds of test:

| Kind | Where | When it runs |
|---|---|---|
| Backend and frontend tests | `backend/tests`, `frontend/src` | on every push |
| Browser test (called "browser") | `e2e` | on every push, with a stand-in for PayPal |
| Real-database tests (called "QA ...") | `e2e-qa` | by hand, before a release |
| [UAT script](uat-script.md) | by a person, on the hosted QA site | before a release |

The UAT script hasn't been done yet, so what only it tests hasn't been confirmed by it.

## Business requirements

| ID | Requirement |
|---|---|
| BR-01 | Shoppers can find products, and learn enough about them to choose |
| BR-02 | Shoppers can have an account that only they control |
| BR-03 | Shoppers can order, and know the full cost before they commit |
| BR-04 | Shoppers can pay online safely, and an order counts as paid only when the money has arrived |
| BR-05 | The shop never sells more than it has |
| BR-06 | Shoppers and the shop can see where each order stands, until it is delivered, cancelled or expired |
| BR-07 | Admins can run the shop themselves: its products, orders and accounts |
| BR-08 | Customers and the shop are protected from misuse of their data and accounts |
| BR-09 | The shop is dependable, and easy to use on the devices people have |
| BR-10 | One maintainer can change and release the shop safely |

## Functional requirements

### Products

| ID | Requirement | For | Tested by |
|---|---|---|---|
| FR-01 | The home page lists the products with picture, name, rating and price, 8 to a page (`PAGINATION_LIMIT`) | BR-01 | [home page][home page]: “shows each product with its link, price and reviews”<br>[home page][home page]: “links to every page and marks the current one”<br>[api][api]: “paginates the catalog and searches by name”<br>[UAT](uat-script.md#1-the-site): step 1 |
| FR-02 | Shoppers can search for any part of a product's name, in any letter case and with any characters | BR-01 | [api][api]: “paginates the catalog and searches by name”<br>[api][api]: “matches search text literally, including special characters”<br>[home page][home page]: “says so when a search finds nothing”<br>[QA products][QA products]: “search matches special characters as they are typed”<br>[UAT](uat-script.md#1-the-site): step 3 |
| FR-03 | The home page shows the 3 highest-rated products in a carousel, which moves only when the shopper asks | BR-01 | [api][api]: “returns the three highest rated products”<br>[carousel][carousel]: “links each top product to its page”<br>[carousel][carousel]: “moves only when asked to, so that there's time to read each product” |
| FR-04 | Each product has a page with its picture, description, price, rating, reviews, and whether it is in stock | BR-01 | [product page][product page]: “shows the product, its price, rating, and stock”<br>[product page][product page]: “lists the reviews with name, date, and comment”<br>[UAT](uat-script.md#1-the-site): step 4 |
| FR-05 | A signed-in shopper can review a product once, with a rating from 1 to 5 and a comment. The product shows the average | BR-01 | [api][api]: “records a review and averages the rating”<br>[api][api]: “only accepts whole-number ratings from 1 to 5 with a comment”<br>[product page][product page]: “posts a review, shows it, and clears the form”<br>[QA products][QA products]: “a shopper reviews a product once” |

### Accounts

| ID | Requirement | For | Tested by |
|---|---|---|---|
| FR-10 | Anyone can register with a name, email and password, and is then signed in | BR-02 | [api][api]: “registers a shopper and starts a session”<br>[sign-in pages][sign-in pages]: “creates the account, signs the user in, and goes home”<br>[browser][browser]: “a new shopper registers, checks out and pays with PayPal”<br>[UAT](uat-script.md#3-register-and-order): step 12 |
| FR-11 | An email belongs to one account only, whatever its letter case | BR-02 | [api][api]: “treats an email in another case as the same account”<br>[models][models]: “rejects a duplicate email”<br>[QA accounts][QA accounts]: “makes one account when the same email registers twice at once” |
| FR-12 | New passwords have 8 to 64 characters, and are not a common password or the account's email | BR-02, BR-08 | [passwords][passwords]: “accepts 8 to 64 characters of any kind”<br>[passwords][passwords]: “refuses common passwords, in any case”<br>[passwords][passwords]: “refuses the account's email”<br>[api][api]: “refuses to register with a password that breaks the rules” |
| FR-13 | Users can sign in, and return to the page they came from. A session lasts 30 days | BR-02 | [api][api]: “logs in with the right password and rejects bad credentials”<br>[session cookie][session cookie]: “sets an httpOnly jwt cookie that expires in 30 days”<br>[sign-in pages][sign-in pages]: “goes to the redirect after signing in”<br>[UAT](uat-script.md#4-pay): step 19 |
| FR-14 | Signing out ends the account's sessions in every browser, and empties the cart in that one | BR-02, BR-08 | [api][api]: “signing out ends the user's other sessions, and copies of the cookie”<br>[header][header]: “logs out, clears the cart, and opens the login page”<br>[QA accounts][QA accounts]: “signing out ends the account's sessions in other browsers”<br>[UAT](uat-script.md#4-pay): step 18 |
| FR-15 | Users can change their own name, email and password. The email and password need the current password | BR-02, BR-08 | [api][api]: “updates the signed-in profile, including the password”<br>[api][api]: “asks for the current password to change the email or password”<br>[profile page][profile page]: “sends the new name and email, stores the updated user and confirms”<br>[QA accounts][QA accounts]: “asks for the current password to change the email or password” |
| FR-16 | Changing the password ends the account's other sessions, and keeps the current one | BR-02, BR-08 | [api][api]: “changing the password ends the other sessions but keeps this one” |

### Cart and checkout

| ID | Requirement | For | Tested by |
|---|---|---|---|
| FR-20 | Anyone, signed in or not, can put products in a cart, up to the number in stock, change the quantities and remove them | BR-03 | [product page][product page]: “offers quantities up to the number in stock”<br>[product page][product page]: “cannot add an out-of-stock product”<br>[cart page][cart page]: “updates quantity, removes a line, and continues to shipping”<br>[UAT](uat-script.md#3-register-and-order): steps 10 and 11 |
| FR-21 | The cart is still there after the page is closed, in the same browser | BR-03 | [cart slice][cart slice]: “loads a saved cart and resetCart replaces it with an empty cart” |
| FR-22 | Checkout asks a guest to sign in or register, then carries on where they were | BR-02, BR-03 | [checkout][checkout]: “sends a signed-out shopper to sign in, then back to shipping”<br>[checkout][checkout]: “keeps the way back when switching to the register page”<br>[browser][browser]: “a new shopper registers, checks out and pays with PayPal”<br>[UAT](uat-script.md#3-register-and-order): step 12 |
| FR-23 | Checkout takes a complete shipping address | BR-03 | [checkout][checkout]: “requires every address field”<br>[api][api]: “answers 400, not 500, when the shipping address is missing”<br>[UAT](uat-script.md#3-register-and-order): step 13 |
| FR-24 | The shopper sees the items, shipping, tax and total before placing the order | BR-03 | [checkout][checkout]: “summarises the address, method, lines, and totals”<br>[browser][browser]: “a new shopper registers, checks out and pays with PayPal”<br>[UAT](uat-script.md#3-register-and-order): step 13 |
| FR-25 | Shipping costs $10, or nothing when the items come to more than $100. Tax is 15% of the items | BR-03 | [prices][prices]: “charges shipping and 15% tax under the free-shipping threshold”<br>[prices][prices]: “still charges shipping when the items total is exactly 100”<br>[prices][prices]: “waives shipping once the items total is over 100”<br>[cart totals][cart totals]: “keeps shipping at exactly 100 and waives it above that” |
| FR-26 | Placing an order records its products, names, pictures and prices as they are in the shop, and empties the cart | BR-03, BR-04 | [api][api]: “prices an order from the database and ignores the client price”<br>[api][api]: “records the product name and image from the database, not the client”<br>[checkout][checkout]: “places the order, empties the cart, and opens the order”<br>[UAT](uat-script.md#3-register-and-order): step 14 |
| FR-27 | Placing an order takes its items out of stock. An order for more than is in stock is refused | BR-05 | [api][api]: “goes down by the quantity of each line when the order is placed”<br>[api][api]: “rejects more than is in stock”<br>[api][api]: “does not go down again when the order is paid”<br>[UAT](uat-script.md#4-pay): step 17 |

### Payment

| ID | Requirement | For | Tested by |
|---|---|---|---|
| FR-30 | The shopper pays from the order page, with a PayPal account or a card, in US dollars, for the order's exact total | BR-04 | [order page][order page]: “creates the PayPal order for this order, its exact total, in US dollars”<br>[order page][order page]: “records an approved payment and shows the order as paid”<br>[QA orders][QA orders]: “a new shopper finds a product, registers, orders two, pays, and gets them”<br>[UAT](uat-script.md#4-pay): steps 16 and 20, the only test of PayPal's own window and of cards |
| FR-31 | An order is marked paid only after PayPal confirms a completed payment, for that order, of the right amount and currency | BR-04 | [api][api]: “marks an order paid only after a new PayPal capture for the right amount”<br>[api][api]: “refuses a payment made for another of the shopper's orders”<br>[api][api]: “rejects the right amount in the wrong currency”<br>[PayPal][PayPal]: “reports unverified when the PayPal order is not completed”<br>[QA orders][QA orders]: “accepts only a completed PayPal payment of the full amount for the order, once” |
| FR-32 | A payment can pay for one order only, and an order can be paid once only | BR-04 | [api][api]: “lets one transaction pay for only one order, even at the same moment”<br>[api][api]: “rejects paying an order that is already paid, without calling PayPal”<br>[models][models]: “lets each PayPal transaction pay for one order only” |
| FR-33 | Leaving PayPal's window without paying changes nothing, and the shopper can try again | BR-04 | [UAT](uat-script.md#4-pay): step 15 |
| FR-34 | A payment that arrives after the order was cancelled, expired or was returned is refused, kept on the order and shown as "Refund due", for an admin to refund in PayPal | BR-04, BR-06 | [api][api]: “keeps a payment that arrives for a closed order, to refund it”<br>[order page][order page]: “says when a payment arrived too late and is to be refunded”<br>[order page][order page]: “checks again before PayPal takes the money”<br>[api][api]: “is due for a refund when a payment is reported after the return” |
| FR-35 | A payment that PayPal took counts even if the order page closes or loses its connection before it tells the shop: the server finds it when the order is opened, before it's cancelled or expires, and every hour | BR-04, BR-06 | [api][api]: “marks the order paid when it is opened again”<br>[api][api]: “marks the order paid in the hourly check, without anyone opening it”<br>[api][api]: “marks an overdue order paid instead of expiring it”<br>[api][api]: “waits to expire an order while PayPal cannot be reached”<br>[api][api]: “doesn't cancel an order that has been paid”<br>[api][api]: “marks a payment taken while the order closed as due for a refund”<br>[browser][browser]: “a payment still counts when the shop never hears of it from the page”<br>[QA orders][QA orders]: “finds a PayPal payment that the order page never reported” |

### Orders

| ID | Requirement | For | Tested by |
|---|---|---|---|
| FR-40 | Shoppers can list their own orders and open each one. Only its shopper and the admins can see an order | BR-06, BR-08 | [api][api]: “returns the signed-in shopper orders and one order by id”<br>[api][api]: “hides a shopper's order from other shoppers but not from admins”<br>[profile page][profile page]: “lists each order with its date, total and status”<br>[QA orders][QA orders]: “keeps a shopper's order from other shoppers”<br>[UAT](uat-script.md#4-pay): step 19 |
| FR-41 | An order shows whether and when it was paid, delivered, returned, cancelled or expired. An unpaid one says when to pay by | BR-06 | [order page][order page]: “shows when a paid order was paid and delivered, without PayPal”<br>[order page][order page]: “says by when an unpaid order must be paid”<br>[profile page][profile page]: “shows cancelled and expired orders, and a refund due”<br>[profile page][profile page]: “shows a returned order, and that its payment is to be refunded”<br>[UAT](uat-script.md#4-pay): step 21 |
| FR-42 | The shopper or an admin can cancel an unpaid order, which puts its items back in stock | BR-05, BR-06 | [api][api]: “lets the shopper cancel an unpaid order, which puts its stock back”<br>[api][api]: “lets an admin cancel any unpaid order, and no other shopper”<br>[api][api]: “refuses to cancel a paid order, or one already closed”<br>[QA orders][QA orders]: “a shopper cancels an unpaid order, and its items go back on sale”<br>[UAT](uat-script.md#7-put-things-back): steps 30 and 31 |
| FR-43 | An order unpaid for 24 hours (`UNPAID_ORDER_HOURS`) expires, which puts its items back in stock | BR-05, BR-06 | [api][api]: “expires when opened after 24 hours unpaid, and says when until then”<br>[api][api]: “expires overdue orders before a new order takes stock, and in the lists”<br>[expiry time][expiry time]: “is 24 hours unless set”<br>[QA orders][QA orders]: “an order left unpaid too long expires, and its items go back on sale” |
| FR-44 | A cancelled or expired order can't be paid or delivered | BR-04, BR-06 | [api][api]: “can't be paid or delivered once closed, and PayPal isn't asked”<br>[order page][order page]: “shows an expired order, with no way to pay or cancel it” |

### Admin

| ID | Requirement | For | Tested by |
|---|---|---|---|
| FR-50 | Admins can create, change and delete products, including the price and the number in stock | BR-07 | [api][api]: “lets an admin create, update, and delete a product”<br>[admin pages][admin pages]: “saves the changes and returns to the product list”<br>[QA products][QA products]: “an admin creates, edits and deletes a product”<br>[UAT](uat-script.md#2-make-a-test-product): steps 6 to 9 and [step 34](uat-script.md#7-put-things-back) |
| FR-51 | Admins can upload a product's picture: a PNG, JPEG or WebP image of up to 2 MB | BR-07 | [upload, MongoDB][upload, MongoDB]: “stores an image with who uploaded it, and serves it back”<br>[upload, disk][upload, disk]: “refuses an image larger than 2 MB, with a clear message”<br>[admin pages][admin pages]: “uploads an image and puts its path in the form”<br>[QA products][QA products]: “an admin uploads a product image, which the shop serves back”<br>[UAT](uat-script.md#2-make-a-test-product): step 8 |
| FR-52 | Admins can list all orders and open any, also when its shopper's account has been deleted | BR-06, BR-07 | [admin pages][admin pages]: “lists every order with its customer, date, total, and status”<br>[api][api]: “shows an admin the order of an account that has been deleted”<br>[UAT](uat-script.md#5-deliver-and-redeploy): steps 22 and 23 |
| FR-53 | Admins can mark a paid order as delivered. One that isn't paid needs a justification, which is kept on the order with who gave it, for admins only. It can still be paid, but no longer expires or is cancelled | BR-05, BR-06, BR-07 | [api][api]: “lets an admin list orders and mark a paid one delivered”<br>[api][api]: “refuses without a justification”<br>[api][api]: “keeps the justification and who gave it, for admins only”<br>[api][api]: “never expires or cancels it afterwards, since its items are gone”<br>[api][api]: “can still be paid afterwards, without showing the shopper why”<br>[order page][order page]: “lets an admin mark a paid order as delivered”<br>[order page][order page]: “lets an admin deliver an unpaid order, with a justification”<br>[UAT](uat-script.md#5-deliver-and-redeploy): step 24 |
| FR-54 | Admins can list accounts, change their name and email, and make one an admin or stop it being one | BR-07 | [api][api]: “lets an admin list, read, update, and delete shoppers”<br>[admin pages][admin pages]: “lists users, marks admins, and only offers edit or delete for shoppers” |
| FR-55 | Admins can delete a shopper's account, but not an admin's | BR-07, BR-08 | [api][api]: “refuses to delete an admin account”<br>[api][api]: “rejects the session of an account that has been deleted”<br>[admin pages][admin pages]: “deletes a shopper after confirming, then reloads the list” |
| FR-56 | Admins can record, once, that a delivered order was returned as a whole. Its items go back in stock, and it's shown as "Refund due" if it was paid, for an admin to refund in PayPal. If it wasn't, it can't be paid any more. The order keeps when, and who recorded it, which only admins see | BR-05, BR-06, BR-07 | [api][api]: “puts the items back in stock, and marks a paid order as due for a refund”<br>[api][api]: “only returns an order that was delivered, and only for an admin”<br>[api][api]: “puts the stock back once, however many returns arrive at the same moment”<br>[api][api]: “can't be paid, cancelled or delivered afterwards, and isn't due for a refund if it was never paid”<br>[api][api]: “shows the shopper that it was returned, and only admins who recorded it”<br>[order page][order page]: “lets an admin record that a delivered order was returned, after confirming”<br>[admin pages][admin pages]: “shows a returned order, with its refund due”<br>[QA orders][QA orders]: “an admin records a returned order, which puts its items back and is due for a refund”<br>[UAT](uat-script.md#7-put-things-back): steps 32 and 33 |

## Non-functional requirements

### Security

| ID | Requirement | For | Tested by |
|---|---|---|---|
| NFR-01 | The session is a signed token in a cookie that scripts can't read, and that is sent only over HTTPS and only to the shop | BR-08 | [session cookie][session cookie]: “sets an httpOnly jwt cookie that expires in 30 days”<br>[session cookie][session cookie]: “marks the cookie secure outside development”<br>[api][api]: “rejects a tampered session cookie” |
| NFR-02 | Passwords are stored only as bcrypt hashes, and never sent back | BR-08 | [models][models]: “hashes the password and can match the original value”<br>[auth middleware][auth middleware]: “loads the user from a valid jwt cookie and strips the password”<br>[api][api]: “lets an admin list, read, update, and delete shoppers” |
| NFR-03 | Guessing passwords is limited, in 15 minutes: 10 wrong ones for an email, 50 from an address, and 10 wrong current passwords for an account | BR-08 | [api][api]: “stops checking passwords for an email after 10 wrong ones”<br>[sign-in limits][sign-in limits]: “stops one visitor trying a password across many emails”<br>[sign-in limits][sign-in limits]: “counts by the visitor's own address behind Render's 3 proxies”<br>[api][api]: “stops checking the current password after 10 wrong ones” |
| NFR-04 | The server itself checks who may do what on every request. The pages only hide what a user can't do | BR-08 | [api][api]: “blocks shoppers from admin user routes”<br>[api][api]: “blocks shoppers and anonymous users from product management”<br>[api][api]: “requires a session to create or list orders”<br>[api][api]: “never lets a shopper make themselves an admin”<br>[upload, disk][upload, disk]: “rejects uploads from shoppers who are not admins” |
| NFR-05 | A change made with a session needs that session's CSRF token as well | BR-08 | [api][api]: “refuses a change made with the session cookie alone, and changes nothing”<br>[CSRF][CSRF]: “accepts only the right token for that session”<br>[API slice][API slice]: “sends the session's CSRF token once signed in” |
| NFR-06 | Pages run only the shop's and PayPal's scripts, and other sites can't show the shop in a frame | BR-08 | [production][production]: “sends security headers that still let PayPal work” |
| NFR-07 | Input is checked on the server: its type, range and length. An uploaded file is judged by its content | BR-08 | [api][api]: “refuses a login whose email or password is not a string”<br>[models][models]: “refuses a product's text, or a review, that is too long”<br>[api][api]: “rejects zero, negative, fractional, and non-numeric quantities”<br>[upload, disk][upload, disk]: “refuses a file that only claims to be an image” |
| NFR-08 | In production, an unexpected error tells the browser nothing about the server | BR-08 | [errors][errors]: “logs an unplanned error and doesn't send its message”<br>[errors][errors]: “hides the stack trace in production” |
| NFR-09 | One address can make at most 600 order requests and 30 uploads in 15 minutes | BR-08, BR-09 | [order limit][order limit]: “refuses an address past the limit, but not other addresses”<br>[order limit][order limit]: “allows 600 requests in 15 minutes by default”<br>[upload limit][upload limit]: “allows 30 uploads in 15 minutes by default” |
| NFR-10 | Signing in only leads back to the shop's own pages | BR-08 | [redirect][redirect]: “refuses redirects that leave the site”<br>[checkout][checkout]: “ignores a redirect to another site” |
| NFR-11 | The hosted site is only served over HTTPS | BR-08 | [UAT](uat-script.md#1-the-site): step 2 |
| NFR-12 | The code, packages, secrets and settings are reviewed for weaknesses before a release, and no secret is in the repository | BR-08, BR-10 | [Security review](security-review.md)<br>[CodeQL](../.github/workflows/codeql.yml), on each pull request and weekly |

### Reliability

| ID | Requirement | For | Tested by |
|---|---|---|---|
| NFR-20 | Prices, totals and stock are worked out by the server from the database, and money is rounded to the cent | BR-03, BR-04 | [api][api]: “prices an order from the database and ignores the client price”<br>[prices][prices]: “sums multiple line items and rounds each money field to cents” |
| NFR-21 | Orders, payments and cancellations that happen at the same moment never oversell, pay twice or give stock back twice | BR-04, BR-05 | [api][api]: “sells the last item only once when two orders race for it”<br>[api][api]: “either pays or cancels, never both, when they happen at the same moment”<br>[api][api]: “puts the stock back once, when cancels and the expiry happen at the same moment”<br>[QA orders][QA orders]: “never sells more than there is when many orders arrive at once” |
| NFR-22 | If PayPal can't be reached, the shopper is told, and the order stays unpaid | BR-04, BR-09 | [api][api]: “answers 502 when PayPal cannot be reached”<br>[order page][order page]: “shows why the server refused a payment and leaves the order unpaid”<br>[order page][order page]: “says that it can't be paid now when PayPal's script doesn't load” |
| NFR-23 | The server refuses to start with settings that are unsafe or wrong, or without its database and indexes | BR-08, BR-10 | [JWT secret][JWT secret]: “stops the app from loading in production with a short secret”<br>[proxies][proxies]: “must be set in production”<br>[image storage][image storage]: “refuses a folder the app cannot write to”<br>[expiry time][expiry time]: “refuses anything else, so the server does not start”<br>[database][database]: “exits the process when an index cannot be built” |
| NFR-24 | Uploaded pictures survive a deploy and a restart | BR-07, BR-09 | [UAT](uat-script.md#5-deliver-and-redeploy): step 25 |
| NFR-25 | Orders and accounts can be restored after a failure | BR-09 | **Not tested** (see [Gaps](#gaps)) |

### Ease of use

| ID | Requirement | For | Tested by |
|---|---|---|---|
| NFR-30 | When something fails, the page stays usable and says what went wrong in plain words | BR-09 | [error text][error text]: “replaces a network failure with a readable message”<br>[checkout][checkout]: “stays usable when the server cannot be reached”<br>[home page][home page]: “shows an error instead of crashing when the server cannot be reached”<br>[order page][order page]: “shows an error instead of crashing when the server cannot be reached” |
| NFR-31 | Dates and prices look the same on every page, with dates in the viewer's time zone | BR-09 | [price format][price format]: “always shows cents”<br>[date format][date format]: “uses the viewer's time zone” |
| NFR-32 | The shop works in Chrome, Edge, Firefox and Safari, on a computer and a phone | BR-09 | [browser][browser]: “a new shopper registers, checks out and pays with PayPal” (Chromium only)<br>[UAT](uat-script.md#6-other-browsers-and-a-phone): steps 26 to 29 |
| NFR-33 | People who use a screen reader or only a keyboard can use the shop. The standard is WCAG 2.2 level AA (decided 2026-12-31) | BR-09 | [admin pages][admin pages]: “lists users, marks admins, and only offers edit or delete for shoppers” (button and icon labels)<br>[cart page][cart page]: “names the product in each quantity list and bin button, for screen readers”<br>[accessibility][accessibility]: every page, in its main states, on a computer and a phone, and that its title says which page it is<br>**Partly tested:** an automated check can't find everything (see [Gaps](#gaps)) |

### Performance

| ID | Requirement | For | Tested by |
|---|---|---|---|
| NFR-40 | The frequent queries use an index, and lists of products come in pages | BR-09 | [models][models]: “has the indexes the shop queries by”<br>[api][api]: “paginates the catalog and searches by name”<br>[Index check](maintenance-plan.md#check-the-databases-indexes), every few months |
| NFR-41 | Pages open quickly, with the number of products, orders and shoppers the shop expects | BR-09 | **Not tested** (see [Gaps](#gaps)) |

### Maintenance

| ID | Requirement | For | Tested by |
|---|---|---|---|
| NFR-50 | A change can only be merged when all the automated tests and the lint pass, and coverage hasn't dropped | BR-10 | [CI](../.github/workflows/ci.yml), required by the ruleset on `main` ([security review](security-review.md#4-settings-outside-the-code)) |
| NFR-51 | A release to production is checked first against a real database, and by a person | BR-10 | [Releasing to production](runbook.md#releasing-to-production), steps 2 and 3 |
| NFR-52 | Tests never touch a production database, or leave anything in the QA one | BR-10 | [QA safety][QA safety]: “needs its own database address, and does not fall back to MONGO_URI”<br>[QA safety][QA safety]: “refuses any PayPal but the sandbox”<br>[QA safety][QA safety]: “removes a run's accounts, products, orders and images, and nothing else” |
| NFR-53 | The packages and Node.js are supported versions without known weaknesses | BR-08, BR-10 | [Monthly package run](maintenance-plan.md#keep-the-packages-up-to-date) |
| NFR-54 | Everything that differs between environments is a setting, not code | BR-10 | [After a release](runbook.md#releasing-to-production): the deploy log and the site are checked |

## Traceability

From each business requirement to the requirements that meet it. Their tests are in the
tables above.

| Business requirement | Functional | Non-functional | Not, or only partly, tested |
|---|---|---|---|
| BR-01 | FR-01, FR-02, FR-03, FR-04, FR-05 | — | none |
| BR-02 | FR-10, FR-11, FR-12, FR-13, FR-14, FR-15, FR-16, FR-22 | — | none |
| BR-03 | FR-20, FR-21, FR-22, FR-23, FR-24, FR-25, FR-26 | NFR-20 | none |
| BR-04 | FR-26, FR-30, FR-31, FR-32, FR-33, FR-34, FR-35, FR-44 | NFR-20, NFR-21, NFR-22 | none |
| BR-05 | FR-27, FR-42, FR-43, FR-53, FR-56 | NFR-21 | none |
| BR-06 | FR-34, FR-35, FR-40, FR-41, FR-42, FR-43, FR-44, FR-52, FR-53, FR-56 | — | none |
| BR-07 | FR-50, FR-51, FR-52, FR-53, FR-54, FR-55, FR-56 | NFR-24 | none |
| BR-08 | FR-12, FR-14, FR-15, FR-16, FR-40, FR-55 | NFR-01, NFR-02, NFR-03, NFR-04, NFR-05, NFR-06, NFR-07, NFR-08, NFR-09, NFR-10, NFR-11, NFR-12, NFR-23, NFR-53 | none |
| BR-09 | — | NFR-09, NFR-22, NFR-24, NFR-25, NFR-30, NFR-31, NFR-32, NFR-33, NFR-40, NFR-41 | NFR-25, NFR-33, NFR-41 |
| BR-10 | — | NFR-12, NFR-23, NFR-50, NFR-51, NFR-52, NFR-53, NFR-54 | none |

## Gaps

Requirements that aren't tested, or not fully met. Each needs a pull request, or a
decision to accept it.

| Requirement | Gap |
|---|---|
| NFR-25 | Backups haven't been checked or restored. They are on the checklist in the [security review](security-review.md#4-settings-outside-the-code) |
| NFR-33 | The automated check covers what a program can judge, such as contrast and labels. The maintainer has used the shop with only a keyboard and with a screen reader (2027-01-01), and found one problem, since fixed: over a product's picture, its address was read out. This is repeated by hand when pages change a lot. |
| NFR-41 | Nothing measures speed. The search reads every product, and the admin's order and user lists load every record (accepted for now, see [the index check](maintenance-plan.md#check-the-databases-indexes)) |

## For the maintainer to decide

The code can't answer these. Until they're decided, nothing here claims a target. They
are tracked, with the other open decisions, under
[Decisions for the maintainer](maintenance-plan.md#decisions-for-the-maintainer).

1. **The problem and the business requirements** above were worked out from what the shop
   does. Are they right, and is anything missing? (The maintainer will review them later.)
2. **Speed and size (NFR-41):** how fast should pages open, and for how many products,
   orders and shoppers at once?
3. **Failures (NFR-25):** how long may the shop be down, and how much data may be lost?
4. **Browsers (NFR-32):** how old a version should still work?
5. **Personal data:** how long are accounts and orders kept, and how does a shopper get or
   delete theirs? The shop has no way for shoppers to do it themselves.
6. **Tax and shipping (FR-25):** 15% tax and $10 shipping apply everywhere. Is that right
   for where the shop will sell?
7. **Out of scope:** does production need any of it first, such as resetting a forgotten
   password or order emails?

[api]: ../backend/tests/api.test.js
[production]: ../backend/tests/app.production.test.js
[auth middleware]: ../backend/tests/authMiddleware.test.js
[prices]: ../backend/tests/calcPrices.test.js
[JWT secret]: ../backend/tests/checkJwtSecret.test.js
[CSRF]: ../backend/tests/csrfProtection.test.js
[database]: ../backend/tests/db.test.js
[errors]: ../backend/tests/errorMiddleware.test.js
[session cookie]: ../backend/tests/generateToken.test.js
[image storage]: ../backend/tests/imageStorage.test.js
[sign-in limits]: ../backend/tests/loginLimiter.test.js
[models]: ../backend/tests/models.test.js
[order limit]: ../backend/tests/orderLimiter.test.js
[passwords]: ../backend/tests/passwordProblem.test.js
[PayPal]: ../backend/tests/paypal.test.js
[proxies]: ../backend/tests/proxyHops.test.js
[QA safety]: ../backend/tests/qaTestData.test.js
[expiry time]: ../backend/tests/unpaidOrderHours.test.js
[upload, MongoDB]: ../backend/tests/upload.mongodb.test.js
[upload, disk]: ../backend/tests/upload.test.js
[upload limit]: ../backend/tests/uploadLimiter.test.js
[API slice]: ../frontend/src/slices/apiSlice.test.js
[cart slice]: ../frontend/src/slices/cartSlice.test.js
[header]: ../frontend/src/components/Header.test.jsx
[carousel]: ../frontend/src/components/ProductCarousel.test.jsx
[price format]: ../frontend/src/utils/formatPrice.test.js
[date format]: ../frontend/src/utils/formatDate.test.js
[cart totals]: ../frontend/src/utils/cartUtils.test.js
[error text]: ../frontend/src/utils/errorMessage.test.js
[redirect]: ../frontend/src/utils/safeRedirect.test.js
[home page]: ../frontend/src/screens/HomeScreen.test.jsx
[admin pages]: ../frontend/src/screens/admin/admin.test.jsx
[profile page]: ../frontend/src/screens/ProfileScreen.test.jsx
[product page]: ../frontend/src/screens/ProductScreen.test.jsx
[cart page]: ../frontend/src/screens/CartScreen.test.jsx
[sign-in pages]: ../frontend/src/screens/auth.test.jsx
[order page]: ../frontend/src/screens/OrderScreen.test.jsx
[checkout]: ../frontend/src/screens/checkout.test.jsx
[browser]: ../e2e/purchase.spec.js
[accessibility]: ../e2e/accessibility.spec.js
[QA accounts]: ../e2e-qa/accounts.spec.js
[QA orders]: ../e2e-qa/orders.spec.js
[QA products]: ../e2e-qa/products.spec.js
