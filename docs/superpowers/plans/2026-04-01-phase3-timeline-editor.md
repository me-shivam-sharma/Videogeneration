# Phase 3: Professional Multi-Track Timeline Editor — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan.

**Goal:** Build a professional multi-track timeline editor with canvas rendering, waveform visualization, keyboard shortcuts, undo/redo, and EDL-based rendering.

**Architecture:** New timeline_states DB table + API. Frontend is a canvas-based editor with transport controls, inspector panel, and preview. Renders via existing FFmpeg assembler using EDL JSON.

**Tech Stack:** Go, PostgreSQL, React 18, HTML Canvas, Web Audio API, Tailwind CSS

**Spec:** `docs/superpowers/specs/2026-04-01-missing-features-design.md` — Phase 3

---

## Task 1: Database Migration + Model + Repository

**Files:**
- Create: `backend/migrations/014_create_timeline_states.up.sql` + down
- Modify: `backend/internal/models/models.go`
- Create: `backend/internal/repository/timeline_repo.go`

- [ ] Migration:
```sql
CREATE TABLE IF NOT EXISTS timeline_states (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    version INT NOT NULL,
    state JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(project_id, version)
);
CREATE INDEX idx_timeline_states_project_id ON timeline_states(project_id);
```

- [ ] Model:
```go
type TimelineState struct {
    ID        uuid.UUID       `json:"id"`
    ProjectID uuid.UUID       `json:"project_id"`
    Version   int             `json:"version"`
    State     json.RawMessage `json:"state"`
    CreatedAt time.Time       `json:"created_at"`
}
```

- [ ] Repository: Create (auto-version), GetLatest, GetByVersion, ListVersions, Delete

---

## Task 2: Timeline API Handlers

**Files:**
- Modify: `backend/internal/api/handlers.go` or new `timeline_handlers.go`
- Modify: `backend/internal/api/router.go`
- Modify: `backend/cmd/server/main.go`

- [ ] `GET /api/projects/{id}/timeline` — get latest state (or initialize default from scenes)
- [ ] `PUT /api/projects/{id}/timeline` — save state (auto-version)
- [ ] `GET /api/projects/{id}/timeline/versions` — list all versions
- [ ] `GET /api/projects/{id}/timeline/versions/{version}` — load specific version
- [ ] `GET /api/projects/{id}/export-edl` — download EDL JSON
- [ ] `POST /api/projects/{id}/import-edl` — upload EDL JSON, create new version

The GET timeline endpoint should initialize a default EDL from current scene/audio data if no timeline state exists yet.

---

## Task 3: Frontend — Timeline Page Route + Layout Shell

**Files:**
- Modify: `frontend/src/App.jsx` (add route)
- Create: `frontend/src/pages/TimelinePage.jsx`
- Create: `frontend/src/services/timelineApi.js`

- [ ] Add route: `/project/:id/timeline` → TimelinePage
- [ ] TimelinePage layout (flex column, full height):
  - Top: TransportControls bar (fixed height ~48px)
  - Middle: split — left PreviewPanel (40% width), right InspectorPanel (60% width)
  - Bottom: TimelineCanvas (fills remaining height, min 300px)
  - ToolBar overlays bottom-left of canvas
- [ ] timelineApi.js: getTimeline, saveTimeline, listVersions, getVersion, exportEdl, importEdl

---

## Task 4: Frontend — Timeline State Management

**Files:**
- Create: `frontend/src/store/TimelineContext.jsx`

- [ ] React Context + useReducer for timeline state
- [ ] State shape: EDL JSON (tracks, subtitles, color, export_settings)
- [ ] Actions: LOAD_STATE, UPDATE_TRACK, ADD_CLIP, REMOVE_CLIP, MOVE_CLIP, TRIM_CLIP, SET_TRANSITION, UPDATE_VOLUME_KEYFRAME, SET_COLOR, SET_EXPORT_SETTINGS
- [ ] Undo/redo stack (100 actions max, persists across auto-saves, cleared on page navigation)
- [ ] Auto-save: debounced PUT to /api/projects/{id}/timeline every 5 seconds on state change
- [ ] Wrap TimelinePage with this context

---

## Task 5: Frontend — TimelineCanvas Core (Tracks + Clips)

**Files:**
- Create: `frontend/src/components/timeline/TimelineCanvas.jsx`
- Create: `frontend/src/components/timeline/useTimelineRenderer.js`

- [ ] Canvas element fills container, handles resize
- [ ] useTimelineRenderer hook: draws on requestAnimationFrame
- [ ] Track layout: horizontal lanes with fixed height per track type
  - Video track: 80px height, blue gradient clips
  - Audio Veo: 60px, green clips
  - Audio Music: 60px, purple clips
  - Audio Voiceover: 60px, orange clips
  - Audio SFX: 60px, yellow clips
  - Subtitle: 40px, gray clips with text
- [ ] Time ruler at top: tick marks at zoom-responsive intervals, timecode labels
- [ ] Playhead: red vertical line, draggable
- [ ] Clip rendering: rounded rectangles with gradient, label text, trim handles at edges
- [ ] Zoom: Ctrl+scroll changes pixels-per-second scale
- [ ] Scroll: horizontal scroll moves viewport, minimap at bottom

