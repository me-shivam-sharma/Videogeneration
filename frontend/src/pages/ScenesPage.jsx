import { useEffect, useState, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { sceneApi } from '../services/sceneApi'
import { promptApi } from '../services/promptApi'
import { templateApi } from '../services/templateApi'
import { characterApi } from '../services/characterApi'

const TEMPLATE_CATEGORIES = ['camera', 'lighting', 'motion', 'genre']

export default function ScenesPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [scenes, setScenes] = useState([])
  const [prompts, setPrompts] = useState({}) // sceneId -> prompt
  const [generating, setGenerating] = useState({}) // sceneId -> bool
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Drag-and-drop state
  const dragIndexRef = useRef(null)
  const [dragOverIndex, setDragOverIndex] = useState(null)

  // Split / merge UI state
  const [splitTarget, setSplitTarget] = useState(null) // sceneId
  const [splitValue, setSplitValue] = useState('')
  const [splitLoading, setSplitLoading] = useState(false)
  const [mergeLoading, setMergeLoading] = useState({}) // sceneId -> bool

  // Template browser state
  const [templatePanelOpen, setTemplatePanelOpen] = useState(false)
  const [activeCategory, setActiveCategory] = useState('camera')
  const [templates, setTemplates] = useState([])
  const [templatesLoading, setTemplatesLoading] = useState(false)
  const [savingTemplate, setSavingTemplate] = useState({}) // sceneId -> bool

  // Character picker state
  const [projectCharacters, setProjectCharacters] = useState([])
  const [sceneCharacters, setSceneCharacters] = useState({}) // sceneId -> Set of characterIds
  const [charPickerOpen, setCharPickerOpen] = useState({}) // sceneId -> bool

  // Color grading + transitions panel state
  const [gradingOpen, setGradingOpen] = useState({}) // sceneId -> bool
  const [sceneSettings, setSceneSettings] = useState({}) // sceneId -> { transition_type, transition_duration, brightness, contrast, saturation, temperature }

  useEffect(() => {
    sceneApi.list(id)
      .then((data) => {
        setScenes(data)
        // Seed sceneSettings from loaded scene data
        const initial = {}
        for (const s of data) {
          initial[s.id] = {
            transition_type: s.transition_type ?? 'cut',
            transition_duration: s.transition_duration ?? 0.5,
            brightness: s.brightness ?? 0,
            contrast: s.contrast ?? 1,
            saturation: s.saturation ?? 1,
            temperature: s.temperature ?? 0,
          }
        }
        setSceneSettings(initial)
      })
      .catch((err) => setError(err.message || 'Failed to load scenes'))
      .finally(() => setLoading(false))
  }, [id])

  useEffect(() => {
    characterApi.list(id)
      .then(setProjectCharacters)
      .catch(() => setProjectCharacters([]))
  }, [id])

  // Load templates when panel opens or category changes
  useEffect(() => {
    if (!templatePanelOpen) return
    setTemplatesLoading(true)
    templateApi.list({ category: activeCategory })
      .then(setTemplates)
      .catch(() => setTemplates([]))
      .finally(() => setTemplatesLoading(false))
  }, [templatePanelOpen, activeCategory])

  // ---- Prompt generation ----

  const [bulkGenerating, setBulkGenerating] = useState(false)
  const [bulkProgress, setBulkProgress] = useState({ done: 0, total: 0 })

  async function handleGeneratePrompt(sceneId) {
    setGenerating((prev) => ({ ...prev, [sceneId]: true }))
    setError(null)
    try {
      const prompt = await promptApi.generate(sceneId)
      setPrompts((prev) => ({ ...prev, [sceneId]: prompt }))
    } catch (err) {
      setError(err.message || 'Failed to generate prompt')
    } finally {
      setGenerating((prev) => ({ ...prev, [sceneId]: false }))
    }
  }

  async function handleGenerateAllPrompts() {
    const missing = scenes.filter((s) => !prompts[s.id])
    if (missing.length === 0) return
    setBulkGenerating(true)
    setBulkProgress({ done: 0, total: missing.length })
    setError(null)
    for (const scene of missing) {
      setGenerating((prev) => ({ ...prev, [scene.id]: true }))
      try {
        const prompt = await promptApi.generate(scene.id)
        setPrompts((prev) => ({ ...prev, [scene.id]: prompt }))
      } catch (err) {
        setError((prev) => (prev ? prev + '; ' : '') + `Scene "${scene.title}": ${err.message}`)
      } finally {
        setGenerating((prev) => ({ ...prev, [scene.id]: false }))
        setBulkProgress((prev) => ({ ...prev, done: prev.done + 1 }))
      }
    }
    setBulkGenerating(false)
  }

  // ---- Drag-and-drop reorder ----

  function handleDragStart(e, index) {
    dragIndexRef.current = index
    e.dataTransfer.effectAllowed = 'move'
  }

  function handleDragOver(e, index) {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setDragOverIndex(index)
  }

  function handleDragLeave() {
    setDragOverIndex(null)
  }

  async function handleDrop(e, dropIndex) {
    e.preventDefault()
    setDragOverIndex(null)
    const dragIndex = dragIndexRef.current
    if (dragIndex === null || dragIndex === dropIndex) return

    const reordered = [...scenes]
    const [moved] = reordered.splice(dragIndex, 1)
    reordered.splice(dropIndex, 0, moved)
    setScenes(reordered)
    dragIndexRef.current = null

    try {
      await sceneApi.reorder(id, reordered.map((s) => s.id))
    } catch (err) {
      setError(err.message || 'Failed to save new order')
      // Revert on failure
      sceneApi.list(id).then(setScenes).catch(() => {})
    }
  }

  function handleDragEnd() {
    dragIndexRef.current = null
    setDragOverIndex(null)
  }

  // ---- Split ----

  function openSplit(sceneId, description) {
    setSplitTarget(sceneId)
    setSplitValue(String(Math.floor((description || '').length / 2)))
  }

  async function handleSplit() {
    if (!splitTarget) return
    setSplitLoading(true)
    setError(null)
    try {
      await sceneApi.split(splitTarget, parseInt(splitValue, 10))
      const updated = await sceneApi.list(id)
      setScenes(updated)
      setSplitTarget(null)
      setSplitValue('')
    } catch (err) {
      setError(err.message || 'Failed to split scene')
    } finally {
      setSplitLoading(false)
    }
  }

  // ---- Merge ----

  async function handleMerge(sceneId, targetSceneId) {
    setMergeLoading((prev) => ({ ...prev, [sceneId]: true }))
    setError(null)
    try {
      await sceneApi.merge(sceneId, targetSceneId)
      const updated = await sceneApi.list(id)
      setScenes(updated)
    } catch (err) {
      setError(err.message || 'Failed to merge scenes')
    } finally {
      setMergeLoading((prev) => ({ ...prev, [sceneId]: false }))
    }
  }

  // ---- Save as template ----

  async function handleSaveAsTemplate(sceneId) {
    const prompt = prompts[sceneId]
    if (!prompt) return
    setSavingTemplate((prev) => ({ ...prev, [sceneId]: true }))
    try {
      await templateApi.create(id, {
        name: `Scene prompt – ${new Date().toLocaleDateString()}`,
        template_text: prompt.prompt_text,
        category: 'camera',
      })
      // Refresh template list if panel open
      if (templatePanelOpen) {
        const updated = await templateApi.list({ category: activeCategory })
        setTemplates(updated)
      }
    } catch (err) {
      setError(err.message || 'Failed to save template')
    } finally {
      setSavingTemplate((prev) => ({ ...prev, [sceneId]: false }))
    }
  }

  // ---- Character picker ----

  async function handleToggleCharacter(sceneId, characterId) {
    const current = sceneCharacters[sceneId] ? new Set(sceneCharacters[sceneId]) : new Set()
    if (current.has(characterId)) {
      current.delete(characterId)
    } else {
      current.add(characterId)
    }
    const ids = Array.from(current)
    setSceneCharacters((prev) => ({ ...prev, [sceneId]: current }))
    try {
      await characterApi.setSceneCharacters(sceneId, ids)
    } catch (err) {
      setError(err.message || 'Failed to update scene characters')
    }
  }

  // ---- Color grading + transitions ----

  function getSceneSetting(sceneId, field, defaultValue) {
    return sceneSettings[sceneId]?.[field] ?? defaultValue
  }

  async function handleSettingChange(sceneId, field, value) {
    setSceneSettings((prev) => ({
      ...prev,
      [sceneId]: { ...(prev[sceneId] || {}), [field]: value },
    }))
    try {
      await sceneApi.update(sceneId, { [field]: value })
    } catch (err) {
      setError(err.message || 'Failed to save setting')
    }
  }

  function allPromptsReady() {
    return scenes.length > 0 && scenes.every((s) => prompts[s.id])
  }

  function anyPromptsReady() {
    return scenes.length > 0 && scenes.some((s) => prompts[s.id])
  }

  const promptCount = scenes.filter((s) => prompts[s.id]).length

  if (loading) return <p className="text-gray-400">Loading scenes...</p>

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">Scenes &amp; Prompts</h2>
        <div className="flex gap-2">
          <button
            onClick={() => setTemplatePanelOpen((v) => !v)}
            className="border border-gray-600 hover:border-gray-400 px-4 py-2 rounded text-sm"
          >
            {templatePanelOpen ? 'Hide Templates' : 'Prompt Templates'}
          </button>
          <button
            onClick={() => navigate(`/project/${id}/config`)}
            className="border border-gray-600 hover:border-gray-400 px-4 py-2 rounded text-sm"
          >
            &larr; Back to Config
          </button>
        </div>
      </div>

      {error && <p className="text-red-400 text-sm">{error}</p>}

      {/* Template browser panel */}
      {templatePanelOpen && (
        <div className="rounded bg-gray-900 border border-gray-700 p-4 space-y-3">
          <h3 className="font-semibold text-sm text-gray-200">Prompt Templates</h3>

          {/* Category tabs */}
          <div className="flex gap-2 flex-wrap">
            {TEMPLATE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className={`px-3 py-1 rounded text-sm font-medium transition-colors ${
                  activeCategory === cat
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Template cards */}
          {templatesLoading ? (
            <p className="text-gray-500 text-sm">Loading templates...</p>
          ) : templates.length === 0 ? (
            <p className="text-gray-500 text-sm">No templates in this category yet.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="rounded bg-gray-800 border border-gray-700 p-3 space-y-1"
                >
                  <p className="text-xs font-medium text-gray-200 truncate">{tpl.name}</p>
                  <p className="text-xs text-gray-400 line-clamp-2">{tpl.template_text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Empty state */}
      {scenes.length === 0 && (
        <div className="rounded bg-gray-900 border border-gray-700 p-6 text-center text-gray-400">
          <p>No scenes found. Go back to your story and segment it first.</p>
          <button
            onClick={() => navigate(`/project/${id}/story`)}
            className="mt-3 text-blue-400 hover:underline text-sm"
          >
            Go to Story
          </button>
        </div>
      )}

      {/* Split modal */}
      {splitTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className="bg-gray-900 border border-gray-700 rounded-lg p-6 w-80 space-y-4 shadow-xl">
            <h4 className="font-semibold">Split Scene</h4>
            <p className="text-sm text-gray-400">
              Enter the character index in the description where you want to split the scene.
            </p>
            <input
              type="number"
              min={1}
              value={splitValue}
              onChange={(e) => setSplitValue(e.target.value)}
              className="w-full rounded bg-gray-800 border border-gray-600 px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
              placeholder="Character index"
            />
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => { setSplitTarget(null); setSplitValue('') }}
                className="px-3 py-1.5 rounded text-sm border border-gray-600 hover:border-gray-400"
              >
                Cancel
              </button>
              <button
                onClick={handleSplit}
                disabled={splitLoading || !splitValue}
                className="px-3 py-1.5 rounded text-sm bg-blue-600 hover:bg-blue-700 disabled:opacity-50"
              >
                {splitLoading ? 'Splitting...' : 'Split'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scene cards with drag-and-drop */}
      {scenes.map((scene, index) => (
        <div key={scene.id}>
          <div
            draggable
            onDragStart={(e) => handleDragStart(e, index)}
            onDragOver={(e) => handleDragOver(e, index)}
            onDragLeave={handleDragLeave}
            onDrop={(e) => handleDrop(e, index)}
            onDragEnd={handleDragEnd}
            className={`rounded bg-gray-900 border p-4 space-y-3 transition-colors ${
              dragOverIndex === index
                ? 'border-blue-500 bg-gray-800'
                : 'border-gray-700'
            }`}
          >
            <div className="flex justify-between items-start gap-4">
              <div className="flex items-start gap-2">
                {/* Drag handle */}
                <span
                  className="text-gray-500 cursor-grab active:cursor-grabbing select-none pt-0.5 text-lg leading-none"
                  title="Drag to reorder"
                >
                  &#9776;
                </span>
                <div>
                  <h3 className="font-semibold">
                    {scene.order_index}. {scene.title}
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">~{scene.duration_estimate}s</p>
                </div>
              </div>

              {/* Action buttons */}
              <div className="flex items-center gap-2 shrink-0">
                {/* Split button */}
                <button
                  title="Split scene"
                  onClick={() => openSplit(scene.id, scene.description)}
                  className="rounded border border-gray-600 hover:border-gray-400 px-2 py-1 text-sm"
                >
                  &#9986;
                </button>

                {/* Generate prompt button */}
                <button
                  onClick={() => handleGeneratePrompt(scene.id)}
                  disabled={generating[scene.id]}
                  className="rounded bg-purple-600 hover:bg-purple-700 disabled:opacity-50 px-3 py-1 text-sm"
                >
                  {generating[scene.id]
                    ? 'Generating...'
                    : prompts[scene.id]
                    ? 'Regenerate'
                    : 'Generate Prompt'}
                </button>
              </div>
            </div>

            <p className="text-sm text-gray-300">{scene.description}</p>

            {scene.voiceover_text && (
              <p className="text-xs text-gray-500 italic">Voiceover: {scene.voiceover_text}</p>
            )}

            {/* Character picker */}
            {projectCharacters.length > 0 && (
              <div className="relative">
                <button
                  onClick={() => setCharPickerOpen((prev) => ({ ...prev, [scene.id]: !prev[scene.id] }))}
                  className="text-xs border border-gray-600 hover:border-gray-400 rounded px-2 py-0.5 text-gray-300"
                >
                  Characters ({sceneCharacters[scene.id]?.size ?? 0}/{projectCharacters.length})
                </button>
                {charPickerOpen[scene.id] && (
                  <div className="absolute z-10 mt-1 left-0 bg-gray-800 border border-gray-600 rounded shadow-lg p-2 space-y-1 min-w-40">
                    {projectCharacters.map((char) => {
                      const checked = sceneCharacters[scene.id]?.has(char.id) ?? false
                      return (
                        <label key={char.id} className="flex items-center gap-2 cursor-pointer text-xs text-gray-300 hover:text-white">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleCharacter(scene.id, char.id)}
                            className="accent-blue-500"
                          />
                          {char.name}
                        </label>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Color grading + transitions collapsible panel */}
            <div className="border-t border-gray-700 pt-2">
              <button
                onClick={() => setGradingOpen((prev) => ({ ...prev, [scene.id]: !prev[scene.id] }))}
                className="text-xs text-gray-400 hover:text-gray-200 flex items-center gap-1"
              >
                <span>{gradingOpen[scene.id] ? '▾' : '▸'}</span>
                <span>Color Grading &amp; Transitions</span>
              </button>

              {gradingOpen[scene.id] && (
                <div className="mt-3 space-y-4 bg-gray-800 rounded-lg p-4 border border-gray-700">
                  {/* Transition settings */}
                  <div className="space-y-2">
                    <h5 className="text-xs font-semibold text-gray-300 uppercase tracking-wide">Transition (entering this scene)</h5>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-gray-400 mb-1">Type</label>
                        <select
                          value={getSceneSetting(scene.id, 'transition_type', 'cut')}
                          onChange={(e) => handleSettingChange(scene.id, 'transition_type', e.target.value)}
                          className="w-full rounded bg-gray-700 border border-gray-600 px-2 py-1 text-white text-xs"
                        >
                          {['cut', 'fade', 'dissolve', 'wipe_left', 'wipe_right', 'slide_left', 'slide_right', 'circle_open', 'circle_close'].map((v) => (
                            <option key={v} value={v}>{v.replace('_', ' ')}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-gray-400 mb-1">
                          Duration (s): {Number(getSceneSetting(scene.id, 'transition_duration', 0.5)).toFixed(1)}
                        </label>
                        <input
                          type="range"
                          min={0.1}
                          max={3}
                          step={0.1}
                          value={getSceneSetting(scene.id, 'transition_duration', 0.5)}
                          onChange={(e) => handleSettingChange(scene.id, 'transition_duration', parseFloat(e.target.value))}
                          className="w-full accent-blue-500"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Color grading sliders */}
                  <div className="space-y-3">
                    <h5 className="text-xs font-semibold text-gray-300 uppercase tracking-wide">Color Grading</h5>

                    {/* Brightness */}
                    <div>
                      <div className="flex justify-between text-xs text-gray-400 mb-1">
                        <span>Brightness</span>
                        <span>{Number(getSceneSetting(scene.id, 'brightness', 0)).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.01}
                        value={getSceneSetting(scene.id, 'brightness', 0)}
                        onChange={(e) => handleSettingChange(scene.id, 'brightness', parseFloat(e.target.value))}
                        className="w-full accent-yellow-400"
                      />
                      <div className="flex justify-between text-xs text-gray-600">
                        <span>-1.0</span><span>0</span><span>1.0</span>
                      </div>
                    </div>

                    {/* Contrast */}
                    <div>
                      <div className="flex justify-between text-xs text-gray-400 mb-1">
                        <span>Contrast</span>
                        <span>{Number(getSceneSetting(scene.id, 'contrast', 1)).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={2}
                        step={0.01}
                        value={getSceneSetting(scene.id, 'contrast', 1)}
                        onChange={(e) => handleSettingChange(scene.id, 'contrast', parseFloat(e.target.value))}
                        className="w-full accent-orange-400"
                      />
                      <div className="flex justify-between text-xs text-gray-600">
                        <span>0</span><span>1.0</span><span>2.0</span>
                      </div>
                    </div>

                    {/* Saturation */}
                    <div>
                      <div className="flex justify-between text-xs text-gray-400 mb-1">
                        <span>Saturation</span>
                        <span>{Number(getSceneSetting(scene.id, 'saturation', 1)).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={3}
                        step={0.01}
                        value={getSceneSetting(scene.id, 'saturation', 1)}
                        onChange={(e) => handleSettingChange(scene.id, 'saturation', parseFloat(e.target.value))}
                        className="w-full accent-green-400"
                      />
                      <div className="flex justify-between text-xs text-gray-600">
                        <span>0</span><span>1.0</span><span>3.0</span>
                      </div>
                    </div>

                    {/* Temperature */}
                    <div>
                      <div className="flex justify-between text-xs text-gray-400 mb-1">
                        <span>Temperature</span>
                        <span>{Number(getSceneSetting(scene.id, 'temperature', 0)).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.01}
                        value={getSceneSetting(scene.id, 'temperature', 0)}
                        onChange={(e) => handleSettingChange(scene.id, 'temperature', parseFloat(e.target.value))}
                        className="w-full accent-blue-300"
                      />
                      <div className="flex justify-between text-xs text-gray-600">
                        <span>Cool</span><span>Neutral</span><span>Warm</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {prompts[scene.id] && (
              <div className="rounded bg-gray-800 p-3 space-y-2">
                <p className="text-xs font-medium text-blue-400">Veo 3 Prompt:</p>
                <p className="text-sm text-gray-300">{prompts[scene.id].prompt_text}</p>
                {prompts[scene.id].camera_direction && (
                  <p className="text-xs text-gray-500">Camera: {prompts[scene.id].camera_direction}</p>
                )}
                {prompts[scene.id].lighting && (
                  <p className="text-xs text-gray-500">Lighting: {prompts[scene.id].lighting}</p>
                )}
                {/* Save as template button */}
                <button
                  onClick={() => handleSaveAsTemplate(scene.id)}
                  disabled={savingTemplate[scene.id]}
                  className="text-xs text-gray-400 hover:text-gray-200 disabled:opacity-50 border border-gray-600 hover:border-gray-400 rounded px-2 py-0.5 mt-1"
                >
                  {savingTemplate[scene.id] ? 'Saving...' : 'Save as Template'}
                </button>
              </div>
            )}
          </div>

          {/* Merge button between adjacent cards */}
          {index < scenes.length - 1 && (
            <div className="flex justify-center my-1">
              <button
                onClick={() => handleMerge(scene.id, scenes[index + 1].id)}
                disabled={!!mergeLoading[scene.id]}
                title={`Merge with scene ${index + 2}`}
                className="text-xs text-gray-500 hover:text-gray-300 disabled:opacity-50 border border-gray-700 hover:border-gray-500 rounded px-3 py-0.5"
              >
                {mergeLoading[scene.id] ? 'Merging...' : '&#8597; Merge with next'}
              </button>
            </div>
          )}
        </div>
      ))}

      {scenes.length > 0 && (
        <div className="rounded bg-gray-900 border border-gray-700 p-4 space-y-3">
          {/* Progress indicator */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium text-gray-200">
                {promptCount} of {scenes.length} prompts ready
              </span>
              <div className="w-40 h-2 bg-gray-700 rounded-full overflow-hidden">
                <div
                  className="h-full bg-green-500 rounded-full transition-all duration-300"
                  style={{ width: `${scenes.length > 0 ? (promptCount / scenes.length) * 100 : 0}%` }}
                />
              </div>
            </div>

            {/* Bulk generate button */}
            {!allPromptsReady() && (
              <button
                onClick={handleGenerateAllPrompts}
                disabled={bulkGenerating}
                className="rounded bg-purple-600 hover:bg-purple-700 disabled:opacity-50 px-4 py-1.5 text-sm font-medium"
              >
                {bulkGenerating
                  ? `Generating ${bulkProgress.done}/${bulkProgress.total}...`
                  : `Generate All Missing Prompts (${scenes.length - promptCount})`}
              </button>
            )}
          </div>

          {/* Continue button — always enabled */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate(`/project/${id}/generate`)}
              className="rounded bg-green-600 hover:bg-green-700 px-6 py-2 font-medium"
            >
              Continue to Generate &rarr;
            </button>
            {promptCount === 0 && (
              <span className="text-xs text-gray-500">Scenes without prompts can generate prompt + video in one click on the next page.</span>
            )}
            {promptCount > 0 && !allPromptsReady() && (
              <span className="text-xs text-gray-500">{promptCount} scenes ready. Others can generate prompt + video on the next page.</span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
