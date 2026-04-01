# Veo 3 AI Film Generator — Missing Features Design Spec

**Date:** 2026-04-01
**Status:** Approved
**Builds on:** 2026-03-31-veo3-film-generator-design.md (this spec supersedes it where conflicts exist)
**Audience:** Professional film production teams
**Approach:** Vertical slices — 3 phases, each independently shippable
**FFmpeg requirement:** v5.0+ with libx264, prores_ks, libvpx-vp9, xfade, lut3d, amix, adelay, subtitles filters

## Decisions

| Area | Choice |
|---|---|
| Build order | Phase 1 → 2 → 3 (accuracy → export → timeline) |
| Video assembly | Hybrid: FFmpeg server-side + client-side timeline editor |
| Character consistency | Profile metadata injected into Veo 3 prompts |
| Prompt templates | Built-in + user-created + AI-selected during generation |
| Audio | Full mixer: Veo 3 native + music + voiceover + SFX, per-track volume |
| Timeline | Professional multi-track with waveforms, trim, split, slip/slide |
| Storage | Local filesystem (GCS upgrade path later) |
| Secrets | Google Secret Manager (already wired) |

---

## Phase 1: Generation Accuracy

**Goal:** Make generated videos correct and consistent before worrying about assembly.

### 1.1 Character Profiles

New `characters` table:

| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| project_id | UUID | FK → projects |
| name | VARCHAR | Character name |
| age | VARCHAR | e.g., "mid-30s" |
| gender | VARCHAR | |
| physical_description | TEXT | Build, height, skin tone, hair, eyes |
| clothing | TEXT | Default outfit description |
| distinguishing_features | TEXT | Scars, tattoos, accessories |
| personality_notes | TEXT | Demeanor, mannerisms (informs acting direction) |
| created_at | TIMESTAMP | |
| updated_at | TIMESTAMP | |

**Backend:**
- `internal/repository/character_repo.go` — CRUD operations
- `POST /api/projects/:id/characters` — create character
- `GET /api/projects/:id/characters` — list all characters for project
- `PUT /api/characters/:id` — update character
- `DELETE /api/characters/:id` — remove character

New `scene_characters` join table (associate characters to specific scenes):

| Column | Type | Notes |
|--------|------|-------|
| scene_id | UUID | FK → scenes, part of composite PK |
| character_id | UUID | FK → characters, part of composite PK |

**Prompt injection:** When generating a Veo 3 prompt, only characters associated with that scene are injected into the Gemini context. If no scene-character associations exist, all project characters are included as fallback. The system prompt instructs Gemini to include character appearance descriptions verbatim in the Veo 3 prompt for visual consistency.

**Backend:**
- `internal/repository/character_repo.go` — CRUD operations
- `POST /api/projects/:id/characters` — create character
- `GET /api/projects/:id/characters` — list all characters for project
- `GET /api/characters/:id` — get single character
- `PUT /api/characters/:id` — update character
- `DELETE /api/characters/:id` — remove character
- `PUT /api/scenes/:id/characters` — set character associations for a scene (accepts `{ "character_ids": ["uuid1", "uuid2"] }`)

**Frontend:** Character editor panel on the Film Config page — add/edit/remove characters with a form. Characters listed as cards with summary info. On the Scenes page, each scene has a character picker to assign which characters appear.

### 1.2 Cross-Scene Continuity

When generating a prompt for scene N, the AI context includes:
- The generated prompt from scene N-1 (visual continuity)
- A continuity summary: setting, time of day, character positions, emotional tone
- The project's full character profiles

**Implementation:** Backend-only change in `gemini.go` and `openrouter.go`. The `GenerateVeoPrompt` method fetches the previous scene's latest prompt from the DB and appends it to the LLM context. The system prompt instructs Gemini to maintain visual continuity with the previous scene.

### 1.3 Prompt Template Library

New `prompt_templates` table:

| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| category | VARCHAR | camera, lighting, motion, style, genre |
| name | VARCHAR | e.g., "Low-angle tracking shot" |
| template_text | TEXT | The reusable prompt fragment |
| tags | TEXT[] | Searchable tags (GIN index for @> queries) |
| is_builtin | BOOLEAN | true for shipped templates, false for user-created |
| project_id | UUID | NULL for built-in, FK → projects for user-created |
| created_at | TIMESTAMP | |
| updated_at | TIMESTAMP | |

**Index:** `CREATE INDEX idx_prompt_templates_tags ON prompt_templates USING GIN (tags);`

**Seed data:** ~30 built-in templates:
- Camera: wide establishing, close-up, over-shoulder, tracking, dolly zoom, aerial, POV, dutch angle, crane shot, steadicam
- Lighting: golden hour, high-key, low-key, rim lighting, chiaroscuro, neon, natural window, candlelight, moonlight, studio three-point
- Motion: slow motion, time-lapse, static locked, handheld organic, whip pan, rack focus, pull focus, parallax
- Genre: noir, documentary, sci-fi, horror, romantic, action

**Backend:**
- `internal/repository/template_repo.go` — CRUD + filter by category/tags
- `GET /api/prompt-templates?category=camera&tags=action&project_id=uuid` — list/filter (returns built-in + user templates for the given project)
- `POST /api/projects/:id/prompt-templates` — create user template scoped to project
- `PUT /api/prompt-templates/:id` — update (user-created only)
- `DELETE /api/prompt-templates/:id` — delete (user-created only)

**AI integration:** When Gemini generates a Veo 3 prompt, the system prompt includes relevant templates based on scene context. Gemini selects and adapts rather than freestyling. The system prompt says: "Use the following proven prompt patterns as building blocks. Select and combine the most appropriate ones for this scene."

**User save:** After a successful generation, a "Save as template" button on the prompt editor extracts the prompt into a reusable template.

**Frontend:** Template browser panel on the Scenes page — filter by category, click to preview, "Use in prompt" inserts into the editor.

### 1.4 Scene Management (Reorder, Merge, Split)

**Reorder:**
- `PUT /api/projects/:id/scenes/reorder` — accepts `{ "scene_ids": ["uuid1", "uuid2", ...] }`, updates `order_index` values
- Frontend: Drag handles on ScenesPage, uses HTML5 drag-and-drop

**Split:**
- `POST /api/scenes/:id/split` — accepts `{ "split_at": 150 }` (character index in description). Creates two scenes from one, redistributes duration estimate proportionally, reorders siblings.

**Merge:**
- `POST /api/scenes/:id/merge` — accepts `{ "target_scene_id": "uuid" }`. Combines descriptions, sums duration estimates, deletes target scene, reorders siblings. Only works for adjacent scenes.

**Frontend:** Split button (scissors icon) opens a text highlighter to pick the split point. Merge button appears between adjacent scenes. Drag handles for reorder.

### 1.5 Auto-Retry Logic

The `generations` table has `retry_count`. A new migration adds `max_retries INTEGER NOT NULL DEFAULT 3` column.

**Implementation in `veo.go`:**
- On Veo 3 failure, check `retry_count < max_retries`
- If retryable error (timeout, server error, rate limit): increment `retry_count`, resubmit same prompt
- If content policy rejection: call Gemini to rephrase the prompt (remove flagged content while preserving intent), then resubmit with adjusted prompt
- Exponential backoff between retries: 5s, 15s, 45s
- All retries happen within the existing background goroutine
- If all retries exhausted: mark as `failed` with error message

**Frontend:** GeneratePage shows "Retry 2/3..." with current status. Failed after all retries shows error + manual "Retry" button.

### 1.6 Video Preview Player

