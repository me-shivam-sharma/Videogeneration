import { useState } from 'react'
import { promptApi } from '../../services/promptApi'
import { generationApi } from '../../services/generationApi'
import InlinePromptEditor from './InlinePromptEditor'
import ClipPreview from './ClipPreview'

const STATUS_COLORS = {
  queued: 'bg-yellow-600',
  processing: 'bg-blue-600',
  success: 'bg-green-600',
  failed: 'bg-red-600',
}

export default function SceneCard({ projectId, scene, initialPrompt, generation, alreadyOnTimeline, onGenerationUpdate, onAddedToTimeline }) {
  const [prompt, setPrompt] = useState(initialPrompt)
  const [generating, setGenerating] = useState(false)
  const [generatingPrompt, setGeneratingPrompt] = useState(false)
  const [error, setError] = useState(null)

  const status = generation?.status
  const isProcessing = status === 'processing' || status === 'queued'
  const isSuccess = status === 'success'
  const isFailed = status === 'failed'

  async function handleGeneratePrompt() {
    setGeneratingPrompt(true)
    setError(null)
    try {
      const newPrompt = await promptApi.generate(scene.id)
      setPrompt(newPrompt)
    } catch (err) {
      setError(err.message || 'Failed to generate prompt')
    } finally {
      setGeneratingPrompt(false)
    }
  }

  async function handleGenerateVideo() {
    if (!prompt) {
      // No prompt yet — generate one first, then generate video
      setGeneratingPrompt(true)
      setError(null)
      try {
        const newPrompt = await promptApi.generate(scene.id)
        setPrompt(newPrompt)
        setGeneratingPrompt(false)

        setGenerating(true)
        const gen = await generationApi.generateVideo(newPrompt.id)
        onGenerationUpdate(scene.id, gen)
      } catch (err) {
        setError(err.message || 'Failed to generate')
      } finally {
        setGeneratingPrompt(false)
        setGenerating(false)
      }
      return
    }

    setGenerating(true)
    setError(null)
    try {
      const gen = await generationApi.generateVideo(prompt.id)
      onGenerationUpdate(scene.id, gen)
    } catch (err) {
      setError(err.message || 'Failed to start generation')
    } finally {
      setGenerating(false)
    }
  }

  async function handleRegenerate() {
    // Reject current, then regenerate
    if (generation?.id) {
      try {
        await generationApi.reject(generation.id)
      } catch (err) {
        setError(err.message || 'Failed to reject current generation')
        return
      }
    }
    await handleGenerateVideo()
  }

  function handlePromptUpdate(updated) {
    setPrompt(updated)
  }

  return (
    <div className="rounded-lg bg-gray-900 border border-gray-700 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-800">
        <div className="flex items-center gap-3">
          <span className="flex items-center justify-center w-7 h-7 rounded-full bg-gray-700 text-xs font-bold">
            {scene.order_index}
          </span>
          <h3 className="font-semibold text-sm">{scene.title}</h3>
        </div>
        <div className="flex items-center gap-2">
          {status && (
            <span className={`rounded px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[status] || 'bg-gray-600'}`}>
              {status}
            </span>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="p-4 space-y-4">
        {/* Scene description */}
        <p className="text-xs text-gray-500 leading-relaxed">{scene.description}</p>

        {/* Prompt section */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-blue-400">Veo 3 Prompt</span>
            {!prompt && (
              <button
                onClick={handleGeneratePrompt}
                disabled={generatingPrompt}
                className="rounded bg-purple-600 hover:bg-purple-700 disabled:opacity-50 px-2 py-0.5 text-xs"
              >
                {generatingPrompt ? 'Generating...' : 'Auto-Generate Prompt'}
              </button>
            )}
          </div>

          {prompt ? (
            <InlinePromptEditor prompt={prompt} onUpdate={handlePromptUpdate} />
          ) : (
            <p className="text-sm text-gray-600 italic">
              No prompt yet. Click "Auto-Generate Prompt" or write one manually after generating.
            </p>
          )}
        </div>

        {/* Generate button */}
        {!isProcessing && !isSuccess && (
          <button
            onClick={handleGenerateVideo}
            disabled={generating || generatingPrompt}
            className="w-full rounded bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-4 py-2 text-sm font-medium transition"
          >
            {generating ? 'Starting generation...' : generatingPrompt ? 'Generating prompt...' : 'Generate Clip'}
          </button>
        )}

        {/* Processing state */}
        {isProcessing && (
          <div className="flex items-center gap-3 rounded bg-blue-900/30 border border-blue-800 px-4 py-3">
            <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-blue-300">
              Generating video...
              {(generation?.retry_count ?? 0) > 0 && (
                <span className="ml-2 text-yellow-400">
                  Retry {generation.retry_count}/{generation.max_retries ?? 3}
                </span>
              )}
            </p>
          </div>
        )}

        {/* Failed state */}
        {isFailed && (
          <div className="space-y-2">
            <div className="rounded bg-red-900/30 border border-red-800 px-4 py-3">
              <p className="text-sm text-red-400">{generation.error_message || 'Generation failed.'}</p>
            </div>
            <button
              onClick={handleRegenerate}
              disabled={generating}
              className="rounded bg-orange-600 hover:bg-orange-700 disabled:opacity-50 px-4 py-1.5 text-sm font-medium"
            >
              {generating ? 'Retrying...' : 'Retry Generation'}
            </button>
          </div>
        )}

        {/* Success: show video + actions */}
        {isSuccess && generation.video_url && (
          <ClipPreview
            projectId={projectId}
            scene={scene}
            generation={generation}
            alreadyOnTimeline={alreadyOnTimeline}
            onAddedToTimeline={onAddedToTimeline}
            onRegenerate={handleRegenerate}
          />
        )}

        {/* Error display */}
        {error && <p className="text-red-400 text-xs">{error}</p>}
      </div>
    </div>
  )
}
