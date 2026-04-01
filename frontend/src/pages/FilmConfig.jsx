import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { getProject, updateProject } from '../services/api'
import { characterApi } from '../services/characterApi'
import { useProject } from '../store/ProjectContext'

const FILM_TYPES = ['short_film', 'commercial', 'music_video', 'documentary', 'trailer']
const STYLES = ['cinematic', 'anime', 'noir', 'documentary', 'fantasy', 'sci-fi']
const RESOLUTIONS = ['720p', '1080p']

const EMPTY_FORM = {
  name: '',
  age: '',
  gender: '',
  physical_description: '',
  clothing: '',
  distinguishing_features: '',
  personality_notes: '',
}

export default function FilmConfig() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { state, dispatch } = useProject()
  const [filmType, setFilmType] = useState('short_film')
  const [duration, setDuration] = useState(60)
  const [style, setStyle] = useState('cinematic')
  const [resolution, setResolution] = useState('1080p')
  const [saving, setSaving] = useState(false)

  // Character state
  const [characters, setCharacters] = useState([])
  const [charLoading, setCharLoading] = useState(false)
  const [charError, setCharError] = useState(null)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [formData, setFormData] = useState(EMPTY_FORM)
  const [formSaving, setFormSaving] = useState(false)

  useEffect(() => {
    getProject(id).then((p) => {
      dispatch({ type: 'SET_PROJECT', payload: p })
      if (p.film_type) setFilmType(p.film_type)
      if (p.duration_target) setDuration(p.duration_target)
      if (p.visual_style) setStyle(p.visual_style)
      if (p.resolution) setResolution(p.resolution)
    })
    loadCharacters()
  }, [id, dispatch])

  async function loadCharacters() {
    setCharLoading(true)
    setCharError(null)
    try {
      const data = await characterApi.list(id)
      setCharacters(data || [])
    } catch (err) {
      setCharError(err.message)
    } finally {
      setCharLoading(false)
    }
  }

  async function handleSave() {
    setSaving(true)
    try {
      await updateProject(id, {
        film_type: filmType,
        duration_target: duration,
        visual_style: style,
        resolution,
      })
      navigate(`/project/${id}/scenes`)
    } catch (err) {
      dispatch({ type: 'SET_ERROR', payload: err.message })
    } finally {
      setSaving(false)
    }
  }

  function openAddForm() {
    setEditingId(null)
    setFormData(EMPTY_FORM)
    setShowForm(true)
  }

  function openEditForm(char) {
    setEditingId(char.id)
    setFormData({
      name: char.name || '',
      age: char.age || '',
      gender: char.gender || '',
      physical_description: char.physical_description || '',
      clothing: char.clothing || '',
      distinguishing_features: char.distinguishing_features || '',
      personality_notes: char.personality_notes || '',
    })
    setShowForm(true)
  }

  function cancelForm() {
    setShowForm(false)
    setEditingId(null)
    setFormData(EMPTY_FORM)
  }

  function handleFormChange(e) {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  async function handleFormSubmit(e) {
    e.preventDefault()
    if (!formData.name.trim()) return
    setFormSaving(true)
    try {
      if (editingId) {
        await characterApi.update(editingId, formData)
      } else {
        await characterApi.create(id, formData)
      }
      await loadCharacters()
      cancelForm()
    } catch (err) {
      setCharError(err.message)
    } finally {
      setFormSaving(false)
    }
  }

  async function handleDelete(charId, charName) {
    if (!window.confirm(`Delete character "${charName}"?`)) return
    try {
      await characterApi.delete(charId)
      await loadCharacters()
    } catch (err) {
      setCharError(err.message)
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <h2 className="text-2xl font-bold">Film Configuration</h2>

      <div className="space-y-4">
        <label className="block">
          <span className="text-sm text-gray-400">Film Type</span>
          <select value={filmType} onChange={(e) => setFilmType(e.target.value)}
            className="mt-1 w-full rounded bg-gray-900 border border-gray-700 px-4 py-2">
            {FILM_TYPES.map((t) => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}
          </select>
        </label>

        <label className="block">
          <span className="text-sm text-gray-400">Target Duration (seconds)</span>
          <input type="number" value={duration} onChange={(e) => setDuration(Number(e.target.value))}
            className="mt-1 w-full rounded bg-gray-900 border border-gray-700 px-4 py-2" min={10} max={600} />
        </label>

        <label className="block">
          <span className="text-sm text-gray-400">Visual Style</span>
          <select value={style} onChange={(e) => setStyle(e.target.value)}
            className="mt-1 w-full rounded bg-gray-900 border border-gray-700 px-4 py-2">
            {STYLES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>

        <label className="block">
          <span className="text-sm text-gray-400">Resolution</span>
          <select value={resolution} onChange={(e) => setResolution(e.target.value)}
            className="mt-1 w-full rounded bg-gray-900 border border-gray-700 px-4 py-2">
            {RESOLUTIONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
      </div>

      {/* Character Profiles Section */}
      <div className="bg-gray-900 rounded-lg p-6 border border-gray-700 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold">Character Profiles</h3>
          {!showForm && (
            <button onClick={openAddForm}
              className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded text-sm">
              + Add Character
            </button>
          )}
        </div>

        {charError && (
          <p className="text-red-400 text-sm">{charError}</p>
        )}

        {charLoading ? (
          <p className="text-gray-400 text-sm">Loading characters...</p>
        ) : characters.length === 0 && !showForm ? (
          <p className="text-gray-500 text-sm">No characters yet. Add one to get started.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {characters.map((char) => (
              <div key={char.id} className="bg-gray-800 rounded-lg p-4 border border-gray-700 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">{char.name}</p>
                    <p className="text-gray-400 text-sm">
                      {[char.age && `Age ${char.age}`, char.gender].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button onClick={() => openEditForm(char)}
                      className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded text-sm">
                      Edit
                    </button>
                    <button onClick={() => handleDelete(char.id, char.name)}
                      className="bg-red-600 hover:bg-red-700 text-white px-3 py-1 rounded text-sm">
                      Delete
                    </button>
                  </div>
                </div>
                {char.physical_description && (
                  <p className="text-gray-300 text-sm line-clamp-2">{char.physical_description}</p>
                )}
              </div>
            ))}
          </div>
        )}

        {showForm && (
          <form onSubmit={handleFormSubmit} className="space-y-3 pt-2 border-t border-gray-700">
            <h4 className="font-medium text-white">
              {editingId ? 'Edit Character' : 'New Character'}
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-gray-300 text-sm mb-1">
                  Name <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleFormChange}
                  required
                  className="w-full bg-gray-800 border border-gray-600 rounded px-3 py-2 text-white text-sm"
                  placeholder="Character name"
                />
              </div>
              <div>
                <label className="block text-gray-300 text-sm mb-1">Age</label>
                <input
                  type="text"
                  name="age"
                  value={formData.age}
                  onChange={handleFormChange}
                  className="w-full bg-gray-800 border border-gray-600 rounded px-3 py-2 text-white text-sm"
                  placeholder="e.g. 30s"
                />
              </div>
            </div>

            <div>
              <label className="block text-gray-300 text-sm mb-1">Gender</label>
              <input
                type="text"
                name="gender"
                value={formData.gender}
                onChange={handleFormChange}
                className="w-full bg-gray-800 border border-gray-600 rounded px-3 py-2 text-white text-sm"
                placeholder="e.g. female, male, non-binary"
              />
            </div>

            <div>
              <label className="block text-gray-300 text-sm mb-1">Physical Description</label>
              <textarea
                name="physical_description"
                value={formData.physical_description}
                onChange={handleFormChange}
                rows={3}
                className="w-full bg-gray-800 border border-gray-600 rounded px-3 py-2 text-white text-sm resize-none"
                placeholder="Height, build, hair, eyes..."
              />
            </div>

            <div>
              <label className="block text-gray-300 text-sm mb-1">Clothing</label>
              <textarea
                name="clothing"
                value={formData.clothing}
                onChange={handleFormChange}
                rows={2}
                className="w-full bg-gray-800 border border-gray-600 rounded px-3 py-2 text-white text-sm resize-none"
                placeholder="Typical outfit or style..."
              />
            </div>

            <div>
              <label className="block text-gray-300 text-sm mb-1">Distinguishing Features</label>
              <textarea
                name="distinguishing_features"
                value={formData.distinguishing_features}
                onChange={handleFormChange}
                rows={2}
                className="w-full bg-gray-800 border border-gray-600 rounded px-3 py-2 text-white text-sm resize-none"
                placeholder="Scars, tattoos, mannerisms..."
              />
            </div>

            <div>
              <label className="block text-gray-300 text-sm mb-1">Personality Notes</label>
              <textarea
                name="personality_notes"
                value={formData.personality_notes}
                onChange={handleFormChange}
                rows={2}
                className="w-full bg-gray-800 border border-gray-600 rounded px-3 py-2 text-white text-sm resize-none"
                placeholder="Traits, quirks, backstory..."
              />
            </div>

            <div className="flex gap-3 pt-1">
              <button type="submit" disabled={formSaving}
                className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2 rounded text-sm">
                {formSaving ? 'Saving...' : editingId ? 'Update Character' : 'Add Character'}
              </button>
              <button type="button" onClick={cancelForm}
                className="border border-gray-600 hover:border-gray-400 px-4 py-2 rounded text-sm">
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="flex gap-3">
        <button onClick={() => navigate(`/project/${id}/story`)}
          className="border border-gray-600 hover:border-gray-400 px-6 py-2 rounded font-medium">
          &larr; Back
        </button>
        <button onClick={handleSave} disabled={saving}
          className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-6 py-2 rounded font-medium">
          {saving ? 'Saving...' : 'Next: Scenes \u2192'}
        </button>
      </div>
    </div>
  )
}
