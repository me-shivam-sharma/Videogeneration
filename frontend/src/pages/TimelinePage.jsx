import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ArrowLeft, Upload } from 'lucide-react'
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

// ─── Inline styles for the full-viewport NLE shell ─────────────────────────
// These use fixed positioning to break out of App.jsx's <main> wrapper
// so the editor fills 100% of the browser viewport with no padding.

const S = {
  shell: {
    position: 'fixed',
    inset: 0,
    zIndex: 50,
    display: 'flex',
    flexDirection: 'column',
    background: '#0B0B0B',
    color: '#F5F5F5',
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
    fontSize: '12px',
    overflow: 'hidden',
  },
  topBar: {
    height: 40,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0 12px',
    background: '#0B0B0B',
    borderBottom: '1px solid #1F1F1F',
    flexShrink: 0,
  },
  mainArea: {
    display: 'flex',
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
  },
  leftPanel: {
    width: 220,
    flexShrink: 0,
    borderRight: '1px solid #1F1F1F',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    background: '#0F0F0F',
  },
  centerPanel: {
    flex: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    background: '#0B0B0B',
  },
  rightPanel: {
    width: 260,
    flexShrink: 0,
    borderLeft: '1px solid #1F1F1F',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    background: '#0F0F0F',
  },
  bottomPanel: {
    height: 240,
    flexShrink: 0,
    borderTop: '1px solid #1F1F1F',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    background: '#0B0B0B',
  },
  panelHeader: {
    padding: '6px 10px',
    fontSize: '10px',
    fontWeight: 600,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: '#666666',
    borderBottom: '1px solid #1F1F1F',
    background: '#0F0F0F',
    flexShrink: 0,
    userSelect: 'none',
  },
  topBarBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    padding: '4px 10px',
    fontSize: '11px',
    fontWeight: 500,
    color: '#A0A0A0',
    background: 'transparent',
    border: '1px solid #2A2A2A',
    borderRadius: 3,
    cursor: 'pointer',
    transition: 'background 0.15s, border-color 0.15s',
    flexShrink: 0,
  },
  topBarBtnPrimary: {
    background: '#EF4444',
    border: '1px solid #EF4444',
    color: '#fff',
  },
}

// ─── RenderButton ─────────────────────────────────────────────────────────────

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
        style={{ ...S.topBarBtn, ...S.topBarBtnPrimary }}
        onMouseEnter={(e) => { e.currentTarget.style.background = '#F87171' }}
        onMouseLeave={(e) => { e.currentTarget.style.background = '#EF4444' }}
      >
        <span style={{ fontSize: 9 }}>&#9654;</span> Render
      </button>
    )
  }
  if (renderStatus === 'pending') {
    return <span style={{ color: '#eab308', fontSize: 11, padding: '0 8px' }}>Starting...</span>
  }
  if (renderStatus === 'rendering') {
    return <span style={{ color: '#60a5fa', fontSize: 11, padding: '0 8px' }}>Rendering...</span>
  }
  if (renderStatus === 'complete') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ color: '#4ade80', fontSize: 11 }}>Done</span>
        {downloadUrl && (
          <a href={downloadUrl} download style={{ ...S.topBarBtn, background: '#15803d', borderColor: '#15803d', color: '#fff', fontSize: 11 }}>
            Download
          </a>
        )}
        <button onClick={handleRetry} style={{ ...S.topBarBtn, fontSize: 11 }}>Re-render</button>
      </div>
    )
  }
  if (renderStatus === 'error') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ color: '#f87171', fontSize: 11, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {renderError}
        </span>
        <button onClick={handleRetry} style={{ ...S.topBarBtn, background: '#991b1b', borderColor: '#991b1b', color: '#fff', fontSize: 11 }}>
          Retry
        </button>
      </div>
    )
  }
  return null
}

// ─── ActionStrip ──────────────────────────────────────────────────────────────

