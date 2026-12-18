import { apiFetch } from './apiClient.js';

export const authApi = {
  getMe: () => apiFetch('/auth/me'),
  login: (credentials) =>
    apiFetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    }),
  register: (payload) =>
    apiFetch('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () =>
    apiFetch('/auth/logout', {
      method: 'POST',
    }),
  updateProfile: (payload) =>
    apiFetch('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};
