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
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.use(requireAuth);
router.get('/', asyncHandler(getCart));
router.post('/', asyncHandler(addToCart));
router.post('/merge', asyncHandler(mergeGuestCart));
router.patch('/:itemId', asyncHandler(updateCartItem));
router.delete('/:itemId', asyncHandler(removeCartItem));
router.delete('/', asyncHandler(clearServerCart));

export default router;
