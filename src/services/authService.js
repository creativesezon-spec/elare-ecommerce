import { apiRequest, ensureCsrfToken } from './apiClient';

export const authService = {
  initCsrf: () => ensureCsrfToken(),
  getCurrentUser: () => apiRequest('/api/auth/me'),
  login: (payload) =>
    apiRequest('/api/auth/login', { method: 'POST', body: payload }),
  register: (payload) =>
    apiRequest('/api/auth/register', { method: 'POST', body: payload }),
  logout: () => apiRequest('/api/auth/logout', { method: 'POST' }),
  forgotPassword: (email) =>
    apiRequest('/api/auth/forgot-password', {
      method: 'POST',
      body: { email },
    }),
  resetPassword: (payload) =>
    apiRequest('/api/auth/reset-password', {
      method: 'POST',
      body: payload,
    }),
  updateProfile: (payload) =>
    apiRequest('/api/account/profile', { method: 'PATCH', body: payload }),
};
