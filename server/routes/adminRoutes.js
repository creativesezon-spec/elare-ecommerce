import express from 'express';
import { authRateLimiter } from '../middleware/rateLimiter.js';
import { authorizePermission, requireAdmin } from '../middleware/adminMiddleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  adminForgotPassword,
  adminLogin,
  adminLogout,
  getAdminMe,
} from '../controllers/adminAuthController.js';
import {
  getAdminNotifications,
  getAuditLogs,
  getDashboardOverview,
  getReports,
  getSystemSettings,
  markAdminNotificationRead,
  markAllAdminNotificationsRead,
  updateSystemSettings,
} from '../controllers/adminDashboardController.js';
import {
  adjustStock,
  createAdminProduct,
  createAdminPromotion,
  createProductVariant,
  deleteAdminMedia,
  deleteAdminProduct,
  deleteAdminPromotion,
  deleteProductVariant,
  getAdminCategories,
  getAdminCms,
  getAdminCollections,
  getAdminInventory,
  getAdminMedia,
  getAdminProductDetail,
  getAdminProducts,
  getAdminPromotions,
  getAdminReviews,
  getStockMovements,
  moderateAdminReview,
  restockProduct,
  saveAdminCategory,
  saveAdminCollection,
  toggleAdminPromotion,
  updateAdminCmsSection,
  updateAdminProduct,
  updateProductVariant,
  uploadAdminMedia,
} from '../controllers/adminCatalogController.js';
import {
  createAdminStaff,
  getAdminCustomerDetail,
  getAdminCustomers,
  getAdminOrderDetail,
  getAdminOrders,
  getAdminPayments,
  getAdminStaffList,
  getAdminSupportTickets,
  reconcileAdminPayment,
  updateAdminOrderStatus,
  updateAdminStaff,
  updateAdminSupportTicket,
  updateCustomerAccountStatus,
} from '../controllers/adminOperationsController.js';

const router = express.Router();

// Public Admin Authentication Endpoints (NO admin self-registration)
router.post('/auth/login', authRateLimiter, asyncHandler(adminLogin));
router.post('/auth/logout', asyncHandler(adminLogout));
router.post('/auth/forgot-password', authRateLimiter, asyncHandler(adminForgotPassword));
router.get('/auth/me', asyncHandler(getAdminMe));

// All routes below strictly require an active verified Administrator session
router.use(requireAdmin);

// Dashboard & Reports
router.get('/dashboard', authorizePermission('dashboard.view'), asyncHandler(getDashboardOverview));
router.get(
  '/reports',
  authorizePermission('reports.inventory', 'reports.orders', 'dashboard.view'),
  asyncHandler(getReports)
);

// Notifications (available across authenticated staff)
router.get('/notifications', asyncHandler(getAdminNotifications));
router.patch('/notifications/read-all', asyncHandler(markAllAdminNotificationsRead));
router.patch('/notifications/:id/read', asyncHandler(markAdminNotificationRead));

// Product Management
router.get('/products', authorizePermission('products.read', 'inventory.read'), asyncHandler(getAdminProducts));
router.get('/products/:id', authorizePermission('products.read', 'inventory.read'), asyncHandler(getAdminProductDetail));
router.post('/products', authorizePermission('products.write', 'inventory.write'), asyncHandler(createAdminProduct));
router.put('/products/:id', authorizePermission('products.write', 'inventory.write'), asyncHandler(updateAdminProduct));
router.delete('/products/:id', authorizePermission('products.write'), asyncHandler(deleteAdminProduct));

// Product Variants & Swatches
router.post('/products/:id/variants', authorizePermission('products.write', 'inventory.write'), asyncHandler(createProductVariant));
router.put('/variants/:variantId', authorizePermission('products.write', 'inventory.write'), asyncHandler(updateProductVariant));
router.delete('/variants/:variantId', authorizePermission('products.write'), asyncHandler(deleteProductVariant));