function ActionStrip({ projectId }) {
  const { dispatch } = useTimeline()
  const importInputRef = useRef(null)

  const [versions, setVersions] = useState([])
  const [versionsLoading, setVL] = useState(false)
  const [versionsOpen, setVO] = useState(false)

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
    const ds = v.created_at ? new Date(v.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''
    return `v${num}${ds ? ` (${ds})` : ''}`
  }

  const stripStyle = {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '0 10px',
    height: 28,
    background: '#0F0F0F',
    borderBottom: '1px solid #1F1F1F',
    flexShrink: 0,
    fontSize: 11,
  }

  const stripBtn = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 3,
    padding: '2px 8px',
    fontSize: 11,
    color: '#666666',
    background: 'transparent',
    border: 'none',
    borderRadius: 2,
    cursor: 'pointer',
  }

  return (
    <div style={stripStyle}>
      <button onClick={handleExportEdl} style={stripBtn}
        onMouseEnter={(e) => { e.currentTarget.style.color = '#F5F5F5'; e.currentTarget.style.background = '#1A1A1A' }}
        onMouseLeave={(e) => { e.currentTarget.style.color = '#666666'; e.currentTarget.style.background = 'transparent' }}
      >Export EDL</button>

      <button onClick={() => importInputRef.current?.click()} style={stripBtn}
        onMouseEnter={(e) => { e.currentTarget.style.color = '#F5F5F5'; e.currentTarget.style.background = '#1A1A1A' }}
        onMouseLeave={(e) => { e.currentTarget.style.color = '#666666'; e.currentTarget.style.background = 'transparent' }}
      >Import EDL</button>
      <input ref={importInputRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={handleImportEdlFile} />

      <div style={{ width: 1, height: 14, background: '#2A2A2A', margin: '0 2px' }} />

      {/* Version history */}
      <div style={{ position: 'relative' }}>
        <button onClick={() => setVO((o) => !o)} style={stripBtn}
          onMouseEnter={(e) => { e.currentTarget.style.color = '#F5F5F5'; e.currentTarget.style.background = '#1A1A1A' }}
          onMouseLeave={(e) => { e.currentTarget.style.color = '#666666'; e.currentTarget.style.background = 'transparent' }}
        >
          History {versionsOpen ? '\u25b4' : '\u25be'}
        </button>
        {versionsOpen && (
          <div style={{
            position: 'absolute', bottom: '100%', left: 0, marginBottom: 4, zIndex: 100,
            background: '#0F0F0F', border: '1px solid #2A2A2A', borderRadius: 3,
            minWidth: 160, maxHeight: 220, overflowY: 'auto',
          }}>
            {versionsLoading ? (
              <div style={{ padding: '8px 12px', color: '#666666', fontSize: 11 }}>Loading...</div>
            ) : versions.length === 0 ? (
              <div style={{ padding: '8px 12px', color: '#666666', fontSize: 11 }}>No saved versions</div>
            ) : (
              versions.map((v) => (
                <button
                  key={v.version ?? v.id}
                  onClick={() => handleLoadVersion(v.version ?? v.id)}
                  style={{
                    display: 'block', width: '100%', textAlign: 'left',
                    padding: '6px 12px', fontSize: 11, color: '#A0A0A0',
                    background: 'transparent', border: 'none', cursor: 'pointer',
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = '#1A1A1A' }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
                >
                  {fmtVersion(v)}
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── TimelinePageInner ────────────────────────────────────────────────────────

function TimelinePageInner() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { dispatch, edlState } = useTimeline()

  useKeyboardShortcuts(id)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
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

  // Build scene_id -> video URL map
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
      .catch(() => {})
  }, [id])

  // Nav slot for transport bar
  const navSlot = (
    <button
      onClick={() => navigate(`/project/${id}/generate`)}
      className="text-xs text-gray-400 hover:text-white px-2 py-0.5 rounded border border-gray-700/60 hover:border-gray-500 transition-colors shrink-0"
    >
      &larr; Generate
    </button>
  )

  return (
    <div style={S.shell}>
      {/* ═══════ TOP BAR ═══════ */}
      <div style={S.topBar}>
        {/* Left: logo / back */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Link
            to={`/project/${id}/generate`}
            style={{ color: '#666666', fontSize: 11, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 4 }}
            onMouseEnter={(e) => { e.currentTarget.style.color = '#F5F5F5' }}
            onMouseLeave={(e) => { e.currentTarget.style.color = '#666666' }}
          >
            <ArrowLeft size={14} /> Back
          </Link>
          <div style={{ width: 1, height: 16, background: '#2A2A2A' }} />
          <span style={{ fontWeight: 600, fontSize: 13, color: '#F5F5F5', letterSpacing: '-0.02em' }}>
            Timeline Editor
          </span>
        </div>

        {/* Center: render + actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <RenderButton projectId={id} />
        </div>

        {/* Right: export */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            onClick={() => navigate(`/project/${id}/export`)}
            style={{ ...S.topBarBtn, background: '#6366F1', borderColor: '#6366F1', color: '#fff' }}
            onMouseEnter={(e) => { e.currentTarget.style.background = '#818CF8' }}
            onMouseLeave={(e) => { e.currentTarget.style.background = '#6366F1' }}
          >
            <Upload size={12} /> Export
          </button>
        </div>
      </div>

      {/* ═══════ MAIN AREA (3 columns) ═══════ */}
      <div style={S.mainArea}>

        {/* ── LEFT: Media Bin ── */}
        <div style={S.leftPanel}>
          <div style={S.panelHeader}>Media</div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            <MediaBin projectId={id} videoUrlMap={videoUrlMap} edlState={edlState} />
          </div>
        </div>

        {/* ── CENTER: Preview ── */}
        <div style={S.centerPanel}>
          <div style={S.panelHeader}>Preview</div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', background: '#000' }}>
            {loading ? (
              <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ color: '#444444', fontSize: 11 }}>Loading...</span>
              </div>
            ) : (
              <PreviewPanel videoUrlMap={videoUrlMap} />
            )}
          </div>
        </div>

        {/* ── RIGHT: Inspector ── */}
        <div style={S.rightPanel}>
          <div style={S.panelHeader}>Inspector</div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
            {loading ? (
              <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ color: '#444444', fontSize: 11 }}>Loading...</span>
              </div>
            ) : error ? (
              <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16, textAlign: 'center' }}>
                <span style={{ color: '#eab308', fontSize: 11 }}>{error}</span>
                <span style={{ color: '#444444', fontSize: 11 }}>Timeline will be created when you add clips.</span>
              </div>
            ) : (
              <InspectorPanel />
            )}
          </div>
        </div>
      </div>

      {/* ═══════ BOTTOM: Timeline ═══════ */}
      <div style={S.bottomPanel}>
        {/* Action strip: EDL export/import + history */}
        <ActionStrip projectId={id} />

        {/* Transport controls */}
        <TransportControls rightSlot={navSlot} />

        {/* Timeline canvas */}
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
              <span style={{ color: '#444444', fontSize: 11 }}>Loading timeline...</span>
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
