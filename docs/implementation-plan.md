# Implementation plan

How ProShop is built, step by step, in the order to build it from scratch. Each
step says what to do and why, and links to the finished code rather than repeating
it. The code has more in it than the steps mention: most of the checks were added
later, and the [release notes](release-notes.md) say why.

To run the existing shop, see "Development" in the [README](../README.md#development).
To release or host it, see the [runbook](runbook.md).

**The repository is public.** Never write passwords, keys or database addresses
here.

## Contents

**Set up**

1. [Tools and accounts](#1-tools-and-accounts)
2. [Project structure and Git](#2-project-structure-and-git)

**Browse products**

3. [Frontend: Vite and React Bootstrap](#3-frontend-vite-and-react-bootstrap)
4. [Pages and routes](#4-pages-and-routes)
5. [Backend: Node.js and Express](#5-backend-nodejs-and-express)
6. [Settings (environment variables)](#6-settings-environment-variables)
7. [Database: MongoDB and Mongoose](#7-database-mongodb-and-mongoose)
8. [Sample data](#8-sample-data)
9. [API routes, controllers and errors](#9-api-routes-controllers-and-errors)
10. [State with Redux Toolkit](#10-state-with-redux-toolkit)
11. [Cart](#11-cart)

**Accounts and orders**

12. [Sign-in: the backend](#12-sign-in-the-backend)
13. [Sign-in: the frontend](#13-sign-in-the-frontend)
14. [Private and admin pages](#14-private-and-admin-pages)
15. [Checkout and orders](#15-checkout-and-orders)
16. [PayPal payments](#16-paypal-payments)

**Admin and finishing**

17. [Image uploads](#17-image-uploads)
18. [Pages of products, and search](#18-pages-of-products-and-search)
19. [Page titles](#19-page-titles)
20. [Production build and hosting](#20-production-build-and-hosting)

**Reference**

- [Adding a feature](#adding-a-feature)
- [Troubleshooting](#troubleshooting)
- [JavaScript and React tips](#javascript-and-react-tips)

## 1. Tools and accounts

The packages the shop uses are listed under "Technologies" in the
[README](../README.md#technologies). These are the tools to work on it with:

| Tool | For |
|---|---|
| [Node.js](https://nodejs.org/) 24 | running the backend and the build tools |
| [Git](https://git-scm.com/) and a [GitHub](https://github.com/) account | version control |
| [VS Code](https://code.visualstudio.com/) | editing. Useful extensions: Prettier (formats on save), ES7+ React/Redux/React-Native snippets, JavaScript (ES6) code snippets, GitHub Copilot |
| React Developer Tools and Redux DevTools | browser extensions that show each component's state, and the Redux state and actions |
| [Postman](https://www.postman.com/) | trying API routes |
| [Compass](https://www.mongodb.com/products/tools/compass) | looking at the database |

Accounts needed later: [MongoDB Atlas](https://www.mongodb.com/) (step 7),
[PayPal Developer](https://developer.paypal.com/) (step 16) and
[Render](https://render.com/) (step 20).

## 2. Project structure and Git

```text
backend/            the server: config, data, models, controllers, routes,
                    middleware, utils, scripts and tests
frontend/           the React app, with its own package.json
docs/               documentation
e2e/, e2e-qa/       browser tests
package.json        the server's packages, and the scripts for both
.env                settings and secrets: never committed
.env.example        the same settings without their values
```

1. Create the project folder, and run `git init` in it.
2. Add a [`.gitignore`](../.gitignore) **before the first commit**, with
   `node_modules` (no leading `/`, so it matches in every folder), `.env` and
   `frontend/build`.
3. Create an empty repository on GitHub, then push to it:

   ```bash
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin git@github.com:<account>/<repository>.git
   git push -u origin main
   ```

## 3. Frontend: Vite and React Bootstrap

1. Create the app, and install the user interface packages:

   ```bash
   npm create vite@latest frontend -- --template react
   cd frontend
   npm install react-bootstrap bootstrap react-icons
   ```

2. Remove the template's sample content, and set the title in
   [`index.html`](../frontend/index.html).
3. In [`vite.config.js`](../frontend/vite.config.js), set the port to 3000, the
   build folder to `build`, and the proxy. The proxy sends `/api` and `/uploads` to
   the backend on port 5000, so the browser sees one site and there are no CORS
   errors.
4. Import the styles in [`index.jsx`](../frontend/src/index.jsx): the customized
   Bootstrap theme, then the shop's own `index.css`, both in
   [`assets/styles`](../frontend/src/assets/styles).
5. Add the [`Header`](../frontend/src/components/Header.jsx) and
   [`Footer`](../frontend/src/components/Footer.jsx) components, and show them in
   [`App.jsx`](../frontend/src/App.jsx).
6. Put the product images in `frontend/public/images`.

**Check:** `npm start` shows the header and footer on http://localhost:3000. (In a new
Vite app the command is `npm run dev`; the shop's `package.json` names it `start`.)

The shop was first made with Create React App, which is no longer maintained, and
moved to Vite later.

## 4. Pages and routes

Pages are called screens, and live in
[`frontend/src/screens`](../frontend/src/screens). Parts they share are in
[`frontend/src/components`](../frontend/src/components).

1. In `frontend`, run `npm install react-router-dom` (the shop uses version 7).
2. Create the router in [`index.jsx`](../frontend/src/index.jsx), with a route for
   each screen inside the one for `App`.
3. In `App.jsx`, put an `<Outlet />` where the current screen goes.
4. Link with `<Link to='...'>` rather than `<a href='...'>`, which reloads the whole
   app. Give React Bootstrap components the link with `as`:

   ```jsx
   <Nav.Link as={Link} to='/cart'>Cart</Nav.Link>
   ```

   This replaces `LinkContainer` from `react-router-bootstrap`, which doesn't work
   with React Router 7.

## 5. Backend: Node.js and Express

1. In the project root, run `npm init`, then install the packages:

   ```bash
   npm install express
   npm install -D nodemon concurrently
   ```

2. In [`package.json`](../package.json), set `"type": "module"` to use `import`, and
   add the scripts:

   | Script | What it runs |
   |---|---|
   | `npm start` | the server |
   | `npm run server` | the server, restarted when a file changes (nodemon) |
   | `npm run client` | the frontend |
   | `npm run dev` | both together (concurrently) |

3. Create the Express app in [`backend/app.js`](../backend/app.js), and start it in
   [`backend/server.js`](../backend/server.js). Keeping them apart lets tests load
   the app without a port or a database.
4. Add a first route that returns sample products as JSON.

**Check:** with `npm run dev`, http://localhost:3000/api/products shows the same as
http://localhost:5000/api/products, so the proxy works.

## 6. Settings (environment variables)

1. Run `npm install dotenv`. It's a normal dependency, not a development one: the
   server imports it in production too.
2. Create `.env` in the project root, starting from
   [`.env.example`](../.env.example). Keep `NODE_ENV=development`: without it the
   sign-in cookie is only for HTTPS.
3. Call `dotenv.config()` at the top of `server.js`, and read settings from
   `process.env`.
4. Add each new setting to `.env.example` too, without its real value.

What each setting does is in the [runbook](runbook.md#settings).

## 7. Database: MongoDB and Mongoose

1. In MongoDB Atlas, create a cluster and a database user, and allow your address
   under Network Access.
2. Copy the connection string for the Node.js driver into `MONGO_URI` in `.env`.
   Put the database's name after the last `/`; without one, MongoDB uses `test`.
   To look at the data, use the same string in Compass.
3. In the project root, run `npm install mongoose`.
4. Connect in [`config/db.js`](../backend/config/db.js), and call it in `server.js`
   before the server starts listening.
5. Add a model for each collection in [`backend/models`](../backend/models): users,
   products and orders. `timestamps: true` keeps `createdAt` and `updatedAt`.
   Declare the indexes there too.

**Check:** the server logs "MongoDB Connected".

## 8. Sample data

1. In the project root, run `npm install bcryptjs colors`.
2. Put the sample users and products in [`backend/data`](../backend/data). The
   users get random passwords when they're created: a password written in a public
   repository would let anyone sign in.
3. Write [`seeder.js`](../backend/seeder.js), which empties the collections and loads
   the samples, or only empties them when run with `-d`. (`process.argv[2]` is the
   first argument of a Node.js script.)
4. Add the scripts `data:import` and `data:destroy` to `package.json`.

**Both delete every order, product and user** in the database in `MONGO_URI`, without
asking. `data:import` prints the new passwords once.

## 9. API routes, controllers and errors

Each request goes through a **route** (which address), **middleware** (checks that
run first) and a **controller** (the work).

1. Add [`asyncHandler`](../backend/middleware/asyncHandler.js), which passes errors
   from an `async` controller to the error handler, so each controller doesn't need its
   own `try`/`catch`.
2. Add a file for each area in [`backend/controllers`](../backend/controllers) and
   [`backend/routes`](../backend/routes), and use the routes in `app.js`:

   ```js
   app.use('/api/products', productRoutes);
   ```

3. Add the [error handlers](../backend/middleware/errorMiddleware.js) after all the
   routes: `notFound` for unknown addresses, and `errorHandler`, which answers every
   error as JSON. In a controller, set the status and throw:

   ```js
   res.status(404);
   throw new Error('Product not found');
   ```

4. Add [`checkObjectId`](../backend/middleware/checkObjectId.js) to routes with an
   `:id`, so an id that isn't valid answers 404 rather than a database error.

**Check** the routes in Postman. Save the address in a variable (`{{baseURL}}`), so
requests can be used against another server.

## 10. State with Redux Toolkit

Redux keeps the state that several pages need in one **store**. A page **dispatches**
an action, and a **reducer** works out the new state from it. A **slice** holds one
part of the state with its reducers and actions. The shop has two kinds:

| | For | How a page uses it |
|---|---|---|
| `createSlice` | state in the browser: [the cart](../frontend/src/slices/cartSlice.js), [who is signed in](../frontend/src/slices/authSlice.js) | `useSelector` to read it, `dispatch(action())` to change it |
| `createApi` (RTK Query) | requests to the server: [`apiSlice`](../frontend/src/slices/apiSlice.js), extended by one slice for products, users and orders | a hook for each endpoint: a **query** reads, a **mutation** changes |

1. In `frontend`, run `npm install @reduxjs/toolkit react-redux`.
2. Create [`store.js`](../frontend/src/store.js), and wrap the router in
   `<Provider store={store}>` in `index.jsx`.
3. Put the API's addresses in [`constants.js`](../frontend/src/constants.js).
4. Create `apiSlice.js`, then add endpoints to it with `injectEndpoints`, as in
   [`productsApiSlice.js`](../frontend/src/slices/productsApiSlice.js). Each one exports
   a hook: `getProducts` becomes `useGetProductsQuery`, and `createProduct` becomes
   `useCreateProductMutation`.
5. Use the hooks in the screens. Show a
   [`Loader`](../frontend/src/components/Loader.jsx) while loading, and a
   [`Message`](../frontend/src/components/Message.jsx) for an error.

Call `.unwrap()` on every mutation. Without it, a failed request never reaches the
`catch`:

```js
try {
  await updateProduct(data).unwrap();
  toast.success('Product updated');
} catch (err) {
  toast.error(errorMessage(err));
}
```

`toast` is from `react-toastify` (install it in `frontend`, and add
`<ToastContainer />` to `App.jsx`), and
[`errorMessage`](../frontend/src/utils/errorMessage.js) turns any failure into
readable text.

**Check:** Redux DevTools shows the queries under `api`.

## 11. Cart

1. Add [`cartSlice.js`](../frontend/src/slices/cartSlice.js), with the prices worked
   out in [`cartUtils.js`](../frontend/src/utils/cartUtils.js).
2. Save the cart to `localStorage` on each change, and start from what's saved
   there, so it survives a reload.
3. Add the quantity and "Add To Cart" to
   [`ProductScreen`](../frontend/src/screens/ProductScreen.jsx), the
   [`CartScreen`](../frontend/src/screens/CartScreen.jsx), and the number of items to the
   header.

The prices in the cart are only for show. The server works them out again from the
database when the order is placed (step 15).

**Check:** the cart is under `cart` in Redux DevTools, and in the browser's Local
Storage.

## 12. Sign-in: the backend

Signing in gives the browser a JSON Web Token (JWT), which says who the user is and is
signed so that it can't be altered. It's kept in an **HTTP-only cookie**, which
JavaScript on the page can't read, rather than in `localStorage`, where an injected
script could steal it. The browser sends the cookie with each request.

1. In the project root, run `npm install jsonwebtoken cookie-parser`, and set
   `JWT_SECRET` in `.env`. The command that makes one is in `.env.example`.
2. In `app.js`, add `express.json()`, `express.urlencoded()` and `cookieParser()`
   before the routes, so controllers can read `req.body` and `req.cookies`.
3. In [`userModel.js`](../backend/models/userModel.js), hash the password before each
   save, and add `matchPassword` to compare one with bcrypt.
4. Add [`generateToken.js`](../backend/utils/generateToken.js), which creates the token
   and sets the cookie. Both last 30 days.
5. Add `protect` (signed in) and `admin` in
   [`authMiddleware.js`](../backend/middleware/authMiddleware.js).
6. Add the [controller](../backend/controllers/userController.js) and
   [routes](../backend/routes/userRoutes.js):

   | Route | What it does | Who |
   |---|---|---|
   | `POST /api/users` | register, and sign in | anyone |
   | `POST /api/users/auth` | sign in | anyone |
   | `POST /api/users/logout` | sign out | anyone |
   | `GET`, `PUT /api/users/profile` | read or change your own account | signed in |
   | `GET /api/users` | list the users | admin |
   | `GET`, `PUT`, `DELETE /api/users/:id` | read, change or delete a user | admin |

**Added since,** and needed for any real shop:

- [limits on wrong passwords](../backend/middleware/loginLimiter.js), and
  [rules for new ones](../backend/utils/passwordProblem.js)
- signing out, or changing the password, ends the account's other sessions
  (`sessionVersion`)
- [a CSRF token](../backend/middleware/csrfProtection.js), sent with every change made
  with the session cookie

**Check:** in Postman, signing in returns a `jwt` cookie marked HttpOnly, and
`GET /api/users/profile` works with it and answers 401 without it. Changes such as
`PUT /api/users/profile` also need the `csrfToken` from the sign-in response, in an
`X-CSRF-Token` header.

## 13. Sign-in: the frontend

1. Add [`authSlice.js`](../frontend/src/slices/authSlice.js), which keeps the user's
   details (not the JWT) in the state and in `localStorage`: `setCredentials` saves
   them, and `logout` clears them.
2. Add the requests in
   [`usersApiSlice.js`](../frontend/src/slices/usersApiSlice.js).
3. Add [`LoginScreen`](../frontend/src/screens/LoginScreen.jsx) and
   [`RegisterScreen`](../frontend/src/screens/RegisterScreen.jsx). Afterwards they go to
   the page in `?redirect=`, but only one on this site
   ([`safeRedirect`](../frontend/src/utils/safeRedirect.js)).
4. In the header, show the user's menu when signed in, and "Sign In" when not.
   Signing out calls the server, to clear the cookie, then clears the state and the
   cart, so the next person doesn't get them.
5. In [`apiSlice.js`](../frontend/src/slices/apiSlice.js), sign the user out when the
   server answers 401, since the session has ended.
6. Add the [`ProfileScreen`](../frontend/src/screens/ProfileScreen.jsx).

**Check:** after signing out, the `jwt` cookie and `userInfo` in Local Storage are gone.

## 14. Private and admin pages

1. Add [`PrivateRoute`](../frontend/src/components/PrivateRoute.jsx) and
   [`AdminRoute`](../frontend/src/components/AdminRoute.jsx). Each shows its
   `<Outlet />` if the user may see it, or sends them to sign in.
2. In `index.jsx`, put the private and admin routes inside them:

   ```jsx
   <Route path='' element={<PrivateRoute />}>
     <Route path='/shipping' element={<ShippingScreen />} />
   </Route>
   ```

3. Add the admin screens for products, orders and users, in
   [`screens/admin`](../frontend/src/screens/admin).

These only decide what the page shows. What protects the data is `protect` and `admin`
on the server's routes.

## 15. Checkout and orders

1. Add [`CheckoutSteps`](../frontend/src/components/CheckoutSteps.jsx), which links to
   the steps reached so far: `<CheckoutSteps step1 step2 />`.
2. Add the screens for each step:
   [shipping](../frontend/src/screens/ShippingScreen.jsx),
   [payment method](../frontend/src/screens/PaymentScreen.jsx) and
   [place order](../frontend/src/screens/PlaceOrderScreen.jsx). The first two save to the
   cart slice.
3. Add the [order controller](../backend/controllers/orderController.js) and
   [routes](../backend/routes/orderRoutes.js). Take only the product ids and quantities
   from the browser: names, prices and stock come from the database, and the totals from
   [`calcPrices.js`](../backend/utils/calcPrices.js).
4. Add the [`OrderScreen`](../frontend/src/screens/OrderScreen.jsx). Shoppers can only
   see their own orders; admins can see any, and mark a paid one delivered.

**Added since:** placing an order takes its items out of stock, and an unpaid order can
be cancelled, or expires, which puts them back
([`unpaidOrders.js`](../backend/utils/unpaidOrders.js)).

## 16. PayPal payments

The shopper pays in PayPal's window. The page then tells the server, which checks the
payment with PayPal itself before marking the order paid.

1. In the [PayPal developer dashboard](https://developer.paypal.com/), switch to
   Sandbox. Under Testing Tools, Sandbox Accounts, there should be a business account
   (receives the money) and a personal one (pays).
2. Under Apps & Credentials, create an app for the business account. Set
   `PAYPAL_CLIENT_ID`, `PAYPAL_APP_SECRET` and `PAYPAL_API_URL` in `.env`.
3. Send the client id, which isn't secret, to the page from `/api/config/paypal`.
4. In `frontend`, run `npm install @paypal/react-paypal-js`, and wrap the router in
   `<PayPalScriptProvider deferLoading={true}>` in `index.jsx`. The order screen loads
   PayPal's script once it has the client id.
5. Add `<PayPalButtons>` to the [`OrderScreen`](../frontend/src/screens/OrderScreen.jsx):
   - `createOrder` sets the exact total, the currency, and the shop's order id as
     `custom_id`
   - `onApprove` takes the payment, then sends its details to the server
   - `onError` shows what went wrong
6. On the server, `updateOrderToPaid` looks the payment up with
   [`paypal.js`](../backend/utils/paypal.js). It must be completed, for this order,
   for the exact total in US dollars, and not already used.

**Never mark an order paid because the page says so.** Anyone can send that request.

**Check:** pay with the personal sandbox account. Its email and password are under
Sandbox Accounts, View/Edit account.

## 17. Image uploads

1. In the project root, run `npm install multer`, which reads uploaded files.
2. Add [`uploadRoutes.js`](../backend/routes/uploadRoutes.js) at `/api/upload`, for
   admins only. It refuses files over 2 MB, and checks the file's content, since the
   name and type the browser gives could be anything.
3. Keep the image with [`imageStorage.js`](../backend/utils/imageStorage.js), in MongoDB
   or on a disk (`IMAGE_STORAGE`), and serve it from `/uploads/<name>` with
   [`imageRoutes.js`](../backend/routes/imageRoutes.js).
4. In [`ProductEditScreen`](../frontend/src/screens/admin/ProductEditScreen.jsx), send
   the file as `FormData`, and put the address returned in the product's image field.

Don't save uploads in the project folder on Render, as the first version did: they're
deleted on each deploy. See
[Where production keeps images](runbook.md#where-production-keeps-images).

## 18. Pages of products, and search

1. In `getProducts` in the
   [product controller](../backend/controllers/productController.js), read `pageNumber`
   and `keyword` from the query, and answer with `products`, `page` and `pages`:
   - `skip` and `limit` pick the page. `PAGINATION_LIMIT` sets its size (8 when unset)
   - the keyword matches any part of the name, in any letter case. Escape it before
     using it in a regular expression, or characters such as `(` break the query
2. Pass both from the page's address to `useGetProductsQuery`, and add the routes
   `/page/:pageNumber`, `/search/:keyword` and `/search/:keyword/page/:pageNumber`.
3. Add [`Paginate`](../frontend/src/components/Paginate.jsx) and
   [`SearchBox`](../frontend/src/components/SearchBox.jsx). Use `encodeURIComponent` for
   the keyword in an address, since it may contain `/`.

## 19. Page titles

1. In `frontend`, run `npm install react-helmet-async`, and wrap the app in
   `<HelmetProvider>` in `index.jsx`.
2. Add [`Meta`](../frontend/src/components/Meta.jsx), with its defaults in the
   function's parameters (React is dropping `defaultProps` for function components).
3. Use it on any page that needs its own title:

   ```jsx
   <Meta title={product.name} description={product.description} />
   ```

## 20. Production build and hosting

In production, the Express server also serves the built frontend, and answers any other
address with `index.html`, so that React Router can handle it (the end of
[`app.js`](../backend/app.js)).

**Try it locally:**

1. Run `npm run build`, which installs the packages and builds to `frontend/build`.
   On Windows, run `npm run build --prefix frontend` instead (the
   [handoff](session-handoff.md#on-the-maintainers-pc-windows) says why).
2. In `.env`, set `NODE_ENV=production`, `PROXY_HOPS=0` and a `JWT_SECRET` of at least
   32 bytes. The server won't start in production without the last two.
3. Run `npm start`, and open http://localhost:5000. It shows the shop, not "API is
   running....".
4. Set `NODE_ENV` back to `development`.

**Host it on Render:**

1. Create a Web Service from the GitHub repository, on the `main` branch, with the build
   and start commands in the [runbook](runbook.md#settings).
2. Set its environment variables, also listed there.
3. In MongoDB Atlas, under Network Access, add the service's outbound addresses
   (Render: Connect, Outbound). The app can't reach the database without this.
4. For your own domain, add it under Settings, Custom Domains, and create the CNAME
   record Render shows at your domain provider. HTTPS works once Render has issued the
   certificate.

Render then deploys each push to `main`. Before a real release, follow
[Releasing to production](runbook.md#releasing-to-production).

## Adding a feature

1. **Backend:** the model if the data changes, then the controller, then the route with
   its middleware.
2. **Frontend:** the endpoint or action in its slice, then the screen, then its route.
3. **Tests** for both. The [handoff](session-handoff.md) has the commands and helpers.

## Troubleshooting

For problems on a hosted site, see
[Common problems](runbook.md#common-problems) in the runbook.

### `useNavigate() may be used only in the context of a <Router> component`

- **Cause:** `LinkContainer` from `react-router-bootstrap` doesn't work with React
  Router 7.
- **Fix:** use `as={Link}` instead (step 4).

### A CORS error, or `NetworkError when attempting to fetch resource`

- **Cause:** the page asked the backend on port 5000 directly, which the browser treats
  as another site.
- **Fix:** keep `BASE_URL` empty in `frontend/src/constants.js`, so requests go through
  the proxy in `frontend/vite.config.js`. Check the backend is running too.

### `Permission denied (publickey)` from `git push`

- **Cause:** GitHub doesn't have an SSH key for this computer.
- **Fix:** [create a key and add it to your GitHub account](https://docs.github.com/en/authentication/connecting-to-github-with-ssh).
  If the repository was cloned with HTTPS, switch it to SSH:
  `git remote set-url origin git@github.com:<account>/<repository>.git`.

### Saving a file changes single quotes to double

- **Cause:** the editor's Prettier isn't using the project's settings.
- **Fix:** install the Prettier extension, make it the default formatter, and open the
  project's root folder, where [`.prettierrc.yaml`](../.prettierrc.yaml) is.

### `Cannot read properties of undefined (reading 'icons')` on the sign-in page

- **Cause:** the LastPass browser extension, not the shop. `Extension context
  invalidated` is from it too.
- **Fix:** ignore it, or turn the extension off for the site.

## JavaScript and React tips

- **Compare with `===`** and `!==`. `==` converts the types first, so `0 == ''` is true.
- **Default and named imports:** `import App from './App'` takes a file's default
  export, and `import { logout } from './authSlice'` a named one.
- **File extensions in imports:** the backend needs them (`./app.js`), as Node.js does.
  In the frontend, Vite finds `.js` and `.jsx` files without them, but not styles or
  images.
- **Destructuring** takes values out of an object: `const { name, price } = product;`
- **Spread** copies one into another: `{ ...product, qty: 2 }`, `[...items, newItem]`.
- **Template literals** build text from values: `` `Hello, ${name}!` ``.
- **`toFixed(2)`** returns text, not a number: `(5).toFixed(2)` is `'5.00'`.
- **`reduce`** turns a list into one value. The `0` is what it starts from:

  ```js
  const total = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  ```

- **`async` and `await`** wait for something slow, such as a request. Put them in
  `try`/`catch`, since a failure is thrown.
- **Forms** keep each field in state. `preventDefault` stops the browser reloading the
  page:

  ```jsx
  const [city, setCity] = useState('');

  const submitHandler = (e) => {
    e.preventDefault();
    dispatch(saveShippingAddress({ city }));
  };

  return (
    <Form onSubmit={submitHandler}>
      <Form.Group controlId='city'>
        <Form.Label>City</Form.Label>
        <Form.Control
          value={city}
          onChange={(e) => setCity(e.target.value)}
        />
      </Form.Group>
      <Button type='submit'>Continue</Button>
    </Form>
  );
  ```

- **Editor snippets:** `rafce` makes a component, `clg` a `console.log`, and `trycatch` a
  `try`/`catch` block.
