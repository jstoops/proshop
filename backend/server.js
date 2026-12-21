import dotenv from 'dotenv';
dotenv.config();
import connectDB from './config/db.js';
import app from './app.js';
import { sweepUnpaidOrders } from './utils/unpaidOrders.js';

const port = process.env.PORT || 5000;

// Serve only once the database and its indexes are ready
await connectDB();

// Expire the orders left unpaid while the server was stopped, then check
// every hour. Opening, listing, placing and paying orders also expire them,
// so nothing waits for the timer
const sweep = async () => {
  try {
    const expired = await sweepUnpaidOrders();
    if (expired > 0) console.log(`Expired ${expired} unpaid orders`);
  } catch (err) {
    console.error('Could not expire unpaid orders:', err);
  }
};
await sweep();
setInterval(sweep, 60 * 60 * 1000).unref();

app.listen(port, () =>
  console.log(`Server running in ${process.env.NODE_ENV} mode on port ${port}`)
);
