import { Router } from 'express';
import {
  cancelOrder,
  getMyOrders,
  getOrderDetails,
  placeOrder,
} from '../controllers/orderController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validateOrderPayload } from '../middleware/validation.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.use(requireAuth);
router.get('/', asyncHandler(getMyOrders));
router.get('/:orderNumber', asyncHandler(getOrderDetails));
router.post('/:orderNumber/cancel', asyncHandler(cancelOrder));
router.post('/', validateOrderPayload, asyncHandler(placeOrder));

export default router;
