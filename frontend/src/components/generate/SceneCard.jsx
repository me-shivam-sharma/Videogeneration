import { useState } from 'react'
import { Wand2, Zap, RefreshCw } from 'lucide-react'
import { promptApi } from '../../services/promptApi'
import { generationApi } from '../../services/generationApi'
import InlinePromptEditor from './InlinePromptEditor'
import ClipPreview from './ClipPreview'

const STATUS_STYLES = {
  queued: 'bg-[#EAB308]/10 text-[#EAB308] border border-[#EAB308]/20',
  processing: 'bg-[#3B82F6]/10 text-[#3B82F6] border border-[#3B82F6]/20',
  success: 'bg-[#22C55E]/10 text-[#22C55E] border border-[#22C55E]/20',
  failed: 'bg-[#EF4444]/10 text-[#EF4444] border border-[#EF4444]/20',
}

const STATUS_DOT_COLORS = {
  queued: 'bg-[#EAB308]',
  processing: 'bg-[#3B82F6] animate-pulse',
  success: 'bg-[#22C55E]',
  failed: 'bg-[#EF4444]',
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
    <div className="rounded-xl bg-[#141414] border border-[#2A2A2A] overflow-hidden hover:border-[#3A3A3A] transition-colors">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#1F1F1F]">
        <div className="flex items-center gap-3">
          <span className="flex items-center justify-center w-7 h-7 rounded-full bg-[#6366F1]/20 text-[#818CF8] text-xs font-bold">
            {scene.order_index}
          </span>
          <h3 className="font-semibold text-sm text-[#F5F5F5]">{scene.title}</h3>
        </div>
        <div className="flex items-center gap-2">
          {status && (
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[status] || 'bg-white/5 text-[#666666] border border-[#2A2A2A]'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT_COLORS[status] || 'bg-[#666666]'}`} />
              {status}
            </span>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="p-5 space-y-4">
        {/* Scene description */}
        <p className="text-xs text-[#666666] leading-relaxed">{scene.description}</p>

        {/* Prompt section */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#818CF8]">Veo 3 Prompt</span>
            {!prompt && (
              <button
                onClick={handleGeneratePrompt}
                disabled={generatingPrompt}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#6366F1] hover:bg-[#818CF8] disabled:opacity-50 px-2.5 py-1 text-xs font-medium text-white transition-all"
              >
                <Wand2 className="w-3 h-3" />
                {generatingPrompt ? 'Generating...' : 'Auto-Generate Prompt'}
              </button>
            )}
          </div>

          {prompt ? (
            <InlinePromptEditor prompt={prompt} onUpdate={handlePromptUpdate} />
          ) : (
            <p className="text-sm text-[#444444] italic">
              No prompt yet. Click "Auto-Generate Prompt" or write one manually after generating.
            </p>
          )}
        </div>

        {/* Generate button */}
        {!isProcessing && !isSuccess && (
          <button
            onClick={handleGenerateVideo}
            disabled={generating || generatingPrompt}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#6366F1] hover:bg-[#818CF8] disabled:opacity-50 px-4 py-2.5 text-sm font-medium text-white shadow-[0_0_20px_rgba(99,102,241,0.15)] transition-all"
          >
            <Zap className="w-4 h-4" />
            {generating ? 'Starting generation...' : generatingPrompt ? 'Generating prompt...' : 'Generate Clip'}
          </button>
        )}

        {/* Processing state */}
        {isProcessing && (
          <div className="flex items-center gap-3 rounded-lg bg-[#3B82F6]/10 border border-[#3B82F6]/20 px-4 py-3">
            <div className="w-4 h-4 border-2 border-[#6366F1] border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-[#3B82F6]">
              Generating video...
              {(generation?.retry_count ?? 0) > 0 && (
                <span className="ml-2 text-[#EAB308]">
                  Retry {generation.retry_count}/{generation.max_retries ?? 3}
                </span>
              )}
            </p>
          </div>
        )}

        {/* Failed state */}
        {isFailed && (
          <div className="space-y-3">
            <div className="rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/20 px-4 py-3">
              <p className="text-sm text-[#EF4444]">{generation.error_message || 'Generation failed.'}</p>
            </div>
            <button
              onClick={handleRegenerate}
              disabled={generating}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A2A2A] hover:border-[#EAB308] hover:text-[#EAB308] disabled:opacity-50 px-4 py-1.5 text-sm font-medium text-[#A0A0A0] transition-all"
            >
              <RefreshCw className="w-3.5 h-3.5" />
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
        {error && <p className="text-[#EF4444] text-xs">{error}</p>}
      </div>
    </div>
  )
}
