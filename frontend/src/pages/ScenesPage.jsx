import { useEffect, useState, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { sceneApi } from '../services/sceneApi'
import { promptApi } from '../services/promptApi'
import { templateApi } from '../services/templateApi'
import { characterApi } from '../services/characterApi'
import { LayoutList, Sparkles, ChevronDown, ChevronRight, GripVertical, Scissors, Merge, Camera, Sun, Palette, Users, BookmarkPlus, Wand2, ArrowLeft, ArrowRight } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'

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

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0B0B] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <svg className="animate-spin h-8 w-8 text-[#6366F1]" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <span className="text-[#666666] text-sm">Loading scenes...</span>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-[#F5F5F5]">
      <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">

        {/* Page Header */}
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-[#666666] mb-1">Scenes</p>
            <h2 className="text-2xl font-semibold text-[#F5F5F5] tracking-tight">Scenes &amp; Prompts</h2>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setTemplatePanelOpen((v) => !v)}
              className="flex items-center gap-2 bg-transparent border border-[#2A2A2A] hover:border-[#3A3A3A] px-4 py-2 rounded-lg text-sm text-[#A0A0A0] hover:text-[#F5F5F5] transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              {templatePanelOpen ? 'Hide Templates' : 'Prompt Templates'}
            </button>
            <button
              onClick={() => navigate(`/project/${id}/config`)}
              className="flex items-center gap-2 bg-transparent border border-[#2A2A2A] hover:border-[#3A3A3A] px-4 py-2 rounded-lg text-sm text-[#A0A0A0] hover:text-[#F5F5F5] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Config
            </button>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-xl px-4 py-3">
            <p className="text-[#EF4444] text-sm">{error}</p>
          </div>
        )}

        {/* Template browser panel */}
        <AnimatePresence>
          {templatePanelOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-xl p-5 space-y-4">
                <h3 className="font-semibold text-sm text-[#F5F5F5] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#6366F1]" />
                  Prompt Templates
                </h3>

                {/* Category pills */}
                <div className="flex gap-2 flex-wrap">
                  {TEMPLATE_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setActiveCategory(cat)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors capitalize ${
                        activeCategory === cat
                          ? 'bg-[#6366F1] text-white'
                          : 'bg-[#222222] text-[#A0A0A0] hover:bg-[#2A2A2A] hover:text-[#F5F5F5]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                {/* Template cards */}
                {templatesLoading ? (
                  <div className="flex items-center gap-2 py-4">
                    <svg className="animate-spin h-4 w-4 text-[#6366F1]" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    <span className="text-[#666666] text-sm">Loading templates...</span>
                  </div>
                ) : templates.length === 0 ? (
                  <p className="text-[#666666] text-sm py-2">No templates in this category yet.</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {templates.map((tpl) => (
                      <div
                        key={tpl.id}
                        className="bg-[#1A1A1A] border border-[#2A2A2A] rounded-lg p-3 space-y-1.5 hover:border-[#3A3A3A] transition-colors"
                      >
                        <p className="text-xs font-medium text-[#F5F5F5] truncate">{tpl.name}</p>
                        <p className="text-xs text-[#A0A0A0] line-clamp-2">{tpl.template_text}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Empty state */}
        {scenes.length === 0 && (
          <div className="bg-[#141414] border border-[#2A2A2A] rounded-xl p-12 text-center">
            <LayoutList className="w-12 h-12 text-[#444444] mx-auto mb-4" />
            <p className="text-[#666666] text-sm mb-3">No scenes found. Go back to your story and segment it first.</p>
            <button
              onClick={() => navigate(`/project/${id}/story`)}
              className="text-[#6366F1] hover:text-[#818CF8] text-sm font-medium transition-colors"
            >
              Go to Story
            </button>
          </div>
        )}

        {/* Split modal */}
        <AnimatePresence>
          {splitTarget && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"
            >
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-[#141414] border border-[#2A2A2A] rounded-xl p-6 w-96 space-y-4 shadow-2xl"
              >
                <div className="flex items-center gap-3">
                  <div className="bg-[#6366F1]/20 p-2 rounded-lg">
                    <Scissors className="w-4 h-4 text-[#818CF8]" />
                  </div>
                  <h4 className="font-semibold text-[#F5F5F5]">Split Scene</h4>
                </div>
                <p className="text-sm text-[#A0A0A0]">
                  Enter the character index in the description where you want to split the scene.
                </p>
                <input
                  type="number"
                  min={1}
                  value={splitValue}
                  onChange={(e) => setSplitValue(e.target.value)}
                  className="w-full rounded-lg bg-[#0F0F0F] border border-[#2A2A2A] px-3 py-2.5 text-sm text-[#F5F5F5] focus:outline-none focus:border-[#6366F1] focus:ring-1 focus:ring-[#6366F1]/30 transition-colors"
                  placeholder="Character index"
                />
                <div className="flex gap-2 justify-end pt-1">
                  <button
                    onClick={() => { setSplitTarget(null); setSplitValue('') }}
                    className="px-4 py-2 rounded-lg text-sm border border-[#2A2A2A] hover:border-[#3A3A3A] text-[#A0A0A0] hover:text-[#F5F5F5] transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSplit}
                    disabled={splitLoading || !splitValue}
                    className="px-4 py-2 rounded-lg text-sm bg-[#6366F1] hover:bg-[#818CF8] text-white font-medium disabled:opacity-50 transition-colors"
                  >
                    {splitLoading ? 'Splitting...' : 'Split'}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Scene cards with drag-and-drop */}
        <div className="space-y-2">
          {scenes.map((scene, index) => (
            <div key={scene.id}>
              <div
                draggable
                onDragStart={(e) => handleDragStart(e, index)}
                onDragOver={(e) => handleDragOver(e, index)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e, index)}
                onDragEnd={handleDragEnd}
                className={`bg-[#141414] border rounded-xl p-5 space-y-4 transition-all duration-200 ${
                  dragOverIndex === index
                    ? 'border-[#6366F1] bg-[#6366F1]/5 shadow-[0_0_20px_rgba(99,102,241,0.1)]'
                    : 'border-[#2A2A2A] hover:border-[#3A3A3A]'
                }`}
              >
                {/* Scene header row */}
                <div className="flex justify-between items-start gap-4">
                  <div className="flex items-start gap-3">
                    {/* Drag handle */}
                    <GripVertical
                      className="w-5 h-5 text-[#444444] hover:text-[#666666] cursor-grab active:cursor-grabbing mt-0.5 shrink-0 transition-colors"
                      title="Drag to reorder"
                    />

                    {/* Scene number */}
                    <div className="flex items-center justify-center w-8 h-8 bg-[#6366F1]/20 rounded-full shrink-0">
                      <span className="text-[#818CF8] text-xs font-semibold">{scene.order_index}</span>
                    </div>

                    <div>
                      <h3 className="text-[#F5F5F5] font-semibold text-sm">
                        {scene.title}
                      </h3>
                      <p className="text-[#666666] font-mono text-xs mt-0.5">~{scene.duration_estimate}s</p>
                    </div>
                  </div>

                  {/* Action buttons */}
                  <div className="flex items-center gap-2 shrink-0">
                    {/* Split button */}
                    <button
                      title="Split scene"
                      onClick={() => openSplit(scene.id, scene.description)}
                      className="flex items-center gap-1.5 rounded-lg border border-[#2A2A2A] hover:border-[#3A3A3A] px-2.5 py-1.5 text-[#A0A0A0] hover:text-[#F5F5F5] transition-colors"
                    >
                      <Scissors className="w-3.5 h-3.5" />
                    </button>

                    {/* Generate prompt button */}
                    <button
                      onClick={() => handleGeneratePrompt(scene.id)}
                      disabled={generating[scene.id]}
                      className="flex items-center gap-1.5 rounded-lg bg-[#6366F1]/10 border border-[#6366F1]/30 hover:bg-[#6366F1]/20 hover:border-[#6366F1]/50 px-3 py-1.5 text-sm text-[#818CF8] disabled:opacity-50 transition-colors"
                    >
                      {generating[scene.id] ? (
                        <>
                          <svg className="animate-spin h-3.5 w-3.5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                          </svg>
                          <span>Generating...</span>
                        </>
                      ) : (
                        <>
                          <Wand2 className="w-3.5 h-3.5" />
                          <span>{prompts[scene.id] ? 'Regenerate' : 'Generate Prompt'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Description */}
                <p className="text-[#A0A0A0] text-sm leading-relaxed">{scene.description}</p>

                {/* Voiceover */}
                {scene.voiceover_text && (
                  <p className="text-[#666666] text-xs italic">Voiceover: {scene.voiceover_text}</p>
                )}

                {/* Character picker */}
                {projectCharacters.length > 0 && (
                  <div className="relative">
                    <button
                      onClick={() => setCharPickerOpen((prev) => ({ ...prev, [scene.id]: !prev[scene.id] }))}
                      className="flex items-center gap-1.5 text-xs border border-[#2A2A2A] hover:border-[#3A3A3A] rounded-lg px-2.5 py-1.5 text-[#A0A0A0] hover:text-[#F5F5F5] transition-colors"
                    >
                      <Users className="w-3.5 h-3.5" />
                      Characters ({sceneCharacters[scene.id]?.size ?? 0}/{projectCharacters.length})
                    </button>
                    <AnimatePresence>
                      {charPickerOpen[scene.id] && (
                        <motion.div
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.15 }}
                          className="absolute z-10 mt-1.5 left-0 bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl shadow-2xl p-3 space-y-1 min-w-44"
                        >
                          {projectCharacters.map((char) => {
                            const checked = sceneCharacters[scene.id]?.has(char.id) ?? false
                            return (
                              <label key={char.id} className="flex items-center gap-2 cursor-pointer text-xs text-[#A0A0A0] hover:text-[#F5F5F5] py-1 px-1 rounded hover:bg-[#222222] transition-colors">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => handleToggleCharacter(scene.id, char.id)}
                                  className="accent-[#6366F1] rounded"
                                />
                                {char.name}
                              </label>
                            )
                          })}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )}

                {/* Color grading + transitions collapsible panel */}
                <div className="border-t border-[#1F1F1F] pt-3">
                  <button
                    onClick={() => setGradingOpen((prev) => ({ ...prev, [scene.id]: !prev[scene.id] }))}
                    className="text-xs text-[#666666] hover:text-[#A0A0A0] flex items-center gap-1.5 transition-colors"
                  >
                    {gradingOpen[scene.id] ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                    <Palette className="w-3.5 h-3.5" />
                    <span>Color Grading &amp; Transitions</span>
                  </button>

                  <AnimatePresence>
                    {gradingOpen[scene.id] && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                      >
                        <div className="mt-3 space-y-5 bg-white/5 backdrop-blur-xl border border-white/10 rounded-xl p-5">
                          {/* Transition settings */}
                          <div className="space-y-3">
                            <h5 className="text-xs font-semibold text-[#A0A0A0] uppercase tracking-wide flex items-center gap-1.5">
                              <Camera className="w-3.5 h-3.5 text-[#6366F1]" />
                              Transition (entering this scene)
                            </h5>
                            <div className="grid grid-cols-2 gap-4">
                              <div>
                                <label className="block text-xs text-[#666666] mb-1.5">Type</label>
                                <select
                                  value={getSceneSetting(scene.id, 'transition_type', 'cut')}
                                  onChange={(e) => handleSettingChange(scene.id, 'transition_type', e.target.value)}
                                  className="w-full rounded-lg bg-[#0F0F0F] border border-[#2A2A2A] px-2.5 py-1.5 text-[#F5F5F5] text-xs focus:outline-none focus:border-[#6366F1] transition-colors"
                                >
                                  {['cut', 'fade', 'dissolve', 'wipe_left', 'wipe_right', 'slide_left', 'slide_right', 'circle_open', 'circle_close'].map((v) => (
                                    <option key={v} value={v}>{v.replace('_', ' ')}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-xs text-[#666666] mb-1.5">
                                  Duration (s): {Number(getSceneSetting(scene.id, 'transition_duration', 0.5)).toFixed(1)}
                                </label>
                                <input
                                  type="range"
                                  min={0.1}
                                  max={3}
                                  step={0.1}
                                  value={getSceneSetting(scene.id, 'transition_duration', 0.5)}
                                  onChange={(e) => handleSettingChange(scene.id, 'transition_duration', parseFloat(e.target.value))}
                                  className="w-full accent-[#6366F1]"
                                />
                              </div>
                            </div>
                          </div>

                          {/* Color grading sliders */}
                          <div className="space-y-4">
                            <h5 className="text-xs font-semibold text-[#A0A0A0] uppercase tracking-wide flex items-center gap-1.5">
                              <Palette className="w-3.5 h-3.5 text-[#6366F1]" />
                              Color Grading
                            </h5>

                            {/* Brightness */}
                            <div>
                              <div className="flex justify-between text-xs mb-1.5">
                                <span className="text-[#666666] flex items-center gap-1.5">
                                  <Sun className="w-3 h-3" />
                                  Brightness
                                </span>
                                <span className="text-[#A0A0A0] font-mono">{Number(getSceneSetting(scene.id, 'brightness', 0)).toFixed(2)}</span>
                              </div>
                              <input
                                type="range"
                                min={-1}
                                max={1}
                                step={0.01}
                                value={getSceneSetting(scene.id, 'brightness', 0)}
                                onChange={(e) => handleSettingChange(scene.id, 'brightness', parseFloat(e.target.value))}
                                className="w-full accent-[#6366F1]"
                              />
                              <div className="flex justify-between text-[10px] text-[#444444] mt-0.5">
                                <span>-1.0</span><span>0</span><span>1.0</span>
                              </div>
                            </div>

                            {/* Contrast */}
                            <div>
                              <div className="flex justify-between text-xs mb-1.5">
                                <span className="text-[#666666]">Contrast</span>
                                <span className="text-[#A0A0A0] font-mono">{Number(getSceneSetting(scene.id, 'contrast', 1)).toFixed(2)}</span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={2}
                                step={0.01}
                                value={getSceneSetting(scene.id, 'contrast', 1)}
                                onChange={(e) => handleSettingChange(scene.id, 'contrast', parseFloat(e.target.value))}
                                className="w-full accent-[#6366F1]"
                              />
                              <div className="flex justify-between text-[10px] text-[#444444] mt-0.5">
                                <span>0</span><span>1.0</span><span>2.0</span>
                              </div>
                            </div>

                            {/* Saturation */}
                            <div>
                              <div className="flex justify-between text-xs mb-1.5">
                                <span className="text-[#666666]">Saturation</span>
                                <span className="text-[#A0A0A0] font-mono">{Number(getSceneSetting(scene.id, 'saturation', 1)).toFixed(2)}</span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={3}
                                step={0.01}
                                value={getSceneSetting(scene.id, 'saturation', 1)}
                                onChange={(e) => handleSettingChange(scene.id, 'saturation', parseFloat(e.target.value))}
                                className="w-full accent-[#6366F1]"
                              />
                              <div className="flex justify-between text-[10px] text-[#444444] mt-0.5">
                                <span>0</span><span>1.0</span><span>3.0</span>
                              </div>
                            </div>

                            {/* Temperature */}
                            <div>
                              <div className="flex justify-between text-xs mb-1.5">
                                <span className="text-[#666666]">Temperature</span>
                                <span className="text-[#A0A0A0] font-mono">{Number(getSceneSetting(scene.id, 'temperature', 0)).toFixed(2)}</span>
                              </div>
                              <input
                                type="range"
                                min={-1}
                                max={1}
                                step={0.01}
                                value={getSceneSetting(scene.id, 'temperature', 0)}
                                onChange={(e) => handleSettingChange(scene.id, 'temperature', parseFloat(e.target.value))}
                                className="w-full accent-[#6366F1]"
                              />
                              <div className="flex justify-between text-[10px] text-[#444444] mt-0.5">
                                <span>Cool</span><span>Neutral</span><span>Warm</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Prompt display */}
                {prompts[scene.id] && (
                  <div className="bg-[#1A1A1A] rounded-xl p-4 space-y-2.5 border border-[#2A2A2A]">
                    <p className="text-xs font-medium text-[#6366F1] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      Veo 3 Prompt
                    </p>
                    <p className="text-sm text-[#A0A0A0] leading-relaxed">{prompts[scene.id].prompt_text}</p>
                    {prompts[scene.id].camera_direction && (
                      <p className="text-xs text-[#666666] flex items-center gap-1.5">
                        <Camera className="w-3 h-3 text-[#6366F1]" />
                        {prompts[scene.id].camera_direction}
                      </p>
                    )}
                    {prompts[scene.id].lighting && (
                      <p className="text-xs text-[#666666] flex items-center gap-1.5">
                        <Sun className="w-3 h-3 text-[#6366F1]" />
                        {prompts[scene.id].lighting}
                      </p>
                    )}
                    {/* Save as template button */}
                    <button
                      onClick={() => handleSaveAsTemplate(scene.id)}
                      disabled={savingTemplate[scene.id]}
                      className="flex items-center gap-1.5 text-xs text-[#666666] hover:text-[#A0A0A0] disabled:opacity-50 border border-[#2A2A2A] hover:border-[#3A3A3A] rounded-lg px-2.5 py-1 mt-1 transition-colors"
                    >
                      <BookmarkPlus className="w-3 h-3" />
                      {savingTemplate[scene.id] ? 'Saving...' : 'Save as Template'}
                    </button>
                  </div>
                )}
              </div>

              {/* Merge button between adjacent cards */}
              {index < scenes.length - 1 && (
                <div className="flex justify-center py-1">
                  <button
                    onClick={() => handleMerge(scene.id, scenes[index + 1].id)}
                    disabled={!!mergeLoading[scene.id]}
                    title={`Merge with scene ${index + 2}`}
                    className="flex items-center gap-1.5 text-xs text-[#444444] hover:text-[#666666] disabled:opacity-50 border border-[#1F1F1F] hover:border-[#2A2A2A] rounded-lg px-3 py-1 transition-colors"
                  >
                    <Merge className="w-3 h-3" />
                    {mergeLoading[scene.id] ? 'Merging...' : 'Merge with next'}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Bottom progress bar + actions */}
        {scenes.length > 0 && (
          <div className="bg-[#141414] border border-[#2A2A2A] rounded-xl p-5 space-y-4">
            {/* Progress indicator */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <span className="text-sm font-medium text-[#F5F5F5]">
                  {promptCount} of {scenes.length} prompts ready
                </span>
                <div className="w-44 h-1.5 bg-[#222222] rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500 ease-out"
                    style={{
                      width: `${scenes.length > 0 ? (promptCount / scenes.length) * 100 : 0}%`,
                      background: 'linear-gradient(90deg, #6366F1, #818CF8)',
                    }}
                  />
                </div>
              </div>

              {/* Bulk generate button */}
              {!allPromptsReady() && (
                <button
                  onClick={handleGenerateAllPrompts}
                  disabled={bulkGenerating}
                  className="flex items-center gap-2 rounded-lg bg-[#6366F1] hover:bg-[#818CF8] disabled:opacity-50 px-4 py-2 text-sm font-medium text-white transition-colors"
                >
                  <Wand2 className="w-4 h-4" />
                  {bulkGenerating
                    ? `Generating ${bulkProgress.done}/${bulkProgress.total}...`
                    : `Generate All Missing Prompts (${scenes.length - promptCount})`}
                </button>
              )}
            </div>

            {/* Continue button */}
            <div className="flex items-center gap-3">
              <button
                onClick={() => navigate(`/project/${id}/generate`)}
                className="flex items-center gap-2 rounded-lg bg-[#6366F1] hover:bg-[#818CF8] px-6 py-2.5 font-medium text-white transition-colors shadow-[0_0_20px_rgba(99,102,241,0.15)]"
              >
                Continue to Generate
                <ArrowRight className="w-4 h-4" />
              </button>
              {promptCount === 0 && (
                <span className="text-xs text-[#666666]">Scenes without prompts can generate prompt + video in one click on the next page.</span>
              )}
              {promptCount > 0 && !allPromptsReady() && (
                <span className="text-xs text-[#666666]">{promptCount} scenes ready. Others can generate prompt + video on the next page.</span>
              )}
            </div>
          </div>
        )}

      </div>
    </div>
  )
}
