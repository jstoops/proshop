import path from 'path';
import express from 'express';
import cookieParser from 'cookie-parser';
import productRoutes from './routes/productRoutes.js';
import userRoutes from './routes/userRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import uploadRoutes from './routes/uploadRoutes.js';
import imageRoutes from './routes/imageRoutes.js';
import { notFound, errorHandler } from './middleware/errorMiddleware.js';
import securityHeaders from './middleware/securityHeaders.js';
import csrfProtection from './middleware/csrfProtection.js';
import proxyHops from './utils/proxyHops.js';
import checkJwtSecret from './utils/checkJwtSecret.js';
import imageStorage from './utils/imageStorage.js';
import unpaidOrderHours from './utils/unpaidOrderHours.js';

// Refuse to start without a strong enough key for the session tokens
checkJwtSecret();

// Refuse to start if uploaded images couldn't be kept
const images = imageStorage();

// Refuse to start without a valid time for unpaid orders to expire
unpaidOrderHours();

const app = express();

// So that req.ip is the visitor's address, not the last proxy's
app.set('trust proxy', proxyHops());

app.use(securityHeaders);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
// Changes made with the session cookie need its CSRF token too
app.use(csrfProtection);

app.use('/api/products', productRoutes);
app.use('/api/users', userRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/upload', uploadRoutes(images));
app.use('/uploads', imageRoutes(images));

app.get('/api/config/paypal', (req, res) =>
  res.send({ clientId: process.env.PAYPAL_CLIENT_ID })
);

if (process.env.NODE_ENV === 'production') {
  const __dirname = path.resolve();
  app.use(express.static(path.join(__dirname, '/frontend/build')));

  app.get('*', (req, res) =>
    res.sendFile(path.resolve(__dirname, 'frontend', 'build', 'index.html'))
  );
} else {
  const __dirname = path.resolve();
  app.get('/', (req, res) => {
    res.send('API is running....');
  });
}

app.use(notFound);
app.use(errorHandler);

export default app;
