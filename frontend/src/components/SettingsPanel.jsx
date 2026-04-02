import { useState, useEffect, useRef } from 'react'

const API_BASE = '/api'

async function fetchSettings() {
  const res = await fetch(`${API_BASE}/settings`)
  const json = await res.json()
  if (!res.ok) throw new Error(json.error?.message || 'Failed to load settings')
  return json.data
}

async function saveSettings(data) {
  const res = await fetch(`${API_BASE}/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  const json = await res.json()
  if (!res.ok) throw new Error(json.error?.message || 'Failed to save settings')
  return json.data
}

export default function SettingsPanel() {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState(null) // { type: 'success'|'error', msg }
  const panelRef = useRef(null)

  // Form state
  const [llmProvider, setLlmProvider] = useState('gemini')
  const [geminiKey, setGeminiKey] = useState('')
  const [openrouterKey, setOpenrouterKey] = useState('')
  const [openrouterModel, setOpenrouterModel] = useState('anthropic/claude-3.5-sonnet')
  const [veoKey, setVeoKey] = useState('')

  // Hints from server (current key hints)
  const [hints, setHints] = useState({})

  // Load current settings when panel opens
  useEffect(() => {
    if (!open) return
    setLoading(true)
    fetchSettings()
      .then((data) => {
        setHints(data)
        setLlmProvider(data.llm_provider || 'gemini')
        setOpenrouterModel(data.openrouter_model || 'anthropic/claude-3.5-sonnet')
        // Restore any saved keys from localStorage
        const saved = JSON.parse(localStorage.getItem('veo3_settings') || '{}')
        if (saved.gemini_api_key) setGeminiKey(saved.gemini_api_key)
        if (saved.openrouter_api_key) setOpenrouterKey(saved.openrouter_api_key)
        if (saved.openrouter_model) setOpenrouterModel(saved.openrouter_model)
        if (saved.veo_api_key) setVeoKey(saved.veo_api_key)
        if (saved.llm_provider) setLlmProvider(saved.llm_provider)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [open])

  // Auto-restore settings on app startup
  useEffect(() => {
    const saved = JSON.parse(localStorage.getItem('veo3_settings') || '{}')
    if (saved.llm_provider) {
      saveSettings(saved).catch(() => {}) // best-effort restore
    }
  }, [])

  // Close on click outside
  useEffect(() => {
    if (!open) return
    function handleClick(e) {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [open])

  // Clear toast after 3s
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3000)
    return () => clearTimeout(t)
  }, [toast])

  async function handleSave() {
    setSaving(true)
    setToast(null)
    const payload = {
      llm_provider: llmProvider,
      gemini_api_key: geminiKey || undefined,
      openrouter_api_key: openrouterKey || undefined,
      openrouter_model: openrouterModel || undefined,
      veo_api_key: veoKey || undefined,
    }
    try {
      const result = await saveSettings(payload)
      setHints(result)
      // Persist to localStorage
      localStorage.setItem('veo3_settings', JSON.stringify({
        llm_provider: llmProvider,
        gemini_api_key: geminiKey,
        openrouter_api_key: openrouterKey,
        openrouter_model: openrouterModel,
        veo_api_key: veoKey,
      }))
      setToast({ type: 'success', msg: 'Settings saved! Provider hot-swapped.' })
    } catch (err) {
      setToast({ type: 'error', msg: err.message })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="relative" ref={panelRef}>
      {/* Gear icon button */}
      <button
        onClick={() => setOpen((v) => !v)}
        className="text-gray-400 hover:text-white transition-colors p-1.5 rounded hover:bg-gray-800"
        title="Settings"
      >
        <svg viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
          <path fillRule="evenodd" d="M11.49 3.17c-.38-1.56-2.6-1.56-2.98 0a1.532 1.532 0 01-2.286.948c-1.372-.836-2.942.734-2.106 2.106.54.886.061 2.042-.947 2.287-1.561.379-1.561 2.6 0 2.978a1.532 1.532 0 01.947 2.287c-.836 1.372.734 2.942 2.106 2.106a1.532 1.532 0 012.287.947c.379 1.561 2.6 1.561 2.978 0a1.533 1.533 0 012.287-.947c1.372.836 2.942-.734 2.106-2.106a1.533 1.533 0 01.947-2.287c1.561-.379 1.561-2.6 0-2.978a1.532 1.532 0 01-.947-2.287c.836-1.372-.734-2.942-2.106-2.106a1.532 1.532 0 01-2.287-.947zM10 13a3 3 0 100-6 3 3 0 000 6z" clipRule="evenodd" />
        </svg>
      </button>

      {/* Toast */}
      {toast && (
        <div className={`fixed top-4 right-4 z-[100] px-4 py-2 rounded shadow-lg text-sm font-medium ${
          toast.type === 'success' ? 'bg-green-600 text-white' : 'bg-red-600 text-white'
        }`}>
          {toast.msg}
        </div>
      )}

      {/* Dropdown panel */}
      {open && (
        <div className="absolute right-0 top-full mt-2 z-50 bg-gray-900 border border-gray-700 rounded-lg shadow-2xl w-96">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-700">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-white">Settings</h3>
              <span className="text-xs font-mono bg-yellow-600/20 text-yellow-400 px-1.5 py-0.5 rounded">DEV</span>
            </div>
            <button onClick={() => setOpen(false)} className="text-gray-500 hover:text-white text-lg">&times;</button>
          </div>

          {loading ? (
            <div className="px-4 py-8 text-center text-gray-500 text-sm">Loading...</div>
          ) : (
            <div className="px-4 py-3 space-y-4 max-h-[70vh] overflow-y-auto">

              {/* LLM Provider */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-gray-400 uppercase tracking-wide">LLM Provider</label>
                <div className="flex gap-2">
                  <button
                    onClick={() => setLlmProvider('gemini')}
                    className={`flex-1 py-1.5 rounded text-sm font-medium transition-colors ${
                      llmProvider === 'gemini'
                        ? 'bg-blue-600 text-white'
                        : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
                    }`}
                  >
                    Gemini
                  </button>
                  <button
                    onClick={() => setLlmProvider('openrouter')}
                    className={`flex-1 py-1.5 rounded text-sm font-medium transition-colors ${
                      llmProvider === 'openrouter'
                        ? 'bg-blue-600 text-white'
                        : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
                    }`}
                  >
                    OpenRouter
                  </button>
                </div>
              </div>

              {/* Gemini key (always shown — needed for Veo fallback) */}
              <div className="space-y-1">
                <label className="text-xs text-gray-400">Gemini API Key</label>
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  placeholder={hints.gemini_api_key_hint || 'AIzaSy...'}
                  className="w-full bg-gray-800 border border-gray-600 rounded px-3 py-1.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-blue-500"
                />
                {hints.gemini_api_key_hint && (
                  <p className="text-xs text-gray-600">Current: {hints.gemini_api_key_hint}</p>
                )}
              </div>

              {/* OpenRouter fields */}
              {llmProvider === 'openrouter' && (
                <>
                  <div className="space-y-1">
                    <label className="text-xs text-gray-400">OpenRouter API Key</label>
                    <input
                      type="password"
                      value={openrouterKey}
                      onChange={(e) => setOpenrouterKey(e.target.value)}
                      placeholder={hints.openrouter_api_key_hint || 'sk-or-...'}
                      className="w-full bg-gray-800 border border-gray-600 rounded px-3 py-1.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-blue-500"
                    />
                    {hints.openrouter_api_key_hint && (
                      <p className="text-xs text-gray-600">Current: {hints.openrouter_api_key_hint}</p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-gray-400">Model</label>
                    <input
                      type="text"
                      value={openrouterModel}
                      onChange={(e) => setOpenrouterModel(e.target.value)}
                      placeholder="anthropic/claude-3.5-sonnet"
                      className="w-full bg-gray-800 border border-gray-600 rounded px-3 py-1.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </>
              )}

              {/* Veo key */}
              <div className="space-y-1 border-t border-gray-700 pt-3">
                <label className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Video Generation</label>
                <div className="space-y-1 mt-1">
                  <label className="text-xs text-gray-400">Veo API Key</label>
                  <input
                    type="password"
                    value={veoKey}
                    onChange={(e) => setVeoKey(e.target.value)}
                    placeholder={hints.veo_api_key_hint || 'AIzaSy... (Veo 3 access required)'}
                    className="w-full bg-gray-800 border border-gray-600 rounded px-3 py-1.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-blue-500"
                  />
                  {hints.veo_api_key_hint && (
                    <p className="text-xs text-gray-600">Current: {hints.veo_api_key_hint}</p>
                  )}
                  <p className="text-xs text-gray-600">Separate from LLM key. Must have Veo 3 access enabled.</p>
                </div>
              </div>
            </div>
          )}

          {/* Footer */}
          <div className="flex justify-end gap-2 px-4 py-3 border-t border-gray-700">
            <button
              onClick={() => setOpen(false)}
              className="px-3 py-1.5 rounded text-sm text-gray-400 hover:text-white bg-gray-800 hover:bg-gray-700 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-4 py-1.5 rounded text-sm font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white transition-colors"
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
