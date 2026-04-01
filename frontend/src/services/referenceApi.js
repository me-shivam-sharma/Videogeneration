const API_BASE = '/api';

export const referenceApi = {
  list: async (projectId) => {
    const res = await fetch(`${API_BASE}/projects/${projectId}/references`);
    const json = await res.json();
    if (!res.ok) throw new Error(json.error?.message || 'Failed');
    return json.data;
  },
  upload: async (projectId, file, description) => {
    const form = new FormData();
    form.append('file', file);
    if (description) form.append('description', description);
    const res = await fetch(`${API_BASE}/projects/${projectId}/references`, { method: 'POST', body: form });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error?.message || 'Failed');
    return json.data;
  },
  delete: async (id) => {
    const res = await fetch(`${API_BASE}/references/${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error?.message || 'Failed');
    return json.data;
  },
};
