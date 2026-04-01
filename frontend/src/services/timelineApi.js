const API_BASE = '/api';

async function request(url, options = {}) {
  const res = await fetch(`${API_BASE}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message || 'Request failed');
  return json.data;
}

export const timelineApi = {
  getTimeline: (projectId) => request(`/projects/${projectId}/timeline`),
  saveTimeline: (projectId, state) => request(`/projects/${projectId}/timeline`, {
    method: 'PUT',
    body: JSON.stringify({ state }),
  }),
  listVersions: (projectId) => request(`/projects/${projectId}/timeline/versions`),
  getVersion: (projectId, version) => request(`/projects/${projectId}/timeline/versions/${version}`),
  exportEdl: (projectId) => `${API_BASE}/projects/${projectId}/export-edl`,
  importEdl: (projectId, state) => request(`/projects/${projectId}/import-edl`, {
    method: 'POST',
    body: JSON.stringify(state),
  }),
};
