import express from 'express';
const router = express.Router();
import {
  addOrderItems,
  getMyOrders,
  getOrderById,
  addPayPalOrder,
  updateOrderToPaid,
  updateOrderToDelivered,
  returnOrder,
  cancelOrder,
  getOrders,
} from '../controllers/orderController.js';
import { protect, admin } from '../middleware/authMiddleware.js';
import checkObjectId from '../middleware/checkObjectId.js';
import { orderLimiter } from '../middleware/orderLimiter.js';

// Every order route counts towards the address's limit, then needs a
// signed-in user
router.use(orderLimiter, protect);

router.route('/').post(addOrderItems).get(admin, getOrders);
router.route('/mine').get(getMyOrders);
router.route('/:id').get(checkObjectId, getOrderById);
router.route('/:id/paypal-order').put(checkObjectId, addPayPalOrder);
router.route('/:id/pay').put(checkObjectId, updateOrderToPaid);
router.route('/:id/cancel').put(checkObjectId, cancelOrder);
router.route('/:id/deliver').put(admin, checkObjectId, updateOrderToDelivered);
router.route('/:id/return').put(admin, checkObjectId, returnOrder);

export default router;