**Frontend on GeneratePage:**
- When a generation status is `success`, render `<video>` element with the video URL
- Controls: play/pause, scrub, fullscreen
- Approve/reject buttons below the player
- Side-by-side: prompt text on left, video preview on right
- Native browser `<video>` element — no custom player library needed

---

## Phase 2: End-to-End Video Export

**Goal:** Assemble approved scene clips into a finished, downloadable film with production-grade output.

### 2.1 Local File Storage

**Interface:** `internal/storage/storage.go`

```go
type StorageProvider interface {
    Save(ctx context.Context, path string, reader io.Reader) error
    Get(ctx context.Context, path string) (io.ReadCloser, error)
    Delete(ctx context.Context, path string) error
    GetURL(ctx context.Context, path string) (string, error)
}
```

**Implementation:** `internal/storage/local.go`
- Writes to `./media/` directory (configurable via `STORAGE_PATH` env var)
- Organized: `media/projects/{id}/videos/`, `media/projects/{id}/audio/`, `media/projects/{id}/exports/`, `media/projects/{id}/references/`, `media/projects/{id}/luts/`, `media/projects/{id}/proxies/`
- Serves files via static handler: `GET /media/*`
- `GetURL` returns relative paths (e.g., `/media/projects/{id}/videos/scene.mp4`) — frontend prepends API base URL. Backend constructs paths using `STORAGE_PATH` env var for filesystem access and `/media/` prefix for URL generation.
- When a Veo 3 generation succeeds, download the video from the temporary URL and save locally
- When videos are saved, FFmpeg generates a 480p proxy clip in background for timeline preview

**Config:** `STORAGE_PATH=./media` in .env

**File size limits:**
- Audio uploads: max 500MB
- Reference materials: max 100MB
- LUT files: max 10MB
- Enforced at handler level via `http.MaxBytesReader`

### 2.2 Audio Upload & Management

New `audio_tracks` table:

| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| project_id | UUID | FK → projects |
| track_type | VARCHAR | music, voiceover, sfx |
| file_path | TEXT | Local storage path |
| display_name | VARCHAR | User-facing name |
| duration | FLOAT | Seconds (extracted on upload) |
| volume | FLOAT | Default 1.0 (0.0 - 2.0) |
| fade_in | FLOAT | Seconds, default 0.0 |
| fade_out | FLOAT | Seconds, default 0.0 |
| start_time | FLOAT | Position in assembled video, seconds. Default 0.0 |
| waveform_data | JSONB | Pre-computed waveform peaks for timeline visualization |
| created_at | TIMESTAMP | |
| updated_at | TIMESTAMP | |

**Backend:**
- `POST /api/projects/:id/audio` — multipart upload, stores file, extracts duration via FFprobe, generates waveform data, creates DB record
- `GET /api/projects/:id/audio` — list all audio tracks
- `PUT /api/audio/:id` — update volume, fades, display name
- `DELETE /api/audio/:id` — remove track + file
- Accepted formats: MP3, WAV, AAC, AIFF, FLAC

**Waveform generation:** On upload, FFmpeg extracts audio peaks as JSON array (downsampled to ~100 points per second). Stored in `waveform_data` column for frontend visualization.

**Frontend:** Audio panel on FilmConfig page — drag-and-drop upload zone, track list with type selector, volume slider, fade controls.

### 2.3 Reference Material Upload

New `reference_materials` table:

| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| project_id | UUID | FK → projects |
| file_path | TEXT | Local storage path |
| file_type | VARCHAR | image, pdf, script, mood_board |
| display_name | VARCHAR | |
| description | TEXT | User notes about this reference |
| created_at | TIMESTAMP | |

**Backend:**
- `POST /api/projects/:id/references` — multipart upload
- `GET /api/projects/:id/references` — list all
- `DELETE /api/references/:id` — remove
- Accepted formats: JPG, PNG, GIF, PDF, TXT, MD

