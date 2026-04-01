import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { timelineApi } from '../services/timelineApi'
import { generationApi } from '../services/generationApi'
import { TimelineProvider, useTimeline } from '../components/timeline/TimelineContext'
import TimelineCanvas from '../components/timeline/TimelineCanvas'
import TransportControls from '../components/timeline/TransportControls'
import InspectorPanel from '../components/timeline/InspectorPanel'
import PreviewPanel from '../components/timeline/PreviewPanel'

function TimelinePageInner() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { dispatch } = useTimeline()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  // Map of scene_id → video URL, populated by fetching generation status
  const [videoUrlMap, setVideoUrlMap] = useState({})

  useEffect(() => {
    async function load() {
      try {
        const data = await timelineApi.getTimeline(id)
        if (data) dispatch({ type: 'LOAD_STATE', payload: data })
      } catch (err) {
        // Non-fatal — timeline may not exist yet for this project
        setError(err.message || 'Failed to load timeline')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [id, dispatch])

  // Fetch generation data to build scene_id → video URL mapping for the preview
  useEffect(() => {
    if (!id) return
    async function loadGenerations() {
      try {
        const generations = await generationApi.batchStatus(id)
        if (!generations) return
        // Build { [scene_id]: video_url } from the latest approved/completed generation per scene
        const map = {}
        const list = Array.isArray(generations) ? generations : Object.values(generations)
        list.forEach((gen) => {
          if (gen.scene_id && gen.video_url) {
            // Prefer completed/approved generations; last write wins for same scene
            if (!map[gen.scene_id] || gen.status === 'approved' || gen.status === 'completed') {
              map[gen.scene_id] = gen.video_url
            }
          }
        })
        setVideoUrlMap(map)
      } catch (_err) {
        // Non-fatal — preview will show placeholder
      }
    }
    loadGenerations()
  }, [id])

  return (
    <div className="flex flex-col bg-gray-950 text-white" style={{ height: 'calc(100vh - 73px)' }}>

      {/* Top bar: Transport Controls — 48px fixed */}
      <div className="shrink-0 relative">
        <TransportControls />
        {/* Navigation shortcuts — overlaid at right edge */}
        <div className="absolute right-3 top-0 h-full flex items-center gap-2 pointer-events-none">
          <button
            onClick={() => navigate(`/project/${id}/generate`)}
            className="border border-gray-600 hover:border-gray-400 px-3 py-1 rounded text-xs text-gray-300 hover:text-white transition pointer-events-auto"
          >
            &larr; Generate
          </button>
          <button
            onClick={() => navigate(`/project/${id}/export`)}
            className="bg-blue-600 hover:bg-blue-700 px-3 py-1 rounded text-xs text-white font-medium transition pointer-events-auto"
          >
            Export &rarr;
          </button>
        </div>
      </div>

      {/* Middle zone: Preview (left 40%) + Inspector (right 60%) — ~300px height */}
      <div className="flex shrink-0 border-b border-gray-700" style={{ height: '300px' }}>
        {/* Preview Panel */}
        <div className="flex flex-col bg-black border-r border-gray-700 overflow-hidden" style={{ width: '40%' }}>
          <div className="px-3 py-2 border-b border-gray-700 bg-gray-900 shrink-0">
            <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Preview</span>
          </div>
          <div className="flex-1 min-h-0">
            {loading ? (
              <div className="w-full h-full flex items-center justify-center">
                <p className="text-gray-500 text-sm">Loading...</p>
              </div>
            ) : (
              <PreviewPanel videoUrlMap={videoUrlMap} />
            )}
          </div>
        </div>

        {/* Inspector Panel */}
        <div className="flex flex-col bg-gray-900" style={{ width: '60%' }}>
          {loading ? (
            <div className="flex-1 flex items-center justify-center">
              <p className="text-gray-500 text-sm">Loading...</p>
            </div>
          ) : error ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center space-y-2 px-6">
                <p className="text-yellow-400 text-sm">{error}</p>
                <p className="text-gray-500 text-xs">Timeline will be created when you add clips.</p>
              </div>
            </div>
          ) : (
            <InspectorPanel />
          )}
        </div>
      </div>

      {/* Bottom zone: Timeline Canvas — fills remaining height, min 300px */}
      <div className="flex flex-1 min-h-0 relative" style={{ minHeight: '300px' }}>
        {/* ToolBar overlay — bottom-left corner */}
        <div className="absolute bottom-4 left-4 z-10 flex flex-col gap-1">
          <div className="bg-gray-900 border border-gray-700 rounded p-1 flex flex-col gap-1">
            <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider px-1 pb-1 border-b border-gray-700">Tools</span>
            <div className="w-8 h-8 rounded bg-gray-800 border border-gray-700 hover:border-gray-500 flex items-center justify-center text-gray-400 text-xs cursor-pointer" title="Select">S</div>
            <div className="w-8 h-8 rounded bg-gray-800 border border-gray-700 hover:border-gray-500 flex items-center justify-center text-gray-400 text-xs cursor-pointer" title="Razor">R</div>
            <div className="w-8 h-8 rounded bg-gray-800 border border-gray-700 hover:border-gray-500 flex items-center justify-center text-gray-400 text-xs cursor-pointer" title="Hand">H</div>
          </div>
          <span className="text-xs text-gray-600 text-center">ToolBar</span>
        </div>

        {/* Timeline Canvas content */}
        <div className="flex-1 flex flex-col bg-gray-950 min-w-0">
          <div className="px-3 py-2 border-b border-gray-700 bg-gray-900 shrink-0">
            <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Timeline Canvas</span>
          </div>
          <div className="flex-1 min-h-0">
            {loading ? (
              <div className="flex items-center justify-center h-full">
                <p className="text-gray-500 text-sm">Loading timeline...</p>
              </div>
            ) : (
              <TimelineCanvas />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default function TimelinePage() {
  const { id } = useParams()
  return (
    <TimelineProvider projectId={id}>
      <TimelinePageInner />
    </TimelineProvider>
  )
}
