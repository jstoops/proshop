> The original notes on building the shop, out of date in places. Cleaning them up is
> task 3 in the [maintenance plan](maintenance-plan.md).

#Workflow
1. Backend
  a) Add the route with the controller to deal with DB, external systems, etc.
2. Frontend
  a) Start with the global state inside the slice and add the actions
  b) Then add the screen to implement functionality to handle user events

#Tools

VSCode - code editor. URL: https://code.visualstudio.com/

Extensions:
React Developer Tools - browser extension
Redux DevTools - browser extension to show entire state, actins, etc.
ES7+ React/Redux/React-Native snippets - JavaScript and React/Redix snippets in ECMAScript 2016 using rafce
Prettier - Code formatter - auto format code on save
JavaScript (ES6) cide snippets - genral snippets like for console, trycatch, conditionals, etc.
GitHub Copilot - code suggestions, AI pair programming

Git - version control. URL: https://git-scm.com/
GitHub
Render
Postman - interact with backend, testing API routes URL: https://www.postman.com/
Compass - GIU for MongoDB. URL: https://www.mongodb.com/products/tools/compass
JSON Web Tokens (JWT)- an open, industry standard RFC 7519 method for representing claims securely between two parties. JWT.IO allows you to decode, verify and generate JWT. URL: https://jwt.io/

MongoDB: document DB. URL: https://www.mongodb.com/
Express - Node.js framework for web apps, APIs and routing. URL: https://expressjs.com/
React - Web & native UI. URL: https://react.dev/
Node.js - JS runtime environment for servers, web apps, command line tools and scripts. URL: https://nodejs.org/

React Bootstrap - Bootstrap JavaScript frontend framework for React. URL: https://react-bootstrap.netlify.app/
React Icons - ES6 import compatible icons for React projects. URL: https://github.com/react-icons/react-icons
React Router DOM - a multi-strategy router for React. URL: https://github.com/remix-run/react-router
React Router Bootstrap - Integration between React Router v6 and React Bootstrap. URL: https://github.com/react-bootstrap/react-router-bootstrap
React Toastify - allows you to add notifications to your app with ease. URL: https://github.com/fkhadra/react-toastify

Redux - state management using RTX Query. URL: https://redux.js.org/
Redux Toolkit URL: https://redux-toolkit.js.org/
React Redux: bridge that connects Redux and React together, i.e. React bindings for Redux. URL: https://react-redux.js.org/

nodemon - monitor for changes and auto restart server. URL: https://nodemon.io/
concurrently - run multiple commands concurrently. URL: https://www.npmjs.com/package/concurrently
dotenv - loads environment variables from a .env file into process.env. URL: https://github.com/motdotla/dotenv
axios - simple promise based HTTP client for the browser and node.js. URL: https://axios-http.com/
colors - get color and style in your node.js console. URL: https://github.com/Marak/colors.js

