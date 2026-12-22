import { apiFetch } from './apiClient.js';

export const knowledgeApi = {
  list: (params = {}) => {
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== ''));
    const queryString = query.toString();
    return apiFetch(`/knowledge${queryString ? `?${queryString}` : ''}`);
  },
  get: (id) => apiFetch(`/knowledge/${id}`),
  create: (payload) => apiFetch('/knowledge', { method: 'POST', body: JSON.stringify(payload) }),
  update: (id, payload) => apiFetch(`/knowledge/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  publish: (id) => apiFetch(`/knowledge/${id}/publish`, { method: 'POST', body: JSON.stringify({}) }),
  archive: (id) => apiFetch(`/knowledge/${id}/archive`, { method: 'POST', body: JSON.stringify({}) }),
  copilot: (ticketId, question) => apiFetch(`/copilot/tickets/${ticketId}`, { method: 'POST', body: JSON.stringify({ question }) }),
};
