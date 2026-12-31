import mongoose from 'mongoose';
import maxLength from '../utils/maxLength.js';

// An admin marked the order delivered before it was paid: why, and who
const unpaidDeliverySchema = mongoose.Schema(
  {
    justification: {
      type: String,
      required: true,
      maxlength: maxLength('Justification', 500),
    },
    by: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'User',
    },
    // Copied, so that it stays when the account is deleted
    name: { type: String, required: true },
  },
  { _id: false }
);

// The admin who recorded that the order was returned
const returnRecordedBySchema = mongoose.Schema(
  {
    by: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'User',
    },
    // Copied, so that it stays when the account is deleted
    name: { type: String, required: true },
  },
  { _id: false }
);

const orderSchema = mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'User',
    },
    orderItems: [
      {
        name: { type: String, required: true },
        qty: { type: Number, required: true, min: 1 },
        image: { type: String, required: true },
        price: { type: Number, required: true, min: 0 },
        product: {
          type: mongoose.Schema.Types.ObjectId,
          required: true,
          ref: 'Product',
        },
      },
    ],
    shippingAddress: {
      address: {
        type: String,
        required: true,
        maxlength: maxLength('Address', 200),
      },
      city: {
        type: String,
        required: true,
        maxlength: maxLength('City', 100),
      },
      postalCode: {
        type: String,
        required: true,
        maxlength: maxLength('Postal code', 20),
      },
      country: {
        type: String,
        required: true,
        maxlength: maxLength('Country', 100),
      },
    },
    paymentMethod: {
      type: String,
      required: true,
      maxlength: maxLength('Payment method', 50),
    },
    paymentResult: {
      id: { type: String },
      status: { type: String },
      update_time: { type: String },
      email_address: { type: String },
    },
    // The PayPal orders the order page created for this order, one for each
    // time the shopper pressed PayPal's button. Saved before PayPal can take
    // any money, so that the server can look for a payment itself
    paypalOrderIds: {
      type: [String],
      default: undefined,
    },
    // Whether one of them may have been paid without the server knowing. Set
    // when a payment is started; cleared once the order is paid, or once
    // they've been checked after it closed
    checkPayments: {
      type: Boolean,
      required: true,
      default: false,
    },
    itemsPrice: {
      type: Number,
      required: true,
      default: 0.0,
    },
    taxPrice: {
      type: Number,
      required: true,
      default: 0.0,
    },
    shippingPrice: {
      type: Number,
      required: true,
      default: 0.0,
    },
    totalPrice: {
      type: Number,
      required: true,
      default: 0.0,
    },
    isPaid: {
      type: Boolean,
      required: true,
      default: false,
    },
    paidAt: {
      type: Date,
    },
    isDelivered: {
      type: Boolean,
      required: true,
      default: false,
    },
    deliveredAt: {
      type: Date,
    },
    // For admins only: left out of every query that doesn't ask for it, so
    // that shoppers never see it
    unpaidDelivery: {
      type: unpaidDeliverySchema,
      select: false,
    },
    // When an admin recorded that the delivered order came back. It can't be
    // paid after that
    returnedAt: {
      type: Date,
    },
    // For admins only, like unpaidDelivery
    returnRecordedBy: {
      type: returnRecordedBySchema,
      select: false,
    },
    // Whether the order still holds stock it took when it was placed. Orders
    // from before this was recorded took none, and have none to give back
    stockReserved: {
      type: Boolean,
      required: true,
      default: false,
    },
    // An unpaid order that was cancelled or expired. It can't be paid or
    // delivered after that
    closedAt: {
      type: Date,
    },
    closedReason: {
      type: String,
      enum: ['cancelled', 'expired'],
    },
    // Who cancelled it: the shopper or an admin
    closedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    // The order has a payment to refund in PayPal, recorded in paymentResult:
    // it was paid and then returned, or the payment arrived after it was closed
    // or returned. It stays set after the refund, which the shop isn't told of
    refundDue: {
      type: Boolean,
      required: true,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

// A shopper's orders (My Orders on the profile page)
orderSchema.index({ user: 1 });

// Unpaid orders by age, for expiring them
orderSchema.index({ isPaid: 1, createdAt: 1 });

// A PayPal transaction can pay for one order only. Unpaid orders have no
// transaction id, and aren't in the index.
orderSchema.index(
  { 'paymentResult.id': 1 },
  {
    unique: true,
    partialFilterExpression: { 'paymentResult.id': { $type: 'string' } },
  }
);

const Order = mongoose.model('Order', orderSchema);

export default Order;
