import { apiRequest } from './apiClient';

export const customerService = {
  getRecentlyViewed: () => apiRequest('/api/account/recently-viewed'),
  getRecommendations: () => apiRequest('/api/account/recommendations'),

  getAddresses: () => apiRequest('/api/account/addresses'),
  addAddress: (payload) =>
    apiRequest('/api/account/addresses', { method: 'POST', body: payload }),
  updateAddress: (id, payload) =>
    apiRequest(`/api/account/addresses/${id}`, {
      method: 'PATCH',
      body: payload,
    }),
  deleteAddress: (id) =>
    apiRequest(`/api/account/addresses/${id}`, { method: 'DELETE' }),
  setDefaultAddress: (id) =>
    apiRequest(`/api/account/addresses/${id}/default`, { method: 'POST' }),

  getMyReviews: () => apiRequest('/api/account/reviews'),
  editReview: (reviewId, payload) =>
    apiRequest(`/api/account/reviews/${reviewId}`, {
      method: 'PATCH',
      body: payload,
    }),
  deleteReview: (reviewId) =>
    apiRequest(`/api/account/reviews/${reviewId}`, { method: 'DELETE' }),

  getNotifications: () => apiRequest('/api/account/notifications'),
  markNotificationRead: (id) =>
    apiRequest(`/api/account/notifications/${id}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () =>
    apiRequest('/api/account/notifications/read-all', { method: 'POST' }),
  deleteNotification: (id) =>
    apiRequest(`/api/account/notifications/${id}`, { method: 'DELETE' }),

  updateProfile: (payload) =>
    apiRequest('/api/account/profile', { method: 'PATCH', body: payload }),
  changePassword: (payload) =>
    apiRequest('/api/account/change-password', { method: 'POST', body: payload }),
  changeEmail: (payload) =>
    apiRequest('/api/account/change-email', { method: 'POST', body: payload }),
};
