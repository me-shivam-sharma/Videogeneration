# Veo 3 AI Film Generator — Design Spec

**Date:** 2026-03-31
**Status:** Approved
**Approach:** Vertical Slice (end-to-end first, then expand each subsystem)

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Go (Golang) |
| Frontend | React (SPA) on Vercel |
| Database | PostgreSQL |
| Secrets | Google Cloud Secret Manager |
| LLM | Gemini (story analysis + prompt generation) |
| Video API | Google Veo 3 |
| Video Processing | FFmpeg (assembly) |

## 1. Project Structure

```
VideoGeneration/
├── backend/
│   ├── cmd/server/          # main.go entrypoint
│   ├── internal/
│   │   ├── api/             # HTTP handlers (routes, middleware)
│   │   ├── models/          # DB models (Project, Scene, Prompt)
│   │   ├── services/        # Business logic (story, gemini, veo3)
│   │   ├── repository/      # PostgreSQL queries
│   │   └── config/          # GCP Secret Manager + env loading
│   ├── pkg/                 # Shared utilities (logger, errors)
│   ├── migrations/          # SQL migration files
│   ├── go.mod
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── components/      # React components
│   │   ├── pages/           # Page-level views (workflow pages 1-5)
│   │   ├── hooks/           # Custom React hooks
│   │   ├── services/        # API client calls
│   │   └── store/           # State management (Context + useReducer)
│   ├── public/
│   ├── package.json
│   └── vercel.json
└── docs/
```

## 2. Database Schema

### projects
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| title | TEXT | |
| story_text | TEXT | Raw user input |
| film_type | VARCHAR | short_film, commercial, etc. |
| duration_target | INT | seconds |
| visual_style | VARCHAR | cinematic, anime, noir, etc. |
| resolution | VARCHAR | 720p, 1080p |
| status | VARCHAR | draft, generating, completed |
| created_at | TIMESTAMP | |
| updated_at | TIMESTAMP | |

### scenes
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| project_id | UUID | FK → projects |
| order_index | INT | sequence position |
| title | VARCHAR | |
| description | TEXT | scene narrative |
| duration_estimate | INT | seconds |
| voiceover_text | TEXT | narration script |
| status | VARCHAR | pending, approved, generating, completed |
| created_at | TIMESTAMP | |
| updated_at | TIMESTAMP | |

### prompts
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| scene_id | UUID | FK → scenes |
| prompt_text | TEXT | final Veo 3 prompt |
| camera_direction | TEXT | extracted camera cues |
| lighting | TEXT | lighting instructions |
| version | INT | for re-edits |
| created_at | TIMESTAMP | |

### generations
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| scene_id | UUID | FK → scenes |
| prompt_id | UUID | FK → prompts |
| veo_operation_id | VARCHAR | Veo 3 async job ID |
| status | VARCHAR | queued, processing, success, failed |
| video_url | TEXT | result URL |
| retry_count | INT | max 3 |
| error_message | TEXT | nullable |
| created_at | TIMESTAMP | |
| updated_at | TIMESTAMP | |

### Key decisions
- No user/auth table for MVP (single-user)
- UUIDs as primary keys
- Generations separate from scenes (one scene can have multiple attempts)
- Prompt versioning for edit-and-regenerate flow

## 3. API Design

### Projects
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/projects` | Create project with story text |
| GET | `/api/projects/:id` | Get project with scenes |
| PUT | `/api/projects/:id` | Update film config |
| GET | `/api/projects` | List all projects |

### Story → Scenes
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/projects/:id/analyze` | Validate story via Gemini |
| POST | `/api/projects/:id/segment` | Auto-segment into scenes + voiceover |

### Scenes
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/projects/:id/scenes` | List scenes |
| PUT | `/api/scenes/:id` | Edit scene |
| POST | `/api/scenes/:id/split` | Split scene |
| POST | `/api/scenes/:id/merge/:targetId` | Merge scene with adjacent scene |

### Prompts
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/scenes/:id/generate-prompt` | Gemini generates Veo 3 prompt |
| PUT | `/api/prompts/:id` | User edits prompt |
| POST | `/api/prompts/:id/approve` | Approve and queue |

### Video Generation
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/prompts/:id/generate-video` | Send to Veo 3 |
| GET | `/api/generations/:id/status` | Poll single generation status |
| GET | `/api/projects/:id/generation-status` | Batch poll all scenes status |
| POST | `/api/generations/:id/approve` | Approve scene video |
| POST | `/api/generations/:id/reject` | Reject → regenerate |

### Export
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/projects/:id/assemble` | Concatenate approved videos |
| GET | `/api/projects/:id/download` | Download final video |

## 4. Service Layer

### Gemini Service
- **Story Analysis:** validate quality, suggest improvements, segment into scenes
- **Prompt Generation:** scene + context (characters, style, continuity) → Veo 3 prompt
- Uses prompt template library with Veo 3 best practices
- Model: gemini-2.5-pro (or gemini-2.0-flash for speed)
- Output: structured JSON for scenes, string for Veo 3 prompts