Mongoose - MongoDB object modeling for Node.js. URL: https://mongoosejs.com/
bcrypt.js - a library to help you hash passwords in JavaScript, compatible to the C++ bcrypt binding on node.js. URL: https://github.com/dcodeIO/bcrypt.js
jsonwebtoken - An implementation of JSON Web Tokens (https://datatracker.ietf.org/doc/html/rfc7519) that makes use of node-jws. URL: https://github.com/auth0/node-jsonwebtoken
cookie-parser - Parse the cookie from the header in the request object and populate req.cookies with an object keyed by the cookie names. Optionally you may enable signed cookie support by passing a secret string, which assigns req.secret so it may be used by other middleware. URL: https://github.com/expressjs/cookie-parse

React PayPal JS - provides a solution to developers to abstract away complexities around loading the PayPal JS SDK. It enforces best practices by default so buyers get the best possible user experience..URL: https://paypal.github.io/react-paypal-js/

Multer - a node.js middleware for handling multipart/form-data, which is primarily used for uploading files. It is written on top of busboy for maximum efficiency. URL: https://github.com/expressjs/multer

react-helmet-async - fork of React Helmet. <Helmet> usage is synonymous, but server and client now requires <HelmetProvider> to encapsulate state per request. This reusable React component will manage all of your changes to the document head. URL: https://github.com/staylor/react-helmet-async

#Common Commands

Build the app:
npm run build

Start client & server:
npm run dev

Seed database
npm run data:import
npm run data:destroy

Commit changes to remote repo:
git add .
git commit -m 'Comment'
git push -u origin main

Snippets:
rafce to generate component
clg for console logs
trycatch to add try...catch block

#Coding Tips

Import JavaScript or JSX files
- In React, you generally don't need to use file extensions when importing JavaScript or JSX files.
- When to omit file extensions:
  - JavaScript/JSX files: When importing .js or .jsx files, you can omit the extension. This is the standard practice and makes your code cleaner. E.g. import MyComponent from './MyComponent'; // No extension needed
- When to use file extensions:
  - Other file types: If you're importing files like CSS, images, or JSON, you need to include the extension. E.g. import './styles.css'; or import logo from './logo.png'; or import data from './data.json';
  - TypeScript: If you're using TypeScript, you'll need to use the .tsx extension for files containing JSX. E.g. import MyComponent from './MyComponent.tsx';

Triple Equals
- Always use === (and !== for does not equal) to ensure like for like comparisions, aka strict equality operator, so it retruns true is values are equal and of same type. Using == uses type coercion to convert operands of different types before comparison, which could have uninteneded consequences.

Use curly brackets:
- Import: when importing from another file with multiple things exported use to import specific item(s). If default export specified then no need to use curly barckets
- Declaring variables: Pull specific objects out of a complex structures into a variable.
- Aka Destructuring Assignment: The destructuring assignment syntax is a JavaScript expression that makes it possible to unpack values from arrays, or properties from objects, into distinct variables.
- Use curly braces to access props inside your JSX, e.g. <p>{this.props.message}</p>
- Use when passing in objects or arrays to function calls but don't include if a simple variable

Spread ...
The spread (...) syntax useful when all elements from an object or array need to be included in a new array or object, or should be applied one-by-one in a function call's arguments list. Can be used to concatenate arrays and merge objects. E.g. const lyrics = ["head", ...parts, "and", "toes"] or const mergedObj = { ...obj1, ...obj2 }

Quotes
- Consistency: Choose a quoting style (double or single) and stick to it throughout your project. Use a linter or Prettier
- Single quotes '': Use single quotes most of the time (personal preference but community may use double quotes more often)
- Backticks ``: (aka template literals) use these for building strings (aka interpolating variables) that contain variables and embedding JavaScript expressions witn the string so no need to escape quotes, e.g. <p>`Hello, ${name}!`</p>
- Dollar sign followed by curly brackets (` ${} `): used within template literals for string interpolation. E.g. let greeting = `Hello, ${name}!`;
- Escaping quotes \: If you need to use a quote character inside a string that is delimited by the same type of quote, you can escape it with a backslash ('\').
- Double quotes "": Most common way to define strings in JSX and can be used if single quotes are used in string to save needing to escape them

Decimal Places: The toFixed() method of Number values returns a string representing this number with the specified number of decimal places. E.g. Number.parseFloat(x).toFixed(2)

Reduce: use the reduce method on arrays to iterate over them and accumulate a single value. Takes two arguments: 
1. A callback function: This function is executed for each element in the array. It takes four arguments:
  i. Accumulator: The value that's being accumulated. In the first iteration, it's the initial value you provide (or the first element of the array if no initial value is provided).
  ii. Current value: The current element being processed in the array.
  iii. Current index: The index of the current element (optional).
  iv. Array: The array being iterated over (optional).
2. An initial value (optional): The starting value for the accumulator. If not provided, the first element of the array is used as the initial value.
E.g. const totalPrice = items.reduce((accumulator, item) => { return accumulator + item.price; }, 0);

Promises & Async Await
- With Asynchronous execution, you begin a routine, and let it run in the background while you start your next, then at some point, say "wait for this to finish".
- Callback vs Promise: Promises provide a more convenient API to do things asynchronously. Before promises async things were done with callbacks so promises are an improvement on callbacks.
- Async/Await: a new JavaScript (ECMAScript) language feature that builds on top of promises and allows for even better syntax for working with asynchronous operations. Example code:
const submitHandler = async (e) => {
  e.preventDefault();
  try { const res = await someAsyncCall(); } catch (error) { }
}
- In React, you don't directly "unwrap" an await expression. Instead, you use await inside an async function to handle the result of a Promise.

Middleware
Most middleware is created using the an asyncHandler and by passing in the request, response and next. At the end of your middleware function call next() to say ok, we're done here, move onto the next middleware.

Forms
- import useState from react and Form, Button, etc. from react-bootstrap
- create variables for form and intial state, e.g. const [varname, setVarname] = useState('');
- Create form with onSubmit handler and create labels and form controls within a form group for each variable with onChange event to set variable, e.g.
<Form onSubmit={submitHandler}>
  <Form.Group controlId='varname' className='my-2'>
    <Form.Label>Varname</Form.Label>
    <Form.Control type='text' placeholder='Enter varname' value={varname} onChange={(e) => setVarname(e.target.value)}
    ></Form.Control>
  </Form.Group>
</Form>
- Create onSubmit handler, e.g.
const submitHandler = (e) => {
  e.preventDefault();     // prevent default from submission, which is typically a page refresh
  console.log('submit');
}
- Create button to submit form, e.g. <Button type='submit' variant='primary' className='my-2'>Submit</Button>

#Project structure
Folders:
frontend - React UI & all frontend dependencies (Redux, Bootstrap, etc.)
backend - Server-side code. Models, controllers & routes
uploads - Image uploads

Files:
node_modules - Server dependencies (Express, Mongoose, etc.)
package.json - Server package.json
.env - Environment variables - MongoDB URI, JWT Secret, etc.
.git
.gitignore

1. Open terminal, e.g. PowerShell
2. Nav to project folder
3. Create project folder, e.g mkdir proshop-v2
4. Create frontend folders (see Create React App)
5. Open root of project in IDE, e.g. code .

#Create React App for frontend
REF: https://create-react-app.dev/
Just use Vite instead
1. npx create-react-app frontend
2. Open root of project in IDE, e.g. code .
3. cd frontend
4. npm start
Check for frontend is running when nav to http://localhost:3000/
5. Remove unnecessary files, logo.svg, App.test.js, App.css
6. In App.js clear all code and run rafce (from EC7 React Reduct snippets) to create arrow function component
7. Add HTML and update title in index.html

#Setup Git
1. Remove created git files in frontend, e.g. rm -rf .git
2. Move .gitignore to root
3. Remove / from node_models to ensure all are ingored no matter what folder they are in
4. Add .env under # misc
5. Save all changes
6. Open terminal in root of project
7. Create (initatiate) a new git repo, add all the code and commit the changes
git init
git add .
git commit -m 'Initial commit'
10. Create a remote git repo and change to the main branch
Go to GitHub and create a new repo
Copy git remote command or type: git remote add origin git@github.com:[your github]/[repo name].git
git remote add origin git@github.com:jstoops/proshop.git
git branch -M main
11. Push commit to main branch in remote repo
git push -u origin main

#Install React Bootstrap to Frontend with Header and Footer
1. cd frontend
2. npm i react-bootstrap bootstrap react-icons
3. In index.js add
import 'bootstrap/dist/css/bootstrap.min.css';
4. Add 'components' folder to src for UI components
5. Add Header.jsx (or .js, .ts, .tsx)
6. rafce for add code snipet
7. import Navbar, Nav, Container and icons
8. In App.js import Container and Header
9. Add Footer component
10. Add custom bootstrap css file by copying asset folder to source, comment out step 3 and replacing index.css in index.js with:
import './assets/styles/bootstrap.custom.css';
import './assets/styles/index.css';
11. Add all style customizations to assets/styles/index.css
12. Add logo to Header component
13. Add images for content to public folder
14. Copy products.js file to frontend so we have some data to test with

#Create Screens & Components
1. Add 'screens' folder to src for screen (aka page) components
2. Add HomeScreen component

#Install React Router DOM
1. cd frontend
2. npm i react-router-dom
3. Add routes to index.js file by importing react-router-dom
4. define router variable with routers to screens
5. Replace HomeScreen in App.js with Outlet for routes
6. Import Links on any components with navigation and links
7. Replace anchor HTML tags with Link and herf with to
e.g. <a href= with <Link to=
8. For screens using components where you can't just put a link around it, like Navbar, use react router bootstrap package
npm i react-router-bootstrap
import LinkContainer component

#Create Node & Express Backend
1. Create the serverside package.json
npm init
Use server.js for entry point
2. Add/replace "type": "module" to package.json file to use ES Module syntax instead of default commonjs
3. Add 'backend' folder to root for backend components
4. Add server.js file to backend folder for server entry point
5. Replace "test" under scripts in package.json with "start" and replace text with "node backend/server.js" to run it using the command npm start
6. Install Express dependencies in root
npm i express
7. Import Express in server.js, setup server on port 5000, and add root route to return "API is running..."
8. Start the backend server
npm start
Check for "API is running..." when nav to http://localhost:5000/
9. Add 'data' folder to backend, copy products.js file from frontend and import to server.js so we have some test data
10. Add API routes to server.js and restart server, e.g.
app.get('/api/products', (req, res) => {
  res.json(products);
});
Check for list of products when nav to http://localhost:5000/api/products
11. Install in project root as dev depenedencies (-D) nodemon and concurrently for qol server management
npm i -D nodemon concurrently
12. Add to scripts "server": "nodemon backend/server.js" so no restart required when making changes to server.js
13. Start the backend server with nodemon for development
npm run server
14. Add to scripts "client": "npm start --prefix frontend" so can run client without goign to fontend folder
npm run client
15. Add to scripts "dev": "concurrently \"npm run server\" \"npm run client\"" so run the backend server and frontend client at the same time using a single command
npm run dev

#Environment Variables
1. Install dev only package to allow env variables defined in a file with .env extension
npm i -D dotenv
2. In project root create file called ".env" with PORT and NODE_ENV variables
3. In server.js import dotenv and call dotenv.config() method to get env variables before using any
4. To use env variables in server.js prefix with process.env, e.g.
const port = process.env.PORT;

#Fetch data from APIs
1. Install Axios
npm i axios
2. Add proxy for server by adding "proxy": "http://localhost:5000" to packages.json in frontend
3. On screen loading producst import useEffect & useState using react (for now, will use redux later)
4. Add state for updating products
5. Use useEffect via axios to load products
To test open Network tab and select XHR in Web Developer Tools. Should see something like:
GET http://localhost:3000/api/products 304 Not Modified (port 3000 instead of 5000 becuase of proxy)

#Create MongoDB in Atlas
1. Setup cluster and admin user
2. Choose connection method and select with MongoDB Driver
3. Copy connection string
4. Put connection string in MONGO_URI env var and after forward slash add db name (defaults to test)
5. In cluster select Browse collections and click Create Database
db name: proshop
collection name: products
6. Double check .gitignore has .env so db creds don't get in repo
7. Create example.env with variables but no values or repace-me

#Connect to DB using Compass
1. In DB cluster/project click Connect
2. Select Compass and copy connection string
3. Open Compass, click Add new connection and paste connection string
4. Update password and add db name after / in connection string then click Save & Connect

#Connect to MongoDB using Mongoose
1. Install Mongoose in root project
npm i mongoose
2. Add 'config' folder in backend to store config files
3. Create db.js in config folder for configs used to connect to db and import mongoose
4. Create db connection to make available to backend server
5. In server.js import connectDB from the db config file

#Create Data Models
1. Add 'models' folder to backend
2. Create [collectionname]Model.js file and import mongoose
3. Add schema for model and export as a model
const modelnameSchema = mongoose.Schema({
  dataFields
},
  {
    timestamps: true,
  }
);
const Modelname = mongoose.model('Modelname', orderSchema);
export default Modelname;

4. Install bcrypt to encypt data in project root
npm i bcryptjs
5. Import bcrypt in models and sample data files to encrypt data and compare hashes
import bcrypt from 'bcryptjs';
bcrypt.hashSync(password, seed);
bcrypt.compare(enteredPassword, this.password);

#Seed DB
1. Seed the database with data (create js files with sample data in) and remember ids are auto generated
2. Install colors to allow colors in terminal output in root project
npm i colors
3. Create seeder.js file in backend to seed db
importData method that will delete all data using deleteMany() then add sample data using insertMany(sampledata)
destroyData method that will delete all data using deleteMany()

4. Run seeder methods in root project terminal, importData by default or destroyData if -d used
node backend/seeder.js
node backend/seeder.js -d

Tip: use console.log(process.argv) to view arguments passed in. First 2 are paths and the third is the first arg passed in the command, i.e. process.argv[2] for 1st arg, process.argv[3] for 2nd arg, etc.

5. In root package.js create script to seed db by adding:
"data:import": "node backend/seeder.js",
"data:destroy": "node backend/seeder.js -d"

#Testing APIs with Postman
1. Create workspace
2. Create environment and add baseURL (Save) then from No Environment drop-down select environment to use
3. Create collections
4. Add request to collection and use {{baseURL}} at the start of request URL

#Add routes
1. Add 'routes' folder to backend and add modelnameRoutes.js file
2. Import express, create router, add routes and export router
import express from "express";
const router = express.Router();
Routes defined here
export default router;
3. Import routes files in server.js and have the app use the routes, e.g.
app.use('/api/modelname', modelnameRoutes);

#Fetch Data From DB
REF: https://expressjs.com/en/guide/error-handling.html#catching-errors
1. Add 'middleware' folder to backend
2. Create asyncHandler.js file in middleware
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
If it resolves it's going to call next (the next piece of middleware) and will be used to wrap routes in async handlers to avoid overhead of try...catch clock and when using functions that return promises.
3. Import asyncHandler to routes and wrap routes, e.g.
router.get('/', asyncHandler(async (req, res) => {
  res.json(modelname);
}));
4. Import model to route and within each route fetch model data from DB, e.g.
const modelname = await Modelname.find({}); // to get all data
const modelname = await Modelname.findById(req.params.id); // to get single item
5. Add 404 error if no data returned when getting single item by ID

#Custom Error Handling
REF: https://expressjs.com/en/guide/error-handling.html#the-default-error-handler
1. Add 'errorMiddleware.js' to backend/middleware
2. Add custom error handlers such as notFound and override default express error handler for Mongoose ObjectID errors
3. Import error handler in server.js and tell app to use custom error handler functions
4. In routes use set 404 status and throw an error for custom error handler to deal with

# Create Controller for Each Router
1. Add 'controllers' folder to backend then add modelnameController.js files
2. Import asyncHandler and model to controller
3. Add model controller functions to handle routes and comment with desc, route and access
4. In the model's route remove asyncHandler and model then import controller functions
5. Replace routes with controller functions
router.route('/').get(getModelname);
router.route('/:id').get(getModelnameById);

#State Management with Redux
Redux manages state by dispatching an action then Redux store will run a reducer func to figure out how to update that state based on the action so prevents updating state in the wrong place.
State is held at the app level and updated through actions dispatched to a reducer func and the updated state is sent down to any component that need it ensuring that all parts of the app have access to the most up to date information rathert than changing the existing state directly.
Levels of state: component, app (aka global)
Action: an object that descs what state change we want to make
Reducer: a function that figures out how to update the state based on an action
Slices: a way to organize your state. A collection of reducers and actions that are related to each other. Create multiple slices in your app and each slice can have its own state. Will have a root API slice and extend that with a products API slice, orders API slice, etc.
apiSlice vs createSlice: use apiSlice if using endpoints that are dealing with async requests, else use createSlice function
Endpoint types: Query for GET requests and Mutations for requests with a body (POST/PUT/PATCH/DELETE requests)
Usage: When using an endpoint action from an API slice you need to get the function from the mutation/query and call it. If it's a regular action a slice then you need to dispatch it. E.g.
const buttonHandler = async () => {   // wrap in async if a promise
  try {
    const res = await apiAction({     // just call the action from API slice (use await if a promise)
      ...
    }).unwrap();                      // unwrap if a promise
    dispatch(regularAction());        // use dispatch for regular action from slice
    ...
  } catch (err) {
    ...
  }
};
Exporting:
- when exporting endpoints for an apiSlice export each in the form useEndpointName[Query|Mutation] to slice, e.g. export const { useGetProductsQuery, useUpdateProductDetailsMutation } = productsApiSlice;
- when exporting reducers for a model slice export each function to slice's actions, e.g. export const { setCredentials, logout } = authSlice.actions;
1. Install Redux, Redux Toolkit and React Redux in frontend
npm i @reduxjs/toolkit react-redux
2. Add store.js file to frondend/src as the entry point for Redux and import configureStore
3. Create store that returns reducer
4. In index.js import React Redux provider and store then surround app router with React Redux provider
Check state via browser Redux DevTools in INIT (More Tools->Web Developer Tools select Redux tab)
5. Add constants.js to frontend/src to add base and model URL constants
6. Add 'slices' folder to frontent/src and add apiSlice.js file
7. Import createApi and fetchBaseQuery to apiSlice.js and add apiSlice
8. Import apiSlice or createSlice to store.js and add reducer path for apiSlice to store reducer
Check state via browser Redux DevTools contains api with queries (query requests), mutations (add/update/del requests) and provided
9. Add modelnameApiSlice.js to slices folder
10 Import MODEL_URL constant and apiSlice then create modelApiSlice to inject endponts into apiSlice
11. Refactor screens to remove useEffect, useState and axios fetch requests and replace with useGetModelnameQuery or useGetModelnameDetailsQuery

#Create Loader and Message Components
1. Add 'Loader.jsx' to frontend/src components folder and import/add Spinner
2. Import Spinner on screens loading data and add <Loader /> under isLoading
3. Add 'Message.jsx' to frontend/src components folder and import/add Message alert with default properties
4. Import Message on screens and add <Message /> under error with variant of danger, success for green or no variant for blue info messages

#Using State and Forms
When you click a button on a screen you call the handler function then dispatch an action which is exported from the slice that will use the reducer function to process that action based on the current state and store everything in local storage. The state is maintained because the slice checks local storage to setup the inital state for the slice before processing the action.
Testing:
Check component state (like selecting an item from a dropdown) via browser React tool's Component tab (select component in form and check value, select ModelnameSCreen to check State value is the same or as expected)
Check state via browser Redux DevTools
Check Local Storage via browser Storage tab
Clear state and local storage: go to Local Storage via browser Storage tab, select a item key and right click and select delete All. Refresh page and check Redux state has been cleared (empty slices)
1. Import useState in screen
2. Create variable with set function for changing the value and set it to useState along with default value. e.g.
const [varname, setVarname] = useState(1);
3. Output variable on screen within a Form Control using appropriate form element, e.g.
<Form.Control as='select' value={varname} onChange={(e) => setVarname(Number(e.target.value))}>
{[...Array(10).keys()].map((x) => (<option key={x + 1} value={x + 1}>{x + 1}</option>))}
</Form.Control>
Debug values set correctly via browser tools for components, screen state and local storage
4. Add an onClick handler to a button to submit the form, e.g.
<Button className='btn-block' type='button' onClick={myButtonClickHandler}>Button Name</Button>
5. Import action defined in slice to call when button is clicked, import useNavigate from react-router-dom and import useDispatch from react-redux
6. Initialize dispatch and navigate then define button onClick handler, e.g.
const myButtonClickHandler = () => {
  dispatch(myActionName({ ...modelname, varname }));
  navigate('/screenurl');
};
Check slice state and local storage has expected data after clicking button

#Create Utility for Complex Actions and Reuse
1. Add 'utils' folder to frontend/src
2. Add nameUtils.js file for each utility function, or set of functions (export each function)
3. Import utils where used

#Select Anything from Global State
1. Import useSelector from react-redux, e.g. in Header screen
2. Pass in state to useSelector and specify what part of the state you want

#Authentication & Encryption
In web development there are many different ways to authenticate users, e.g. use cookies, sessions, JWTs, or a combination. Other services like OAuth and third-party services like AuthZero.
Using JSON Web Tokens (JWT) is a secure way to share info between two parties, such as a web server and a client, and commonly used for authentication, which is the process of verifying a user's identity. Also doesn't require using any third-party services.
JWTs are traditionally stored in the browser's local storage on the client and send that token to any protected routes where you have to be logged in (authenticated). This is NOT a best practice as it can be insecure since you're storing it on the client so you open yourself up to cross-site scripting (XSS) attack.
Instead we're going to genrate a JWT and store it in an HTTP-Only cookie on the server. This is done by middleware will create the token after authenticating or registering a user and store it in an HTTP-Only cookie and that will get sent with every request from then on so it's never actually stored in the browser's local storage which makes it much safer.
JWTs consisit of 3 parts:
a) Header: has algorithm and type, e.g. HS265 and JWT
b) Payload: contains info like the user's ID or role
c) Signature: used to verify info hasn't been tampered with in any way
Testing JWTs: https://jwt.io/

