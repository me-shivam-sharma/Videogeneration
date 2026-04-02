import { Routes, Route, Link } from 'react-router-dom'
import ProjectList from './pages/ProjectList'
import StoryInput from './pages/StoryInput'
import FilmConfig from './pages/FilmConfig'
import ScenesPage from './pages/ScenesPage'
import GeneratePage from './pages/GeneratePage'
import TimelinePage from './pages/TimelinePage'
import ExportPage from './pages/ExportPage'
import SettingsPanel from './components/SettingsPanel'

export default function App() {
  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-6 py-4 flex items-center justify-between">
        <Link to="/" className="text-xl font-bold hover:text-blue-400 transition">
          Veo 3 Film Generator
        </Link>
        <SettingsPanel />
      </header>
      <main className="mx-auto max-w-5xl px-6 py-8">
        <Routes>
          <Route path="/" element={<ProjectList />} />
          <Route path="/project/:id/story" element={<StoryInput />} />
          <Route path="/project/:id/config" element={<FilmConfig />} />
          <Route path="/project/:id/scenes" element={<ScenesPage />} />
          <Route path="/project/:id/generate" element={<GeneratePage />} />
          <Route path="/project/:id/timeline" element={<TimelinePage />} />
          <Route path="/project/:id/export" element={<ExportPage />} />
        </Routes>
      </main>
    </div>
  )
}
