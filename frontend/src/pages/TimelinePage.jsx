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
import MediaBin from '../components/timeline/MediaBin'
import { useKeyboardShortcuts } from '../components/timeline/useKeyboardShortcuts'

// ─── RenderButton ─────────────────────────────────────────────────────────────
// Render status lifecycle: idle | pending | rendering | complete | error

function RenderButton({ projectId }) {
  const { edlState } = useTimeline()
  const [renderStatus, setRenderStatus] = useState('idle')
  const [renderError, setRenderError] = useState(null)
  const [assemblyId, setAssemblyId] = useState(null)
  const [downloadUrl, setDownloadUrl] = useState(null)
  const pollTimerRef = useRef(null)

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
      } catch (err) {
        clearInterval(pollTimerRef.current)
        setRenderStatus('error')
        setRenderError(err.message)
      }
    }, 3000)
  }, [])

  useEffect(() => () => { if (pollTimerRef.current) clearInterval(pollTimerRef.current) }, [])

  const handleRender = useCallback(async () => {
    if (renderStatus === 'rendering' || renderStatus === 'pending') return
    setRenderStatus('pending')
    setRenderError(null)
    setDownloadUrl(null)
    try {
      await timelineApi.saveTimeline(projectId, edlState)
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

  const handleRetry = useCallback(() => {
    setRenderStatus('idle')
    setRenderError(null)
    setAssemblyId(null)
    setDownloadUrl(null)
  }, [])

  if (renderStatus === 'idle') {
    return (
      <button
        onClick={handleRender}
        className="flex items-center gap-1.5 text-xs font-medium px-3 py-1 rounded bg-red-600 hover:bg-red-500 text-white transition-colors shrink-0"
      >
        <span className="text-xs">&#9654;</span> Render
      </button>
    )
  }
  if (renderStatus === 'pending') {
    return <span className="text-xs text-yellow-400 px-2 animate-pulse shrink-0">Starting...</span>
  }
  if (renderStatus === 'rendering') {
    return <span className="text-xs text-blue-400 px-2 animate-pulse shrink-0">Rendering...</span>
  }
  if (renderStatus === 'complete') {
    return (
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="text-xs text-green-400">Done</span>
        {downloadUrl && (
          <a href={downloadUrl} download className="text-xs text-white bg-green-700 hover:bg-green-600 px-2 py-0.5 rounded transition-colors">
            Download
          </a>
        )}
        <button onClick={handleRetry} className="text-xs text-gray-400 hover:text-white px-2 py-0.5 rounded bg-gray-800 hover:bg-gray-700 transition-colors">
          Re-render
        </button>
      </div>
    )
  }
  if (renderStatus === 'error') {
    return (
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="text-xs text-red-400 max-w-xs truncate">Error: {renderError}</span>
        <button onClick={handleRetry} className="text-xs text-white bg-red-800 hover:bg-red-700 px-2 py-0.5 rounded transition-colors">
          Retry
        </button>
      </div>
    )
  }
  return null
}

// ─── ActionStrip ──────────────────────────────────────────────────────────────
// Thin bar between the upper 3-panel zone and the timeline. Houses render +
// EDL + history actions. Height: 32px.

function ActionStrip({ projectId }) {
  const { dispatch } = useTimeline()
  const navigate = useNavigate()
  const importInputRef = useRef(null)

  // Version history
  const [versions, setVersions]     = useState([])
  const [versionsLoading, setVL]    = useState(false)
  const [versionsOpen, setVO]       = useState(false)

  useEffect(() => {
    if (!versionsOpen || !projectId) return
    setVL(true)
    timelineApi.listVersions(projectId)
      .then((data) => setVersions(Array.isArray(data) ? data : []))
      .catch(() => setVersions([]))
      .finally(() => setVL(false))
  }, [versionsOpen, projectId])

  const handleExportEdl = useCallback(() => {
    const url = timelineApi.exportEdl(projectId)
    const a = document.createElement('a')
    a.href = url
    a.download = `timeline-${projectId}.json`
    a.click()
  }, [projectId])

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
    e.target.value = ''
  }, [projectId, dispatch])

  const handleLoadVersion = useCallback(async (version) => {
    setVO(false)
    try {
      const data = await timelineApi.getVersion(projectId, version)
      const state = data?.state || data
      if (state) dispatch({ type: 'LOAD_STATE', payload: state })
    } catch (err) {
      alert(`Failed to load version: ${err.message}`)
    }
  }, [projectId, dispatch])

  function fmtVersion(v) {
    const num = v.version ?? v.id ?? '?'
    const ds  = v.created_at ? new Date(v.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''
    return `v${num}${ds ? ` (${ds})` : ''}`
  }

  const btnCls = 'text-xs text-gray-400 hover:text-white px-2 py-0.5 rounded bg-transparent hover:bg-gray-800 border border-transparent hover:border-gray-700 transition-colors shrink-0'

  return (
    <div className="flex items-center gap-1.5 px-3 bg-gray-900/80 border-b border-gray-700/60 shrink-0" style={{ height: '32px' }}>
      {/* Render */}
      <RenderButton projectId={projectId} />

      <div className="w-px h-3.5 bg-gray-700 mx-0.5 shrink-0" />

      {/* EDL export / import */}
      <button onClick={handleExportEdl} className={btnCls}>Export EDL</button>
      <button onClick={() => importInputRef.current?.click()} className={btnCls}>Import EDL</button>
      <input ref={importInputRef} type="file" accept=".json,application/json" className="hidden" onChange={handleImportEdlFile} />

      <div className="w-px h-3.5 bg-gray-700 mx-0.5 shrink-0" />

      {/* Version history */}
      <div className="relative shrink-0">
        <button onClick={() => setVO((o) => !o)} className={btnCls + ' flex items-center gap-1'}>
          History <span className="text-gray-600 text-xs">{versionsOpen ? '▴' : '▾'}</span>
        </button>
        {versionsOpen && (
          <div className="absolute bottom-full left-0 mb-1 z-50 bg-gray-900 border border-gray-700 rounded shadow-xl min-w-40 max-h-56 overflow-y-auto">
            {versionsLoading ? (
              <div className="px-3 py-2 text-xs text-gray-500">Loading...</div>
            ) : versions.length === 0 ? (
              <div className="px-3 py-2 text-xs text-gray-500">No saved versions</div>
            ) : (
              versions.map((v) => (
                <button
                  key={v.version ?? v.id}
                  onClick={() => handleLoadVersion(v.version ?? v.id)}
                  className="w-full text-left px-3 py-1.5 text-xs text-gray-300 hover:bg-gray-800 hover:text-white transition-colors"
                >
                  {fmtVersion(v)}
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Spacer */}
      <div className="flex-1" />

      {/* Navigation */}
      <button
        onClick={() => navigate(`/project/${projectId}/export`)}
        className="text-xs text-white font-medium px-2.5 py-0.5 rounded bg-blue-700 hover:bg-blue-600 transition-colors shrink-0"
      >
        Export &rarr;
      </button>
    </div>
  )
}

// ─── TimelinePageInner ────────────────────────────────────────────────────────

function TimelinePageInner() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { dispatch, edlState } = useTimeline()

  useKeyboardShortcuts(id)

  const [loading, setLoading]       = useState(true)
  const [error, setError]           = useState(null)
  const [videoUrlMap, setVideoUrlMap] = useState({})

  // Load timeline EDL
  useEffect(() => {
    async function load() {
      try {
        const data = await timelineApi.getTimeline(id)
        if (data) dispatch({ type: 'LOAD_STATE', payload: data })
      } catch (err) {
        setError(err.message || 'Failed to load timeline')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [id, dispatch])

  // Build scene_id → video URL map from generation status
  useEffect(() => {
    if (!id) return
    generationApi.batchStatus(id)
      .then((generations) => {
        if (!generations) return
        const map = {}
        const list = Array.isArray(generations) ? generations : Object.values(generations)
        list.forEach((gen) => {
          if (gen.scene_id && (gen.video_url || gen.id)) {
            if (!map[gen.scene_id] || gen.status === 'approved' || gen.status === 'completed') {
              map[gen.scene_id] = `/api/generations/${gen.id}/video`
            }
          }
        })
        setVideoUrlMap(map)
      })
      .catch(() => {}) // non-fatal
  }, [id])

  // ── Nav slot for transport bar ───────────────────────────────────────────
  const navSlot = (
    <button
      onClick={() => navigate(`/project/${id}/generate`)}
      className="text-xs text-gray-400 hover:text-white px-2 py-0.5 rounded border border-gray-700/60 hover:border-gray-500 transition-colors shrink-0"
    >
      &larr; Generate
    </button>
  )

  return (
    /*
     * Full-viewport layout (minus the app nav bar).
     * Two stacked zones:
     *   [upper]  ~44vh  — Media Bin | Preview | Inspector
     *   [lower]  ~56vh  — Action strip + Transport + Timeline canvas
     */
    <div className="flex flex-col bg-gray-950 text-white overflow-hidden" style={{ height: 'calc(100vh - 73px)' }}>

      {/* ══════════════════════════════════════════════════════════════
          UPPER ZONE — 3-column layout
          Media Bin (20%) | Video Preview (55%) | Inspector (25%)
      ══════════════════════════════════════════════════════════════ */}
      <div className="flex shrink-0 border-b border-gray-700/60" style={{ height: '44%', minHeight: 220 }}>

        {/* ── Left: Media Bin ─────────────────────────────────────── */}
        <div
          className="shrink-0 border-r border-gray-700/60 overflow-hidden"
          style={{ width: '20%', minWidth: 200 }}
        >
          <MediaBin
            projectId={id}
            videoUrlMap={videoUrlMap}
            edlState={edlState}
          />
        </div>

        {/* ── Center: Video Preview ───────────────────────────────── */}
        <div className="flex-1 min-w-0 bg-black overflow-hidden">
          {loading ? (
            <div className="w-full h-full flex items-center justify-center">
              <span className="text-xs text-gray-600">Loading...</span>
            </div>
          ) : (
            <PreviewPanel videoUrlMap={videoUrlMap} />
          )}
        </div>

        {/* ── Right: Inspector ────────────────────────────────────── */}
        <div
          className="shrink-0 border-l border-gray-700/60 overflow-hidden"
          style={{ width: '25%', minWidth: 220 }}
        >
          {loading ? (
            <div className="w-full h-full flex items-center justify-center">
              <span className="text-xs text-gray-600">Loading...</span>
            </div>
          ) : error ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 px-4 text-center">
              <span className="text-xs text-yellow-500">{error}</span>
              <span className="text-xs text-gray-600">Timeline will be created when you add clips.</span>
            </div>
          ) : (
            <InspectorPanel />
          )}
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════
          LOWER ZONE — Action strip + Transport bar + Canvas
      ══════════════════════════════════════════════════════════════ */}
      <div className="flex flex-col flex-1 min-h-0">

        {/* Action strip: Render | EDL | History | Export */}
        <ActionStrip projectId={id} />

        {/* Transport bar: playback + timecode + tools + zoom + nav */}
        <TransportControls rightSlot={navSlot} />

        {/* Timeline canvas — fills remaining space */}
        <div className="flex-1 min-h-0">
          {loading ? (
            <div className="flex items-center justify-center h-full">
              <span className="text-xs text-gray-600">Loading timeline...</span>
            </div>
          ) : (
            <TimelineCanvas />
          )}
        </div>
      </div>
    </div>
  )
}

// ─── TimelinePage ─────────────────────────────────────────────────────────────

export default function TimelinePage() {
  const { id } = useParams()
  return (
    <TimelineProvider projectId={id}>
      <TimelinePageInner />
    </TimelineProvider>
  )
}
