import { apiRequest } from './apiClient';

export const orderService = {
  placeOrder: (payload) =>
    apiRequest('/api/orders', { method: 'POST', body: payload }),
  getMyOrders: () => apiRequest('/api/orders'),
  getOrderByNumber: (orderNumber) =>
    apiRequest(`/api/orders/${encodeURIComponent(orderNumber)}`),
  cancelOrder: (orderNumber) =>
    apiRequest(`/api/orders/${encodeURIComponent(orderNumber)}/cancel`, {
      method: 'POST',
    }),
  subscribeNewsletter: (email) =>
    apiRequest('/api/account/newsletter', { method: 'POST', body: { email } }),
  submitContact: (payload) =>
    apiRequest('/api/account/contact', { method: 'POST', body: payload }),
};
