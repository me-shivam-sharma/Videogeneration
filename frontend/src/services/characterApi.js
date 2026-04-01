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

export const characterApi = {
  list: (projectId) => request(`/projects/${projectId}/characters`),
  get: (id) => request(`/characters/${id}`),
  create: (projectId, data) => request(`/projects/${projectId}/characters`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  update: (id, data) => request(`/characters/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  delete: (id) => request(`/characters/${id}`, { method: 'DELETE' }),
  setSceneCharacters: (sceneId, characterIds) => request(`/scenes/${sceneId}/characters`, {
    method: 'PUT',
    body: JSON.stringify({ character_ids: characterIds }),
  }),
};
