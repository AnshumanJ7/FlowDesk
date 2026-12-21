import { apiFetch } from './apiClient.js';

function toQueryString(params = {}) {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value));
    }
  }
  const qs = searchParams.toString();
  return qs ? `?${qs}` : '';
}

export const ticketsApi = {
  getSummary: () => apiFetch('/tickets/summary'),
  list: (params) => apiFetch(`/tickets${toQueryString(params)}`),
  getById: (id) => apiFetch(`/tickets/${id}`),
  create: (payload) =>
    apiFetch('/tickets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateStatus: (id, payload) =>
    apiFetch(`/tickets/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  updatePriority: (id, payload) =>
    apiFetch(`/tickets/${id}/priority`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  updateCategory: (id, payload) =>
    apiFetch(`/tickets/${id}/category`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  reviewClassification: (id, payload) =>
    apiFetch(`/tickets/${id}/classification`, { method: 'PATCH', body: JSON.stringify(payload) }),
  retryClassification: (id) => apiFetch(`/tickets/${id}/classification/retry`, { method: 'POST', body: JSON.stringify({}) }),
  updateAssessment: (id, payload) => apiFetch(`/tickets/${id}/assessment`, { method: 'PATCH', body: JSON.stringify(payload) }),
  assign: (id, payload) =>
    apiFetch(`/tickets/${id}/assign`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  addComment: (id, payload) =>
    apiFetch(`/tickets/${id}/comments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
