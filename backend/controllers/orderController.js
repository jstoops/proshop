import { isValidObjectId } from 'mongoose';
import asyncHandler from '../middleware/asyncHandler.js';
import Order from '../models/orderModel.js';
import Product from '../models/productModel.js';
import { calcPrices } from '../utils/calcPrices.js';
import toNumber from '../utils/toNumber.js';
import {
  OPEN_AND_UNPAID,
  paymentMismatch,
  recordPayment,
} from '../utils/orderPayments.js';
import {
  verifyPayPalPayment,
  checkIfNewTransaction,
  isPayPalOrderId,
} from '../utils/paypal.js';
import {
  closeOrder,
  expireUnpaidOrders,
  expiresAt,
  releaseStock,
  returnStock,
  settleOrder,
} from '../utils/unpaidOrders.js';

// Each PayPal order is looked up when the order is opened or closed
const MAX_PAYMENT_ATTEMPTS = 20;

// Shoppers may only see and pay their own orders; admins can see any order.
// `order.user` may be an ObjectId or a populated user document.
function canAccessOrder(order, user) {
  if (user.isAdmin) return true;
  const ownerId = order.user?._id ?? order.user;
  return ownerId != null && ownerId.toString() === user._id.toString();
}

// Takes each line's quantity out of stock, only where that much is left.
// Each update checks and decrements in one step, so two shoppers can't both
// buy the last item. If a line can't be reserved, the lines already taken are
// put back and the product that ran out is returned. (A transaction would need
// MongoDB running as a replica set.)
async function reserveStock(lines) {
  const reserved = [];
  for (const line of lines) {
    const { modifiedCount } = await Product.updateOne(
      { _id: line.product, countInStock: { $gte: line.qty } },
      { $inc: { countInStock: -line.qty } }
    );
    if (modifiedCount !== 1) {
      await releaseStock(reserved);
      return { ok: false, line };
    }
    reserved.push(line);
  }
  return { ok: true };
}

// Why an order that was closed or returned can't be changed any more, or null
// if it's still open
function closedMessage(order) {
  if (order.returnedAt) return 'This order was returned';
  if (!order.closedAt) return null;
  return order.closedReason === 'expired'
    ? 'This order has expired'
    : 'This order was cancelled';
}

// An order as the order page shows it: one that can expire with when it does
function orderView(order) {
  const view = order.toJSON();
  if (!order.isPaid && !order.closedAt && !order.isDelivered) {
    view.expiresAt = expiresAt(order.createdAt);
  }
  return view;
}

// @desc    Create new order
// @route   POST /api/orders
// @access  Private
const addOrderItems = asyncHandler(async (req, res) => {
  const { orderItems, shippingAddress, paymentMethod } = req.body;

  // Orders that have expired give their stock back first
  await expireUnpaidOrders();

  if (!Array.isArray(orderItems) || orderItems.length === 0) {
    res.status(400);
    throw new Error('No order items');
  }

  // Check every line before touching the database. A zero, negative or
  // fractional quantity would let one line discount another.
  const seenIds = new Set();
  for (const item of orderItems) {
    if (!item || !isValidObjectId(item._id)) {
      res.status(400);
      throw new Error('Invalid product id');
    }
    const qty = toNumber(item.qty);
    if (!Number.isInteger(qty) || qty < 1) {
      res.status(400);
      throw new Error('Quantity must be a whole number of at least 1');
    }
    const id = String(item._id);
    if (seenIds.has(id)) {
      res.status(400);
      throw new Error('Each product can only appear once in an order');
    }
    seenIds.add(id);
  }

  // NOTE: here we must assume that the prices from our client are incorrect.
  // We must only trust the price of the item as it exists in
  // our DB. This prevents a user paying whatever they want by hacking our client
  // side code - https://gist.github.com/bushblade/725780e6043eaf59415fbaf6ca7376ff
  // The same goes for the name and image shown on the order.

  // get the ordered items from our database
  const itemsFromDB = await Product.find({
    _id: { $in: orderItems.map((x) => x._id) },
  });

  // build each line from the database, taking only the quantity from the client
  const dbOrderItems = orderItems.map((itemFromClient) => {
    const matchingItemFromDB = itemsFromDB.find(
      (itemFromDB) => itemFromDB._id.toString() === String(itemFromClient._id)
    );

    if (!matchingItemFromDB) {
      res.status(404);
      throw new Error('Product not found');
    }

    const qty = toNumber(itemFromClient.qty);

    if (qty > matchingItemFromDB.countInStock) {
      res.status(400);
      throw new Error(`Not enough stock for ${matchingItemFromDB.name}`);
    }

    return {
      name: matchingItemFromDB.name,
      image: matchingItemFromDB.image,
      price: matchingItemFromDB.price,
      qty,
      product: matchingItemFromDB._id,
    };
  });

  // calculate prices
  const { itemsPrice, taxPrice, shippingPrice, totalPrice } =
    calcPrices(dbOrderItems);

  const order = new Order({
    orderItems: dbOrderItems,
    user: req.user._id,
    shippingAddress,
    paymentMethod,
    itemsPrice,
    taxPrice,
    shippingPrice,
    totalPrice,
    // Taken below, and given back if the order is cancelled or expires
    stockReserved: true,
  });

  // Check the order is complete (e.g. has a shipping address) before taking
  // any stock for it
  await order.validate();

  // Stock goes down when the order is placed, not when it's paid
  const reservation = await reserveStock(dbOrderItems);
  if (!reservation.ok) {
    res.status(400);
    throw new Error(`Not enough stock for ${reservation.line.name}`);
  }

  let createdOrder;
  try {
    createdOrder = await order.save();
  } catch (err) {
    await releaseStock(dbOrderItems);
    throw err;
  }

  res.status(201).json(createdOrder);
});