**AI integration:** The `AnalyzeStory` and `GenerateVeoPrompt` methods in the `AIProvider` interface accept an optional `[]ReferenceContext` parameter containing reference names, types, and descriptions. These are appended to the LLM system prompt so Gemini can consider mood boards, scripts, and other references when analyzing stories and generating prompts.

**Frontend:** Upload zone on StoryInput page. Reference names + descriptions included in AI analysis context.

### 2.4 Scene Assembly (FFmpeg)

**Service:** `internal/services/assembler.go`

New `assemblies` table:

| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| project_id | UUID | FK → projects |
| version | INT | `SELECT COALESCE(MAX(version), 0) + 1` per project. UNIQUE constraint on (project_id, version) |
| status | VARCHAR | pending, processing, completed, failed |
| output_path | TEXT | Path to assembled video |
| timeline_state | JSONB | Full EDL snapshot at render time |
| settings | JSONB | Export settings (format, resolution, fps, etc.) |
| error_message | TEXT | Nullable |
| created_at | TIMESTAMP | |

**Assembly pipeline:**
1. Collect approved scene video files in order
2. Apply per-scene color grading (FFmpeg `eq` + `lut3d` filters)
3. Apply transitions between scenes (FFmpeg `xfade` filter with configurable type + duration)
4. Mix audio tracks (FFmpeg `amix` filter with per-track volume + fade envelopes)
5. Burn subtitles if enabled (FFmpeg `subtitles` filter)
6. Encode to output format

**Transitions supported:** cut (no filter), fade, dissolve, wipe_left, wipe_right, slide_left, slide_right, circle_open, circle_close

**Per-scene transition config:** Add to `scenes` table:
- `transition_type` VARCHAR — default 'cut'
- `transition_duration` FLOAT — seconds, default 0.5

