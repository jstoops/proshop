import Order from '../models/orderModel.js';
import Product from '../models/productModel.js';
import { OPEN_AND_UNPAID, findPayment } from './orderPayments.js';
import unpaidOrderHours from './unpaidOrderHours.js';

const HOUR = 60 * 60 * 1000;

// How long after an order closes or is returned to look for its payments one
// last time. One that PayPal was taking at that moment has finished by then
const LAST_CHECK_AFTER = 10 * 60 * 1000;

// An order that an admin marked delivered before it was paid can still be
// paid, but its items are gone: it's never closed, which would put them back
// in stock
const NOT_DELIVERED = { isDelivered: { $ne: true } };

// Orders whose items are back, and so is the stock they hold
const CLOSED_OR_RETURNED = {
  $or: [{ closedAt: { $ne: null } }, { returnedAt: { $ne: null } }],
};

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
 * Gives a closed or returned order's stock back, if it still holds any.
 * Claiming it (stockReserved to false) is one step, so it's given back at most
 * once, however many closes, expiries, returns or retries run at the same moment.
 */
export async function returnStock(orderId) {
  const order = await Order.findOneAndUpdate(
    { _id: orderId, ...CLOSED_OR_RETURNED, stockReserved: true },
    { $set: { stockReserved: false } }
  );
  if (order) {
    await releaseStock(order.orderItems);
  }
}

/**
 * Cancels or expires one order, if it's still unpaid, open and not delivered,
 * and gives its stock back.
 *
 * @param {object} filter Which order, such as `{ _id }`
 * @param {'cancelled' | 'expired'} reason
 * @param {import('mongoose').Types.ObjectId} [by] Who cancelled it
 * @returns The closed order, or null if it couldn't be closed
 */
export async function closeOrder(filter, reason, by) {
  const closed = await Order.findOneAndUpdate(
    { ...filter, ...OPEN_AND_UNPAID, ...NOT_DELIVERED },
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

// Looks for payments the server wasn't told about, one order at a time:
// 'found', 'none', or 'unknown' if PayPal can't be reached. After that it
// doesn't ask again, so that many orders don't each wait for PayPal
function paymentFinder() {
  let unreachable = false;
  return async (order) => {
    if (!order.checkPayments) return 'none';
    if (unreachable) return 'unknown';
    try {
      return (await findPayment(order)) ? 'found' : 'none';
    } catch (err) {
      unreachable = true;
      console.error(`Could not look for payments of order ${order._id}:`, err);
      return 'unknown';
    }
  };
}

function expiryCutoff(now) {
  return new Date(now.getTime() - unpaidOrderHours() * HOUR);
}

// Marks the open, unpaid orders that match the filter as paid if PayPal has a
// payment for them, and expires the others that are overdue. An order that may
// have been paid stays open while PayPal can't be reached
async function settleOrders(filter, now) {
  const cutoff = expiryCutoff(now);
  const orders = await Order.find({ ...filter, ...OPEN_AND_UNPAID });

  const lookForPayment = paymentFinder();
  let expired = 0;
  for (const order of orders) {
    const payment = await lookForPayment(order);
    if (payment === 'none' && order.createdAt < cutoff) {
      if (await closeOrder({ _id: order._id }, 'expired')) expired += 1;
    }
  }
  return expired;
}

/**
 * Brings one unpaid order up to date before it's shown or cancelled: paid, if
 * PayPal has a payment that the server wasn't told about, or expired.
 */
export async function settleOrder(orderId) {
  await settleOrders({ _id: orderId }, new Date());
}

/**
 * Expires the orders unpaid for longer than UNPAID_ORDER_HOURS, and gives
 * their stock back. Runs before an order is placed, listed or paid, and in
 * sweepUnpaidOrders, so a server that was asleep can't miss one.
 *
 * @param {object} [options]
 * @param {object} [options.filter] Only these orders, such as one shopper's
 * @param {Date} [options.now]
 * @returns {Promise<number>} How many orders expired
 */
export async function expireUnpaidOrders({ filter = {}, now = new Date() } = {}) {
  return settleOrders(
    { ...filter, ...NOT_DELIVERED, createdAt: { $lt: expiryCutoff(now) } },
    now
  );
}

// Looks one last time for payments of orders that have closed or been returned,
// which are then to be refunded
async function checkClosedOrders(now) {
  const before = { $lt: new Date(now.getTime() - LAST_CHECK_AFTER) };
  const closed = await Order.find({
    $or: [{ closedAt: before }, { returnedAt: before }],
    checkPayments: true,
  });
  const lookForPayment = paymentFinder();
  for (const order of closed) {
    if ((await lookForPayment(order)) !== 'unknown') {
      await Order.updateOne({ _id: order._id }, { $set: { checkPayments: false } });
    }
  }
}

/**
 * Finds the payments the server wasn't told about, expires every overdue
 * order, and gives back the stock of closed or returned orders that still hold
 * it, which a server stopped between the two steps would leave. Runs when the
 * server starts, and every hour.
 *
 * @returns {Promise<number>} How many orders expired
 */
export async function sweepUnpaidOrders({ now = new Date() } = {}) {
  const expired = await settleOrders(
    {
      $or: [
        { ...NOT_DELIVERED, createdAt: { $lt: expiryCutoff(now) } },
        { checkPayments: true },
      ],
    },
    now
  );
  await checkClosedOrders(now);

  const stillHolding = await Order.find({
    ...CLOSED_OR_RETURNED,
    stockReserved: true,
  }).select('_id');
  for (const { _id } of stillHolding) {
    await returnStock(_id);
  }

  return expired;
}
