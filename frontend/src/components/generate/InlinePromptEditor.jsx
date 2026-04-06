import { useState, useRef, useEffect } from 'react'
import { promptApi } from '../../services/promptApi'

export default function InlinePromptEditor({ prompt, onUpdate }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(prompt.prompt_text || '')
  const [camera, setCamera] = useState(prompt.camera_direction || '')
  const [lighting, setLighting] = useState(prompt.lighting || '')
  const [saving, setSaving] = useState(false)
  const textareaRef = useRef(null)

  // Sync if prompt changes externally (e.g. after regeneration)
  useEffect(() => {
    setText(prompt.prompt_text || '')
    setCamera(prompt.camera_direction || '')
    setLighting(prompt.lighting || '')
  }, [prompt.id, prompt.prompt_text, prompt.camera_direction, prompt.lighting])

  useEffect(() => {
    if (editing && textareaRef.current) {
      textareaRef.current.focus()
      textareaRef.current.setSelectionRange(
        textareaRef.current.value.length,
        textareaRef.current.value.length
      )
    }
  }, [editing])

  async function handleSave() {
    setSaving(true)
    try {
      const updated = await promptApi.update(prompt.id, {
        prompt_text: text,
        camera_direction: camera,
        lighting: lighting,
      })
      onUpdate(updated)
      setEditing(false)
    } catch (err) {
      console.error('Failed to save prompt:', err)
    } finally {
      setSaving(false)
    }
  }

  function handleCancel() {
    setText(prompt.prompt_text || '')
    setCamera(prompt.camera_direction || '')
    setLighting(prompt.lighting || '')
    setEditing(false)
  }

  function handleKeyDown(e) {
    if (e.key === 'Escape') handleCancel()
    if (e.key === 'Enter' && e.metaKey) handleSave()
  }

  if (!editing) {
    return (
      <div
        onClick={() => setEditing(true)}
        className="cursor-pointer rounded border border-transparent hover:border-gray-600 p-2 -m-2 transition group"
      >
        <p className="text-sm text-gray-300 leading-relaxed">
          {prompt.prompt_text || <span className="text-gray-600 italic">Click to add prompt text...</span>}
          <span className="ml-2 text-gray-600 text-xs opacity-0 group-hover:opacity-100 transition">
            click to edit
          </span>
        </p>
        {prompt.camera_direction && (
          <p className="text-xs text-gray-500 mt-1">Camera: {prompt.camera_direction}</p>
        )}
        {prompt.lighting && (
          <p className="text-xs text-gray-500">Lighting: {prompt.lighting}</p>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-2" onKeyDown={handleKeyDown}>
      <label className="text-xs font-medium text-blue-400">Prompt Text</label>
      <textarea
        ref={textareaRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        className="w-full rounded bg-gray-800 border border-gray-600 focus:border-blue-500 px-3 py-2 text-sm text-gray-200 resize-y outline-none"
        placeholder="Describe the scene for Veo 3..."
      />
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-xs text-gray-500">Camera Direction</label>
          <input
            value={camera}
            onChange={(e) => setCamera(e.target.value)}
            className="w-full rounded bg-gray-800 border border-gray-600 focus:border-blue-500 px-2 py-1 text-sm text-gray-200 outline-none"
            placeholder="e.g. slow dolly in"
          />
        </div>
        <div>
          <label className="text-xs text-gray-500">Lighting</label>
          <input
            value={lighting}
            onChange={(e) => setLighting(e.target.value)}
            className="w-full rounded bg-gray-800 border border-gray-600 focus:border-blue-500 px-2 py-1 text-sm text-gray-200 outline-none"
            placeholder="e.g. golden hour"
          />
        </div>
      </div>
      <div className="flex gap-2">
        <button
          onClick={handleSave}
          disabled={saving}
          className="rounded bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-3 py-1 text-xs font-medium"
        >
          {saving ? 'Saving...' : 'Save'}
        </button>
        <button
          onClick={handleCancel}
          className="rounded border border-gray-600 hover:border-gray-400 px-3 py-1 text-xs"
        >
          Cancel
        </button>
        <span className="text-xs text-gray-600 self-center ml-auto">Cmd+Enter to save, Esc to cancel</span>
      </div>
    </div>
  )
}
