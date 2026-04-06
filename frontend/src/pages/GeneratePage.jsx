import { useEffect, useState, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { sceneApi } from '../services/sceneApi'
import { promptApi } from '../services/promptApi'
import { generationApi } from '../services/generationApi'
import { timelineApi } from '../services/timelineApi'
import SceneCard from '../components/generate/SceneCard'

export default function GeneratePage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [scenes, setScenes] = useState([])
  const [prompts, setPrompts] = useState({})       // sceneId -> prompt
  const [generations, setGenerations] = useState({}) // sceneId -> generation
  const [onTimelineIds, setOnTimelineIds] = useState(new Set()) // generation IDs already on timeline
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const pollRef = useRef(null)

  // ── Load scenes + prompts + timeline state on mount
  useEffect(() => {
    async function load() {
      try {
        const sceneList = await sceneApi.list(id)
        setScenes(sceneList)

        const promptMap = {}
        for (const scene of sceneList) {
          try {
            const scenePrompts = await promptApi.getByScene(scene.id)
            if (scenePrompts?.length > 0) promptMap[scene.id] = scenePrompts[0]
          } catch {}
        }
        setPrompts(promptMap)

        // Load any existing generations
        try {
          const statuses = await generationApi.batchStatus(id)
          if (statuses) {
            const genMap = {}
            statuses.forEach((g) => { genMap[g.scene_id] = g })
            setGenerations(genMap)
          }
        } catch {}

        // Preload timeline to know which clips are already added
        try {
          const timeline = await timelineApi.getTimeline(id)
          const edl = timeline.state || timeline
          const videoClips = edl.tracks?.video || []
          const ids = new Set(videoClips.map((c) => c.generation_id).filter(Boolean))
          setOnTimelineIds(ids)
        } catch {}
      } catch (err) {
        setError(err.message || 'Failed to load scenes')
      } finally {
        setLoading(false)
      }
    }
    load()
    return () => { if (pollRef.current) clearInterval(pollRef.current) }
  }, [id])

  // ── Poll for active generations
  useEffect(() => {
    const active = Object.values(generations).filter(
      (g) => g.status === 'processing' || g.status === 'queued'
    )
    if (active.length > 0 && !pollRef.current) {
      pollRef.current = setInterval(async () => {
        try {
          const statuses = await generationApi.batchStatus(id)
          if (!statuses) return
          const genMap = {}
          statuses.forEach((g) => { genMap[g.scene_id] = g })
          setGenerations(genMap)
          const stillActive = statuses.filter(
            (g) => g.status === 'processing' || g.status === 'queued'
          )
          if (stillActive.length === 0) {
            clearInterval(pollRef.current)
            pollRef.current = null
          }
        } catch {}
      }, 3000)
    } else if (active.length === 0 && pollRef.current) {
      clearInterval(pollRef.current)
      pollRef.current = null
    }
  }, [generations, id])

  function handleGenerationUpdate(sceneId, gen) {
    setGenerations((prev) => ({ ...prev, [sceneId]: gen }))
  }

  const handleAddedToTimeline = useCallback((generationId) => {
    setOnTimelineIds((prev) => new Set([...prev, generationId]))
  }, [])

  const successCount = Object.values(generations).filter((g) => g.status === 'success').length
  const totalScenes = scenes.length

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">Clip Workshop</h2>
          <p className="text-sm text-gray-500 mt-1">
            Generate, preview, and refine clips in any order. Add the ones you like to the timeline.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(`/project/${id}/scenes`)}
            className="border border-gray-600 hover:border-gray-400 px-4 py-2 rounded text-sm"
          >
            &larr; Scenes
          </button>
          <button
            onClick={() => navigate(`/project/${id}/timeline`)}
            className="rounded bg-green-600 hover:bg-green-700 px-4 py-2 text-sm font-medium"
          >
            Open Timeline &rarr;
          </button>
        </div>
      </div>

      {error && <p className="text-red-400 text-sm">{error}</p>}

      {/* Progress bar */}
      <div className="flex items-center gap-3">
        <span className="text-xs text-gray-400">
          {successCount} of {totalScenes} clips generated
        </span>
        <div className="flex-1 h-1.5 bg-gray-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-green-500 rounded-full transition-all duration-500"
            style={{ width: `${totalScenes > 0 ? (successCount / totalScenes) * 100 : 0}%` }}
          />
        </div>
      </div>

      {/* Scene cards */}
      <div className="space-y-4">
        {scenes.map((scene) => (
          <SceneCard
            key={scene.id}
            projectId={id}
            scene={scene}
            initialPrompt={prompts[scene.id] || null}
            generation={generations[scene.id] || null}
            alreadyOnTimeline={onTimelineIds.has(generations[scene.id]?.id)}
            onGenerationUpdate={handleGenerationUpdate}
            onAddedToTimeline={handleAddedToTimeline}
          />
        ))}
      </div>
    </div>
  )
}
