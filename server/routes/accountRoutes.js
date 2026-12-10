import { Router } from 'express';
import {
  addAddress,
  changeEmail,
  changePassword,
  deleteAddress,
  deleteNotification,
  editMyReview,
  getAddresses,
  getMyReviews,
  getNotifications,
  getRecentlyViewed,
  getRecommendations,
  getWishlist,
  markAllNotificationsRead,
  markNotificationRead,
  removeMyReview,
  setDefaultAddress,
  submitContactMessage,
  subscribeNewsletter,
  toggleWishlist,
  updateAddress,
  updateProfile,
} from '../controllers/accountController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.post('/newsletter', asyncHandler(subscribeNewsletter));
router.post('/contact', asyncHandler(submitContactMessage));

router.use(requireAuth);

router.get('/wishlist', asyncHandler(getWishlist));
router.post('/wishlist/:productId', asyncHandler(toggleWishlist));

router.patch('/profile', asyncHandler(updateProfile));
router.post('/change-password', asyncHandler(changePassword));
router.post('/change-email', asyncHandler(changeEmail));

router.get('/recently-viewed', asyncHandler(getRecentlyViewed));
router.get('/recommendations', asyncHandler(getRecommendations));

router.get('/addresses', asyncHandler(getAddresses));
router.post('/addresses', asyncHandler(addAddress));
router.patch('/addresses/:id', asyncHandler(updateAddress));
router.delete('/addresses/:id', asyncHandler(deleteAddress));
router.post('/addresses/:id/default', asyncHandler(setDefaultAddress));

router.get('/reviews', asyncHandler(getMyReviews));
router.patch('/reviews/:reviewId', asyncHandler(editMyReview));
router.delete('/reviews/:reviewId', asyncHandler(removeMyReview));

router.get('/notifications', asyncHandler(getNotifications));
router.patch('/notifications/:id/read', asyncHandler(markNotificationRead));
router.post('/notifications/read-all', asyncHandler(markAllNotificationsRead));
router.delete('/notifications/:id', asyncHandler(deleteNotification));

export default router;
