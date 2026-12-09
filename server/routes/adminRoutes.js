import express from 'express';
import { authRateLimiter } from '../middleware/rateLimiter.js';
import { authorizePermission, requireAdmin } from '../middleware/adminMiddleware.js';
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
router.post('/auth/login', authRateLimiter, adminLogin);
router.post('/auth/logout', adminLogout);
router.post('/auth/forgot-password', authRateLimiter, adminForgotPassword);
router.get('/auth/me', getAdminMe);

// All routes below strictly require an active verified Administrator session
router.use(requireAdmin);

// Dashboard & Reports
router.get('/dashboard', authorizePermission('dashboard.view'), getDashboardOverview);
router.get(
  '/reports',
  authorizePermission('reports.inventory', 'reports.orders', 'dashboard.view'),
  getReports
);

// Notifications (available across authenticated staff)
router.get('/notifications', getAdminNotifications);
router.patch('/notifications/read-all', markAllAdminNotificationsRead);
router.patch('/notifications/:id/read', markAdminNotificationRead);

// Product Management
router.get('/products', authorizePermission('products.read', 'inventory.read'), getAdminProducts);
router.get('/products/:id', authorizePermission('products.read', 'inventory.read'), getAdminProductDetail);
router.post('/products', authorizePermission('products.write', 'inventory.write'), createAdminProduct);
router.put('/products/:id', authorizePermission('products.write', 'inventory.write'), updateAdminProduct);
router.delete('/products/:id', authorizePermission('products.write'), deleteAdminProduct);

// Product Variants & Swatches
router.post('/products/:id/variants', authorizePermission('products.write', 'inventory.write'), createProductVariant);
router.put('/variants/:variantId', authorizePermission('products.write', 'inventory.write'), updateProductVariant);
router.delete('/variants/:variantId', authorizePermission('products.write'), deleteProductVariant);

// Inventory & Stock Movements
router.get('/inventory', authorizePermission('inventory.read'), getAdminInventory);
router.post('/inventory/restock', authorizePermission('inventory.write'), restockProduct);
router.post('/inventory/adjust', authorizePermission('inventory.write'), adjustStock);
router.get('/inventory/movements', authorizePermission('inventory.read'), getStockMovements);

// Order & Payment Management
router.get('/orders', authorizePermission('orders.read'), getAdminOrders);
router.get('/orders/:orderNumber', authorizePermission('orders.read'), getAdminOrderDetail);
router.patch('/orders/:orderNumber/status', authorizePermission('orders.write'), updateAdminOrderStatus);

router.get('/payments', authorizePermission('payments.read'), getAdminPayments);
router.patch('/payments/:orderNumber', authorizePermission('payments.write'), reconcileAdminPayment);

// Customer Management
router.get('/customers', authorizePermission('customers.read'), getAdminCustomers);
router.get('/customers/:id', authorizePermission('customers.read'), getAdminCustomerDetail);
router.patch('/customers/:id/status', authorizePermission('customers.write'), updateCustomerAccountStatus);

// Website CMS, Categories, Collections, Promotions, Media, Reviews
router.get('/categories', authorizePermission('categories.write', 'products.read', 'cms.read'), getAdminCategories);
router.post('/categories', authorizePermission('categories.write'), saveAdminCategory);
router.put('/categories/:id', authorizePermission('categories.write'), saveAdminCategory);

router.get('/collections', authorizePermission('collections.write', 'cms.read'), getAdminCollections);
router.post('/collections', authorizePermission('collections.write'), saveAdminCollection);
router.put('/collections/:id', authorizePermission('collections.write'), saveAdminCollection);

router.get('/cms', authorizePermission('cms.read'), getAdminCms);
router.put('/cms/:sectionKey', authorizePermission('cms.write'), updateAdminCmsSection);

router.get('/promotions', authorizePermission('promotions.read'), getAdminPromotions);
router.post('/promotions', authorizePermission('promotions.write'), createAdminPromotion);
router.patch('/promotions/:id/toggle', authorizePermission('promotions.write'), toggleAdminPromotion);
router.delete('/promotions/:id', authorizePermission('promotions.write'), deleteAdminPromotion);

router.get('/media', authorizePermission('media.read'), getAdminMedia);
router.post('/media/upload', authorizePermission('media.write'), uploadAdminMedia);
router.delete('/media/:id', authorizePermission('media.write'), deleteAdminMedia);

router.get('/reviews', authorizePermission('reviews.read'), getAdminReviews);
router.patch('/reviews/:id', authorizePermission('reviews.write'), moderateAdminReview);

// Support Tickets
router.get('/support', authorizePermission('support.read'), getAdminSupportTickets);
router.patch('/support/:id', authorizePermission('support.write'), updateAdminSupportTicket);

// Staff & Roles, Audit Logs & System Settings (Super Admin enforced via permission '*')
router.get('/staff', authorizePermission('staff.manage'), getAdminStaffList);
router.post('/staff', authorizePermission('staff.manage'), createAdminStaff);
router.patch('/staff/:id', authorizePermission('staff.manage'), updateAdminStaff);

router.get('/audit-logs', authorizePermission('audit.read'), getAuditLogs);
router.get('/settings', authorizePermission('settings.manage'), getSystemSettings);
router.put('/settings', authorizePermission('settings.manage'), updateSystemSettings);

export default router;
