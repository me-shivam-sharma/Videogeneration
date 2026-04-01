const API_BASE = '/api';

export const audioApi = {
  list: async (projectId) => {
    const res = await fetch(`${API_BASE}/projects/${projectId}/audio`);
    const json = await res.json();
    if (!res.ok) throw new Error(json.error?.message || 'Failed');
    return json.data;
  },
  upload: async (projectId, file, trackType, displayName) => {
    const form = new FormData();
    form.append('file', file);
    form.append('track_type', trackType);
    form.append('display_name', displayName || file.name);
    const res = await fetch(`${API_BASE}/projects/${projectId}/audio`, { method: 'POST', body: form });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error?.message || 'Failed');
    return json.data;
  },
  update: async (id, data) => {
    const res = await fetch(`${API_BASE}/audio/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error?.message || 'Failed');
    return json.data;
  },
  delete: async (id) => {
    const res = await fetch(`${API_BASE}/audio/${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error?.message || 'Failed');
    return json.data;
  },
};