1. Add userController.js in backend/controllers and import async handler and user model
2. Add user and auth controllers:
authUser,
registerUser,
logoutUser,
getUserProfile,
updateUserProfile,
getUsers,
deleteUser,
getUserByID,
updateUser
Testing: each controller function can just use res.send('function name') until implemented
3. Add UseRoutes.js in backend/routers and import express, router and controllers
4. Add routes:
router.route('/').post(registerUser).get(getUsers);
router.post('/logout', logoutUser);
router.post('/auth', authUser);
router.route('/profile').get(getUserProfile).put(updateUserProfile);
router.route('/:id').delete(deleteUser).get(getUserByID).put(updateUser);
5. Import user routers to server.js in backend and use routes in app
Test user routes via Postman
In prostman to add values to body of request select x-www-form-urlencoded
6. Add body parser middleware to server.js:
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
Test by adding console.log(req.body); to controller that needs to read body and send request via Postman
7. Unpack body into variables and find record in DB, e.g.
const { prop1, prop2 } = req.body;
const model = await Model.findOne({ field: prop1 });
8. Check record found and any other validation like passwords match (add bcrypt compare function to model), e.g.
if(user && (await user.matchPassword(password)))...
await bcrypt.compare(enteredPassword, this.password)...

#Create JWT Token, Set HTTP_Only Cookie, Destroy JWT Cookie (Logout)
Create utitilies to parse cookies from request headre and read data like the user ID from the JWT
Create middleware to protect routes for registered users and admin middleware for admin users
1. Install jsonwebtoken in root project:
npm i jsonwebtoken
2. Import JWT from jsonwebtoken into userController.js in backend/controller (will move to ultilities later)
3. Create the token when logging in or registering a user, e.g.
const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: '30m' });
4. Set token into HTTP-Only cookie on the server
res.cookie('jwt', token, { httpOnly: true, secure: process.env.NODE_ENV !== 'development', sameSite: 'strict', maxAge: 30 * 60 * 1000, // 30 Minutes });
5. Set JWT_SECRET in .env file in root of project and restart server (can be set to any value, dup in example.env with replace_me as value)
Test via Postman sending a login request and verify a cookie is returned with the name jwt, expires in the future, HttpOnly set to true and Secure is false in development environment (localhost) and true on all other environments. Check Headers has Set_Cookie key set to jwt=token.
Test token via jwt.io site by copying data after jwt= up to semi-colon in Set_Cookie header and paste it in the Encoded textarea on JWT.io and verify in the payload there is a userId that matches the _id of the user that logged in (returned in _id of the response body and the _id in the DB for the user).
6. Install cookie-parse that will allow us to parse the cookie from the request object and get the user ID:
npm i cookie-parser
7. Import cookieParser from cookie-parser into server.js in backend
8. Add cookie parser middleware to server.js:
app.use(cookieParser());
9. Add 'authMiddleware.js' to backend/middleware
10. Import jwt from jsonwebtoken, asyncHandler from asyncHandler.js and User from userModel.js to authMiddleware.js
11. Add function to protect routes to authMiddleware.js by reading the JWT from the request cookie and authorizing the token
12. Add addin function to authMiddleware.js to check user's isAdmin filed is true
13. Import middleware and add protect and admin functions to appropriate routes in backend/routes, e.g. in userRoutes.js:
router.route('/profile').get(protect, getUserProfile).put(protect, updateUserProfile);
router.route('/:id').delete(protect, admin, deleteUser).get(protect, admin, getUserByID).put(protect, admin, updateUser);
Test via Postman by going to protected and admin routes before and after logging in. Delete jwt cookie via Manage Cookies in Postman to retest.
14. Clear cookie to log user out in logoutUser function in userController.js:
res.cookie('jwt', '', { httpOnly: true, expires: new Date(0), });
Test via Postman by logging in, check cookie exosts, logout and check cookie is gone (note tha Manage Cookies is sometimes out of sync so may have to open, close and reopen)

#Register User and User Profile Controllers
1. Add implementation of registerUser function in userController.js
2. Add a save pre method  to the userSchema in userModel.js to run before saving to the DB to encrypt the password:
userSchema.pre('save', async function (next) {...Encrypt password using bcrypt...});
Note you can use the post method to do something after saving to the DB
3. Move create token code in authUser controller function in userController.js to 'generateToken.js' file in backend/utils as a reusable function
4. Import generateToken from utils/generateToken.js into userController.js
5. Replace create token code with call to that generateToken util function
6. Add generateToken util function call to registerUser function in userController after the user is successfully created and before returning the response
Test via Postman by calling POST /api/users/register, check cookie created (auto logged in after registering user), and can GET /users/profile, which is a protected route.
Test via Compass by reloading data and look for registered user's details in the user collection. Make sure password is hashed.
7. Add implementation for getUserProfile and updateUserProfile

#Frontend Authentication
Setup UI to use the backend auth funtionality by creating an auth slice in the Redux state that will have a set credentials action to set the user to local storage once they're authenticated and a logout action that will clear local storage.
A users API slice will be created to make all the calls to the backend.
1. Add Users API URL to frontend/constants.js
2. Add 'authSlice.js' to frontend/src/slices
3. Create authSlice with setCredentials reducer, export reducer and add setCredentials to authSlice actions
4. Import authSliceReducer from authSlice in store.js and add to store
Test via browser web dev tools on the Redux tab and check auth state exists now and has userInfo set to null
5. Add 'usersApiSlice.js' to slices and import USERS_URL from constants.js and apiSlice
6. Create usersApiSlice and inject endpoint for login using builder.mutation (query is just for get requests)
7. Add 'LoginScreen.jsx' to frontend/src/screens with a login form that accepts email and password and a submitHandler for the form that writes 'submit' to the console.log for testing
8. Import LoginScreen to frontend/src index.js and add login route to LoginScreen
Test by clicking on Sign In link in header of going to /login in browser to check the screen appears
Test submitHandler by filling in the form and clicking the submit button then via the browser console tab for the log message 'submit'
9. Install react-toastify in frontend:
npm i react-toastify
10. Import ToastContainer from react-toastify and react-toastify/dist/ReactToastify.css into App.js in frontend/src
11. Add ToastContainer to the the layout (at the bottom is fine as not part of the layout since it's positioned absolute)
12. LoginScreen.jsx: Import useEffect from react, useLocation and useNavigate from react-router-dom, useDispatch and useSelector from react-redux, Loader from components, useLoginMutation from usersApiSlice, setCredentials from authSlice, and toast from react-toastify
13. Instantiate dispatch, navigate and login reducer
14. Destructure userInfo from auth state:
const { userInfo } = useSelector((state) => state.auth);
15. Destructure search from useLocation hook, create search params from search and create redirect variable set to redirect from querystring or just set to index (i.e. '/') if not in URL
16. Use useEffect to check if logged in and to redirect to index page or other page
17. Update submitHandler to async and within a try...catch await a response form the login action in the users API slice then dispatch the setCredentials action in the auth slice with the result of the login (spread the result object when passed in so added to the action). Then navigate to the specified redirect page (or index page)
18. Add <Loader /> to below Sign In button and disable submit button if logging in
19. Add redirect to New Customer? Register link
Test by logging in and try invalid credentials and valid credentials. If valid then redirect to index page and check via browser web dev tools Storage tab under Cookies  for the jwt cookie (HttpOnly should be true)
20. In Header component destructure userInfo from auth state
21. Import NavContainer from react-bootstrap and replace login LinkContainer with a check for userInfo: if it exists show a NavDropdown with users info and links to profile, logout, etc. else show login link
Test via browser web dev tools when selecting logout logs message in console and goes to /profile page (404 expected)
22. Add logout endpoint in user API slice to call the server to destroy cookie and in the auth slice to remove the userInfo from the browser's local storage
23. Header.jsx: Import useLogoutMutation from usersApiSlice, logout from authSlice, useNavigate from react-router-dom, and useDispatch from react-redux
24. Instantiate dispatch, navigate and destructure logoutApiCall from useLogoutMutation
25. Update logoutHandler to async and within a try...catch await a response form the logoutApiCall action in the users API slice then dispatch the logout action in the auth slice. Then navigate to the login page
Test by selecting logout from the logged in user menu and when redirected to login page check via browser web tool Storage tab that the jwt token has been removed from the Cookies, removed userInfo from Local Storage, and userInfo within the auth slice in Redux tab is null
26. Add register mutation to users API slice, add RegisterScreen.jsx (copy LoginScreen) and add register route (root of users) to index.js

#Private Routes
1. Add 'PrivateRoute.jsx' to frontend/src/components
2. Import Outlet and Navigate from react-router-dom and userSelector from react-redux
3. Destructure userInfo from state.auth
4. return userInfo ? <Outlet /> : <Navigate to='/login' replace />
5. To use this import PrivateRoute from components to index.js add/move private routes within a <Route path='' element={<PrivateRoute />}></Route>
Test by navigating to private route in the browser address bar and make sure redirected to /login

#Multi Step Process Navigation
1. Add 'ProcessnameSteps.jsx' to frontend/src/components
2. Import Nav from react-bootstrap and LinkCOntainer from react-router-bootstrap
3. Pass in step1,...,stepN to page
4. return <Nav> with Nav Links for each step and if step not passed in disable Nav Link, e.g.
<Nav className='justify-content-center mb-4'>
  <Nav.Item>
    {step1 ? (
      <LinkContainer to='/login'>
        <Nav.Link>Sign In</Nav.Link>
      </LinkContainer>
    ) : (
      <Nav.Link disabled>Sign In</Nav.Link>
    )}
  </Nav.Item>
</Nav>
5. Import ProcessnameSteps from components to each screen that is part of the multi step process and add to page, e.g.
<ProcessnameSteps step1 step2 />

#Processing Payments: PayPal
1. Register for PayPal API:
Login to https://developer.paypal.com/
Switch to Sandbox
In Testing Tools->Sandbox Accounts
Should have a personal (used to pay) and a business account (gets the money from app) already setup
Go to Apps & Credentials and Create App, choose Merchant, select a biz account for sandbox account then click Create App
Copy Client ID
2. Add PAYPAL_CLIENT_ID, PAYPAL_APP_SECRET and PAYPAL_API_URL variables to .env
3. Add paypal router to server.js:
app.get('/api/config/paypal', (req, res) => res.send({ clientId: process.env.PAYPAL_CLIENT_ID }));
4. Install react-paypal-js to frondend:
npm i @paypal/react-paypal-js
5. Import PayPalScriptProvider from @paypal/react-paypal-js to index.js in frontend/src
6. Add PayPalScriptProvider inside Redux Provider and put the app's router provider inside the PayPalScriptProvider. E.g.
<Provider store={store}>
  <PayPalScriptProvider deferLoading={true}>
    <RouterProvider router={router} />
  </PayPalScriptProvider>
</Provider>
7. Add payOrder mutation to ordersApiSlice.js
8. Import PAYPAL_URL from constants and add getPayPalClientId query that sets the url to PAYPAL_URL
9. Export usePayOrderMutation and useGetPaypalClientIdQuery
10. OrderSCreen.js: import PayPalButtons & usePayPalScriptReducer from @paypal/react-paypal-js, usePayOrderMutation & useGetPaypalClientIdQuery from ordersApiSlice
11. Destructure payOrder and isLoading from usePayOrderMutation (rename isLoading)
12. Destructure isPending and paypalDispatch from usePayPalScriptReducer
13. Get userInfo from state.auth (useSelector)
14. Destructure data, isLoading & error from useGetPaypalClientIdQuery (rename isLoading & error)
15. Load the PayPal script. E.g.
useEffect(() => {
  if (!errorPayPal && !loadingPayPal && paypal.clientId) {    // create loadPaypalScript function if no errors, not already loading and clientId found
    const loadPaypalScript = async () => {
      paypalDispatch({type: 'resetOptions', value: {'client-id': paypal.clientId, currency: 'USD',},});
      paypalDispatch({ type: 'setLoadingStatus', value: 'pending' });
    };
    if (order && !order.isPaid) {   // only load PayPal script if there's an order and it's not been paid
      if (!window.paypal) {         // only load PayPal script if not already loaded
        loadPaypalScript();
      }
    }
  }
}, [errorPayPal, loadingPayPal, order, paypal, paypalDispatch]);
REF: https://www.npmjs.com/package/@paypal/react-paypal-js#user-content-reloading-when-parameters-change
16. Add PayPal buttons with createOrder, onApprove and onError event handlers. E.g.
<PayPalButtons createOrder={createOrder} onApprove={onApprove} onError={onError}></PayPalButtons>
17. Add createOrder, onApprove and onError event handlers. E.g.
function onApprove(data, actions) {
  return actions.order.capture().then(async function (details) {    // triggers PayPal and gets details back from PayPal
    try {
      await payOrder({ orderId, details });   // send orderId and details from PayPay to usePayOrderMutation action
      refetch();    // update screen so it says paid
      toast.success('Order is paid');
    } catch (err) {
      toast.error(err?.data?.message || err.error);
    }
  });
}

function createOrder(data, actions) {
  return actions.order.create({purchase_units: [{amount: { value: order.totalPrice },},],}).then((orderID) => {
    return orderID;
  });
}
REF: https://www.npmjs.com/package/@paypal/react-paypal-js#user-content-paypalbuttons
Test by going to https://developer.paypal.com/ and go to Testing Tools->Sandbox Accounts the select View/Edit account on your personal sandbox account. Use the Email ID and Password when clicking on the PayPal button
18. Add 'paypal.js' to backend/utils
19. Import dotenv, call dotenv.config() then destructure PAYPAL_CLIENT_ID, PAYPAL_APP_SECRET and PAYPAL_API_URL variables from process.env
20. Create getPayPayAccessToken, checkIfNewTransaction and verifyPayPalPayment functions to verify item actually paid for before markign it as isPaid
21. Add 'calcPrices.js' to backend/utils to calculate the prices on the server
22. Add calPrices function that takes in orderItems and returns prices
23. orderController.js: import Product from productModel, calPrices, verifyPayPalPayment and checkIfNewTransation from paypay.js util
24. Update addOrderItems to use calPrices and updateOrderToPaid to use verifyPayPalPayment and checkIfNewTransation

#Admin Only Routes
1. Add 'AdminRoute.jsx' to frontend/src/components
2. Import Outlet and Navigate from react-router-dom and userSelector from react-redux
3. Destructure userInfo from state.auth
4. return userInfo && userInfo.isAdmin ? <Outlet /> : <Navigate to='/login' replace />
5. To use this import AdminRoute from components to index.js add/move admin routes within a <Route path='' element={<AdminRoute />}></Route>
Test by navigating to admin route in the browser address bar and make sure redirected to /login

#Managing Files & Images
1. Install multer in the root of the project:
npm i multer
2. Add 'uploads' folder to root of project
3. Add 'uploadRoutes.js' to backend/routes
4. Import path, express, and multer
5. Add router nd export it. E.g.
const router = express.Router();
6. Add storage. E.g.
const storage = multer.diskStorage({
  destination (req, file, cb) {   // cb is the callback to call within here
    cb(null, 'uploads/');         // null is for error followed by where we want uploads to go
  },
  filename(req, file, cb) {       // function to describe how filenames are to be formated
    cb(null, `${file.fieldname}-${Date.now()}${path.extname(file.originalname)}`)
  }
});
7. Add checkFileType function. E.g.
function checkFileType(file, cb) {
  const filetypes = /jpg|jpeg|png/; // regular expression for allowed file types
  // Test file extension and mimetype against regular expression
  const extname = filetypes.test(path.extname(file.originalname).toLowerCase());
  const mimetype = filetypes.test(file.mimetype);
  // Check file is an allowed file type
  if (extname && mimetype) {
    return cb(null, true);
  } else {
    cb('Images only!');
  }
}
8. Add upload. E.g.
const upload = multer({storage,});
9. Add route to router. E.g.
router.post('/', upload.single('image'), (req, res) => {
  res.send({message: 'Image Uploaded', image: `/${req.file.path}`});
});
Note: upload.single('image') is the middleware we're using to handle the file upload and using single because we only want to allow a single file to be uploaded. You can make it so that you can upload multiple files as an array. Using 'image' as the fieldname but can use anything.
10. In server.js import uploadRoutes and add route to app for /api/upload connected to uploadRoutes. E.g.
app.use('/api/uploads', uploadRoutes);
11. Import path and add a static path to the upload folder in the root. E.g.
const __dirname = path.resolve(); // Set __dirname to current directory
app.use('/uploads', express.static(path.join(__dirname, '/uploads')));
12. Add UPLOAD_URL '/api/uploads' to constants.js in frontend/src
13. Import UPLOAD_URL and add upload mutation to API slice in frontend/slices then export useUploadModelnameFileMutation. E.g.
uploadProductImage: builder.mutation({query: (data) => ({url: UPLOAD_URL, method: 'POST', body: data,}),}),
14. Import useUploadModelnameFileMutation to appropriate screens and destructure uploadModelnameFile function and isLoading. E.g.
const [uploadModelnameFile, {isLoading: loadingUpload }] = useUploadModelnameFileMutation(); 
15. Create a Form.Group with text control for file URL and file control for the file
16. Add uploadFileHandler
Test by adding console.log(e.target.files[0]); to handler and verifying when a file is selected after selecting Browse... (or Choose File in Chrome) that the file name and type is returned in the console via Browser web dev tools

#Paginate and Search
1. In the backend update the model's controller to set a variable for the pageSize (no of items to show on page, can use env var for this), page (current page no), and count (total items) E.g.
const pageSize = process.env.PAGINATION_LIMIT;
const page = Number(req.query.pageNumber) || 1;
const count = await Modelname.countDocuments();
2. Add to Modelname.find the limit and skip with the pageSize var. E.g.
const products = await Product.find({}).limit(pageSize).skip(pageSize * (page - 1));
3. Update response to return to me an object with modelitems, page and pages set to total itmes divided by pageSize. E.g.
res.json({ modelname, page, pages: Math.ceil(count / pageSize) });
4. In the frontend update the useGetModelQuery destructure to just get the data that now includes modelname, page, pages and update refences to it with: data.modelname
5. Update model API slice getModelname query to pass in the pageNumber to the query and add it to the params. E.g.
getModelname: builder.query({query: ({pageNumber}) => ({url: MODELNAME_URL, params: {pageNumber},}), keepUnusedDataFor: 5, providesTags: ['Modelname'],}),
6. On the screens listing model items import useParams from react-router-dom and destructure pageNumber from useParams() and add the pageNumber to useGetModelnameQuery. E.g.
const { pageNumber } = useParams();
const { data, isLoading, error } = useGetModelnameQuery({pageNumber});
7. In index.js add a route for each model with /page/:pageNumber or /modelurl/:pageNumber
8. Add 'Paginate.js' to frontend/src/components
9. Import Paginate from react-bootstrap and LinkContainer from react-router-bootstrap
10. Add Paginate links component and add it to screens that paginate. E.g.
<Paginate pages={data.pages} page={data.page} />
11. In the backend update the model's controller to set a variable for the keyword in the URL. E.g.
// use regex to match anything that contains the keyword and use options 'i' ti make it case insensitive
const keyword = req.query.keyword ? {name: {$regex: req.query.keyword, $options: 'i',},} : {};
12. Pass into countDocuments and Modelname.find the keyword as an object and spread across to append the object. E.g.
const count = await Modelname.countDocuments({ ...keyword });
const modelname = await Modelname.find({ ...keyword }).limit(pageSize).skip(pageSize * (page - 1));
13. In the frontend update model API slice getModelname query to pass in the keyword to the query and add it to the params. E.g.
getModelname: builder.query({query: ({keyword, pageNumber}) => ({url: MODELNAME_URL, params: {keyword, pageNumber},}), keepUnusedDataFor: 5, providesTags: ['Modelname'],}),
14. On the screens listing model items destructure it from useParams() and add the keyword to useGetModelnameQuery. E.g.
const { pageNumber, keyword } = useParams();
const { data, isLoading, error } = useGetModelnameQuery({keyword, pageNumber});
15. In index.js add a route for each model with /search/:keyword and /search/:keyword/page/:pageNumber
16. Add keywords to Paginate.js. E.g.
<Paginate pages={data.pages} page={data.page} keyword={keyword ? keyword : ''} />
17. Add 'SearchBox.js' to frontend/src/components with form and submit handler then add to screens and components to include a search box and add a link to go back if keyword is present

#Dynamic Page Titles
1. Install React Helment Async to frontend
npm i react-helmet-async
2. In index.js import HelmetProvider from react-helmet-async
3. Wrap store and PayPal provides with HelmetProvider. E.g.
<React.StrictMode>
  <HelmetProvider>
    <Provider store={store}>
      <PayPalScriptProvider deferLoading={true}>
        <RouterProvider router={router} />
      </PayPalScriptProvider>
    </Provider>
  </HelmetProvider>
</React.StrictMode>
4. Add 'Meta.js' to frontend/src/components
5. Have component accept title, description and keyword parameters, set them in Helmet component and set defaultProps. E.g.
const Meta = ({ title, description, keywords }) => { return (
    <Helmet>
      <title>{title}</title>
      <meta name='description' content={description} />
      <meta name='keyword' content={keywords} />
    </Helmet>
  );
};
Meta.defaultProps = {title: 'Welcome To ProShop', description: 'We sell the best products for cheap', keywords: 'electronics, buy electronics, cheap electroincs',};
6. Import Meta from components on any page that needs a custom HTML header. E.g.
<Meta title={product.name} description={product.description} />

#Deploy to PROD
1. Backend: in server.js test if in production by checking NODE_ENV env variable
2. If deploying to production then set express static from to root/frontend/build, set upload folder static path on server and redirect any unhandled route to root/frontend/build/index.html else use react dev server and set upload static folder path to root of project /upload. E.g.
if (process.env.NODE_ENV === 'production') {
  const __dirname = path.resolve();
  app.use('/uploads', express.static('/var/data/uploads'));
  app.use(express.static(path.join(__dirname, '/frontend/build')));

  app.get('*', (req, res) => res.sendFile(path.resolve(__dirname, 'frontend', 'build', 'index.html'))
  );
} else {
  const __dirname = path.resolve();
  app.use('/uploads', express.static(path.join(__dirname, '/uploads')));
  app.get('/', (req, res) => {
    res.send('API is running....');
  });
}
3. In root package.json create script to build both root and frontend to frontend/build folder. E.g.
"build": "npm install && npm install --prefix frontend && npm run build --prefix frontend",
4. Build the app:
npm run build
Test that frontend/build folder was created. This happens on Render when you push
5. Validate production server will work as expected by updating NODE_ENV in .env to production temporarily then run the server:
npm run server
Test by going to localhost:5000 in the browser. If you see API is running... then you're in non-prod but if the index.html page is loaded them you're in production mode. In Chrome you can clickin the React extension and it will display the message "This is using the production build of React."
Ctrl+C to stop the server
6. Set NODE_ENV in .env back to development

#Host on Render using GitHub Repo
1. Go to: https://dashboard.render.com/
2. Sign in
3. Create new->Web Service
4. Select GitHub and login in with GitHub account that has repo to deploying
5. Select repo to deploy
6. Configure what to deploy:
Name: Proshop
Language: Node
Branch: Main
Region: Oregon (US West)
Root Directory: leave blank
Build Command: npm run build
Start Command: node backend/server.js
7. Environment Variables from .env:
MONGO_URI
JWT_SECRET
PAYPAL_CLIENT_ID
PAYPAL_APP_SECRET
PAYPAL_API_URL (remove .sandbox to go live)
PAGINATION_LIMIT=8
8. Deploy Web Service

#Add Server IP to Atlas MongoDB Whitelist
1. Log into MongoDB
2. Go to Network Access
3. In Render project go to Dashboard->Connect->Outbound
4. Copy each IP and add to MongoDB IP Access List
5. Restart service in Render

#Add Custom Domain in Render
1. In Render project go to Dashboard->Settings
2. Scroll down and under Customer Domains click + Add Customer Domain
3. Enter domain, e.g. www.proshopdemo.dev or shop.jdscraft.com
4. In domain name provider add CNAME record provided
5. Verify domain update and will work when free SSL cert issued by render

Troubleshooting

Problem
Error running npx create-react-app frontend:
npm error ERESOLVE unable to resolve dependency tree
npm start gets a failed to compile error for Module not found: Error: Can't resolve 'web-vitals'
Root Cause
Create React App (CRA) project is no longer being maintained and is several years out of date now.
Solution
Use Vite instead of CRA
See https://github.com/bradtraversy/proshop-v2?tab=readme-ov-file#faq-how-do-i-use-vite-instead-of-cra

Problem
Unexpected Application Error!
useNavigate() may be used only in the context of a <Router> component
Root Cause:
The react-router-dom dependency in LinkContainer causes an issue when using the new react-router dependency in V7.
Open issue for V7: https://github.com/react-bootstrap/react-router-bootstrap/issues/322
Solution
Downgrade to V6:
npm i react-router-dom@6.8.2

Problem:
git push -u origin main
Gets this error:
Error: Permission denied (publickey)
Root Cause
No ssh key setup on computer for GitHub
See https://docs.github.com/en/authentication/troubleshooting-ssh/error-permission-denied-publickey
Solution:
Generate private key on machine and add public key to GitHub account
If cloned repo using HTTS switch to SSH link:
git remote set-url origin [ssh link]
See https://sbme-tutorials.github.io/2019/data-structures/notes/public_key.html

Problem:
Auto complete should use single quotes, however, the formatter keeps double quotes.
Root Cause:
Prettier extension not installed or configured correctly.
Solution:
Ensure Prettier configuration file path is set and these are set in .prettierrc file in that location:
{
  "singleQuote": true,
  "jsxSingleQuote": true
}

Problem:
Network Error loading page using Redux:
TypeError: NetworkError when attempting to fetch resource.
Root Cause:
CORS error because frontend is on port 3000 and calling backend on port 5000
Cross-Origin Request Blocked: The Same Origin Policy disallows reading the remote resource at http://localhost:5000/api/products. (Reason: CORS header ‘Access-Control-Allow-Origin’ missing). Status code: 200.
Solution:
Add "proxy": "http://localhost:5000" to frontend packages.js
If already in there then check constants - remove/comment out NODE_ENV being set to http://localhost:5000 and add constant:
export const BASE_URL = '';

Problem:
In console on login screen this error:
Uncaught (in promise) TypeError: Cannot read properties of undefined (reading 'icons')
  at infield.chunk.js...
...
Uncaught Error: Extension context invalidated.
  at t (onloadwff.js...)
Root Cause:
LastPass browser extension installed
Solution:
Disable LastPass browser extension