// @desc    Get logged in user orders
// @route   GET /api/orders/myorders
// @access  Private
const getMyOrders = asyncHandler(async (req, res) => {
  await expireUnpaidOrders({ filter: { user: req.user._id } });
  const orders = await Order.find({ user: req.user._id });
  res.json(orders);
});

// @desc    Get order by ID
// @route   GET /api/orders/:id
// @access  Private
const getOrderById = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);

  // Answer 404 rather than 403 for other users' orders so their ids can't be
  // probed
  if (!order || !canAccessOrder(order, req.user)) {
    res.status(404);
    throw new Error('Order not found');
  }

  await settleOrder(order._id);
  const query = Order.findById(order._id).populate('user', 'name email');
  if (req.user.isAdmin) query.select('+unpaidDelivery +returnRecordedBy');
  res.json(orderView(await query));
});

// @desc    Save the PayPal order created for an order, before it's paid
// @route   PUT /api/orders/:id/paypal-order
// @access  Private
const addPayPalOrder = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order || !canAccessOrder(order, req.user)) {
    res.status(404);
    throw new Error('Order not found');
  }

  const paypalOrderId = req.body.id;
  if (!isPayPalOrderId(paypalOrderId)) {
    res.status(400);
    throw new Error('Invalid PayPal order id');
  }

  const saved = await Order.findOneAndUpdate(
    {
      _id: order._id,
      ...OPEN_AND_UNPAID,
      [`paypalOrderIds.${MAX_PAYMENT_ATTEMPTS - 1}`]: { $exists: false },
    },
    {
      $addToSet: { paypalOrderIds: paypalOrderId },
      $set: { checkPayments: true },
    }
  );
  if (!saved) {
    const current = await Order.findById(order._id);
    res.status(400);
    if (current.isPaid) throw new Error('Order is already paid');
    if (closedMessage(current)) throw new Error(closedMessage(current));
    throw new Error(
      'Too many attempts to pay for this order. Cancel it and place a new one'
    );
  }
  res.json({ message: 'PayPal order saved' });
});

// @desc    Update order to paid
// @route   PUT /api/orders/:id/pay
// @access  Private
const updateOrderToPaid = asyncHandler(async (req, res) => {
  await expireUnpaidOrders({ filter: { _id: req.params.id } });
  const order = await Order.findById(req.params.id);

  // Check the order exists and belongs to this user before contacting PayPal
  if (!order || !canAccessOrder(order, req.user)) {
    res.status(404);
    throw new Error('Order not found');
  }

  const transactionId = req.body.id;

  if (order.isPaid) {
    // The server may have found this payment before the page told it
    if (transactionId && transactionId === order.paymentResult?.id) {
      res.json(order);
      return;
    }
    res.status(400);
    throw new Error('Order is already paid');
  }

  if (closedMessage(order)) {
    res.status(400);
    throw new Error(closedMessage(order));
  }

  if (typeof transactionId !== 'string' || transactionId === '') {
    res.status(400);
    throw new Error('Missing PayPal transaction id');
  }
  // It becomes part of the address the server asks at PayPal
  if (!isPayPalOrderId(transactionId)) {
    res.status(400);
    throw new Error('Invalid PayPal transaction id');
  }

  // NOTE: here we need to verify the payment was made to PayPal before marking
  // the order as paid
  let payment;
  try {
    payment = await verifyPayPalPayment(transactionId);
  } catch (err) {
    console.error(err);
    res.status(502);
    throw new Error('Could not verify payment with PayPal');
  }

  if (!payment.verified) {
    res.status(400);
    throw new Error('Payment not verified');
  }

  // check if this transaction has been used before, other than for this order:
  // the server may have found the payment itself in the meantime
  const isNewTransaction = await checkIfNewTransaction(Order, transactionId);
  if (
    !isNewTransaction &&
    !(await Order.exists({ _id: order._id, 'paymentResult.id': transactionId }))
  ) {
    res.status(400);
    throw new Error('Transaction has been used before');
  }

  const mismatch = paymentMismatch(order, payment);
  if (mismatch) {
    res.status(400);
    throw new Error(mismatch);
  }

  const text = (value) => (typeof value === 'string' ? value : undefined);
  const paymentResult = {
    id: transactionId,
    status: text(req.body.status),
    update_time: text(req.body.update_time),
    email_address: text(req.body.payer?.email_address),
  };

  // Two requests can get this far at the same moment, for the same order or
  // with the same transaction, or while the order is cancelled, expires or is
  // returned
  let recorded;
  try {
    recorded = await recordPayment(order._id, paymentResult);
  } catch (err) {
    if (err.code === 11000) {
      res.status(400);
      throw new Error('Transaction has been used before');
    }
    throw err;
  }

  if (recorded.outcome === 'already paid') {
    res.status(400);
    throw new Error('Order is already paid');
  }
  if (recorded.outcome === 'closed') {
    res.status(409);
    throw new Error(
      `${closedMessage(recorded.order)} before your payment arrived. Your payment will be refunded`
    );
  }

  res.json(recorded.order);
});

