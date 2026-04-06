import { useState } from 'react'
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
      <video
        src={`/api/generations/${generation.id}/video`}
        controls
        className="rounded w-full bg-black"
      />
      <div className="flex items-center gap-3">
        {!alreadyOnTimeline ? (
          <>
            <button
              onClick={handleAddToTimeline}
              disabled={adding}
              className="flex items-center gap-1.5 rounded bg-green-600 hover:bg-green-700 disabled:opacity-50 px-4 py-1.5 text-sm font-medium"
            >
              {adding ? (
                'Adding...'
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                  </svg>
                  Add to Timeline
                </>
              )}
            </button>
            <button
              onClick={onRegenerate}
              className="rounded border border-gray-600 hover:border-orange-500 hover:text-orange-400 px-4 py-1.5 text-sm"
            >
              Regenerate
            </button>
          </>
        ) : (
          <span className="flex items-center gap-1.5 text-green-400 text-sm font-medium">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            Added to Timeline
          </span>
        )}
      </div>
      {error && <p className="text-red-400 text-xs">{error}</p>}
    </div>
  )
}
