import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { timelineApi } from '../services/timelineApi'
import { TimelineProvider, useTimeline } from '../components/timeline/TimelineContext'
import TimelineCanvas from '../components/timeline/TimelineCanvas'

function TimelinePageInner() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { dispatch } = useTimeline()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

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

  return (
    <div className="flex flex-col bg-gray-950 text-white" style={{ height: 'calc(100vh - 73px)' }}>

      {/* Top bar: Transport Controls — 48px fixed */}
      <div
        className="flex items-center justify-between px-4 border-b border-gray-700 bg-gray-900 shrink-0"
        style={{ height: '48px' }}
      >
        <div className="flex items-center gap-4">
          <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Transport</span>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded bg-gray-800 border border-gray-700 flex items-center justify-center text-gray-500 text-xs">|&lt;</div>
            <div className="w-7 h-7 rounded bg-gray-800 border border-gray-700 flex items-center justify-center text-gray-500 text-xs">&lt;</div>
            <div className="w-8 h-8 rounded-full bg-blue-600 border border-blue-500 flex items-center justify-center text-white text-xs font-bold">▶</div>
            <div className="w-7 h-7 rounded bg-gray-800 border border-gray-700 flex items-center justify-center text-gray-500 text-xs">&gt;</div>
            <div className="w-7 h-7 rounded bg-gray-800 border border-gray-700 flex items-center justify-center text-gray-500 text-xs">&gt;|</div>
          </div>
          <span className="text-sm font-mono text-gray-300 ml-2">00:00:00:00</span>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(`/project/${id}/generate`)}
            className="border border-gray-600 hover:border-gray-400 px-3 py-1 rounded text-xs text-gray-300 hover:text-white transition"
          >
            &larr; Generate
          </button>
          <button
            onClick={() => navigate(`/project/${id}/export`)}
            className="bg-blue-600 hover:bg-blue-700 px-3 py-1 rounded text-xs text-white font-medium transition"
          >
            Export &rarr;
          </button>
        </div>
      </div>

      {/* Middle zone: Preview (left 40%) + Inspector (right 60%) — ~300px height */}
      <div className="flex shrink-0 border-b border-gray-700" style={{ height: '300px' }}>
        {/* Preview Panel */}
        <div className="flex flex-col bg-gray-900 border-r border-gray-700" style={{ width: '40%' }}>
          <div className="px-3 py-2 border-b border-gray-700">
            <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Preview</span>
          </div>
          <div className="flex-1 flex items-center justify-center">
            {loading ? (
              <p className="text-gray-500 text-sm">Loading...</p>
            ) : (
              <div className="text-center space-y-2">
                <div className="w-48 h-27 rounded bg-gray-800 border border-gray-700 flex items-center justify-center" style={{ height: '108px' }}>
                  <span className="text-gray-600 text-xs">Video Preview</span>
                </div>
                <p className="text-xs text-gray-500">PreviewPanel</p>
              </div>
            )}
          </div>
        </div>

        {/* Inspector Panel */}
        <div className="flex flex-col bg-gray-900" style={{ width: '60%' }}>
          <div className="px-3 py-2 border-b border-gray-700">
            <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Inspector</span>
          </div>
          <div className="flex-1 flex items-center justify-center">
            {loading ? (
              <p className="text-gray-500 text-sm">Loading...</p>
            ) : error ? (
              <div className="text-center space-y-2 px-6">
                <p className="text-yellow-400 text-sm">{error}</p>
                <p className="text-gray-500 text-xs">Timeline will be created when you add clips.</p>
              </div>
            ) : (
              <div className="text-center space-y-2">
                <p className="text-gray-500 text-xs">InspectorPanel</p>
                <p className="text-gray-600 text-xs">Select a clip to inspect</p>
              </div>
            )}
          </div>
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
