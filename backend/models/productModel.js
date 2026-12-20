import mongoose from 'mongoose';
import maxLength from '../utils/maxLength.js';

const reviewSchema = mongoose.Schema(
  {
    name: { type: String, required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: {
      type: String,
      required: true,
      maxlength: maxLength('Comment', 1000),
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'User',
    },
  },
  {
    timestamps: true,
  }
);

const productSchema = mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      ref: 'User',
    },
    name: {
      type: String,
      required: true,
      maxlength: maxLength('Name', 200),
    },
    image: {
      type: String,
      required: true,
      maxlength: maxLength('Image', 500),
    },
    brand: {
      type: String,
      required: true,
      maxlength: maxLength('Brand', 100),
    },
    category: {
      type: String,
      required: true,
      maxlength: maxLength('Category', 100),
    },
    description: {
      type: String,
      required: true,
      maxlength: maxLength('Description', 5000),
    },
    reviews: [reviewSchema],
    rating: {
      type: Number,
      required: true,
      default: 0,
    },
    numReviews: {
      type: Number,
      required: true,
      default: 0,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    countInStock: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// The top rated products (the home page carousel)
productSchema.index({ rating: -1 });

const Product = mongoose.model('Product', productSchema);

export default Product;
