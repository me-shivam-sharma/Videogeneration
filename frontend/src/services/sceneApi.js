import { analyzeStory, segmentStory, listScenes, updateScene } from './api'

const BASE = '/api'

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  })
  const json = await res.json()
  if (!res.ok) throw json.error || { message: 'Request failed', status: res.status }
  return json.data
}

export const sceneApi = {
  analyze: (projectId) => analyzeStory(projectId),
  segment: (projectId) => segmentStory(projectId),
  list: (projectId) => listScenes(projectId),
  update: (id, data) => updateScene(id, data),
  reorder: (projectId, sceneIds) => request(`/projects/${projectId}/scenes/reorder`, {
    method: 'PUT',
    body: JSON.stringify({ scene_ids: sceneIds }),
  }),
  split: (sceneId, splitAt) => request(`/scenes/${sceneId}/split`, {
    method: 'POST',
    body: JSON.stringify({ split_at: splitAt }),
  }),
  merge: (sceneId, targetSceneId) => request(`/scenes/${sceneId}/merge`, {
    method: 'POST',
    body: JSON.stringify({ target_scene_id: targetSceneId }),
  }),
}