---

## Task 6: Frontend — Canvas Interactions (Drag, Trim, Split)

**Files:**
- Create: `frontend/src/components/timeline/useTimelineInteractions.js`

- [ ] Hit testing: detect which clip/handle/keyframe is under cursor
- [ ] Select: click clip → dispatch SET_SELECTED
- [ ] Drag: mousedown on clip body → reposition in time on mousemove
- [ ] Trim: mousedown on clip edge → adjust start/end on mousemove
- [ ] Split: blade tool active (C key) → click splits clip at cursor position
- [ ] Snap: clips snap to playhead, other clip edges, scene boundaries
- [ ] Cursor changes: default, grab (drag), ew-resize (trim), crosshair (blade)
- [ ] Volume envelope: click on volume line adds keyframe, drag keyframe up/down

---

## Task 7: Frontend — Transport Controls

**Files:**
- Create: `frontend/src/components/timeline/TransportControls.jsx`

- [ ] Play/Pause button (Space key)
- [ ] J/K/L shuttle: J=reverse, K=pause, L=forward, repeated press speeds up
- [ ] Frame step: left/right arrows
- [ ] Skip to clip boundary: Shift+left/right
- [ ] Timecode display: current position in HH:MM:SS:FF format
- [ ] Total duration display
- [ ] Zoom slider control

---

## Task 8: Frontend — Inspector Panel

**Files:**
- Create: `frontend/src/components/timeline/InspectorPanel.jsx`

- [ ] Shows properties of selected clip
- [ ] Video clip: trim in/out, transition type dropdown + duration, color grading sliders (brightness, contrast, saturation, temperature), LUT dropdown
- [ ] Audio clip: volume slider, fade in/out inputs, start time
- [ ] Subtitle clip: text editor, start/end times
- [ ] No selection: show project-level export settings

---

## Task 9: Frontend — Preview Panel (Video + Audio Sync)

**Files:**
- Create: `frontend/src/components/timeline/PreviewPanel.jsx`

- [ ] HTML video element synced to playhead position
- [ ] On scrub: set video.currentTime to match playhead
- [ ] On play: play video from current position
- [ ] Load the correct scene video based on playhead position in timeline
- [ ] Web Audio API for audio preview: create AudioContext, load audio buffers for each track
- [ ] Sync audio playback to video playhead
- [ ] For v1: basic preview — show correct scene video at playhead position, play/pause works

---

## Task 10: Frontend — Keyboard Shortcuts + Undo/Redo

**Files:**
- Create: `frontend/src/components/timeline/useKeyboardShortcuts.js`

- [ ] Register global keyboard listeners (when TimelinePage is active)
- [ ] Space: play/pause
- [ ] J/K/L: shuttle
- [ ] C: toggle blade tool
- [ ] V: select tool
- [ ] I/O: set in/out points
- [ ] Delete: remove selected clip
- [ ] Ctrl+Z: undo
- [ ] Ctrl+Shift+Z: redo
- [ ] Ctrl+S: manual save
- [ ] Arrow keys: frame step
- [ ] Shift+arrows: jump to clip boundary
- [ ] Ctrl+scroll: zoom

---

## Task 11: Frontend — Waveform Rendering

**Files:**
- Modify: `frontend/src/components/timeline/useTimelineRenderer.js`

- [ ] Fetch waveform_data from audio tracks (already stored in DB as JSON array)
- [ ] Render waveform peaks on audio clip canvas areas
- [ ] Resample at current zoom level: aggregate peaks when zoomed out, interpolate when zoomed in
- [ ] Volume envelope overlay: draw polyline connecting keyframe points
- [ ] Fade handles: visual indicators at clip corners

---

## Task 12: Frontend — EDL Export/Import + Render Integration

**Files:**
- Modify: `frontend/src/pages/TimelinePage.jsx`

- [ ] "Render" button: sends current EDL state via POST /api/projects/{id}/assemble
- [ ] Polls assembly status, shows progress
- [ ] "Export EDL" button: downloads EDL JSON file
- [ ] "Import EDL" button: file picker, uploads EDL, loads into timeline
- [ ] Navigation link from ExportPage to TimelinePage and vice versa
- [ ] Add TimelinePage link to the project navigation flow (between Generate and Export)

---

## Summary

| Task | Component | New Files |
|------|-----------|-----------|
| 1 | DB + model + repo | migration, models.go, timeline_repo.go |
| 2 | Timeline API | timeline_handlers.go, router.go |
| 3 | Page shell + API service | TimelinePage.jsx, timelineApi.js, App.jsx |
| 4 | State management | TimelineContext.jsx |
| 5 | Canvas core rendering | TimelineCanvas.jsx, useTimelineRenderer.js |
| 6 | Canvas interactions | useTimelineInteractions.js |
| 7 | Transport controls | TransportControls.jsx |
| 8 | Inspector panel | InspectorPanel.jsx |
| 9 | Preview panel | PreviewPanel.jsx |
| 10 | Keyboard shortcuts | useKeyboardShortcuts.js |
| 11 | Waveform rendering | useTimelineRenderer.js update |
| 12 | EDL export/import + render | TimelinePage.jsx update |
