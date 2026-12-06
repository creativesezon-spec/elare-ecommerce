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

const router = Router();

router.post('/newsletter', subscribeNewsletter);
router.post('/contact', submitContactMessage);

router.use(requireAuth);

router.get('/wishlist', getWishlist);
router.post('/wishlist/:productId', toggleWishlist);

router.patch('/profile', updateProfile);
router.post('/change-password', changePassword);
router.post('/change-email', changeEmail);

router.get('/recently-viewed', getRecentlyViewed);
router.get('/recommendations', getRecommendations);

router.get('/addresses', getAddresses);
router.post('/addresses', addAddress);
router.patch('/addresses/:id', updateAddress);
router.delete('/addresses/:id', deleteAddress);
router.post('/addresses/:id/default', setDefaultAddress);

router.get('/reviews', getMyReviews);
router.patch('/reviews/:reviewId', editMyReview);
router.delete('/reviews/:reviewId', removeMyReview);

router.get('/notifications', getNotifications);
router.patch('/notifications/:id/read', markNotificationRead);
router.post('/notifications/read-all', markAllNotificationsRead);
router.delete('/notifications/:id', deleteNotification);

export default router;
