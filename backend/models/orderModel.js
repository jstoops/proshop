import mongoose from 'mongoose';
import maxLength from '../utils/maxLength.js';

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
  },
  {
    timestamps: true,
  }
);

// A shopper's orders (My Orders on the profile page)
orderSchema.index({ user: 1 });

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
