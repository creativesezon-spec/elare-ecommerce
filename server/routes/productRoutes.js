import { Router } from 'express';
import {
  getCategories,
  getProductBySlug,
  getProducts,
  getPublicSiteConfig,
  postProductReview,
  trackProductView,
} from '../controllers/productController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.get('/site-config', asyncHandler(getPublicSiteConfig));
router.get('/categories', asyncHandler(getCategories));
router.get('/products', asyncHandler(getProducts));
router.get('/products/:slug', asyncHandler(getProductBySlug));
router.post('/products/:slug/view', requireAuth, asyncHandler(trackProductView));
router.post('/products/:slug/reviews', requireAuth, asyncHandler(postProductReview));

export default router;
