import { isValidObjectId } from 'mongoose';
import asyncHandler from '../middleware/asyncHandler.js';
import Order from '../models/orderModel.js';
import Product from '../models/productModel.js';
import { calcPrices } from '../utils/calcPrices.js';
import toNumber from '../utils/toNumber.js';
import { verifyPayPalPayment, checkIfNewTransaction } from '../utils/paypal.js';
import {
  OPEN_AND_UNPAID,
  closeOrder,
  expireUnpaidOrders,
  expiresAt,
  releaseStock,
} from '../utils/unpaidOrders.js';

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

// Why a closed order can't be paid, delivered or cancelled
function closedMessage(order) {
  return order.closedReason === 'expired'
    ? 'This order has expired'
    : 'This order was cancelled';
}

// An order as the order page shows it: an unpaid, open order with when it
// expires
function orderView(order) {
  const view = order.toJSON();
  if (!order.isPaid && !order.closedAt) {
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
  await expireUnpaidOrders({ filter: { _id: req.params.id } });
  const order = await Order.findById(req.params.id).populate(
    'user',
    'name email'
  );

  // Answer 404 rather than 403 for other users' orders so their ids can't be
  // probed
  if (order && canAccessOrder(order, req.user)) {
    res.json(orderView(order));
  } else {
    res.status(404);
    throw new Error('Order not found');
  }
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

  if (order.isPaid) {
    res.status(400);
    throw new Error('Order is already paid');
  }

  if (order.closedAt) {
    res.status(400);
    throw new Error(closedMessage(order));
  }

  const transactionId = req.body.id;
  if (typeof transactionId !== 'string' || transactionId === '') {
    res.status(400);
    throw new Error('Missing PayPal transaction id');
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
  const { verified, value, currency, orderId } = payment;

  if (!verified) {
    res.status(400);
    throw new Error('Payment not verified');
  }

  // check if this transaction has been used before
  const isNewTransaction = await checkIfNewTransaction(Order, transactionId);
  if (!isNewTransaction) {
    res.status(400);
    throw new Error('Transaction has been used before');
  }

  // The order page names the order in the PayPal order it creates. Without
  // this, any of the shop's payments for the same total that no order has
  // recorded yet could pay for this one
  if (orderId !== order._id.toString()) {
    res.status(400);
    throw new Error('Payment is for a different order');
  }

  // check the correct amount was paid, in the store's currency. The PayPal
  // order is created in the browser, so "56.00" could be in any currency.
  // PayPal returns a 2-decimal string ("10.00"); Mongoose stores a number
  // whose default string form ("10") would never match that value.
  const paidCorrectAmount =
    currency === 'USD' &&
    Number(order.totalPrice).toFixed(2) === Number(value).toFixed(2);
  if (!paidCorrectAmount) {
    res.status(400);
    throw new Error('Incorrect amount paid');
  }

  // Two requests can get this far at the same moment, for the same order or
  // with the same transaction, or while the order is cancelled or expires.
  // Mark the order paid in one step that only matches while it's unpaid and
  // open; the unique index on paymentResult.id refuses a transaction that
  // another order took in the meantime.
  const text = (value) => (typeof value === 'string' ? value : undefined);
  const paymentResult = {
    id: transactionId,
    status: text(req.body.status),
    update_time: text(req.body.update_time),
    email_address: text(req.body.payer?.email_address),
  };
  let updatedOrder;
  try {
    updatedOrder = await Order.findOneAndUpdate(
      { _id: order._id, ...OPEN_AND_UNPAID },
      { $set: { isPaid: true, paidAt: Date.now(), paymentResult } },
      { returnDocument: 'after' }
    );
  } catch (err) {
    if (err.code === 11000) {
      res.status(400);
      throw new Error('Transaction has been used before');
    }
    throw err;
  }

  if (!updatedOrder) {
    const current = await Order.findById(order._id);
    if (current?.isPaid) {
      res.status(400);
      throw new Error('Order is already paid');
    }

    // Closed while the payment was being made: PayPal has the money, but the
    // order's stock may have gone to someone else. Keep the payment's details
    // on the order, for an admin to refund it in PayPal
    await Order.updateOne(
      { _id: order._id, isPaid: false, 'paymentResult.id': null },
      { $set: { paymentResult, refundDue: true } }
    );
    console.error(
      `Payment ${transactionId} arrived for closed order ${order._id}: refund it in PayPal`
    );
    res.status(409);
    throw new Error(
      `${closedMessage(current)} before your payment arrived. Your payment will be refunded`
    );
  }

  res.json(updatedOrder);
});

// @desc    Update order to delivered
// @route   GET /api/orders/:id/deliver
// @access  Private/Admin
const updateOrderToDelivered = asyncHandler(async (req, res) => {
  // In one step that only matches an open order, so it can't be delivered
  // while it's cancelled or expires
  const updatedOrder = await Order.findOneAndUpdate(
    { _id: req.params.id, closedAt: null },
    { $set: { isDelivered: true, deliveredAt: Date.now() } },
    { returnDocument: 'after' }
  );

  if (updatedOrder) {
    res.json(updatedOrder);
    return;
  }

  const order = await Order.findById(req.params.id);
  if (order) {
    res.status(400);
    throw new Error(closedMessage(order));
  }
  res.status(404);
  throw new Error('Order not found');
});

// @desc    Cancel an unpaid order, and give its stock back
// @route   PUT /api/orders/:id/cancel
// @access  Private: the shopper who placed it, or an admin
const cancelOrder = asyncHandler(async (req, res) => {
  await expireUnpaidOrders({ filter: { _id: req.params.id } });
  const order = await Order.findById(req.params.id);

  if (!order || !canAccessOrder(order, req.user)) {
    res.status(404);
    throw new Error('Order not found');
  }

  const cancelled = await closeOrder({ _id: order._id }, 'cancelled', req.user._id);
  if (cancelled) {
    res.json(cancelled);
    return;
  }

  // Paid or closed in the meantime
  const current = await Order.findById(order._id);
  res.status(400);
  throw new Error(
    current.isPaid ? "A paid order can't be cancelled" : closedMessage(current)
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
  updateOrderToPaid,
  updateOrderToDelivered,
  cancelOrder,
  getOrders,
};
