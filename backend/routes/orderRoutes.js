import express from 'express';
const router = express.Router();
import {
  addOrderItems,
  getMyOrders,
  getOrderById,
  updateOrderToPaid,
  updateOrderToDelivered,
  cancelOrder,
  getOrders,
} from '../controllers/orderController.js';
import { protect, admin } from '../middleware/authMiddleware.js';
import checkObjectId from '../middleware/checkObjectId.js';
import { orderLimiter } from '../middleware/orderLimiter.js';

// Every order route needs a signed-in user, and counts towards their limit
router.use(protect, orderLimiter);

router.route('/').post(addOrderItems).get(admin, getOrders);
router.route('/mine').get(getMyOrders);
router.route('/:id').get(checkObjectId, getOrderById);
router.route('/:id/pay').put(checkObjectId, updateOrderToPaid);
router.route('/:id/cancel').put(checkObjectId, cancelOrder);
router.route('/:id/deliver').put(admin, checkObjectId, updateOrderToDelivered);

export default router;
