import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { assemblyApi } from '../services/assemblyApi'

const FORMATS = ['MP4', 'MOV', 'WebM']
const RESOLUTIONS = ['720p', '1080p']
const ASPECT_RATIOS = ['16:9', '21:9', '9:16', '4:3', '1:1']
const FRAME_RATES = ['24fps', '30fps', '60fps']

const DEFAULT_SETTINGS = {
  format: 'MP4',
  resolution: '1080p',
  aspect_ratio: '16:9',
  frame_rate: '24fps',
  quality: 20,
  burn_subtitles: false,
}

export default function ExportPage() {
  const { id } = useParams()
  const navigate = useNavigate()

  const [settings, setSettings] = useState(DEFAULT_SETTINGS)
  const [rendering, setRendering] = useState(false)
  const [currentAssembly, setCurrentAssembly] = useState(null) // { id, status, ... }
  const [renderError, setRenderError] = useState(null)
  const [versions, setVersions] = useState([])
  const [versionsLoading, setVersionsLoading] = useState(false)
  const pollRef = useRef(null)

  // Load version history on mount
  useEffect(() => {
    loadVersions()
    return () => clearInterval(pollRef.current)
  }, [id])

  async function loadVersions() {
    setVersionsLoading(true)
    try {
      const data = await assemblyApi.listVersions(id)
      setVersions(data || [])
    } catch {
      // Non-fatal — version history may not exist yet
      setVersions([])
    } finally {
      setVersionsLoading(false)
    }
  }

  function updateSetting(field, value) {
    setSettings((prev) => ({ ...prev, [field]: value }))
  }

  async function handleRender() {
    setRendering(true)
    setRenderError(null)
    setCurrentAssembly(null)
    clearInterval(pollRef.current)

    try {
      const assembly = await assemblyApi.assemble(id, {
        format: settings.format.toLowerCase(),
        resolution: settings.resolution,
        aspect_ratio: settings.aspect_ratio,
        frame_rate: parseInt(settings.frame_rate, 10),
        quality: settings.quality,
        burn_subtitles: settings.burn_subtitles,
      })
      setCurrentAssembly(assembly)
      startPolling(assembly.id)
    } catch (err) {
      setRenderError(err.message || 'Render failed')
      setRendering(false)
    }
  }

  function startPolling(assemblyId) {
    pollRef.current = setInterval(async () => {
      try {
        const status = await assemblyApi.getStatus(assemblyId)
        setCurrentAssembly(status)
        if (status.status === 'complete' || status.status === 'failed') {
          clearInterval(pollRef.current)
          setRendering(false)
          if (status.status === 'complete') {
            await loadVersions()
          }
          if (status.status === 'failed') {
            setRenderError(status.error_message || 'Render failed')
          }
        }
      } catch (err) {
        clearInterval(pollRef.current)
        setRendering(false)
        setRenderError(err.message || 'Failed to poll render status')
      }
    }, 3000)
  }

  async function handleDeleteVersion(assemblyId) {
    if (!window.confirm('Delete this render version?')) return
    try {
      await assemblyApi.delete(assemblyId)
      await loadVersions()
      if (currentAssembly?.id === assemblyId) {
        setCurrentAssembly(null)
      }
    } catch (err) {
      setRenderError(err.message || 'Failed to delete')
    }
  }

  function formatDate(dateStr) {
    if (!dateStr) return '—'
    return new Date(dateStr).toLocaleString()
  }

  const renderDone = currentAssembly?.status === 'complete'
  const renderFailed = currentAssembly?.status === 'failed'

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">Export</h2>
        <button
          onClick={() => navigate(`/project/${id}/generate`)}
          className="border border-gray-600 hover:border-gray-400 px-4 py-2 rounded text-sm"
        >
          &larr; Back to Generation
        </button>
      </div>

      {/* Settings + Render panel */}
      <div className="bg-gray-900 rounded-lg border border-gray-700 p-6 space-y-6">
        <h3 className="text-lg font-semibold">Export Settings</h3>

        {/* Format */}
        <div>
          <p className="text-sm text-gray-400 mb-2">Format</p>
          <div className="flex gap-3 flex-wrap">
            {FORMATS.map((f) => (
              <label key={f} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="format"
                  value={f}
                  checked={settings.format === f}
                  onChange={() => updateSetting('format', f)}
                  className="accent-blue-500"
                />
                <span className="text-sm text-gray-200">{f}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Resolution */}
        <div>
          <p className="text-sm text-gray-400 mb-2">Resolution</p>
          <div className="flex gap-3 flex-wrap">
            {RESOLUTIONS.map((r) => (
              <label key={r} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="resolution"
                  value={r}
                  checked={settings.resolution === r}
                  onChange={() => updateSetting('resolution', r)}
                  className="accent-blue-500"
                />
                <span className="text-sm text-gray-200">{r}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Aspect Ratio */}
        <div>
          <label className="block text-sm text-gray-400 mb-2">Aspect Ratio</label>
          <select
            value={settings.aspect_ratio}
            onChange={(e) => updateSetting('aspect_ratio', e.target.value)}
            className="rounded bg-gray-800 border border-gray-700 px-4 py-2 text-white text-sm"
          >
            {ASPECT_RATIOS.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>

        {/* Frame Rate */}
        <div>
          <p className="text-sm text-gray-400 mb-2">Frame Rate</p>
          <div className="flex gap-3 flex-wrap">
            {FRAME_RATES.map((fr) => (
              <label key={fr} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="frame_rate"
                  value={fr}
                  checked={settings.frame_rate === fr}
                  onChange={() => updateSetting('frame_rate', fr)}
                  className="accent-blue-500"
                />
                <span className="text-sm text-gray-200">{fr}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Quality slider */}
        <div>
          <div className="flex justify-between text-sm mb-2">
            <span className="text-gray-400">Quality (CRF: {settings.quality})</span>
            <span className="text-gray-500 text-xs">Higher quality &larr; &rarr; Smaller file</span>
          </div>
          <input
            type="range"
            min={15}
            max={28}
            step={1}
            value={settings.quality}
            onChange={(e) => updateSetting('quality', parseInt(e.target.value, 10))}
            className="w-full accent-blue-500"
          />
          <div className="flex justify-between text-xs text-gray-600 mt-1">
            <span>15 (best quality)</span>
            <span>28 (smallest file)</span>
          </div>
        </div>

        {/* Subtitle burn-in */}
        <label className="flex items-center gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.burn_subtitles}
            onChange={(e) => updateSetting('burn_subtitles', e.target.checked)}
            className="accent-blue-500 w-4 h-4"
          />
          <span className="text-sm text-gray-200">Burn subtitles into video</span>
        </label>

        {/* Render button */}
        <button
          onClick={handleRender}
          disabled={rendering}
          className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed px-6 py-3 rounded-lg font-semibold text-white transition-colors"
        >
          {rendering ? (
            <span className="flex items-center justify-center gap-2">
              <span className="inline-block w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
              Rendering...
            </span>
          ) : 'Render Video'}
        </button>

        {/* Render status */}
        {rendering && currentAssembly && (
          <div className="rounded bg-gray-800 border border-gray-700 p-4 text-center space-y-2">
            <div className="flex justify-center">
              <span className="inline-block w-6 h-6 rounded-full border-2 border-blue-400 border-t-transparent animate-spin" />
            </div>
            <p className="text-gray-300 text-sm">Rendering your film — this may take a few minutes...</p>
            {currentAssembly.progress != null && (
              <div className="w-full bg-gray-700 rounded-full h-2">
                <div
                  className="bg-blue-500 h-2 rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, currentAssembly.progress)}%` }}
                />
              </div>
            )}
          </div>
        )}

        {renderDone && currentAssembly && (
          <div className="rounded bg-green-900/30 border border-green-700 p-4 space-y-3">
            <p className="text-green-400 font-semibold">Render complete!</p>

            {/* Download section */}
            <div className="flex flex-wrap gap-3">
              <a
                href={assemblyApi.getDownloadUrl(currentAssembly.id)}
                download
                className="bg-green-600 hover:bg-green-700 text-white px-5 py-2 rounded font-medium text-sm"
              >
                Download Video
              </a>
              <a
                href={assemblyApi.getSubtitlesUrl(currentAssembly.id)}
                download
                className="border border-green-600 hover:border-green-400 text-green-400 hover:text-green-300 px-5 py-2 rounded font-medium text-sm"
              >
                Download Subtitles (SRT)
              </a>
            </div>
          </div>
        )}

        {renderFailed && (
          <div className="rounded bg-red-900/30 border border-red-700 p-4 space-y-2">
            <p className="text-red-400 font-semibold">Render failed</p>
            {renderError && <p className="text-red-300 text-sm">{renderError}</p>}
            <button
              onClick={handleRender}
              className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded text-sm"
            >
              Retry
            </button>
          </div>
        )}

        {!rendering && !renderDone && !renderFailed && renderError && (
          <div className="rounded bg-red-900/30 border border-red-700 p-4 space-y-2">
            <p className="text-red-400 font-semibold">Error</p>
            <p className="text-red-300 text-sm">{renderError}</p>
            <button
              onClick={handleRender}
              className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded text-sm"
            >
              Retry
            </button>
          </div>
        )}
      </div>

      {/* Version History */}
      <div className="bg-gray-900 rounded-lg border border-gray-700 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold">Version History</h3>
          <button
            onClick={loadVersions}
            className="text-xs text-gray-400 hover:text-gray-200 border border-gray-700 hover:border-gray-500 px-3 py-1 rounded"
          >
            Refresh
          </button>
        </div>

        {versionsLoading ? (
          <p className="text-gray-400 text-sm">Loading versions...</p>
        ) : versions.length === 0 ? (
          <p className="text-gray-500 text-sm">No renders yet. Hit "Render Video" above to create the first one.</p>
        ) : (
          <div className="space-y-2">
            {versions.map((v, idx) => (
              <div key={v.id} className="bg-gray-800 rounded-lg border border-gray-700 p-4 flex items-center justify-between gap-4 flex-wrap">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium text-white">v{versions.length - idx}</span>
                    <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                      v.status === 'complete'
                        ? 'bg-green-800 text-green-300'
                        : v.status === 'failed'
                        ? 'bg-red-900 text-red-300'
                        : v.status === 'rendering'
                        ? 'bg-blue-900 text-blue-300'
                        : 'bg-gray-700 text-gray-300'
                    }`}>
                      {v.status}
                    </span>
                    {v.format && (
                      <span className="text-xs text-gray-400 uppercase">{v.format}</span>
                    )}
                    {v.resolution && (
                      <span className="text-xs text-gray-500">{v.resolution}</span>
                    )}
                  </div>
                  <p className="text-xs text-gray-500">{formatDate(v.created_at)}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {v.status === 'complete' && (
                    <a
                      href={assemblyApi.getDownloadUrl(v.id)}
                      download
                      className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded text-xs font-medium"
                    >
                      Download
                    </a>
                  )}
                  <button
                    onClick={() => handleDeleteVersion(v.id)}
                    className="bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 rounded text-xs"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <button
        onClick={() => navigate('/')}
        className="rounded bg-gray-800 hover:bg-gray-700 border border-gray-700 px-6 py-2 font-medium text-sm"
      >
        Back to Projects
      </button>
    </div>
  )
}
