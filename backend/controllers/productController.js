import asyncHandler from '../middleware/asyncHandler.js';
import Product from '../models/productModel.js';
import toNumber from '../utils/toNumber.js';

const DEFAULT_PAGE_SIZE = 8;

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// @desc    Fetch all products
// @route   GET /api/products
// @access  Public
const getProducts = asyncHandler(async (req, res) => {
  const pageSize = Number(process.env.PAGINATION_LIMIT) || DEFAULT_PAGE_SIZE;
  // Page numbers start at 1; anything else (0, negative, 1.5, "abc") is page 1
  const requestedPage = Number(req.query.pageNumber);
  const page =
    Number.isInteger(requestedPage) && requestedPage >= 1 ? requestedPage : 1;

  // Match the search text literally, so characters such as "(" or ".*"
  // can't break or slow down the query
  const keyword =
    typeof req.query.keyword === 'string' && req.query.keyword !== ''
      ? {
          name: {
            $regex: escapeRegExp(req.query.keyword),
            $options: 'i',
          },
        }
      : {};

  const count = await Product.countDocuments({ ...keyword });
  const products = await Product.find({ ...keyword })
    .limit(pageSize)
    .skip(pageSize * (page - 1));

  res.json({ products, page, pages: Math.ceil(count / pageSize) });
});

// @desc    Fetch single product
// @route   GET /api/products/:id
// @access  Public
const getProductById = asyncHandler(async (req, res) => {
  // NOTE: checking for valid ObjectId to prevent CastError moved to separate
  // middleware. See README for more info.

  const product = await Product.findById(req.params.id);
  if (product) {
    return res.json(product);
  } else {
    // NOTE: this will run if a valid ObjectId but no product was found
    // i.e. product may be null
    res.status(404);
    throw new Error('Product not found');
  }
});

// @desc    Create a product
// @route   POST /api/products
// @access  Private/Admin
const createProduct = asyncHandler(async (req, res) => {
  const product = new Product({
    name: 'Sample name',
    price: 0,
    user: req.user._id,
    image: '/images/sample.jpg',
    brand: 'Sample brand',
    category: 'Sample category',
    countInStock: 0,
    numReviews: 0,
    description: 'Sample description',
  });

  const createdProduct = await product.save();
  res.status(201).json(createdProduct);
});

// @desc    Update a product
// @route   PUT /api/products/:id
// @access  Private/Admin
const updateProduct = asyncHandler(async (req, res) => {
  const updates = { ...req.body };

  if (updates.price !== undefined) {
    updates.price = toNumber(updates.price);
    if (!(Number.isFinite(updates.price) && updates.price >= 0)) {
      res.status(400);
      throw new Error('Price must be a number of at least 0');
    }
  }
  if (updates.countInStock !== undefined) {
    updates.countInStock = toNumber(updates.countInStock);
    if (!(Number.isInteger(updates.countInStock) && updates.countInStock >= 0)) {
      res.status(400);
      throw new Error('Count in stock must be a whole number of at least 0');
    }
  }

  const product = await Product.findById(req.params.id);

  if (product) {
    // Only change the fields that were sent; leave the rest as they are
    for (const field of [
      'name',
      'price',
      'description',
      'image',
      'brand',
      'category',
      'countInStock',
    ]) {
      if (updates[field] !== undefined) {
        product[field] = updates[field];
      }
    }

    const updatedProduct = await product.save();
    res.json(updatedProduct);
  } else {
    res.status(404);
    throw new Error('Product not found');
  }
});

// @desc    Delete a product
// @route   DELETE /api/products/:id
// @access  Private/Admin
const deleteProduct = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);

  if (product) {
    await Product.deleteOne({ _id: product._id });
    res.json({ message: 'Product removed' });
  } else {
    res.status(404);
    throw new Error('Product not found');
  }
});

// @desc    Create new review
// @route   POST /api/products/:id/reviews
// @access  Private
const createProductReview = asyncHandler(async (req, res) => {
  const { comment } = req.body;
  const rating = toNumber(req.body.rating);

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    res.status(400);
    throw new Error('Rating must be a whole number from 1 to 5');
  }
  if (typeof comment !== 'string' || comment.trim() === '') {
    res.status(400);
    throw new Error('Please add a comment');
  }

  const product = await Product.findById(req.params.id);

  if (product) {
    const alreadyReviewed = product.reviews.find(
      (r) => r.user.toString() === req.user._id.toString()
    );

    if (alreadyReviewed) {
      res.status(400);
      throw new Error('Product already reviewed');
    }

    const review = {
      name: req.user.name,
      rating,
      comment,
      user: req.user._id,
    };

    product.reviews.push(review);

    product.numReviews = product.reviews.length;

    product.rating =
      product.reviews.reduce((acc, item) => item.rating + acc, 0) /
      product.reviews.length;

    await product.save();
    res.status(201).json({ message: 'Review added' });
  } else {
    res.status(404);
    throw new Error('Product not found');
  }
});

// @desc    Get top rated products
// @route   GET /api/products/top
// @access  Public
const getTopProducts = asyncHandler(async (req, res) => {
  const products = await Product.find({}).sort({ rating: -1 }).limit(3);

  res.json(products);
});

export {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  createProductReview,
  getTopProducts,
};
