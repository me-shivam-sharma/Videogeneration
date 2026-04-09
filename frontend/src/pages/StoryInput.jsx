import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { getProject, updateProject, analyzeStory } from '../services/api'
import { sceneApi } from '../services/sceneApi'
import { referenceApi } from '../services/referenceApi'
import { useProject } from '../store/ProjectContext'
import { Sparkles, Scissors, CheckCircle2, XCircle, Upload, Trash2 } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'

export default function StoryInput() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { state, dispatch } = useProject()
  const [story, setStory] = useState('')
  const [analysis, setAnalysis] = useState(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [segmenting, setSegmenting] = useState(false)

  // Reference materials state
  const [references, setReferences] = useState([])
  const [refLoading, setRefLoading] = useState(false)
  const [refError, setRefError] = useState(null)
  const [refUploading, setRefUploading] = useState(false)
  const [refDragOver, setRefDragOver] = useState(false)
  const [refDescriptions, setRefDescriptions] = useState({}) // id -> description text
  const refInputRef = useRef(null)

  useEffect(() => {
    getProject(id).then((p) => {
      dispatch({ type: 'SET_PROJECT', payload: p })
      setStory(p.story_text)
    })
    loadReferences()
  }, [id, dispatch])

  async function loadReferences() {
    setRefLoading(true)
    setRefError(null)
    try {
      const data = await referenceApi.list(id)
      setReferences(data || [])
    } catch (err) {
      setRefError(err.message)
    } finally {
      setRefLoading(false)
    }
  }

  async function handleRefUpload(file) {
    if (!file) return
    setRefUploading(true)
    setRefError(null)
    try {
      await referenceApi.upload(id, file)
      await loadReferences()
    } catch (err) {
      setRefError(err.message)
    } finally {
      setRefUploading(false)
    }
  }

  async function handleRefDelete(refId) {
    if (!window.confirm('Delete this reference file?')) return
    try {
      await referenceApi.delete(refId)
      await loadReferences()
    } catch (err) {
      setRefError(err.message)
    }
  }

  function getFileTypeLabel(filename) {
    if (!filename) return 'file'
    const ext = filename.split('.').pop().toLowerCase()
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(ext)) return 'image'
    if (ext === 'pdf') return 'pdf'
    if (['txt', 'md', 'fountain', 'fdx'].includes(ext)) return 'script'
    return ext
  }

  async function handleAnalyze() {
    setAnalyzing(true)
    try {
      if (story !== state.project?.story_text) {
        await updateProject(id, { story_text: story })
      }
      const result = await analyzeStory(id)
      setAnalysis(result)
    } catch (err) {
      dispatch({ type: 'SET_ERROR', payload: err.message })
    } finally {
      setAnalyzing(false)
    }
  }

  async function handleSegment() {
    setSegmenting(true)
    try {
      if (story !== state.project?.story_text) {
        await updateProject(id, { story_text: story })
      }
      await sceneApi.segment(id)
      navigate(`/project/${id}/config`)
    } catch (err) {
      dispatch({ type: 'SET_ERROR', payload: err.message || 'Segmentation failed' })
    } finally {
      setSegmenting(false)
    }
  }

  const qualityColor = analysis
    ? analysis.quality === 'high'
      ? '#22C55E'
      : analysis.quality === 'medium'
        ? '#EAB308'
        : '#EF4444'
    : '#666666'

  const qualityPercent = analysis
    ? analysis.quality === 'high'
      ? 100
      : analysis.quality === 'medium'
        ? 60
        : 30
    : 0

  return (
    <div className="max-w-3xl mx-auto space-y-8 py-8">
      {/* Page header */}
      <div>
        <h2 className="text-3xl font-bold text-[#F5F5F5] tracking-tight">Story Input</h2>
        <p className="text-[#A0A0A0] mt-1 text-sm">Write your narrative and let AI break it into filmable scenes.</p>
      </div>

      {/* Focus Mode Story Editor */}
      <div className="space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-wider text-[#666666]">
          Story
        </label>
        <div className="relative">
          <textarea
            className="w-full min-h-[300px] bg-[#0F0F0F] border border-[#2A2A2A] rounded-xl px-5 py-4 text-[#F5F5F5] text-base leading-relaxed placeholder-[#666666] resize-y transition-all duration-200 focus:outline-none focus:border-[#6366F1] focus:shadow-[0_0_20px_rgba(99,102,241,0.1)]"
            value={story}
            onChange={(e) => setStory(e.target.value)}
            placeholder="Write or paste your story..."
          />
          <span className="absolute bottom-3 right-4 text-xs text-[#666666] font-mono select-none">
            {story.length} chars
          </span>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex gap-3">
        <button
          onClick={handleAnalyze}
          disabled={analyzing || segmenting || story.length < 50}
          className="inline-flex items-center gap-2 bg-[#222222] border border-[#2A2A2A] hover:border-[#3A3A3A] disabled:opacity-40 px-6 py-2.5 rounded-lg font-medium text-[#F5F5F5] transition-all duration-200 cursor-pointer disabled:cursor-not-allowed"
        >
          <Sparkles size={16} />
          {analyzing ? 'Analyzing...' : 'Analyze Story'}
        </button>
        <button
          onClick={handleSegment}
          disabled={segmenting || analyzing || story.length < 50}
          className="inline-flex items-center gap-2 bg-[#6366F1] hover:bg-[#818CF8] disabled:opacity-40 px-6 py-2.5 rounded-lg font-medium text-white shadow-[0_0_20px_rgba(99,102,241,0.15)] transition-all duration-200 cursor-pointer disabled:cursor-not-allowed"
        >
          <Scissors size={16} />
          {segmenting ? 'Segmenting...' : 'Segment into Scenes'}
        </button>
      </div>

      {/* Analysis Results */}
      <AnimatePresence>
        {analysis && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
            className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-xl p-6 space-y-5"
          >
            {/* Valid / Invalid indicator */}
            <div className="flex items-center gap-3">
              {analysis.is_valid ? (
                <CheckCircle2 size={28} className="text-[#22C55E] shrink-0" />
              ) : (
                <XCircle size={28} className="text-[#EF4444] shrink-0" />
              )}
              <span className="text-lg font-semibold text-[#F5F5F5]">
                {analysis.is_valid ? 'Story is valid' : 'Story needs work'}
              </span>
            </div>

            {/* Quality gauge + Scene count row */}
            <div className="grid grid-cols-2 gap-6">
              {/* Quality gauge */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#666666]">Quality</span>
                  <span className="text-xs font-medium capitalize" style={{ color: qualityColor }}>
                    {analysis.quality}
                  </span>
                </div>
                <div className="h-2 bg-[#1A1A1A] rounded-full overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${qualityPercent}%` }}
                    transition={{ duration: 0.6, ease: 'easeOut' }}
                    className="h-full rounded-full"
                    style={{ backgroundColor: qualityColor }}
                  />
                </div>
              </div>

              {/* Scene count */}
              <div className="text-center">
                <p className="text-3xl font-bold text-[#F5F5F5] font-mono">{analysis.estimated_scene_count}</p>
                <p className="text-xs text-[#666666] uppercase tracking-wider mt-1">estimated scenes</p>
              </div>
            </div>

            {/* Suggestions chips */}
            {analysis.suggestions?.length > 0 && (
              <div className="space-y-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#666666]">Suggestions</span>
                <div className="flex flex-wrap gap-2">
                  {analysis.suggestions.map((s, i) => (
                    <span
                      key={i}
                      className="inline-block bg-[#222222] border border-[#2A2A2A] text-[#A0A0A0] text-xs px-3 py-1.5 rounded-full"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Reference Materials Section */}
      <div className="bg-[#141414] border border-[#2A2A2A] rounded-xl p-6 space-y-4">
        <div>
          <h3 className="text-lg font-semibold text-[#F5F5F5]">Reference Materials</h3>
          <p className="text-[#666666] text-sm mt-1">Upload images, PDFs, or scripts to provide visual or narrative references.</p>
        </div>

        {refError && <p className="text-[#EF4444] text-sm">{refError}</p>}

        {/* Upload zone */}
        <div
          onDragOver={(e) => { e.preventDefault(); setRefDragOver(true) }}
          onDragLeave={() => setRefDragOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setRefDragOver(false)
            const file = e.dataTransfer.files[0]
            if (file) handleRefUpload(file)
          }}
          onClick={() => refInputRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all duration-200 ${
            refDragOver
              ? 'border-[#6366F1] bg-[#6366F1]/5'
              : 'border-[#2A2A2A] hover:border-[#3A3A3A]'
          }`}
        >
          <input
            ref={refInputRef}
            type="file"
            accept="image/*,.pdf,.txt,.md,.fountain,.fdx"
            className="hidden"
            onChange={(e) => handleRefUpload(e.target.files[0])}
          />
          <Upload size={24} className="mx-auto mb-2 text-[#666666]" />
          <p className="text-[#A0A0A0] text-sm">
            {refUploading ? 'Uploading...' : 'Drop file here or click to browse'}
          </p>
          <p className="text-[#666666] text-xs mt-1">Images, PDFs, scripts supported</p>
        </div>

        {/* File list */}
        {refLoading ? (
          <p className="text-[#A0A0A0] text-sm">Loading references...</p>
        ) : references.length === 0 ? (
          <p className="text-[#666666] text-sm">No reference files yet.</p>
        ) : (
          <div className="space-y-2">
            {references.map((ref) => {
              const typeLabel = getFileTypeLabel(ref.file_name || ref.filename)
              return (
                <div key={ref.id} className="bg-[#1A1A1A] rounded-lg p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-xs bg-[#6366F1]/10 text-[#818CF8] px-2 py-0.5 rounded font-medium shrink-0">
                        {typeLabel}
                      </span>
                      <p className="text-sm text-[#F5F5F5] truncate">{ref.file_name || ref.filename || ref.display_name}</p>
                    </div>
                    <button
                      onClick={() => handleRefDelete(ref.id)}
                      className="text-[#666666] hover:text-[#EF4444] transition-colors duration-150 p-1 shrink-0"
                      title="Delete"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="Description (optional)..."
                    value={refDescriptions[ref.id] ?? ref.description ?? ''}
                    onChange={(e) =>
                      setRefDescriptions((prev) => ({ ...prev, [ref.id]: e.target.value }))
                    }
                    className="w-full rounded-lg bg-[#0F0F0F] border border-[#2A2A2A] px-3 py-1.5 text-[#F5F5F5] text-xs placeholder-[#666666] focus:outline-none focus:border-[#6366F1] transition-colors duration-200"
                  />
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
