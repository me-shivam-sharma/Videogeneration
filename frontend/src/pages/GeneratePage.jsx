import { useEffect, useState, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { sceneApi } from '../services/sceneApi'
import { promptApi } from '../services/promptApi'
import { generationApi } from '../services/generationApi'

const STATUS_COLORS = {
  queued: 'bg-yellow-600',
  processing: 'bg-blue-600',
  success: 'bg-green-600',
  failed: 'bg-red-600',
}

// Default max_retries if the server doesn't return it
const DEFAULT_MAX_RETRIES = 3

function StatusBadge({ status }) {
  return (
    <span className={`rounded px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[status] || 'bg-gray-600'}`}>
      {status}
    </span>
  )
}

export default function GeneratePage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [scenes, setScenes] = useState([])
  const [prompts, setPrompts] = useState({}) // sceneId -> latest prompt
  const [generations, setGenerations] = useState({}) // sceneId -> generation
  const [retrying, setRetrying] = useState({}) // sceneId -> bool
  const [approving, setApproving] = useState({}) // genId -> bool
  const [rejecting, setRejecting] = useState({}) // genId -> bool
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const pollRef = useRef(null)

  useEffect(() => {
    async function load() {
      try {
        const sceneList = await sceneApi.list(id)
        setScenes(sceneList)
        const promptMap = {}
        for (const scene of sceneList) {
          try {
            const scenePrompts = await promptApi.getByScene(scene.id)
            if (scenePrompts && scenePrompts.length > 0) {
              promptMap[scene.id] = scenePrompts[0]
            }
          } catch (_) { /* no prompt yet */ }
        }
        setPrompts(promptMap)
      } catch (err) {
        setError(err.message || 'Failed to load scenes')
      } finally {
        setLoading(false)
      }
    }
    load()
    return () => { if (pollRef.current) clearInterval(pollRef.current) }
  }, [id])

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
        } catch (_) {}
      }, 3000)
    } else if (active.length === 0 && pollRef.current) {
      clearInterval(pollRef.current)
      pollRef.current = null
    }
  }, [generations, id])

  const [generatingPrompt, setGeneratingPrompt] = useState({}) // sceneId -> bool

  async function handleGenerate(scene) {
    const prompt = prompts[scene.id]
    if (!prompt) {
      // No prompt yet — generate prompt first, then video in one flow
      await handleGeneratePromptAndVideo(scene)
      return
    }
    setError(null)
    try {
      const gen = await generationApi.generateVideo(prompt.id)
      setGenerations((prev) => ({ ...prev, [scene.id]: gen }))
    } catch (err) {
      setError(err.message || 'Failed to start video generation')
    }
  }

  async function handleGeneratePromptAndVideo(scene) {
    setGeneratingPrompt((prev) => ({ ...prev, [scene.id]: true }))
    setError(null)
    try {
      // Step 1: Generate prompt
      const scenePrompts = await promptApi.generate(scene.id)
      const prompt = scenePrompts
      setPrompts((prev) => ({ ...prev, [scene.id]: prompt }))

      // Step 2: Generate video with the new prompt
      const gen = await generationApi.generateVideo(prompt.id)
      setGenerations((prev) => ({ ...prev, [scene.id]: gen }))
    } catch (err) {
      setError(err.message || 'Failed to generate prompt + video')
    } finally {
      setGeneratingPrompt((prev) => ({ ...prev, [scene.id]: false }))
    }
  }

  async function handleRetry(scene) {
    const prompt = prompts[scene.id]
    if (!prompt) return
    setRetrying((prev) => ({ ...prev, [scene.id]: true }))
    setError(null)
    try {
      const gen = await generationApi.generateVideo(prompt.id)
      setGenerations((prev) => ({ ...prev, [scene.id]: gen }))
    } catch (err) {
      setError(err.message || 'Failed to retry video generation')
    } finally {
      setRetrying((prev) => ({ ...prev, [scene.id]: false }))
    }
  }

  async function handleApprove(genId, sceneId) {
    setApproving((prev) => ({ ...prev, [genId]: true }))
    try {
      await generationApi.approve(genId)
      setGenerations((prev) => ({
        ...prev,
        [sceneId]: { ...prev[sceneId], approved: true, rejected: false },
      }))
    } catch (err) {
      setError(err.message || 'Failed to approve')
    } finally {
      setApproving((prev) => ({ ...prev, [genId]: false }))
    }
  }

  async function handleReject(genId, sceneId) {
    setRejecting((prev) => ({ ...prev, [genId]: true }))
    try {
      await generationApi.reject(genId)
      setGenerations((prev) => ({
        ...prev,
        [sceneId]: { ...prev[sceneId], rejected: true, approved: false },
      }))
    } catch (err) {
      setError(err.message || 'Failed to reject')
    } finally {
      setRejecting((prev) => ({ ...prev, [genId]: false }))
    }
  }

  const allDone =
    scenes.length > 0 && scenes.every((s) => generations[s.id]?.status === 'success')

  if (loading) return <p className="text-gray-400">Loading...</p>

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">Video Generation</h2>
        <button
          onClick={() => navigate(`/project/${id}/scenes`)}
          className="border border-gray-600 hover:border-gray-400 px-4 py-2 rounded text-sm"
        >
          &larr; Back to Scenes
        </button>
      </div>

      {error && <p className="text-red-400 text-sm">{error}</p>}

      {scenes.map((scene) => {
        const gen = generations[scene.id]
        const hasPrompt = !!prompts[scene.id]
        const isProcessing = gen?.status === 'processing' || gen?.status === 'queued'
        const isFailed = gen?.status === 'failed'
        const isSuccess = gen?.status === 'success'
        const retryCount = gen?.retry_count ?? 0
        const maxRetries = gen?.max_retries ?? DEFAULT_MAX_RETRIES

        return (
          <div key={scene.id} className="rounded bg-gray-900 border border-gray-700 p-4 space-y-3">
            <div className="flex justify-between items-center gap-4">
              <h3 className="font-semibold">
                {scene.order_index}. {scene.title}
              </h3>
              <div className="flex items-center gap-2">
                {gen && <StatusBadge status={gen.status} />}
                {!gen && hasPrompt && (
                  <button
                    onClick={() => handleGenerate(scene)}
                    className="rounded bg-blue-600 hover:bg-blue-700 px-3 py-1 text-sm"
                  >
                    Generate
                  </button>
                )}
                {!gen && !hasPrompt && (
                  <button
                    onClick={() => handleGeneratePromptAndVideo(scene)}
                    disabled={generatingPrompt[scene.id]}
                    className="rounded bg-purple-600 hover:bg-purple-700 disabled:opacity-50 px-3 py-1 text-sm"
                  >
                    {generatingPrompt[scene.id] ? 'Generating prompt...' : 'Generate Prompt + Video'}
                  </button>
                )}
                {/* Manual retry button for failed generations */}
                {isFailed && (
                  <button
                    onClick={() => handleRetry(scene)}
                    disabled={retrying[scene.id]}
                    className="rounded bg-orange-600 hover:bg-orange-700 disabled:opacity-50 px-3 py-1 text-sm"
                  >
                    {retrying[scene.id] ? 'Retrying...' : 'Retry'}
                  </button>
                )}
              </div>
            </div>

            {/* Processing status with retry count */}
            {isProcessing && (
              <p className="text-sm text-blue-300 animate-pulse">
                Generating video... this may take a few minutes.
                {retryCount > 0 && (
                  <span className="ml-2 text-yellow-400">
                    Retry {retryCount}/{maxRetries}...
                  </span>
                )}
              </p>
            )}

            {/* Failed with error message */}
            {isFailed && (
              <p className="text-red-400 text-sm">
                {gen.error_message || 'Generation failed.'}
              </p>
            )}

            {/* Success: side-by-side prompt text and video player */}
            {isSuccess && gen.video_url && (
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <p className="text-xs font-medium text-blue-400">Veo 3 Prompt</p>
                  {prompts[scene.id]?.prompt_text && (
                    <p className="text-sm text-gray-300">{prompts[scene.id].prompt_text}</p>
                  )}
                  {prompts[scene.id]?.camera_direction && (
                    <p className="text-xs text-gray-500">Camera: {prompts[scene.id].camera_direction}</p>
                  )}
                  {prompts[scene.id]?.lighting && (
                    <p className="text-xs text-gray-500">Lighting: {prompts[scene.id].lighting}</p>
                  )}
                </div>
                <div className="space-y-3">
                  <video
                    src={`/api/generations/${gen.id}/video`}
                    controls
                    className="rounded w-full"
                  />
                  <div className="flex gap-3">
                    <button
                      onClick={() => handleApprove(gen.id, scene.id)}
                      disabled={!!approving[gen.id] || gen.approved}
                      className={`rounded px-4 py-1.5 text-sm font-medium disabled:opacity-50 ${
                        gen.approved
                          ? 'bg-green-700 cursor-default'
                          : 'bg-green-600 hover:bg-green-700'
                      }`}
                    >
                      {gen.approved ? 'Approved' : approving[gen.id] ? 'Approving...' : 'Approve'}
                    </button>
                    <button
                      onClick={() => handleReject(gen.id, scene.id)}
                      disabled={!!rejecting[gen.id] || gen.rejected}
                      className={`rounded px-4 py-1.5 text-sm font-medium disabled:opacity-50 ${
                        gen.rejected
                          ? 'bg-red-800 cursor-default'
                          : 'bg-red-600 hover:bg-red-700'
                      }`}
                    >
                      {gen.rejected ? 'Rejected' : rejecting[gen.id] ? 'Rejecting...' : 'Reject'}
                    </button>
                    {gen.rejected && (
                      <button
                        onClick={() => handleRetry(scene)}
                        disabled={retrying[scene.id]}
                        className="rounded bg-orange-600 hover:bg-orange-700 disabled:opacity-50 px-4 py-1.5 text-sm font-medium"
                      >
                        {retrying[scene.id] ? 'Retrying...' : 'Regenerate'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )
      })}

      {/* Progress + navigation — always visible */}
      <div className="rounded bg-gray-900 border border-gray-700 p-4 space-y-3">
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-300">
            {Object.values(generations).filter((g) => g.status === 'success').length} of {scenes.length} videos generated
          </span>
          <div className="w-40 h-2 bg-gray-700 rounded-full overflow-hidden">
            <div
              className="h-full bg-green-500 rounded-full transition-all duration-300"
              style={{
                width: `${scenes.length > 0 ? (Object.values(generations).filter((g) => g.status === 'success').length / scenes.length) * 100 : 0}%`,
              }}
            />
          </div>
        </div>
        <button
          onClick={() => navigate(`/project/${id}/timeline`)}
          className="rounded bg-green-600 hover:bg-green-700 px-6 py-2 font-medium"
        >
          Continue to Timeline &rarr;
        </button>
      </div>
    </div>
  )
}
