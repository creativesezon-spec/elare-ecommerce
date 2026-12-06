import { apiRequest } from './apiClient';

export const cartService = {
  getCart: () => apiRequest('/api/cart'),
  addItem: (payload) =>
    apiRequest('/api/cart', { method: 'POST', body: payload }),
  updateItem: (itemId, quantity) =>
    apiRequest(`/api/cart/${itemId}`, {
      method: 'PATCH',
      body: { quantity },
    }),
  removeItem: (itemId) =>
    apiRequest(`/api/cart/${itemId}`, { method: 'DELETE' }),
  mergeGuestCart: (items) =>
    apiRequest('/api/cart/merge', { method: 'POST', body: { items } }),
  clearCart: () => apiRequest('/api/cart', { method: 'DELETE' }),
};
