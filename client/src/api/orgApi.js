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

export const orgApi = {
  listTeams: () => apiFetch('/teams'),
  createTeam: (payload) =>
    apiFetch('/teams', { method: 'POST', body: JSON.stringify(payload) }),
  updateTeam: (id, payload) =>
    apiFetch(`/teams/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  listCategories: (includeInactive = false) =>
    apiFetch(`/categories${includeInactive ? '?includeInactive=true' : ''}`),
  createCategory: (payload) =>
    apiFetch('/categories', { method: 'POST', body: JSON.stringify(payload) }),
  updateCategory: (id, payload) =>
    apiFetch(`/categories/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  listUsers: (params) => apiFetch(`/users${toQueryString(params)}`),
  createUser: (payload) =>
    apiFetch('/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (id, payload) =>
    apiFetch(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  listActiveAgents: (teamId) =>
    apiFetch(`/users/agents${teamId ? `?teamId=${teamId}` : ''}`),
};
