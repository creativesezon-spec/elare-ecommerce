import { apiRequest } from './apiClient';

export const productService = {
  getSiteConfig: () => apiRequest('/api/site-config'),
  getCategories: () => apiRequest('/api/categories'),
  getProducts: (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '') {
        query.set(key, String(val));
      }
    });
    const qs = query.toString();
    return apiRequest(`/api/products${qs ? `?${qs}` : ''}`);
  },
  getProductBySlug: (slug) =>
    apiRequest(`/api/products/${encodeURIComponent(slug)}`),
  recordView: (slug) =>
    apiRequest(`/api/products/${encodeURIComponent(slug)}/view`, {
      method: 'POST',
    }),
  addReview: (slug, payload) =>
    apiRequest(`/api/products/${encodeURIComponent(slug)}/reviews`, {
      method: 'POST',
      body: payload,
    }),
  getWishlist: () => apiRequest('/api/account/wishlist'),
  toggleWishlist: (productId, variantInfo = {}) =>
    apiRequest(`/api/account/wishlist/${productId}`, {
      method: 'POST',
      body: variantInfo,
    }),
};
