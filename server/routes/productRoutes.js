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

const router = Router();

router.get('/site-config', getPublicSiteConfig);
router.get('/categories', getCategories);
router.get('/products', getProducts);
router.get('/products/:slug', getProductBySlug);
router.post('/products/:slug/view', requireAuth, trackProductView);
router.post('/products/:slug/reviews', requireAuth, postProductReview);

export default router;
