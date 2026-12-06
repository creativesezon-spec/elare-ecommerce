import { Router } from 'express';
import {
  cancelOrder,
  getMyOrders,
  getOrderDetails,
  placeOrder,
} from '../controllers/orderController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validateOrderPayload } from '../middleware/validation.js';

const router = Router();

router.use(requireAuth);
router.get('/', getMyOrders);
router.get('/:orderNumber', getOrderDetails);
router.post('/:orderNumber/cancel', cancelOrder);
router.post('/', validateOrderPayload, placeOrder);

export default router;