### Veo 3 Service
- Submit prompt → get operation ID → poll until complete
- Rate limiting with in-memory queue (upgrade to Redis later)
- Auto-retry up to 3x on failure
- Prompt adjustment on content policy errors
- API: `generativelanguage.googleapis.com`

### Assembly Service (MVP)
- FFmpeg via `os/exec` for video concatenation
- Downloads scene videos → joins in sequence order → serves final file
- No transitions/audio overlay in MVP

### Config & Secrets
- GCP Secret Manager for production (GEMINI_API_KEY, VEO3_API_KEY, DATABASE_URL)
- `.env` fallback for local development
- SDK: `cloud.google.com/go/secretmanager`

## 5. Frontend Architecture

### Page Flow (Wizard)
```
[Story Input] → [Film Config] → [Scene Review & Prompts] → [Generation Monitor] → [Export]
     P1              P2                  P3                       P4                 P5
```

### State Management
React Context + useReducer. One `ProjectContext` holds active project state.

### Routing (React Router v7)
```
/                      → Project list / new project
/project/:id/story     → P1 Story Input
/project/:id/config    → P2 Film Config
/project/:id/scenes    → P3 Scene Review & Prompts
/project/:id/generate  → P4 Generation Monitor
/project/:id/export    → P5 Export
```

### Components by Page

**P1 — Story Input:** StoryEditor, ValidationFeedback
**P2 — Film Config:** FilmTypeSelector, DurationPicker, StyleSelector, ResolutionPicker
**P3 — Scene Review:** SceneList (draggable), SceneCard, PromptViewer (editable), PromptActions
**P4 — Generation:** GenerationQueue, ProgressBar, ScenePreview (video player), ApproveReject
**P5 — Export:** VideoPlayer, ExportSettings, DownloadButton

### API Client
Thin fetch wrapper, no axios:
```
services/projectApi.js
services/sceneApi.js
services/promptApi.js
services/generationApi.js
```

### Styling
Tailwind CSS — utility-first, no component library.

## 6. API Response Format & Error Handling

### Standard Response Envelope
All responses use a consistent JSON envelope:
```json
// Success
{
  "data": { ... },
  "meta": { "timestamp": "2026-03-31T12:00:00Z" }
}

// Error
{
  "error": {
    "code": "STORY_TOO_SHORT",
    "message": "Story must be at least 50 characters",
    "status": 422
  }
}
```

### HTTP Status Codes
- `200` — success (GET, PUT)
- `201` — created (POST)
- `400` — bad request (malformed input)
- `404` — resource not found
- `422` — validation failure (story too short, invalid film type, etc.)
- `429` — rate limited (Veo 3 queue full)
- `500` — internal server error
- `502` — upstream failure (Gemini/Veo 3 API down)

### External API Error Propagation
- Gemini failures → `502` with `code: "GEMINI_ERROR"` and original error in message
- Veo 3 failures → stored in `generations.error_message`, status set to `failed`
- Content policy violations → `422` with `code: "CONTENT_POLICY"` and suggestion to revise prompt

## 7. CORS Configuration

Backend sets CORS headers via middleware:
- **Allowed Origins:** `http://localhost:5173` (dev), Vercel deployment URL (prod)
- **Allowed Methods:** GET, POST, PUT, DELETE, OPTIONS
- **Allowed Headers:** Content-Type, Authorization
- **Max Age:** 86400 (24h preflight cache)

## 8. Generation Polling Strategy

Frontend polls `GET /api/generations/:id/status` for active generations:
- **Interval:** 3 seconds while status is `processing`
- **Timeout:** 10 minutes per scene (Veo 3 generation can be slow)
- **Batch polling:** `GET /api/projects/:id/generation-status` returns status of all scenes in one call
- **Backoff:** If 3 consecutive polls return same state, increase interval to 5s
- **Future upgrade:** Replace polling with Server-Sent Events (SSE) when needed

## 9. Video Storage Strategy

- **MVP:** Use Veo 3's hosted video URLs directly (temporary, expire after days)
- **Before export:** Download videos to server temp directory for FFmpeg assembly
- **Future:** Upload generated videos to GCS bucket (`gs://<project-bucket>/videos/<project-id>/<scene-id>.mp4`) for permanent storage
- **Assembled final video:** Stored in GCS, download URL returned to frontend

## 10. Rate Limiting (Veo 3 Queue)

- **Max concurrent generations:** 2 (Veo 3 API limits)
- **Queue depth:** 20 scenes max
- **Backpressure:** If queue full, return `429` with `Retry-After` header
- **Processing order:** FIFO within a project, round-robin across projects (future multi-user)

## Build Order (Vertical Slice)

1. Core scaffolding (Go project, React app, DB migrations, config)
2. Story input → single scene → Gemini prompt → Veo 3 generation → raw video download
3. Multi-scene support + scene management UI
4. Film configuration (styles, resolution, characters)
5. Post-production (assembly, transitions, export)
