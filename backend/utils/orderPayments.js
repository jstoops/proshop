import Order from '../models/orderModel.js';
import { findPayPalPayments } from './paypal.js';

// Matches an order that can still be paid. Paying, closing and returning each
// change the order in one step that only matches this (or, for a return, a paid
// order), so when they happen at the same moment they can't miss each other
export const OPEN_AND_UNPAID = {
  isPaid: false,
  closedAt: null,
  returnedAt: null,
};

/**
 * Why a completed PayPal payment doesn't pay for the order, or null if it does.
 *
 * @param {object} order
 * @param {{ orderId?: string, value?: string, currency?: string }} payment
 */
export function paymentMismatch(order, { orderId, value, currency }) {
  // The order page names the order in the PayPal order it creates. Without
  // this, any of the shop's payments for the same total that no order has
  // recorded yet could pay for this one
  if (orderId !== order._id.toString()) {
    return 'Payment is for a different order';
  }

  // check the correct amount was paid, in the store's currency. The PayPal
  // order is created in the browser, so "56.00" could be in any currency.
  // PayPal returns a 2-decimal string ("10.00"); Mongoose stores a number
  // whose default string form ("10") would never match that value.
  const paidCorrectAmount =
    currency === 'USD' &&
    Number(order.totalPrice).toFixed(2) === Number(value).toFixed(2);
  return paidCorrectAmount ? null : 'Incorrect amount paid';
}

/**
 * Marks an order paid with a payment that has been checked, in one step that
 * only matches while the order is unpaid and open. The unique index on
 * paymentResult.id refuses a payment that another order has taken (error code
 * 11000).
 *
 * If the order was closed or returned first, PayPal has the money but the
 * order's stock may have gone to someone else. The payment is then kept on the
 * order, for an admin to refund it in PayPal.
 *
 * @returns {Promise<{ outcome: 'paid' | 'already paid' | 'closed', order: object }>}
 *   'paid' also when this same payment had already been recorded; 'closed' also
 *   when the order was returned
 */
export async function recordPayment(orderId, paymentResult) {
  const paid = await Order.findOneAndUpdate(
    { _id: orderId, ...OPEN_AND_UNPAID },
    {
      $set: {
        isPaid: true,
        paidAt: Date.now(),
        paymentResult,
        checkPayments: false,
      },
    },
    { returnDocument: 'after' }
  );
  if (paid) return { outcome: 'paid', order: paid };

  const order = await Order.findById(orderId);
  const recorded = order.paymentResult?.id === paymentResult.id;
  if (order.isPaid) {
    return { outcome: recorded ? 'paid' : 'already paid', order };
  }

  if (!recorded) {
    await Order.updateOne(
      { _id: orderId, isPaid: false, 'paymentResult.id': null },
      { $set: { paymentResult, refundDue: true } }
    );
    console.error(
      `A payment arrived for ${order.returnedAt ? 'returned' : 'closed'} order ${orderId}: refund it in PayPal`
    );
  }
  return { outcome: 'closed', order };
}

/**
 * Asks PayPal whether any payment started for the order was completed, and
 * records it if so. The order page tells the server about a payment, but it
 * may be closed or lose its connection after PayPal has taken the money.
 *
 * @returns {Promise<boolean>} Whether there was one
 * @throws {Error} If PayPal can't be reached, so that it isn't known
 */
export async function findPayment(order) {
  const payments = await findPayPalPayments(order.paypalOrderIds);
  const payment = payments.find(
    (found) => found.verified && !paymentMismatch(order, found)
  );
  if (!payment) return false;

  const { outcome } = await recordPayment(order._id, {
    id: payment.id,
    status: 'COMPLETED',
    update_time: payment.updateTime,
    email_address: payment.email,
  });
  if (outcome === 'paid') {
    console.log(`Found the payment for order ${order._id}, now marked paid`);
  }
  return true;
}
