# UAT script

A smoke test that a person does on the hosted QA site before a release to
production is approved. (UAT is user acceptance testing.) It covers what the shop
can't do without, and what the automated tests can't check: PayPal's own window, the
hosted site itself, and other browsers and phones.

You don't need to know the code. Allow about an hour, and do it in one sitting, in
order: later steps use what earlier ones made.

**The repository is public.** Make a private copy of this page to fill in. Never put
passwords, card numbers or the PayPal account in it, or in a screenshot.

## Details

| | |
|---|---|
| Date | |
| Tester | |
| Site address | |
| Version (commit) | |
| Main browser and version | |
| Phone, and its browser | |

## Before you start

Ask the maintainer for:

- [ ] the QA site's address, and confirmation that it's running the version being
  released (on Render: Events, the latest deploy's commit)
- [ ] an **admin account** for the QA site
- [ ] a **PayPal sandbox buyer account**, and a **sandbox test card**
- [ ] a time during the test when they can redeploy the site (step 25)

And have ready:

- [ ] a computer with your main browser and at least one of the others in
  [part 6](#6-other-browsers-and-a-phone), and a phone
- [ ] a product picture: PNG, JPEG or WebP, smaller than 2 MB, and nothing private

**Rules:**

- **Use only the QA site and PayPal's sandbox.** Never pay with a real card or a real
  PayPal account.
- **Use two windows:** a normal one for the shopper, and a private (incognito) one for
  the admin. Keep both open until the end.
- **Only change the product and orders you make.** The rest is the demo data.

## How to fill it in

Tick **Pass** if everything under "What should happen" did, or **Fail** if anything
didn't, and note what you saw. **P1** marks a priority 1 step: if one fails, the
release isn't approved.

If a step fails, see [Reporting a problem](#reporting-a-problem), then carry on if you
can. Mark steps you couldn't do as Fail, and say why.

## 1. The site

In the **shopper** window, signed out.

| # | P1 | What to do | What should happen | Pass | Fail |
|---|---|---|---|---|---|
| 1 | P1 | Open the site's address. The first page can take a minute if nobody has used the site for a while | The home page shows products, with pictures and prices | ☐ | ☐ |
| 2 | P1 | Look at the address bar. Then type the address again, starting with `http://` | It's a secure `https://` address with no warning, and the `http://` one changes to it | ☐ | ☐ |
| 3 | P1 | Type part of a product's name in the search box, and select **Search** | Only products with that in their name show | ☐ | ☐ |
| 4 | P1 | Select one of them | Its own page shows the picture, price, description, and whether it's in stock | ☐ | ☐ |

## 2. Make a test product

In the **admin** window. Choose a product name nobody has used, such as `UAT` and
today's date. It's called "the test product" below.

| # | P1 | What to do | What should happen | Pass | Fail |
|---|---|---|---|---|---|
| 5 | P1 | Select **Sign In**, and sign in as the admin | The admin's name and an **Admin** menu show at the top | ☐ | ☐ |
| 6 | P1 | Open **Admin**, **Products**. Select **Create Product**, and confirm | "Product created" shows. "Sample name" is in the list; if there are several pages, look on the last | ☐ | ☐ |
| 7 | P1 | Select the pencil next to "Sample name". Change the name to the test product's, the price to `20` and Count In Stock to `5` | The fields take the new values | ☐ | ☐ |
| 8 | P1 | Still there, choose your picture under Image | "Image uploaded successfully" shows, and the Image field starts with `/uploads/` | ☐ | ☐ |
| 9 | P1 | Select **Update** | "Product updated" shows, and the list has the new name and $20.00 | ☐ | ☐ |

## 3. Register and order

In the **shopper** window.

| # | P1 | What to do | What should happen | Pass | Fail |
|---|---|---|---|---|---|
| 10 | P1 | Go to the home page, search for the test product, and open it | It shows **your picture**, $20.00 and "In Stock", and Qty goes up to 5 | ☐ | ☐ |
| 11 | P1 | Choose Qty 2, and select **Add To Cart** | The cart shows the test product, "Subtotal (2) items" and $40.00 | ☐ | ☐ |
| 12 | P1 | Select **Proceed To Checkout**, then **Register**. Use the name `UAT Shopper`, an email such as `uat-20270115@example.com` with today's date, and a new password that you use nowhere else | You're signed in, with the name at the top, and on the Shipping page | ☐ | ☐ |
| 13 | P1 | Enter a made-up address, and select **Continue**. On Payment Method, select **Continue** | The review page shows the address, Items $40.00, Shipping $10.00, Tax $6.00 and Total $56.00 | ☐ | ☐ |
| 14 | P1 | Select **Place Order** | An order page shows the same amounts, "Not Paid" and PayPal's buttons. The cart at the top is empty | ☐ | ☐ |

## 4. Pay

Still in the **shopper** window. The automated tests use a stand-in for PayPal's window,
so this part is only checked here.

| # | P1 | What to do | What should happen | Pass | Fail |
|---|---|---|---|---|---|
| 15 | P1 | On the order page, select the **PayPal** button. When PayPal's window opens, close it without paying | You're back on the order, which still says "Not Paid", and the buttons still work | ☐ | ☐ |
| 16 | P1 | Select **PayPal** again, sign in with the sandbox buyer account, and pay | PayPal shows $56.00. Afterwards its window closes, "Order is paid" shows, and the order says "Paid on" with today's date. PayPal's buttons are gone | ☐ | ☐ |
| 17 | | Reload the test product's page | Qty now goes up to 3 | ☐ | ☐ |
| 18 | P1 | Open the menu with your name, and select **Logout** | The Sign In page shows, and the name is gone from the top | ☐ | ☐ |
| 19 | P1 | Sign in again as the shopper, then open the menu with your name and select **Profile** | The order is under My Orders, with $56.00 and today's date under PAID | ☐ | ☐ |
| 20 | P1 | Order 1 of the test product, as in steps 10 to 14. On the order page, select **Debit or Credit Card**, and pay with the sandbox test card | The total is $33.00. After paying, the order says "Paid on" with today's date | ☐ | ☐ |
| 21 | | Order 1 more, but **don't pay**. Leave this order open: part 6 uses it | The order says "Not Paid", and when to pay by. The test product's Qty now goes up to 1 | ☐ | ☐ |

## 5. Deliver, and redeploy

In the **admin** window.

| # | P1 | What to do | What should happen | Pass | Fail |
|---|---|---|---|---|---|
| 22 | P1 | Open **Admin**, **Orders** | The shopper's three orders are there: $56.00 and one $33.00 with a date under PAID, and one $33.00 with a red cross | ☐ | ☐ |
| 23 | P1 | Select **Details** on the $56.00 order | It shows the shopper's name, email and address, 2 of the test product, and "Not Delivered" | ☐ | ☐ |
| 24 | P1 | Select **Mark As Delivered** | "Order delivered" shows, and the order says "Delivered on" with today's date | ☐ | ☐ |
| 25 | P1 | Ask the maintainer to redeploy the **same** commit on Render, and wait until they say it's live. Then open the test product in a browser that hasn't shown it yet, such as on the phone | The site works, and **your picture still shows**. (A browser that has shown it before may use its own copy, so it can't tell) | ☐ | ☐ |

## 6. Other browsers and a phone

The automated tests only use Chromium, which Chrome and Edge are built on, so do
Safari, Firefox and the phone first. Use as many of these as you can get, and write
"not tested" for the others.

In each one, signed in as the **shopper**:

1. **Browse:** the home page, search, and the test product look right. Nothing overlaps
   or is cut off, and the page doesn't scroll sideways. On a phone, the menu button at
   the top opens and closes the menu.
2. **Cart:** add the test product, change nothing, then remove it with the bin button.
3. **Order:** from Profile, open the unpaid order. PayPal's buttons show, and the PayPal
   one opens PayPal's window. Close it without paying.

**Don't sign out** until every browser is done: signing out in one signs the shopper out
everywhere.

| # | P1 | Browser | What should happen | Pass | Fail | Not tested |
|---|---|---|---|---|---|---|
| 26 | P1 | Phone (Safari on an iPhone, or Chrome on Android) | all three work | ☐ | ☐ | ☐ |
| 27 | P1 | Safari on a Mac | all three work | ☐ | ☐ | ☐ |
| 28 | | Firefox | all three work | ☐ | ☐ | ☐ |
| 29 | | Edge | all three work | ☐ | ☐ | ☐ |

In a browser where it all works but something looks wrong, tick Pass and describe it
under Problems, with a screenshot.

## 7. Put things back

Do this even if steps failed or you stopped early.

| # | P1 | What to do | What should happen | Pass | Fail |
|---|---|---|---|---|---|
| 30 | | As the **shopper**, open the unpaid order, select **Cancel Order**, and confirm | "Order cancelled" shows, the order says "Cancelled on" with today's date, and PayPal's buttons are gone | ☐ | ☐ |
| 31 | | Reload the test product's page | Qty goes up to 2 again: the cancelled item is back on sale | ☐ | ☐ |
| 32 | | As the **admin**, open the $56.00 order you marked as delivered, select **Mark As Returned**, and confirm | "Order returned" shows, the order says "Returned on" with today's date, and that its payment will be refunded | ☐ | ☐ |
| 33 | | Reload the test product's page | Qty goes up to 4: the 2 returned items are back on sale | ☐ | ☐ |
| 34 | | As the **admin**, open **Admin**, **Products**. Select the bin next to **the test product**, check that it's the right one, and confirm | "Product deleted" shows, and it's gone from the list | ☐ | ☐ |
| 35 | | Sign out in both windows | The Sign In page shows in each | ☐ | ☐ |

**These stay:** the test orders, since the shop can't delete an order, and the
shopper's account. Don't delete the account: its orders would no longer say whose they
are.

If you changed a demo product by mistake, change it back, or tell the maintainer what it
was before.

## Reporting a problem

Tell the maintainer, privately, as soon as a P1 step fails, and at the end for the rest.
Don't open a GitHub issue: anyone can read those, and the problem may be a security one.
For each, say:

- the step's number, and what you did
- what should have happened, and what did, with the exact text of any message
- the time, the page's address, and the browser or phone
- a screenshot, without passwords, card numbers or the PayPal account

| Step | What happened | Fixed, or accepted and why |
|---|---|---|
| | | |
| | | |
| | | |

## Result

- **Approved** only if every P1 step passed. One that wasn't tested needs the approver
  to say why that's acceptable.
- **A failed P1 step** means the release isn't approved. Once it's fixed, do the whole
  script again on the new version.
- **Other failures:** the approver decides for each whether to fix it first or accept it,
  and says why.

| | |
|---|---|
| Result (approved or not approved) | |
| P1 steps failed or not tested | |
| Approved by | |
| Date | |

The maintainer then adds a line to the [runbook's log](runbook.md#log), without any
account's email.