// Inventory & Stock Movements
router.get('/inventory', authorizePermission('inventory.read'), asyncHandler(getAdminInventory));
router.post('/inventory/restock', authorizePermission('inventory.write'), asyncHandler(restockProduct));
router.post('/inventory/adjust', authorizePermission('inventory.write'), asyncHandler(adjustStock));
router.get('/inventory/movements', authorizePermission('inventory.read'), asyncHandler(getStockMovements));

// Order & Payment Management
router.get('/orders', authorizePermission('orders.read'), asyncHandler(getAdminOrders));
router.get('/orders/:orderNumber', authorizePermission('orders.read'), asyncHandler(getAdminOrderDetail));
router.patch('/orders/:orderNumber/status', authorizePermission('orders.write'), asyncHandler(updateAdminOrderStatus));

router.get('/payments', authorizePermission('payments.read'), asyncHandler(getAdminPayments));
router.patch('/payments/:orderNumber', authorizePermission('payments.write'), asyncHandler(reconcileAdminPayment));

// Customer Management
router.get('/customers', authorizePermission('customers.read'), asyncHandler(getAdminCustomers));
router.get('/customers/:id', authorizePermission('customers.read'), asyncHandler(getAdminCustomerDetail));
router.patch('/customers/:id/status', authorizePermission('customers.write'), asyncHandler(updateCustomerAccountStatus));

// Website CMS, Categories, Collections, Promotions, Media, Reviews
router.get('/categories', authorizePermission('categories.write', 'products.read', 'cms.read'), asyncHandler(getAdminCategories));
router.post('/categories', authorizePermission('categories.write'), asyncHandler(saveAdminCategory));
router.put('/categories/:id', authorizePermission('categories.write'), asyncHandler(saveAdminCategory));

router.get('/collections', authorizePermission('collections.write', 'cms.read'), asyncHandler(getAdminCollections));
router.post('/collections', authorizePermission('collections.write'), asyncHandler(saveAdminCollection));
router.put('/collections/:id', authorizePermission('collections.write'), asyncHandler(saveAdminCollection));

router.get('/cms', authorizePermission('cms.read'), asyncHandler(getAdminCms));
router.put('/cms/:sectionKey', authorizePermission('cms.write'), asyncHandler(updateAdminCmsSection));

router.get('/promotions', authorizePermission('promotions.read'), asyncHandler(getAdminPromotions));
router.post('/promotions', authorizePermission('promotions.write'), asyncHandler(createAdminPromotion));
router.patch('/promotions/:id/toggle', authorizePermission('promotions.write'), asyncHandler(toggleAdminPromotion));
router.delete('/promotions/:id', authorizePermission('promotions.write'), asyncHandler(deleteAdminPromotion));

router.get('/media', authorizePermission('media.read'), asyncHandler(getAdminMedia));
router.post('/media/upload', authorizePermission('media.write'), asyncHandler(uploadAdminMedia));
router.delete('/media/:id', authorizePermission('media.write'), asyncHandler(deleteAdminMedia));

router.get('/reviews', authorizePermission('reviews.read'), asyncHandler(getAdminReviews));
router.patch('/reviews/:id', authorizePermission('reviews.write'), asyncHandler(moderateAdminReview));

// Support Tickets
router.get('/support', authorizePermission('support.read'), asyncHandler(getAdminSupportTickets));
router.patch('/support/:id', authorizePermission('support.write'), asyncHandler(updateAdminSupportTicket));

// Staff & Roles, Audit Logs & System Settings (Super Admin enforced via permission '*')
router.get('/staff', authorizePermission('staff.manage'), asyncHandler(getAdminStaffList));
router.post('/staff', authorizePermission('staff.manage'), asyncHandler(createAdminStaff));
router.patch('/staff/:id', authorizePermission('staff.manage'), asyncHandler(updateAdminStaff));

router.get('/audit-logs', authorizePermission('audit.read'), asyncHandler(getAuditLogs));
router.get('/settings', authorizePermission('settings.manage'), asyncHandler(getSystemSettings));
router.put('/settings', authorizePermission('settings.manage'), asyncHandler(updateSystemSettings));

export default router;
