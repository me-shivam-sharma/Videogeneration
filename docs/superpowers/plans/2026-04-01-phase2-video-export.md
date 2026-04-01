# Phase 2: End-to-End Video Export — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan.

**Goal:** Assemble approved scene clips into a finished, downloadable film with FFmpeg, audio mixing, subtitles, color grading, and multi-format export.

**Architecture:** New storage layer, assembler service, and audio/reference repos. FFmpeg called via os/exec. Frontend gets export settings form and version history on ExportPage.

**Tech Stack:** Go, FFmpeg/FFprobe (system dep), PostgreSQL, React 18, Tailwind CSS

**Spec:** `docs/superpowers/specs/2026-04-01-missing-features-design.md` — Phase 2

---

## Task 1: Database Migrations (audio_tracks, reference_materials, assemblies, scene columns)

**Files:**
- Create: `backend/migrations/010_create_audio_tracks.up.sql` + down
- Create: `backend/migrations/011_create_reference_materials.up.sql` + down
- Create: `backend/migrations/012_create_assemblies.up.sql` + down
- Create: `backend/migrations/013_add_scene_columns.up.sql` + down

- [ ] **010 — audio_tracks table:**
```sql
CREATE TABLE IF NOT EXISTS audio_tracks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    track_type VARCHAR(50) NOT NULL,
    file_path TEXT NOT NULL,
    display_name VARCHAR(255) NOT NULL,
    duration FLOAT NOT NULL DEFAULT 0,
    volume FLOAT NOT NULL DEFAULT 1.0,
    fade_in FLOAT NOT NULL DEFAULT 0.0,
    fade_out FLOAT NOT NULL DEFAULT 0.0,
    start_time FLOAT NOT NULL DEFAULT 0.0,
    waveform_data JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audio_tracks_project_id ON audio_tracks(project_id);
```

- [ ] **011 — reference_materials table:**
```sql
CREATE TABLE IF NOT EXISTS reference_materials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    file_path TEXT NOT NULL,
    file_type VARCHAR(50) NOT NULL,
    display_name VARCHAR(255) NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_reference_materials_project_id ON reference_materials(project_id);
```

- [ ] **012 — assemblies table:**
```sql
CREATE TABLE IF NOT EXISTS assemblies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    version INT NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    output_path TEXT,
    timeline_state JSONB,
    settings JSONB,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(project_id, version)
);
CREATE INDEX idx_assemblies_project_id ON assemblies(project_id);
```

- [ ] **013 — scene columns for transitions and color grading:**
```sql
ALTER TABLE scenes ADD COLUMN IF NOT EXISTS transition_type VARCHAR(50) NOT NULL DEFAULT 'cut';
ALTER TABLE scenes ADD COLUMN IF NOT EXISTS transition_duration FLOAT NOT NULL DEFAULT 0.5;
ALTER TABLE scenes ADD COLUMN IF NOT EXISTS color_brightness FLOAT NOT NULL DEFAULT 0.0 CHECK (color_brightness >= -1.0 AND color_brightness <= 1.0);
ALTER TABLE scenes ADD COLUMN IF NOT EXISTS color_contrast FLOAT NOT NULL DEFAULT 1.0 CHECK (color_contrast >= 0.0 AND color_contrast <= 2.0);
ALTER TABLE scenes ADD COLUMN IF NOT EXISTS color_saturation FLOAT NOT NULL DEFAULT 1.0 CHECK (color_saturation >= 0.0 AND color_saturation <= 3.0);
ALTER TABLE scenes ADD COLUMN IF NOT EXISTS color_temperature FLOAT NOT NULL DEFAULT 0.0 CHECK (color_temperature >= -1.0 AND color_temperature <= 1.0);
ALTER TABLE scenes ADD COLUMN IF NOT EXISTS lut_file_path TEXT;
```

- [ ] Apply all migrations, commit.

---

## Task 2: Storage Provider Interface + Local Implementation

**Files:**
- Create: `backend/internal/storage/storage.go`
- Create: `backend/internal/storage/local.go`
- Modify: `backend/internal/api/router.go` (add static file handler)
- Modify: `backend/internal/config/config.go` (add STORAGE_PATH)

- [ ] `storage.go` — StorageProvider interface with Save, Get, Delete, GetURL methods
- [ ] `local.go` — LocalStorage implementing the interface, writes to STORAGE_PATH dir
- [ ] `GetURL` returns relative URL paths like `/media/projects/{id}/videos/file.mp4`
- [ ] Router adds `r.Handle("/media/*", http.StripPrefix("/media/", http.FileServer(http.Dir(storagePath))))`
- [ ] Config loads `STORAGE_PATH` from env (default `./media`)
- [ ] Wire in main.go, commit.

---

