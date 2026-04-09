import { useState } from 'react'
import { Plus, RefreshCw, CheckCircle2 } from 'lucide-react'
import { timelineApi } from '../../services/timelineApi'
import { generationApi } from '../../services/generationApi'

export default function ClipPreview({ projectId, scene, generation, alreadyOnTimeline, onAddedToTimeline, onRegenerate }) {
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState(null)

  async function handleAddToTimeline() {
    setAdding(true)
    setError(null)
    try {
      // Approve the generation first
      await generationApi.approve(generation.id)
      // Add clip to timeline EDL
      await timelineApi.addClipToTimeline(projectId, scene, generation)
      onAddedToTimeline(generation.id)
    } catch (err) {
      setError(err.message || 'Failed to add to timeline')
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="rounded-xl bg-black overflow-hidden">
        <video
          src={`/api/generations/${generation.id}/video`}
          controls
          className="w-full"
        />
      </div>
      <div className="flex items-center gap-3">
        {!alreadyOnTimeline ? (
          <>
            <button
              onClick={handleAddToTimeline}
              disabled={adding}
              className="flex items-center gap-1.5 rounded-lg bg-[#22C55E] hover:bg-[#22C55E]/80 disabled:opacity-50 px-4 py-2 text-sm font-medium text-white transition-all"
            >
              {adding ? (
                'Adding...'
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  Add to Timeline
                </>
              )}
            </button>
            <button
              onClick={onRegenerate}
              className="flex items-center gap-1.5 rounded-lg border border-[#2A2A2A] hover:border-[#EAB308] text-[#A0A0A0] hover:text-[#EAB308] px-4 py-2 text-sm transition-all"
            >
              <RefreshCw className="w-4 h-4" />
              Regenerate
            </button>
          </>
        ) : (
          <span className="flex items-center gap-1.5 text-[#22C55E] text-sm font-medium">
            <CheckCircle2 className="w-4 h-4" />
            Added to Timeline
          </span>
        )}
      </div>
      {error && <p className="text-[#EF4444] text-xs">{error}</p>}
    </div>
  )
}
