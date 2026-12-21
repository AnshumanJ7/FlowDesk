import { apiFetch } from './apiClient.js';

export const aiApi = {
  getMetrics: () => apiFetch('/ai/metrics'),
  labelEvaluation: (classificationId, expectedCategoryId) => apiFetch(`/ai/evaluations/${classificationId}`, { method: 'PUT', body: JSON.stringify({ expectedCategoryId }) }),
};

export const slaApi = {
  getPolicies: () => apiFetch('/sla/policies'),
  updatePolicy: (priority, payload) => apiFetch(`/sla/policies/${priority}`, { method: 'PUT', body: JSON.stringify(payload) }),
};
