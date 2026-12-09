import { apiRequest } from './apiClient';

function withQuery(base, params = {}) {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  });
  const s = q.toString();
  return `${base}${s ? `?${s}` : ''}`;
}

export const adminService = {
  // Auth
  login: (payload) =>
    apiRequest('/api/admin/auth/login', { method: 'POST', body: payload }),
  logout: () => apiRequest('/api/admin/auth/logout', { method: 'POST' }),
  forgotPassword: (email) =>
    apiRequest('/api/admin/auth/forgot-password', {
      method: 'POST',
      body: { email },
    }),
  getMe: () => apiRequest('/api/admin/auth/me'),

  // Dashboard & Reports
  getDashboard: (period = 'monthly') =>
    withQuery('/api/admin/dashboard', { period }) &&
    apiRequest(withQuery('/api/admin/dashboard', { period })),
  getReports: (params = {}) => apiRequest(withQuery('/api/admin/reports', params)),

  // Notifications
  getNotifications: (category = 'all') =>
    apiRequest(withQuery('/api/admin/notifications', { category })),
  markNotificationRead: (id) =>
    apiRequest(`/api/admin/notifications/${id}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () =>
    apiRequest('/api/admin/notifications/read-all', { method: 'PATCH' }),

  // Products
  getProducts: (params = {}) =>
    apiRequest(withQuery('/api/admin/products', params)),
  getProductDetail: (id) => apiRequest(`/api/admin/products/${id}`),
  createProduct: (payload) =>
    apiRequest('/api/admin/products', { method: 'POST', body: payload }),
  updateProduct: (id, payload) =>
    apiRequest(`/api/admin/products/${id}`, { method: 'PUT', body: payload }),
  deleteProduct: (id) =>
    apiRequest(`/api/admin/products/${id}`, { method: 'DELETE' }),
  createVariant: (productId, payload) =>
    apiRequest(`/api/admin/products/${productId}/variants`, {
      method: 'POST',
      body: payload,
    }),
  updateVariant: (variantId, payload) =>
    apiRequest(`/api/admin/variants/${variantId}`, {
      method: 'PUT',
      body: payload,
    }),
  deleteVariant: (variantId) =>
    apiRequest(`/api/admin/variants/${variantId}`, { method: 'DELETE' }),

  // Inventory & Stock Movements
  getInventory: (params = {}) =>
    apiRequest(withQuery('/api/admin/inventory', params)),
  restock: (payload) =>
    apiRequest('/api/admin/inventory/restock', { method: 'POST', body: payload }),
  adjustStock: (payload) =>
    apiRequest('/api/admin/inventory/adjust', { method: 'POST', body: payload }),
  getStockMovements: (params = {}) =>
    apiRequest(withQuery('/api/admin/inventory/movements', params)),

  // Orders & Payments
  getOrders: (params = {}) => apiRequest(withQuery('/api/admin/orders', params)),
  getOrderDetail: (orderNumber) =>
    apiRequest(`/api/admin/orders/${encodeURIComponent(orderNumber)}`),
  updateOrderStatus: (orderNumber, payload) =>
    apiRequest(`/api/admin/orders/${encodeURIComponent(orderNumber)}/status`, {
      method: 'PATCH',
      body: payload,
    }),

  getPayments: (params = {}) =>
    apiRequest(withQuery('/api/admin/payments', params)),
  reconcilePayment: (orderNumber, payload) =>
    apiRequest(`/api/admin/payments/${encodeURIComponent(orderNumber)}`, {
      method: 'PATCH',
      body: payload,
    }),

  // Customers
  getCustomers: (params = {}) =>
    apiRequest(withQuery('/api/admin/customers', params)),
  getCustomerDetail: (id) => apiRequest(`/api/admin/customers/${id}`),
  updateCustomerStatus: (id, accountStatus) =>
    apiRequest(`/api/admin/customers/${id}/status`, {
      method: 'PATCH',
      body: { accountStatus },
    }),

  // CMS, Categories, Collections, Promotions, Media, Reviews
  getCategories: () => apiRequest('/api/admin/categories'),
  createCategory: (payload) =>
    apiRequest('/api/admin/categories', { method: 'POST', body: payload }),
  updateCategory: (id, payload) =>
    apiRequest(`/api/admin/categories/${id}`, { method: 'PUT', body: payload }),

  getCollections: () => apiRequest('/api/admin/collections'),
  createCollection: (payload) =>
    apiRequest('/api/admin/collections', { method: 'POST', body: payload }),
  updateCollection: (id, payload) =>
    apiRequest(`/api/admin/collections/${id}`, { method: 'PUT', body: payload }),

  getCms: () => apiRequest('/api/admin/cms'),
  updateCmsSection: (sectionKey, payload) =>
    apiRequest(`/api/admin/cms/${encodeURIComponent(sectionKey)}`, {
      method: 'PUT',
      body: payload,
    }),

  getPromotions: () => apiRequest('/api/admin/promotions'),
  createPromotion: (payload) =>
    apiRequest('/api/admin/promotions', { method: 'POST', body: payload }),
  togglePromotion: (id) =>
    apiRequest(`/api/admin/promotions/${id}/toggle`, { method: 'PATCH' }),
  deletePromotion: (id) =>
    apiRequest(`/api/admin/promotions/${id}`, { method: 'DELETE' }),

  getMedia: (folder = 'all') =>
    apiRequest(withQuery('/api/admin/media', { folder })),
  uploadMedia: (payload) =>
    apiRequest('/api/admin/media/upload', { method: 'POST', body: payload }),
  deleteMedia: (id) =>
    apiRequest(`/api/admin/media/${id}`, { method: 'DELETE' }),

  getReviews: (status = 'all') =>
    apiRequest(withQuery('/api/admin/reviews', { status })),
  moderateReview: (id, moderationStatus) =>
    apiRequest(`/api/admin/reviews/${id}`, {
      method: 'PATCH',
      body: { moderationStatus },
    }),

  // Support Tickets
  getSupportTickets: (params = {}) =>
    apiRequest(withQuery('/api/admin/support', params)),
  updateSupportTicket: (id, payload) =>
    apiRequest(`/api/admin/support/${id}`, { method: 'PATCH', body: payload }),

  // Administration
  getStaff: () => apiRequest('/api/admin/staff'),
  createStaff: (payload) =>
    apiRequest('/api/admin/staff', { method: 'POST', body: payload }),
  updateStaff: (id, payload) =>
    apiRequest(`/api/admin/staff/${id}`, { method: 'PATCH', body: payload }),

  getAuditLogs: (params = {}) =>
    apiRequest(withQuery('/api/admin/audit-logs', params)),
  getSettings: () => apiRequest('/api/admin/settings'),
  updateSettings: (settings) =>
    apiRequest('/api/admin/settings', { method: 'PUT', body: { settings } }),
};
