const API_BASE = '/api';

async function request(url, options = {}) {
  const res = await fetch(`${API_BASE}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message || 'Failed');
  return json.data;
}

export const assemblyApi = {
  assemble: (projectId, settings) => request(`/projects/${projectId}/assemble`, {
    method: 'POST',
    body: JSON.stringify(settings),
  }),
  getStatus: (id) => request(`/assemblies/${id}/status`),
  listVersions: (projectId) => request(`/projects/${projectId}/assemblies`),
  delete: (id) => request(`/assemblies/${id}`, { method: 'DELETE' }),
  getDownloadUrl: (id) => `${API_BASE}/assemblies/${id}/download`,
  getSubtitlesUrl: (id) => `${API_BASE}/assemblies/${id}/subtitles`,
};
