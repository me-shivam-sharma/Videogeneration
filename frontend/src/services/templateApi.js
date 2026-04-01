const API_BASE = '/api'

async function request(url, options = {}) {
  const res = await fetch(`${API_BASE}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  const json = await res.json()
  if (!res.ok) throw new Error(json.error?.message || 'Request failed')
  return json.data
}

export const templateApi = {
  list: (params = {}) => {
    const query = new URLSearchParams()
    if (params.category) query.set('category', params.category)
    if (params.tags) query.set('tags', params.tags)
    if (params.project_id) query.set('project_id', params.project_id)
    return request(`/prompt-templates?${query}`)
  },
  create: (projectId, data) => request(`/projects/${projectId}/prompt-templates`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  delete: (id) => request(`/prompt-templates/${id}`, { method: 'DELETE' }),
}
