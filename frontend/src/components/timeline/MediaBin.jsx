import { useState, useEffect } from 'react'
import { sceneApi } from '../../services/sceneApi'

// ─── Icons ─────────────────────────────────────────────────────────────────────

function PlayIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" className="w-3 h-3">
      <path d="M3 2.5l10 5.5-10 5.5V2.5z" />
    </svg>
  )
}

function VideoIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-3.5 h-3.5">
      <rect x="1" y="3" width="10" height="10" rx="1" />
      <path d="M11 6l4-2v8l-4-2V6z" />
    </svg>
  )
}

// ─── MediaBinItem ──────────────────────────────────────────────────────────────

function MediaBinItem({ scene, generation, isOnTimeline }) {
  const hasVideo = !!generation?.video_url
  const status = hasVideo ? 'ready' : (generation ? 'processing' : 'pending')

  const durationSec = scene.duration_seconds ?? scene.duration ?? null
  const durationLabel = durationSec != null ? `${Math.round(durationSec)}s` : null

  const sceneNum = scene.order ?? scene.scene_number ?? scene.index ?? '?'
  const title = scene.title || scene.name || `Scene ${sceneNum}`

  return (
    <div
      className={[
        'group relative flex items-start gap-2.5 px-2.5 py-2 rounded-lg cursor-pointer select-none transition-colors',
        isOnTimeline
          ? 'bg-[#6366F1]/5 border border-[#6366F1]/30 hover:bg-[#6366F1]/10'
          : 'bg-[#141414] border border-[#2A2A2A] hover:bg-[#1A1A1A]',
      ].join(' ')}
      title={title}
    >
      {/* Thumbnail placeholder */}
      <div
        className="shrink-0 rounded overflow-hidden flex items-center justify-center bg-[#0B0B0B] border border-[#1F1F1F]"
        style={{ width: 52, height: 30 }}
      >
        {hasVideo ? (
          <div className="w-full h-full relative flex items-center justify-center bg-[#0B0B0B]">
            <span className="text-[#666666] group-hover:text-[#A0A0A0] transition-colors">
              <PlayIcon />
            </span>
          </div>
        ) : (
          <span className="text-[#444444]">
            <VideoIcon />
          </span>
        )}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <p className="text-xs text-[#F5F5F5] font-medium leading-tight truncate">{title}</p>
        <div className="flex items-center gap-1.5 mt-0.5">
          {/* Scene number */}
          <span className="text-[#666666] text-xs">#{sceneNum}</span>

          {/* Duration badge */}
          {durationLabel && (
            <span className="text-[#A0A0A0] bg-[#222222] text-xs font-mono px-1 rounded">{durationLabel}</span>
          )}

          {/* On-timeline indicator */}
          {isOnTimeline && (
            <span className="text-[#818CF8] bg-[#6366F1]/10 text-xs px-1 rounded">on timeline</span>
          )}
        </div>
      </div>

      {/* Status dot — top-right */}
      <div
        className={[
          'absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full shrink-0',
          status === 'ready' ? 'bg-[#22C55E]' :
          status === 'processing' ? 'bg-[#EAB308] animate-pulse' :
          'bg-[#444444]',
        ].join(' ')}
        title={status === 'ready' ? 'Video ready' : status === 'processing' ? 'Processing' : 'No video yet'}
      />
    </div>
  )
}

// ─── MediaBin ─────────────────────────────────────────────────────────────────

/**
 * MediaBin — lists all project scenes as media clips.
 *
 * Props:
 *   projectId  {string}  — project UUID, used to fetch scenes
 *   videoUrlMap {object} — { [scene_id]: video_url } from the parent
 *   edlState   {object}  — EDL state so we can highlight scenes already on the timeline
 */
export default function MediaBin({ projectId, videoUrlMap = {}, edlState }) {
  const [scenes, setScenes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [filter, setFilter] = useState('')

  useEffect(() => {
    if (!projectId) return
    setLoading(true)
    sceneApi.list(projectId)
      .then((data) => {
        const list = Array.isArray(data) ? data : []
        // Sort by scene order/number
        list.sort((a, b) => {
          const na = a.order ?? a.scene_number ?? a.index ?? 0
          const nb = b.order ?? b.scene_number ?? b.index ?? 0
          return na - nb
        })
        setScenes(list)
      })
      .catch((err) => setError(err?.message || 'Failed to load scenes'))
      .finally(() => setLoading(false))
  }, [projectId])

  // Build set of scene_ids already on the video track
  const onTimelineIds = new Set(
    (edlState?.tracks?.video ?? []).map((c) => c.scene_id).filter(Boolean)
  )

  // Filtered scenes
  const query = filter.toLowerCase()
  const filteredScenes = query
    ? scenes.filter((s) => {
        const title = (s.title || s.name || '').toLowerCase()
        const num = String(s.order ?? s.scene_number ?? s.index ?? '')
        return title.includes(query) || num.includes(query)
      })
    : scenes

  return (
    <div className="flex flex-col h-full bg-[#0F0F0F] overflow-hidden">
      {/* Search / filter */}
      {scenes.length > 4 && (
        <div className="shrink-0 px-2.5 py-1.5 border-b border-[#1F1F1F]">
          <input
            type="text"
            placeholder="Filter scenes..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="w-full bg-[#0B0B0B] border border-[#2A2A2A] rounded px-2 py-1 text-xs text-[#A0A0A0] placeholder-[#444444] focus:outline-none focus:border-[#6366F1] transition-colors"
          />
        </div>
      )}

      {/* Scene list */}
      <div className="flex-1 overflow-y-auto min-h-0 p-2 space-y-1 bg-[#0F0F0F]">
        {loading && (
          <div className="flex items-center justify-center h-16">
            <span className="text-xs text-[#444444]">Loading scenes...</span>
          </div>
        )}

        {!loading && error && (
          <div className="flex items-center justify-center h-16 px-3 text-center">
            <span className="text-xs text-[#EF4444]">{error}</span>
          </div>
        )}

        {!loading && !error && filteredScenes.length === 0 && (
          <div className="flex flex-col items-center justify-center h-16 gap-1">
            <span className="text-xs text-[#444444]">
              {filter ? 'No matching scenes' : 'No scenes yet'}
            </span>
          </div>
        )}

        {!loading && !error && filteredScenes.map((scene) => {
          const sceneId = scene.id
          const generation = sceneId ? { video_url: videoUrlMap[sceneId] || null } : null
          const isOnTimeline = sceneId ? onTimelineIds.has(sceneId) : false

          return (
            <MediaBinItem
              key={sceneId || scene.order}
              scene={scene}
              generation={generation}
              isOnTimeline={isOnTimeline}
            />
          )
        })}
      </div>
    </div>
  )
}
