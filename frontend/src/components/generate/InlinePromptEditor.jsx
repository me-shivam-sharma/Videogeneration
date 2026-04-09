import { useState, useRef, useEffect } from 'react'
import { Camera, Sun } from 'lucide-react'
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
        className="cursor-pointer rounded-lg border border-[#2A2A2A] hover:border-[#3A3A3A] p-3 transition-all group"
      >
        <p className="text-sm text-[#A0A0A0] leading-relaxed">
          {prompt.prompt_text || <span className="text-[#444444] italic">Click to add prompt text...</span>}
          <span className="ml-2 text-[#444444] text-xs opacity-0 group-hover:opacity-100 transition-opacity">
            click to edit
          </span>
        </p>
        {prompt.camera_direction && (
          <p className="text-xs text-[#666666] mt-1.5 flex items-center gap-1.5">
            <Camera className="w-3 h-3 text-[#666666]" />
            {prompt.camera_direction}
          </p>
        )}
        {prompt.lighting && (
          <p className="text-xs text-[#666666] mt-0.5 flex items-center gap-1.5">
            <Sun className="w-3 h-3 text-[#666666]" />
            {prompt.lighting}
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-3" onKeyDown={handleKeyDown}>
      <label className="text-xs font-medium text-[#818CF8]">Prompt Text</label>
      <textarea
        ref={textareaRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        className="w-full rounded-lg bg-[#0F0F0F] border border-[#2A2A2A] focus:border-[#6366F1] focus:shadow-[0_0_15px_rgba(99,102,241,0.1)] px-3 py-2 text-sm text-[#F5F5F5] resize-y outline-none transition-all placeholder:text-[#444444]"
        placeholder="Describe the scene for Veo 3..."
      />
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs text-[#666666] flex items-center gap-1.5 mb-1">
            <Camera className="w-3 h-3" />
            Camera Direction
          </label>
          <input
            value={camera}
            onChange={(e) => setCamera(e.target.value)}
            className="w-full rounded-lg bg-[#0F0F0F] border border-[#2A2A2A] focus:border-[#6366F1] focus:shadow-[0_0_15px_rgba(99,102,241,0.1)] px-2.5 py-1.5 text-sm text-[#F5F5F5] outline-none transition-all placeholder:text-[#444444]"
            placeholder="e.g. slow dolly in"
          />
        </div>
        <div>
          <label className="text-xs text-[#666666] flex items-center gap-1.5 mb-1">
            <Sun className="w-3 h-3" />
            Lighting
          </label>
          <input
            value={lighting}
            onChange={(e) => setLighting(e.target.value)}
            className="w-full rounded-lg bg-[#0F0F0F] border border-[#2A2A2A] focus:border-[#6366F1] focus:shadow-[0_0_15px_rgba(99,102,241,0.1)] px-2.5 py-1.5 text-sm text-[#F5F5F5] outline-none transition-all placeholder:text-[#444444]"
            placeholder="e.g. golden hour"
          />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={handleSave}
          disabled={saving}
          className="rounded-lg bg-[#6366F1] hover:bg-[#818CF8] disabled:opacity-50 px-3.5 py-1.5 text-xs font-medium text-white transition-all"
        >
          {saving ? 'Saving...' : 'Save'}
        </button>
        <button
          onClick={handleCancel}
          className="rounded-lg border border-[#2A2A2A] hover:border-[#3A3A3A] px-3.5 py-1.5 text-xs text-[#A0A0A0] hover:text-[#F5F5F5] transition-all"
        >
          Cancel
        </button>
        <span className="text-xs text-[#444444] ml-auto">Cmd+Enter to save, Esc to cancel</span>
      </div>
    </div>
  )
}
