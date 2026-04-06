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

  addClipToTimeline: async (projectId, scene, generation) => {
    // Fetch current timeline state
    let timeline;
    try {
      timeline = await timelineApi.getTimeline(projectId);
    } catch {
      // No timeline yet — use empty default
      timeline = {
        state: {
          tracks: { video: [], audio_veo: [], audio_music: [], audio_voiceover: [], audio_sfx: [] },
          subtitles: { enabled: false, burn_in: false, entries: [] },
          color: [],
          export_settings: { format: 'mp4', resolution: '1080p', aspect_ratio: '16:9', frame_rate: 24, quality: 18 },
        },
      };
    }

    const edl = timeline.state || timeline;
    const videoTrack = edl.tracks?.video || [];

    // Calculate start position: append after last clip
    const lastEnd = videoTrack.reduce((max, clip) => Math.max(max, clip.end || 0), 0);
    const duration = scene.duration_estimate || 8; // default 8s for Veo clips

    const newClip = {
      id: `clip-${generation.id}`,
      scene_id: scene.id,
      generation_id: generation.id,
      start: lastEnd,
      end: lastEnd + duration,
      trim_in: 0,
      trim_out: 0,
      video_url: `/api/generations/${generation.id}/video`,
      transition: { type: 'cut', duration: 0 },
      volume_keyframes: [],
    };

    const updatedEdl = {
      ...edl,
      tracks: {
        ...edl.tracks,
        video: [...videoTrack, newClip],
      },
    };

    await timelineApi.saveTimeline(projectId, updatedEdl);
    return newClip;
  },
};
