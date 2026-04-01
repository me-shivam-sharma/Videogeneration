import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { getProject, updateProject, analyzeStory } from '../services/api'
import { sceneApi } from '../services/sceneApi'
import { referenceApi } from '../services/referenceApi'
import { useProject } from '../store/ProjectContext'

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

  return (
    <div className="max-w-3xl space-y-6">
      <h2 className="text-2xl font-bold">Story Input</h2>
      <textarea
        className="w-full rounded bg-gray-900 border border-gray-700 px-4 py-3 h-60 focus:outline-none focus:border-blue-500"
        value={story}
        onChange={(e) => setStory(e.target.value)}
        placeholder="Write or paste your story..."
      />
      <div className="flex gap-3">
        <button
          onClick={handleAnalyze}
          disabled={analyzing || segmenting || story.length < 50}
          className="bg-purple-600 hover:bg-purple-700 disabled:opacity-50 px-6 py-2 rounded font-medium"
        >
          {analyzing ? 'Analyzing...' : 'Analyze Story'}
        </button>
        <button
          onClick={handleSegment}
          disabled={segmenting || analyzing || story.length < 50}
          className="bg-green-600 hover:bg-green-700 disabled:opacity-50 px-6 py-2 rounded font-medium"
        >
          {segmenting ? 'Segmenting...' : 'Segment into Scenes'}
        </button>
      </div>

      {analysis && (
        <div className="bg-gray-900 border border-gray-700 rounded p-4 space-y-2">
          <div className="flex items-center gap-2">
            <span className={analysis.is_valid ? 'text-green-400' : 'text-red-400'}>
              {analysis.is_valid ? 'Valid' : 'Needs work'}
            </span>
            <span className="text-gray-400">Quality: {analysis.quality}</span>
            <span className="text-gray-400">~{analysis.estimated_scene_count} scenes</span>
          </div>
          {analysis.suggestions?.length > 0 && (
            <ul className="text-sm text-gray-300 list-disc ml-4">
              {analysis.suggestions.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Reference Materials Section */}
      <div className="bg-gray-900 rounded-lg p-6 border border-gray-700 space-y-4">
        <h3 className="text-lg font-semibold">Reference Materials</h3>
        <p className="text-gray-500 text-sm">Upload images, PDFs, or scripts to provide visual or narrative references.</p>

        {refError && <p className="text-red-400 text-sm">{refError}</p>}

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
          className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors ${
            refDragOver ? 'border-blue-400 bg-blue-900/20' : 'border-gray-600 hover:border-gray-400'
          }`}
        >
          <input
            ref={refInputRef}
            type="file"
            accept="image/*,.pdf,.txt,.md,.fountain,.fdx"
            className="hidden"
            onChange={(e) => handleRefUpload(e.target.files[0])}
          />
          <p className="text-gray-400 text-sm">
            {refUploading ? 'Uploading...' : 'Drop file here or click to browse'}
          </p>
          <p className="text-gray-600 text-xs mt-1">Images, PDFs, scripts supported</p>
        </div>

        {/* File list */}
        {refLoading ? (
          <p className="text-gray-400 text-sm">Loading references...</p>
        ) : references.length === 0 ? (
          <p className="text-gray-500 text-sm">No reference files yet.</p>
        ) : (
          <div className="space-y-2">
            {references.map((ref) => {
              const typeLabel = getFileTypeLabel(ref.file_name || ref.filename)
              return (
                <div key={ref.id} className="bg-gray-800 rounded-lg p-4 border border-gray-700 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-xs text-purple-400 bg-purple-900/30 px-2 py-0.5 rounded shrink-0">
                        {typeLabel}
                      </span>
                      <p className="text-sm text-white truncate">{ref.file_name || ref.filename || ref.display_name}</p>
                    </div>
                    <button
                      onClick={() => handleRefDelete(ref.id)}
                      className="bg-red-600 hover:bg-red-700 text-white px-3 py-1 rounded text-xs shrink-0"
                    >
                      Delete
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="Description (optional)..."
                    value={refDescriptions[ref.id] ?? ref.description ?? ''}
                    onChange={(e) =>
                      setRefDescriptions((prev) => ({ ...prev, [ref.id]: e.target.value }))
                    }
                    className="w-full rounded bg-gray-700 border border-gray-600 px-2 py-1 text-white text-xs"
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