## Task 3: Models for AudioTrack, ReferenceMaterial, Assembly

**Files:**
- Modify: `backend/internal/models/models.go`

- [ ] Add AudioTrack struct (all fields from migration 010)
- [ ] Add ReferenceMaterial struct (all fields from migration 011)
- [ ] Add Assembly struct (all fields from migration 012)
- [ ] Add assembly status constants: AssemblyStatusPending, Processing, Completed, Failed
- [ ] Update Scene model to include new columns: TransitionType, TransitionDuration, ColorBrightness, ColorContrast, ColorSaturation, ColorTemperature, LutFilePath
- [ ] Commit.

---

## Task 4: Repositories (audio, reference, assembly)

**Files:**
- Create: `backend/internal/repository/audio_repo.go`
- Create: `backend/internal/repository/reference_repo.go`
- Create: `backend/internal/repository/assembly_repo.go`
- Modify: `backend/internal/repository/scene_repo.go` (update queries for new columns)

- [ ] AudioRepo: Create, GetByID, ListByProject, Update, Delete
- [ ] ReferenceRepo: Create, GetByID, ListByProject, Delete
- [ ] AssemblyRepo: Create (auto-increment version via SELECT COALESCE(MAX(version),0)+1), GetByID, ListByProject, Update, Delete
- [ ] Update SceneRepo SELECT/INSERT/UPDATE queries to include transition_type, transition_duration, color_* columns, lut_file_path
- [ ] Verify compilation, commit.

---

## Task 5: Audio Upload API + FFprobe Waveform Generation

**Files:**
- Modify: `backend/internal/api/handlers.go`
- Modify: `backend/internal/api/router.go`
- Modify: `backend/cmd/server/main.go`

- [ ] Add AudioRepo to Handlers struct, wire in main.go
- [ ] `POST /api/projects/{id}/audio` — multipart upload handler:
  - Parse multipart form (max 500MB via http.MaxBytesReader)
  - Save file via StorageProvider
  - Extract duration via FFprobe: `ffprobe -v quiet -show_entries format=duration -of csv=p=0 {file}`
  - Generate waveform data via FFmpeg: `ffmpeg -i {file} -filter_complex "aformat=channel_layouts=mono,compand,astats=metadata=1:reset=1" -f null -` (simplified — use audiowaveform or peaks extraction)
  - Create AudioTrack record
  - Return 201
- [ ] `GET /api/projects/{id}/audio` — list tracks
- [ ] `PUT /api/audio/{id}` — update volume, fades, display_name, start_time
- [ ] `DELETE /api/audio/{id}` — delete track + file
- [ ] Add routes, commit.

---

## Task 6: Reference Material Upload API

**Files:**
- Modify: `backend/internal/api/handlers.go`
- Modify: `backend/internal/api/router.go`
- Modify: `backend/cmd/server/main.go`

- [ ] Add ReferenceRepo to Handlers struct, wire
- [ ] `POST /api/projects/{id}/references` — multipart upload (max 100MB), save file, create record
- [ ] `GET /api/projects/{id}/references` — list
- [ ] `DELETE /api/references/{id}` — delete + remove file
- [ ] Add routes, commit.

---

## Task 7: Scene Update Handler — Transition & Color Grading Fields

**Files:**
- Modify: `backend/internal/api/handlers.go` (UpdateScene handler)

- [ ] Extend UpdateScene to accept: transition_type, transition_duration, color_brightness, color_contrast, color_saturation, color_temperature, lut_file_path
- [ ] Validate color ranges (brightness -1 to 1, contrast 0 to 2, saturation 0 to 3, temperature -1 to 1)
- [ ] Return 422 on out-of-range values
- [ ] Commit.

---

## Task 8: LUT File Upload API

**Files:**
- Modify: `backend/internal/api/handlers.go`
- Modify: `backend/internal/api/router.go`

- [ ] `POST /api/projects/{id}/luts` — multipart upload (max 10MB, .cube files only)
- [ ] Save to `media/projects/{id}/luts/` via StorageProvider
- [ ] Return file path for use in scene color grading
- [ ] Add route, commit.

---

## Task 9: Subtitle Service

**Files:**
- Create: `backend/internal/services/subtitle.go`

- [ ] `GenerateSRT(scenes []SceneWithTiming) string` — generates SRT content from scenes
- [ ] Calculate timestamps from cumulative scene durations (accounting for transition overlaps)
- [ ] Auto-split long voiceover text into chunks (max 2 lines, ~42 chars per line)
- [ ] Format as standard SRT with sequence numbers, timestamps (HH:MM:SS,mmm --> HH:MM:SS,mmm), text
- [ ] Commit.

---

## Task 10: FFmpeg Assembler Service

**Files:**
- Create: `backend/internal/services/assembler.go`

