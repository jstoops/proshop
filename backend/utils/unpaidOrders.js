import Order from '../models/orderModel.js';
import Product from '../models/productModel.js';
import unpaidOrderHours from './unpaidOrderHours.js';

const HOUR = 60 * 60 * 1000;

// Matches an order that can still be paid, cancelled or expired. Paying and
// closing each change the order in one step that only matches this, so when
// they happen at the same moment only one of them does anything
export const OPEN_AND_UNPAID = { isPaid: false, closedAt: null };

/** Puts the lines' quantities back in stock. */
export async function releaseStock(lines) {
  for (const line of lines) {
    await Product.updateOne(
      { _id: line.product },
      { $inc: { countInStock: line.qty } }
    );
  }
}

/**
 * Gives a closed order's stock back, if it still holds any. Claiming it
 * (stockReserved to false) is one step, so it's given back at most once,
 * however many closes, expiries or retries run at the same moment.
 */
async function returnStock(orderId) {
  const order = await Order.findOneAndUpdate(
    { _id: orderId, closedAt: { $ne: null }, stockReserved: true },
    { $set: { stockReserved: false } }
  );
  if (order) {
    await releaseStock(order.orderItems);
  }
}

/**
 * Cancels or expires one order, if it's still unpaid and open, and gives its
 * stock back.
 *
 * @param {object} filter Which order, such as `{ _id }`
 * @param {'cancelled' | 'expired'} reason
 * @param {import('mongoose').Types.ObjectId} [by] Who cancelled it
 * @returns The closed order, or null if it wasn't open and unpaid
 */
export async function closeOrder(filter, reason, by) {
  const closed = await Order.findOneAndUpdate(
    { ...filter, ...OPEN_AND_UNPAID },
    {
      $set: {
        closedAt: new Date(),
        closedReason: reason,
        ...(by && { closedBy: by }),
      },
    },
    { returnDocument: 'after' }
  );
  if (closed) {
    await returnStock(closed._id);
    return Order.findById(closed._id);
  }
  return null;
}

/** When an unpaid order placed at `createdAt` expires. */
export function expiresAt(createdAt, hours = unpaidOrderHours()) {
  return new Date(new Date(createdAt).getTime() + hours * HOUR);
}

/**
 * Expires the orders unpaid for longer than UNPAID_ORDER_HOURS, and gives
 * their stock back. Runs before an order is placed, opened, listed or paid,
 * and in sweepUnpaidOrders, so a server that was asleep can't miss one.
 *
 * @param {object} [options]
 * @param {object} [options.filter] Only these orders, such as one shopper's
 * @param {Date} [options.now]
 * @returns {Promise<number>} How many orders expired
 */
export async function expireUnpaidOrders({ filter = {}, now = new Date() } = {}) {
  const cutoff = new Date(now.getTime() - unpaidOrderHours() * HOUR);
  const overdue = await Order.find({
    ...filter,
    ...OPEN_AND_UNPAID,
    createdAt: { $lt: cutoff },
  }).select('_id');

  let expired = 0;
  for (const { _id } of overdue) {
    if (await closeOrder({ _id }, 'expired')) expired += 1;
  }
  return expired;
}

/**
 * Expires every overdue order, and gives back the stock of closed orders that
 * still hold it, which a server stopped between closing an order and giving
 * its stock back would leave. Runs when the server starts, and every hour.
 *
 * @returns {Promise<number>} How many orders expired
 */
export async function sweepUnpaidOrders({ now = new Date() } = {}) {
  const expired = await expireUnpaidOrders({ now });

  const stillHolding = await Order.find({
    closedAt: { $ne: null },
    stockReserved: true,
  }).select('_id');
  for (const { _id } of stillHolding) {
    await returnStock(_id);
  }

  return expired;
}
