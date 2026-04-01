import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { timelineApi } from '../services/timelineApi'
import { assemblyApi } from '../services/assemblyApi'
import { generationApi } from '../services/generationApi'
import { TimelineProvider, useTimeline } from '../components/timeline/TimelineContext'
import TimelineCanvas from '../components/timeline/TimelineCanvas'
import TransportControls from '../components/timeline/TransportControls'
import InspectorPanel from '../components/timeline/InspectorPanel'
import PreviewPanel from '../components/timeline/PreviewPanel'
import { useKeyboardShortcuts } from '../components/timeline/useKeyboardShortcuts'

// ─── Render status states ───────────────────────────────────────────────────
// idle | pending | rendering | complete | error

// ─── ActionBar ──────────────────────────────────────────────────────────────

function ActionBar({ projectId }) {
  const { edlState, dispatch } = useTimeline()
  const navigate = useNavigate()
  const importInputRef = useRef(null)

  // Render state
  const [renderStatus, setRenderStatus] = useState('idle') // idle | pending | rendering | complete | error
  const [renderError, setRenderError] = useState(null)
  const [assemblyId, setAssemblyId] = useState(null)
  const [downloadUrl, setDownloadUrl] = useState(null)
  const pollTimerRef = useRef(null)

  // Version history
  const [versions, setVersions] = useState([])
  const [versionsLoading, setVersionsLoading] = useState(false)
  const [versionsOpen, setVersionsOpen] = useState(false)

  // Load version list when dropdown opens
  useEffect(() => {
    if (!versionsOpen || !projectId) return
    setVersionsLoading(true)
    timelineApi.listVersions(projectId)
      .then((data) => setVersions(Array.isArray(data) ? data : []))
      .catch(() => setVersions([]))
      .finally(() => setVersionsLoading(false))
  }, [versionsOpen, projectId])

  // Poll assembly status
  const startPolling = useCallback((id) => {
    if (pollTimerRef.current) clearInterval(pollTimerRef.current)
    pollTimerRef.current = setInterval(async () => {
      try {
        const status = await assemblyApi.getStatus(id)
        if (status?.status === 'complete' || status?.status === 'completed') {
          clearInterval(pollTimerRef.current)
          setRenderStatus('complete')
          setDownloadUrl(assemblyApi.getDownloadUrl(id))
        } else if (status?.status === 'error' || status?.status === 'failed') {
          clearInterval(pollTimerRef.current)
          setRenderStatus('error')
          setRenderError(status?.error || 'Assembly failed')
        }
        // Otherwise keep polling (status is pending/processing/rendering)
      } catch (err) {
        clearInterval(pollTimerRef.current)
        setRenderStatus('error')
        setRenderError(err.message)
      }
    }, 3000)
  }, [])

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current)
    }
  }, [])

  // ── Render ─────────────────────────────────────────────────────────────────
  const handleRender = useCallback(async () => {
    if (renderStatus === 'rendering' || renderStatus === 'pending') return
    setRenderStatus('pending')
    setRenderError(null)
    setDownloadUrl(null)
    try {
      // Save the current timeline state first so the assembler can read it
      await timelineApi.saveTimeline(projectId, edlState)
      // Kick off assembly — settings from the EDL state
      const result = await assemblyApi.assemble(projectId, edlState.export_settings)
      const id = result?.id || result?.assembly_id
      if (!id) throw new Error('No assembly ID returned')
      setAssemblyId(id)
      setRenderStatus('rendering')
      startPolling(id)
    } catch (err) {
      setRenderStatus('error')
      setRenderError(err.message || 'Render failed')
    }
  }, [projectId, edlState, renderStatus, startPolling])

  const handleRetryRender = useCallback(() => {
    setRenderStatus('idle')
    setRenderError(null)
    setAssemblyId(null)
    setDownloadUrl(null)
  }, [])

  // ── Export EDL ─────────────────────────────────────────────────────────────
  const handleExportEdl = useCallback(() => {
    const url = timelineApi.exportEdl(projectId)
    const a = document.createElement('a')
    a.href = url
    a.download = `timeline-${projectId}.json`
    a.click()
  }, [projectId])

  // ── Import EDL ─────────────────────────────────────────────────────────────
  const handleImportEdlFile = useCallback((e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = async (evt) => {
      try {
        const parsed = JSON.parse(evt.target.result)
        await timelineApi.importEdl(projectId, parsed)
        dispatch({ type: 'LOAD_STATE', payload: parsed })
      } catch (err) {
        alert(`Import failed: ${err.message}`)
      }
    }
    reader.readAsText(file)
    // Reset input so the same file can be re-imported if needed
    e.target.value = ''
  }, [projectId, dispatch])

  // ── Load version ───────────────────────────────────────────────────────────
  const handleLoadVersion = useCallback(async (version) => {
    setVersionsOpen(false)
    try {
      const data = await timelineApi.getVersion(projectId, version)
      const state = data?.state || data
      if (state) dispatch({ type: 'LOAD_STATE', payload: state })
    } catch (err) {
      alert(`Failed to load version: ${err.message}`)
    }
  }, [projectId, dispatch])

  // ── Format version label ───────────────────────────────────────────────────
  function formatVersionLabel(v) {
    const num = v.version ?? v.id ?? '?'
    const dateStr = v.created_at ? new Date(v.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''
    return `Version ${num}${dateStr ? ` (${dateStr})` : ''}`
  }

  return (
    <div className="flex items-center gap-2 px-3 py-2 bg-gray-900 border-b border-gray-700 shrink-0 flex-wrap">
      {/* ── Render button group ── */}
      {renderStatus === 'idle' && (
        <button
          onClick={handleRender}
          className="bg-red-600 hover:bg-red-700 text-white text-xs font-medium px-3 py-1.5 rounded transition"
        >
          Render Video
        </button>
      )}
      {renderStatus === 'pending' && (
        <span className="text-xs text-yellow-400 font-medium px-3 py-1.5 bg-gray-800 rounded">
          Starting render...
        </span>
      )}
      {renderStatus === 'rendering' && (
        <span className="text-xs text-blue-400 font-medium px-3 py-1.5 bg-gray-800 rounded animate-pulse">
          Rendering... (polling)
        </span>
      )}
      {renderStatus === 'complete' && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-green-400 font-medium">Render complete!</span>
          {downloadUrl && (
            <a
              href={downloadUrl}
              download
              className="text-xs bg-green-700 hover:bg-green-600 text-white px-3 py-1.5 rounded transition"
            >
              Download
            </a>
          )}
          <button
            onClick={handleRetryRender}
            className="text-xs text-gray-400 hover:text-white px-2 py-1.5 rounded bg-gray-800 hover:bg-gray-700 transition"
          >
            Re-render
          </button>
        </div>
      )}
      {renderStatus === 'error' && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-red-400">Error: {renderError}</span>
          <button
            onClick={handleRetryRender}
            className="text-xs bg-red-800 hover:bg-red-700 text-white px-3 py-1.5 rounded transition"
          >
            Retry
          </button>
        </div>
      )}

      <div className="w-px h-4 bg-gray-700 mx-1" />

      {/* ── Export EDL ── */}
      <button
        onClick={handleExportEdl}
        className="text-xs bg-gray-800 hover:bg-gray-700 border border-gray-600 hover:border-gray-500 text-gray-300 hover:text-white px-3 py-1.5 rounded transition"
      >
        Export EDL
      </button>

      {/* ── Import EDL ── */}
      <button
        onClick={() => importInputRef.current?.click()}
        className="text-xs bg-gray-800 hover:bg-gray-700 border border-gray-600 hover:border-gray-500 text-gray-300 hover:text-white px-3 py-1.5 rounded transition"
      >
        Import EDL
      </button>
      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImportEdlFile}
      />

      <div className="w-px h-4 bg-gray-700 mx-1" />

      {/* ── Version history dropdown ── */}
      <div className="relative">
        <button
          onClick={() => setVersionsOpen((o) => !o)}
          className="text-xs bg-gray-800 hover:bg-gray-700 border border-gray-600 hover:border-gray-500 text-gray-300 hover:text-white px-3 py-1.5 rounded transition flex items-center gap-1"
        >
          History
          <span className="text-gray-500">{versionsOpen ? '▲' : '▼'}</span>
        </button>
        {versionsOpen && (
          <div className="absolute top-full left-0 mt-1 z-50 bg-gray-900 border border-gray-700 rounded shadow-lg min-w-44 max-h-60 overflow-y-auto">
            {versionsLoading ? (
              <div className="px-3 py-2 text-xs text-gray-500">Loading...</div>
            ) : versions.length === 0 ? (
              <div className="px-3 py-2 text-xs text-gray-500">No saved versions</div>
            ) : (
              versions.map((v) => (
                <button
                  key={v.version ?? v.id}
                  onClick={() => handleLoadVersion(v.version ?? v.id)}
                  className="w-full text-left px-3 py-2 text-xs text-gray-300 hover:bg-gray-800 hover:text-white transition"
                >
                  {formatVersionLabel(v)}
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <div className="w-px h-4 bg-gray-700 mx-1" />

      {/* ── Go to Export ── */}
      <button
        onClick={() => navigate(`/project/${projectId}/export`)}
        className="text-xs bg-blue-700 hover:bg-blue-600 text-white font-medium px-3 py-1.5 rounded transition"
      >
        Go to Export
      </button>
    </div>
  )
}

// ─── TimelinePageInner ───────────────────────────────────────────────────────

function TimelinePageInner() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { dispatch, edlState } = useTimeline()

  // Keyboard shortcuts (NLE-style)
  useKeyboardShortcuts(id)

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

      {/* Action bar: EDL export/import, render, version history */}
      <ActionBar projectId={id} />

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