- [ ] AssemblerService struct with StorageProvider dependency
- [ ] `Assemble(ctx, project, scenes, audioTracks, settings, outputPath) error` method:
  1. Download/collect scene video files
  2. Build FFmpeg complex filter graph:
     - Video: concat with xfade transitions between scenes
     - Color grading per scene: eq filter (brightness, contrast, saturation) + lut3d if LUT specified
     - Audio: amix/amerge for multiple audio tracks with volume + adelay for positioning
     - Subtitles: subtitles filter if burn_in enabled
  3. Output encoding based on settings (H.264, ProRes, VP9)
  4. Aspect ratio via scale+pad filters
  5. Frame rate via -r flag
  6. Quality via CRF
- [ ] Run FFmpeg via os/exec in background goroutine
- [ ] Commit.

---

## Task 11: Assembly API Handlers

**Files:**
- Modify: `backend/internal/api/handlers.go`
- Modify: `backend/internal/api/router.go`
- Modify: `backend/cmd/server/main.go`

- [ ] Add AssemblyRepo + AssemblerService to Handlers, wire
- [ ] `POST /api/projects/{id}/assemble` — accept export settings JSON, create Assembly record, kick off assembler in goroutine
- [ ] `GET /api/assemblies/{id}/status` — poll assembly status
- [ ] `GET /api/assemblies/{id}/download` — stream assembled file
- [ ] `GET /api/assemblies/{id}/subtitles` — download SRT file
- [ ] `GET /api/projects/{id}/assemblies` — list all versions
- [ ] `DELETE /api/assemblies/{id}` — delete assembly + output file
- [ ] Add routes, commit.

---

## Task 12: Frontend — Audio Management + Reference Upload

**Files:**
- Create: `frontend/src/services/audioApi.js`
- Create: `frontend/src/services/referenceApi.js`
- Modify: `frontend/src/pages/FilmConfig.jsx` (add audio panel)
- Modify: `frontend/src/pages/StoryInput.jsx` (add reference upload)

- [ ] audioApi.js: list, upload (FormData), update, delete
- [ ] referenceApi.js: list, upload (FormData), delete
- [ ] FilmConfig: Audio management section below characters — upload zone, track list with type/volume/fade controls
- [ ] StoryInput: Reference upload zone with drag-and-drop, file list with delete
- [ ] Commit.

---

## Task 13: Frontend — Color Grading + Scene Transitions

**Files:**
- Modify: `frontend/src/pages/ScenesPage.jsx`

- [ ] Per-scene color grading panel (collapsible):
  - Brightness slider (-1 to 1)
  - Contrast slider (0 to 2)
  - Saturation slider (0 to 3)
  - Temperature slider (-1 to 1)
  - LUT file upload + dropdown
- [ ] Per-scene transition selector:
  - Dropdown: cut, fade, dissolve, wipe_left, wipe_right, slide_left, slide_right
  - Duration input (seconds)
- [ ] Save changes via sceneApi.update()
- [ ] Commit.

---

## Task 14: Frontend — Export Page (Settings + Download + Versions)

**Files:**
- Create: `frontend/src/services/assemblyApi.js`
- Modify: `frontend/src/pages/ExportPage.jsx`

- [ ] assemblyApi.js: assemble, getStatus, download, listVersions, delete, getSubtitles
- [ ] ExportPage complete rewrite:
  - Export settings form: format (MP4/MOV/WebM), resolution (720p/1080p), aspect ratio (16:9/21:9/9:16/4:3/1:1), frame rate (24/30/60fps), quality CRF slider (15-28), subtitle burn-in toggle
  - "Render" button → calls assemblyApi.assemble(), polls status
  - Progress indicator during rendering
  - Download button when complete
  - SRT download button
  - Version history panel: list of past renders with download/delete
- [ ] Commit.

---

## Summary

| Task | Component | New Files |
|------|-----------|-----------|
| 1 | DB migrations | 8 SQL files |
| 2 | Storage layer | storage.go, local.go |
| 3 | Models | models.go updates |
| 4 | Repositories | audio_repo, reference_repo, assembly_repo |
| 5 | Audio upload API | handlers.go, router.go |
| 6 | Reference upload API | handlers.go, router.go |
| 7 | Scene update (transitions + color) | handlers.go |
| 8 | LUT upload API | handlers.go, router.go |
| 9 | Subtitle service | subtitle.go |
| 10 | FFmpeg assembler | assembler.go |
| 11 | Assembly API | handlers.go, router.go |
| 12 | Audio + reference frontend | audioApi.js, referenceApi.js, FilmConfig, StoryInput |
| 13 | Color grading + transitions frontend | ScenesPage.jsx |
| 14 | Export page frontend | assemblyApi.js, ExportPage.jsx |
