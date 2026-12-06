import { Router } from 'express';
import {
  addToCart,
  clearServerCart,
  getCart,
  mergeGuestCart,
  removeCartItem,
  updateCartItem,
} from '../controllers/cartController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);
router.get('/', getCart);
router.post('/', addToCart);
router.post('/merge', mergeGuestCart);
router.patch('/:itemId', updateCartItem);
router.delete('/:itemId', removeCartItem);
router.delete('/', clearServerCart);

export default router;