// @desc    Update order to delivered. One that isn't paid needs a justification
// @route   PUT /api/orders/:id/deliver
// @access  Private/Admin
const updateOrderToDelivered = asyncHandler(async (req, res) => {
  const { justification: given = '' } = req.body;
  if (typeof given !== 'string') {
    res.status(400);
    throw new Error('Justification must be text');
  }
  const justification = given.trim();

  // It may have been paid without the server knowing, or be overdue
  await settleOrder(req.params.id);

  // Each step only matches an open order that isn't delivered yet, so it
  // can't be delivered while it's cancelled or expires. If it's paid between
  // the two, the second one matches, and no justification is recorded
  const undelivered = { _id: req.params.id, isDelivered: { $ne: true } };
  const delivered = { isDelivered: true, deliveredAt: Date.now() };
  const options = { returnDocument: 'after', runValidators: true };
  const updatedOrder =
    (justification &&
      (await Order.findOneAndUpdate(
        { ...undelivered, ...OPEN_AND_UNPAID },
        {
          $set: {
            ...delivered,
            unpaidDelivery: {
              justification,
              by: req.user._id,
              name: req.user.name,
            },
          },
        },
        options
      ))) ||
    (await Order.findOneAndUpdate(
      { ...undelivered, closedAt: null, isPaid: true },
      { $set: delivered },
      options
    ));

  if (updatedOrder) {
    res.json(updatedOrder);
    return;
  }

  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Order not found');
  }
  res.status(400);
  if (closedMessage(order)) throw new Error(closedMessage(order));
  if (order.isDelivered) throw new Error('Order is already delivered');
  throw new Error(
    "This order isn't paid. To mark it delivered anyway, give a justification"
  );
});

// @desc    Record that a delivered order was returned, and give its stock back
// @route   PUT /api/orders/:id/return
// @access  Private/Admin
const returnOrder = asyncHandler(async (req, res) => {
  // It may have been paid without the server knowing
  await settleOrder(req.params.id);

  // Each step only matches a delivered order that isn't returned yet. If it's
  // paid between the two, the second one matches, and its payment is refunded
  const delivered = { _id: req.params.id, isDelivered: true };
  const returned = {
    returnedAt: Date.now(),
    returnRecordedBy: { by: req.user._id, name: req.user.name },
  };
  const recorded =
    (await Order.findOneAndUpdate(
      { ...delivered, ...OPEN_AND_UNPAID },
      { $set: returned }
    )) ||
    (await Order.findOneAndUpdate(
      { ...delivered, isPaid: true, returnedAt: null },
      { $set: { ...returned, refundDue: true } }
    ));

  if (recorded) {
    await returnStock(recorded._id);
    res.json(await Order.findById(recorded._id));
    return;
  }

  const order = await Order.findById(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Order not found');
  }
  res.status(400);
  throw new Error(
    closedMessage(order) ?? 'Only a delivered order can be returned'
  );
});

// @desc    Cancel an unpaid order, and give its stock back
// @route   PUT /api/orders/:id/cancel
// @access  Private: the shopper who placed it, or an admin
const cancelOrder = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);

  if (!order || !canAccessOrder(order, req.user)) {
    res.status(404);
    throw new Error('Order not found');
  }

  // It may have been paid without the server knowing
  await settleOrder(order._id);

  const cancelled = await closeOrder({ _id: order._id }, 'cancelled', req.user._id);
  if (cancelled) {
    res.json(cancelled);
    return;
  }

  // Paid or closed in the meantime
  const current = await Order.findById(order._id);
  res.status(400);
  throw new Error(
    current.isPaid
      ? "A paid order can't be cancelled"
      : (closedMessage(current) ?? "A delivered order can't be cancelled")
  );
});

// @desc    Get all orders
// @route   GET /api/orders
// @access  Private/Admin
const getOrders = asyncHandler(async (req, res) => {
  await expireUnpaidOrders();
  const orders = await Order.find({}).populate('user', 'id name');
  res.json(orders);
});

export {
  addOrderItems,
  getMyOrders,
  getOrderById,
  addPayPalOrder,
  updateOrderToPaid,
  updateOrderToDelivered,
  returnOrder,
  cancelOrder,
  getOrders,
};