**Endpoints:**
- `POST /api/projects/:id/assemble` — kicks off FFmpeg in background goroutine, returns assembly ID (supersedes original spec's `GET /api/projects/:id/download`)
- `GET /api/assemblies/:id/status` — poll progress
- `GET /api/assemblies/:id/download` — stream the final file
- `DELETE /api/assemblies/:id` — delete assembly version + output file to reclaim disk space

### 2.5 Subtitles

**Service:** `internal/services/subtitle.go`

Generates SRT from scene voiceover text + scene durations:
- Each scene's `voiceover_text` becomes subtitle entries
- Timestamps calculated from cumulative scene durations (accounting for transitions)
- Auto-splits long text into readable chunks (max 2 lines, ~42 chars per line)

**Output:** SRT file saved alongside assembly, or burned into video via FFmpeg `subtitles` filter.

**Frontend:** Toggle subtitle burn-in in export settings. Edit subtitle text per scene on ScenesPage (uses existing `voiceover_text` field).

**Export:** SRT file downloadable separately via `GET /api/assemblies/:id/subtitles`

### 2.6 Color Grading

Per-scene color adjustments stored on `scenes` table (new columns with CHECK constraints):
- `color_brightness` FLOAT — default 0.0, CHECK (-1.0 to 1.0)
- `color_contrast` FLOAT — default 1.0, CHECK (0.0 to 2.0)
- `color_saturation` FLOAT — default 1.0, CHECK (0.0 to 3.0)
- `color_temperature` FLOAT — default 0.0, CHECK (-1.0 to 1.0, warm/cool shift)
- `lut_file_path` TEXT — nullable, path to uploaded .cube LUT file

API handlers also validate these ranges before DB write, returning 422 on out-of-range values.

**LUT upload:** `POST /api/projects/:id/luts` — multipart upload, accepts `.cube` files

**FFmpeg application:** `eq=brightness={b}:contrast={c}:saturation={s}` + `lut3d=file={path}` filters in the assembly pipeline.

**Frontend:** Color grading panel per scene — sliders for each parameter, LUT file upload with dropdown to select from uploaded LUTs.

### 2.7 Export Settings

**Export configuration** (sent with `POST /api/projects/:id/assemble`):

```json
{
  "format": "mp4",
  "resolution": "1080p",
  "aspect_ratio": "16:9",
  "frame_rate": 24,
  "quality": 18,
  "subtitle_burn_in": false
}
```

| Setting | Options |
|---------|---------|
| Format | mp4 (H.264), mov (ProRes), webm (VP9) |
| Resolution | 720p, 1080p |
| Aspect ratio | 16:9, 21:9, 9:16, 4:3, 1:1 |
| Frame rate | 24fps, 30fps, 60fps |
| Quality | CRF slider 15-28 (lower = higher quality, larger file) |
| Subtitles | Burn-in toggle + SRT sidecar download |

**FFmpeg flags:**
- H.264: `-c:v libx264 -crf {quality} -r {fps} -vf "scale=...:pad=..."`
- ProRes: `-c:v prores_ks -profile:v 3 -r {fps}`
- VP9: `-c:v libvpx-vp9 -crf {quality} -b:v 0 -r {fps}`

### 2.8 Version History

Each assembly render creates a new version (auto-incrementing per project). Users can:
- `GET /api/projects/:id/assemblies` — list all versions with timestamps and settings
- Load any previous version's timeline state
- Download any previous version's video

**Frontend:** Version history panel on ExportPage — list of renders with "Download" and "Load timeline" buttons.

---

## Phase 3: Professional Multi-Track Timeline Editor

**Goal:** Professional editing interface for fine-tuning before final render.

### 3.1 Timeline Data Model

New `timeline_states` table:

| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| project_id | UUID | FK → projects |
| version | INT | `SELECT COALESCE(MAX(version), 0) + 1` per project. UNIQUE on (project_id, version) |
| state | JSONB | Full EDL (Edit Decision List) |
| created_at | TIMESTAMP | |

**EDL JSON structure:**

```json
{
  "tracks": {
    "video": [
      {
        "scene_id": "uuid",
        "start": 0.0,
        "end": 8.5,
        "trim_in": 0.5,
        "trim_out": 0.3,
        "transition": { "type": "dissolve", "duration": 0.8 }
      }
    ],
    "audio_veo": [
      {
        "scene_id": "uuid",
        "start": 0.0,
        "end": 8.5,
        "volume_keyframes": [
          { "time": 0.0, "value": 0.7 },
          { "time": 8.0, "value": 0.3 }
        ]
      }
    ],
    "audio_music": [
      {
        "track_id": "uuid",
        "start": 0.0,
        "end": 45.0,
        "volume_keyframes": [
          { "time": 0.0, "value": 0.0 },
          { "time": 2.0, "value": 0.3 },
          { "time": 42.0, "value": 0.3 },
          { "time": 45.0, "value": 0.0 }
        ]
      }
    ],
    "audio_voiceover": [
      {
        "track_id": "uuid",
        "start": 2.0,
        "end": 40.0,
        "volume_keyframes": [
          { "time": 2.0, "value": 1.0 },
          { "time": 40.0, "value": 1.0 }
        ]
      }
    ],
    "audio_sfx": [
      {
        "track_id": "uuid",
        "start": 5.0,
        "end": 5.8,
        "volume_keyframes": [
          { "time": 5.0, "value": 0.9 },
          { "time": 5.8, "value": 0.9 }
        ]
      }
    ]
  },
  "subtitles": {
    "enabled": true,
    "burn_in": false,
    "entries": [
      { "start": 0.5, "end": 3.0, "text": "In the beginning..." }
    ]
  },
  "color": [
    {
      "scene_id": "uuid",
      "lut": "cinematic_warm.cube",
      "brightness": 0.0,
      "contrast": 1.1,
      "saturation": 1.05,
      "temperature": 0.1
    }
  ],
  "export_settings": {
    "format": "mp4",
    "resolution": "1080p",
    "aspect_ratio": "16:9",
    "frame_rate": 24,
    "quality": 18
  }
}
```

**Endpoints:**
- `GET /api/projects/:id/timeline` — get latest timeline state (or initialize default from scene data)
- `PUT /api/projects/:id/timeline` — save timeline state (auto-versioned, debounced saves from frontend)
- `GET /api/projects/:id/timeline/versions` — list all saved versions
- `GET /api/projects/:id/timeline/versions/:version` — load specific version

### 3.2 Timeline Frontend Architecture

Built on **HTML Canvas** for rendering performance. Component hierarchy:

```
TimelinePage
├── TransportControls        — play/pause, J/K/L speed, frame step, timecode display
├── TimelineCanvas           — main canvas element, handles all rendering
│   ├── TimeRuler            — timecode ruler at top, zoom-responsive tick marks
│   ├── Playhead             — vertical line, draggable for scrubbing
│   ├── VideoTrack           — scene clips as blocks with thumbnails
│   ├── AudioVeoTrack        — Veo native audio clips with waveforms
│   ├── AudioMusicTrack      — music clips with waveforms + volume envelope
│   ├── AudioVoiceoverTrack  — voiceover clips with waveforms + volume envelope
│   ├── AudioSfxTrack        — SFX clips with waveforms
│   └── SubtitleTrack        — subtitle blocks with text preview
├── PreviewPanel             — video preview + audio playback synced to playhead
├── InspectorPanel           — properties for selected clip (trim, volume, color, transition)
└── ToolBar                  — select tool, blade/split tool (C), zoom controls
```

**Canvas rendering:**
- Each track is a horizontal lane with fixed height
- Clips rendered as rounded rectangles with gradient fills per track type
- Video clips show frame thumbnails at regular intervals
- Audio clips show waveform visualization from pre-computed `waveform_data`
- Volume envelopes rendered as draggable polylines over audio clips
- Transitions rendered as overlapping diagonal zones between video clips

### 3.3 Interaction Model

**Selection & editing:**
- Click clip to select → InspectorPanel shows properties
- Double-click clip → inline rename
- Drag clip horizontally → reposition in time
- Drag clip edges → trim in/out points (shows frame thumbnail at trim point)
- Drag between tracks of same type → move audio clip to different audio track

**Clip operations:**
- **Trim** — drag clip edges, cursor changes to bracket icon
- **Split** — blade tool (C key), click on clip at playhead to split into two
- **Slip** — Alt+drag clip: changes in/out point without moving clip position (shifts content within)
- **Slide** — Shift+drag clip: moves clip, adjacent clips auto-adjust to fill/make room
- **Delete** — select clip, press Delete key
- **Cross-clip transitions** — drag transition handle between adjacent video clips, set type + duration in InspectorPanel

**Volume envelopes:**
- Click on volume line to add keyframe point
- Drag keyframe point up/down to adjust volume at that time
- Double-click keyframe to remove it
- Drag fade handles at clip corners for fade in/out curves

**Keyboard shortcuts (standard NLE):**
| Key | Action |
|-----|--------|
| Space | Play/pause |
| J | Play reverse / increase reverse speed |
| K | Pause |
| L | Play forward / increase forward speed |
| I | Set in point |
| O | Set out point |
| C | Blade/split tool |
| V | Select tool (default) |
| ← → | Frame step backward/forward |
| Shift+← → | Jump to previous/next clip boundary |
| Ctrl+Z | Undo |
| Ctrl+Shift+Z | Redo |
| Delete | Remove selected clip |
| Ctrl+S | Save timeline |

**Zoom & scroll:**
- Scroll wheel: horizontal scroll
- Ctrl+scroll: zoom in/out (changes time scale)
- Pinch gesture: zoom on trackpad
- Zoom levels: from full-project overview to frame-level precision
- Minimap at bottom for orientation on long timelines

**Snap:**
- Clips snap to: playhead, other clip edges, scene boundaries, beat markers (future)
- Hold Ctrl to temporarily disable snap

### 3.4 Preview System

**Proxy pipeline:**
- When videos are saved locally, FFmpeg generates low-res proxy clips (480p) in background
- Timeline plays proxies for smooth scrubbing and real-time preview
- Final render uses full-resolution source files
- Proxy path stored alongside source: `media/projects/{id}/videos/{scene_id}_proxy.mp4`

**Video preview:**
- HTML `<video>` element in PreviewPanel synced to playhead position via `currentTime`
- Frame-accurate seeking: on scrub, load nearest video frame
- During playback: stitch proxy clips using `MediaSource` API or sequential `<video>` sources

**Audio preview:**
- Web Audio API for real-time audio mixing
- Multiple `AudioBufferSourceNode` instances (one per audio clip), mixed to single output
- Volume automation applied via `GainNode` with `linearRampToValueAtTime` for envelope keyframes
- Synced to video playhead position

**Waveform rendering:**
- Pre-computed peaks from `waveform_data` (JSON array of min/max pairs)
- Rendered on canvas at current zoom level
- Resampled on zoom (aggregate peaks for zoomed-out, interpolate for zoomed-in)

### 3.5 Color & Effects Panel

Part of InspectorPanel when a video clip is selected:

- **Brightness** slider: -1.0 to 1.0
- **Contrast** slider: 0.0 to 2.0
- **Saturation** slider: 0.0 to 3.0
- **Temperature** slider: -1.0 to 1.0 (cool ↔ warm)
- **LUT dropdown**: select from uploaded .cube files, "None" option
- **Before/After toggle**: preview original vs graded (switches preview between filtered and unfiltered)

All values stored in EDL JSON `color` array per scene, applied during FFmpeg render.

### 3.6 Undo/Redo

- Every edit action pushes a delta to an in-memory undo stack
- Undo pops the stack and reverts the EDL state
- Redo stack populated from undone actions
- Stack depth: 100 actions
- Undo stack persists across auto-saves (debounced background saves do NOT clear the stack)
- Only manual saves (Ctrl+S) optionally snapshot the undo state — but do not clear it
- Stack is cleared only on page navigation away from the timeline

### 3.7 EDL → FFmpeg Render

When user clicks "Render":
1. Frontend sends `POST /api/projects/:id/assemble` with current EDL JSON
2. Backend `assembler.go` reads the EDL and builds an FFmpeg complex filter graph:
   - Video clips trimmed and concatenated with `xfade` transitions
   - Color grading applied per clip via `eq` and `lut3d` filters
   - Audio clips positioned at correct timestamps via `adelay` filters
   - Volume envelopes applied via `volume` filter with keyframe expressions
   - All audio streams mixed via `amix`
   - Subtitles burned via `subtitles` filter (if enabled)
3. FFmpeg runs in background goroutine
4. On completion: assembly record created, version incremented
5. Frontend polls `GET /api/assemblies/:id/status`

### 3.8 Project Import/Export

- `GET /api/projects/:id/export-edl` — returns full EDL JSON as downloadable file
- `POST /api/projects/:id/import-edl` — upload EDL JSON, creates new timeline version
- Enables team sharing: export EDL + media files → zip → share → import

---

## New Database Tables Summary

| Table | Phase | Purpose |
|-------|-------|---------|
| characters | 1 | Character profiles for consistency |
| scene_characters | 1 | Join table: which characters appear in which scenes |
| prompt_templates | 1 | Built-in + user-created prompt patterns |
| audio_tracks | 2 | Uploaded audio files with metadata |
| reference_materials | 2 | Uploaded reference files |
| assemblies | 2 | Render history and output files |
| timeline_states | 3 | EDL snapshots for timeline editor |

## Modified Tables Summary

| Table | Column(s) Added | Phase |
|-------|-----------------|-------|
| generations | max_retries (INTEGER DEFAULT 3) | 1 |
| scenes | transition_type, transition_duration | 2 |
| scenes | color_brightness, color_contrast, color_saturation, color_temperature, lut_file_path (all with CHECK constraints) | 2 |

## New API Endpoints Summary

### Phase 1
| Method | Endpoint | Purpose |
|--------|----------|---------|
| POST | `/api/projects/:id/characters` | Create character |
| GET | `/api/projects/:id/characters` | List characters |
| GET | `/api/characters/:id` | Get single character |
| PUT | `/api/characters/:id` | Update character |
| DELETE | `/api/characters/:id` | Delete character |
| PUT | `/api/scenes/:id/characters` | Set character associations for scene |
| GET | `/api/prompt-templates?category=&tags=&project_id=` | List/filter templates |
| POST | `/api/projects/:id/prompt-templates` | Create user template |
| PUT | `/api/prompt-templates/:id` | Update user template |
| DELETE | `/api/prompt-templates/:id` | Delete user template |
| PUT | `/api/projects/:id/scenes/reorder` | Reorder scenes |
| POST | `/api/scenes/:id/split` | Split scene |
| POST | `/api/scenes/:id/merge` | Merge with adjacent |

### Phase 2
| Method | Endpoint | Purpose |
|--------|----------|---------|
| POST | `/api/projects/:id/audio` | Upload audio track |
| GET | `/api/projects/:id/audio` | List audio tracks |
| PUT | `/api/audio/:id` | Update audio metadata |
| DELETE | `/api/audio/:id` | Delete audio track |
| POST | `/api/projects/:id/references` | Upload reference material |
| GET | `/api/projects/:id/references` | List references |
| DELETE | `/api/references/:id` | Delete reference |
| POST | `/api/projects/:id/luts` | Upload LUT file |
| POST | `/api/projects/:id/assemble` | Start render |
| GET | `/api/assemblies/:id/status` | Poll render status |
| GET | `/api/assemblies/:id/download` | Download rendered video |
| GET | `/api/assemblies/:id/subtitles` | Download SRT file |
| GET | `/api/projects/:id/assemblies` | List all versions |
| DELETE | `/api/assemblies/:id` | Delete assembly + output file |

### Phase 3
| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/projects/:id/timeline` | Get latest timeline |
| PUT | `/api/projects/:id/timeline` | Save timeline state |
| GET | `/api/projects/:id/timeline/versions` | List timeline versions |
| GET | `/api/projects/:id/timeline/versions/:v` | Load specific version |
| GET | `/api/projects/:id/export-edl` | Export EDL JSON |
| POST | `/api/projects/:id/import-edl` | Import EDL JSON |

## Frontend New Pages/Components

### Phase 1
- Character editor panel (FilmConfig page)
- Template browser panel (Scenes page)
- Drag-and-drop scene reorder (Scenes page)
- Split/merge UI (Scenes page)
- Video preview player (Generate page)
- Retry status indicator (Generate page)

### Phase 2
- Audio upload and management panel (FilmConfig page)
- Reference material upload zone (StoryInput page)
- Color grading panel per scene (Scenes page)
- Export settings form (Export page)
- Version history panel (Export page)
- Download button (Export page)

### Phase 3
- Full timeline page: `/project/:id/timeline`
- TimelineCanvas (canvas-based track rendering)
- TransportControls (playback, J/K/L)
- InspectorPanel (clip properties, color grading, transitions)
- PreviewPanel (video + audio preview synced to playhead)
- ToolBar (select, blade, zoom)

## Dependencies to Add

### Backend (Go)
- FFmpeg/FFprobe — system dependency, called via `os/exec`
- No new Go libraries needed (existing pgx, chi, genai sufficient)

### Frontend (npm)
- wavesurfer.js or custom canvas waveform rendering
- No heavy timeline library — custom canvas implementation for control and performance
