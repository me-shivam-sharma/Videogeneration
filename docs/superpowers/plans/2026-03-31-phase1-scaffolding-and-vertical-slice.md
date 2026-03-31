# Phase 1: Scaffolding + Vertical Slice Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Go from empty repo to a working pipeline: story input → Gemini scene segmentation → Gemini prompt generation → Veo 3 video generation → video download.

**Architecture:** Go backend with Chi router, PostgreSQL via pgx, Gemini SDK for story analysis + prompt generation, Veo 3 API for video generation. React frontend with Vite, React Router, Tailwind CSS, Context + useReducer state management.

**Tech Stack:** Go 1.22+, Chi router, pgx (PostgreSQL driver), golang-migrate, Google Generative AI Go SDK, React 18, Vite, React Router v7, Tailwind CSS v4

**Spec:** `docs/superpowers/specs/2026-03-31-veo3-film-generator-design.md`

**Deferred to Phase 2+:**
- `POST /api/scenes/:id/split` — scene splitting
- `POST /api/scenes/:id/merge/:targetId` — scene merging
- `POST /api/prompts/:id/approve` — explicit prompt approval (MVP approves implicitly on generate)
- `POST /api/projects/:id/assemble` — FFmpeg video assembly
- `GET /api/projects/:id/download` — final video download

---

## File Map

### Backend Files

```
backend/
├── cmd/server/main.go                      # Entrypoint: load config, connect DB, start server
├── internal/
│   ├── config/config.go                     # Load env vars / GCP Secret Manager
│   ├── models/models.go                     # Project, Scene, Prompt, Generation structs
│   ├── models/errors.go                     # AppError type, error codes
│   ├── repository/project_repo.go           # Project CRUD queries
│   ├── repository/scene_repo.go             # Scene CRUD queries
│   ├── repository/prompt_repo.go            # Prompt CRUD queries
│   ├── repository/generation_repo.go        # Generation CRUD queries
│   ├── services/gemini_service.go           # Gemini API: analyze story, segment, generate prompt
│   ├── services/veo_service.go              # Veo 3 API: generate video, poll status
│   ├── api/router.go                        # Chi router setup, CORS middleware
│   ├── api/middleware.go                     # JSON response helpers, error handler
│   ├── api/project_handler.go               # Project endpoints
│   ├── api/scene_handler.go                 # Scene endpoints
│   ├── api/prompt_handler.go                # Prompt endpoints
│   └── api/generation_handler.go            # Generation + export endpoints
├── pkg/response/response.go                 # Standard JSON envelope helpers
├── migrations/
│   ├── 001_create_projects.up.sql
│   ├── 001_create_projects.down.sql
│   ├── 002_create_scenes.up.sql
│   ├── 002_create_scenes.down.sql
│   ├── 003_create_prompts.up.sql
│   ├── 003_create_prompts.down.sql
│   ├── 004_create_generations.up.sql
│   └── 004_create_generations.down.sql
├── go.mod
├── go.sum
├── .env.example
└── Dockerfile
```

### Frontend Files

```
frontend/
├── src/
│   ├── main.jsx                              # React root + router
│   ├── App.jsx                               # Layout wrapper
│   ├── store/ProjectContext.jsx               # Context + useReducer for project state
│   ├── services/api.js                       # Base fetch wrapper with error handling
│   ├── services/projectApi.js                # Project API calls
│   ├── services/sceneApi.js                  # Scene API calls
│   ├── services/promptApi.js                 # Prompt API calls
│   ├── services/generationApi.js             # Generation API calls
│   ├── pages/HomePage.jsx                    # Project list + create new
│   ├── pages/StoryPage.jsx                   # P1: Story input + validation
│   ├── pages/ConfigPage.jsx                  # P2: Film configuration
│   ├── pages/ScenesPage.jsx                  # P3: Scene review + prompt generation
│   ├── pages/GeneratePage.jsx                # P4: Generation monitor
│   ├── pages/ExportPage.jsx                  # P5: Export + download
│   ├── components/StoryEditor.jsx            # Textarea with char count
│   ├── components/ValidationFeedback.jsx     # Gemini analysis results
│   ├── components/SceneCard.jsx              # Single scene display
│   ├── components/PromptViewer.jsx           # Editable prompt display
│   ├── components/GenerationStatus.jsx       # Status badge + progress
│   └── components/VideoPlayer.jsx            # Video playback component
├── index.html
├── package.json
├── vite.config.js
├── tailwind.config.js
├── postcss.config.js
├── vercel.json
└── .env.example
```

### Test Files (Backend)

```
backend/
├── internal/
│   ├── repository/project_repo_test.go
│   ├── repository/scene_repo_test.go
│   ├── repository/prompt_repo_test.go
│   ├── repository/generation_repo_test.go
│   ├── services/gemini_service_test.go
│   ├── services/veo_service_test.go
│   ├── api/project_handler_test.go
│   ├── api/scene_handler_test.go
│   ├── api/prompt_handler_test.go
│   └── api/generation_handler_test.go
└── pkg/response/response_test.go
```

---

## Chunk 1: Backend Scaffolding (Go project, DB, config, models, response helpers)

### Task 1: Initialize Go Module + Dependencies

**Files:**
- Create: `backend/go.mod`
- Create: `backend/.env.example`

- [ ] **Step 1: Create go module**

```bash
cd backend
go mod init github.com/shivamsharma/videogeneration
```

- [ ] **Step 2: Install dependencies**

```bash
cd backend
go get github.com/go-chi/chi/v5
go get github.com/go-chi/cors
go get github.com/jackc/pgx/v5
go get github.com/google/uuid
go get github.com/joho/godotenv
go get github.com/golang-migrate/migrate/v4
go get google.golang.org/genai
```

- [ ] **Step 3: Create .env.example**

```bash
# backend/.env.example
DATABASE_URL=postgres://user:password@localhost:5432/videogen?sslmode=disable
GEMINI_API_KEY=your-gemini-api-key
VEO3_API_KEY=your-veo3-api-key
PORT=8080
ENVIRONMENT=development
ALLOWED_ORIGINS=http://localhost:5173
```

- [ ] **Step 4: Commit**

```bash
git add backend/go.mod backend/go.sum backend/.env.example
git commit -m "feat: initialize Go module with dependencies"
```

---

### Task 2: Config Loading

**Files:**
- Create: `backend/internal/config/config.go`

- [ ] **Step 1: Write config loader**

```go
// backend/internal/config/config.go
package config

import (
	"fmt"
	"os"

	"github.com/joho/godotenv"
)

type Config struct {
	DatabaseURL    string
	GeminiAPIKey   string
	Veo3APIKey     string
	Port           string
	Environment    string
	AllowedOrigins string
}

func Load() (*Config, error) {
	// Load .env file if it exists (local dev)
	_ = godotenv.Load()

	cfg := &Config{
		DatabaseURL:    os.Getenv("DATABASE_URL"),
		GeminiAPIKey:   os.Getenv("GEMINI_API_KEY"),
		Veo3APIKey:     os.Getenv("VEO3_API_KEY"),
		Port:           os.Getenv("PORT"),
		Environment:    os.Getenv("ENVIRONMENT"),
		AllowedOrigins: os.Getenv("ALLOWED_ORIGINS"),
	}

	if cfg.DatabaseURL == "" {
		return nil, fmt.Errorf("DATABASE_URL is required")
	}
	if cfg.GeminiAPIKey == "" {
		return nil, fmt.Errorf("GEMINI_API_KEY is required")
	}
	if cfg.Port == "" {
		cfg.Port = "8080"
	}
	if cfg.Environment == "" {
		cfg.Environment = "development"
	}
	if cfg.AllowedOrigins == "" {
		cfg.AllowedOrigins = "http://localhost:5173"
	}

	return cfg, nil
}
```

- [ ] **Step 2: Commit**

```bash
git add backend/internal/config/config.go
git commit -m "feat: add config loader with env var support"
```

---

### Task 3: Models + Error Types

**Files:**
- Create: `backend/internal/models/models.go`
- Create: `backend/internal/models/errors.go`

- [ ] **Step 1: Write model structs**

```go
// backend/internal/models/models.go
package models

import (
	"time"

	"github.com/google/uuid"
)

type Project struct {
	ID             uuid.UUID  `json:"id"`
	Title          string     `json:"title"`
	StoryText      string     `json:"story_text"`
	FilmType       *string    `json:"film_type,omitempty"`
	DurationTarget *int       `json:"duration_target,omitempty"`
	VisualStyle    *string    `json:"visual_style,omitempty"`
	Resolution     *string    `json:"resolution,omitempty"`
	Status         string     `json:"status"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

type Scene struct {
	ID               uuid.UUID `json:"id"`
	ProjectID        uuid.UUID `json:"project_id"`
	OrderIndex       int       `json:"order_index"`
	Title            string    `json:"title"`
	Description      string    `json:"description"`
	DurationEstimate int       `json:"duration_estimate"`
	VoiceoverText    string    `json:"voiceover_text,omitempty"`
	Status           string    `json:"status"`
	CreatedAt        time.Time `json:"created_at"`
	UpdatedAt        time.Time `json:"updated_at"`
}

type Prompt struct {
	ID              uuid.UUID `json:"id"`
	SceneID         uuid.UUID `json:"scene_id"`
	PromptText      string    `json:"prompt_text"`
	CameraDirection string    `json:"camera_direction,omitempty"`
	Lighting        string    `json:"lighting,omitempty"`
	Version         int       `json:"version"`
	CreatedAt       time.Time `json:"created_at"`
}

type Generation struct {
	ID             uuid.UUID `json:"id"`
	SceneID        uuid.UUID `json:"scene_id"`
	PromptID       uuid.UUID `json:"prompt_id"`
	VeoOperationID *string   `json:"veo_operation_id,omitempty"`
	Status         string    `json:"status"`
	VideoURL       *string   `json:"video_url,omitempty"`
	RetryCount     int       `json:"retry_count"`
	ErrorMessage   *string   `json:"error_message,omitempty"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

// Status constants
const (
	ProjectStatusDraft      = "draft"
	ProjectStatusGenerating = "generating"
	ProjectStatusCompleted  = "completed"

	SceneStatusPending    = "pending"
	SceneStatusApproved   = "approved"
	SceneStatusGenerating = "generating"
	SceneStatusCompleted  = "completed"

	GenerationStatusQueued     = "queued"
	GenerationStatusProcessing = "processing"
	GenerationStatusSuccess    = "success"
	GenerationStatusFailed     = "failed"
)
```

- [ ] **Step 2: Write error types**

```go
// backend/internal/models/errors.go
package models

import "fmt"

type AppError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	Status  int    `json:"status"`
}

func (e *AppError) Error() string {
	return fmt.Sprintf("%s: %s", e.Code, e.Message)
}

func NewNotFoundError(resource string) *AppError {
	return &AppError{
		Code:    "NOT_FOUND",
		Message: fmt.Sprintf("%s not found", resource),
		Status:  404,
	}
}

func NewValidationError(code, message string) *AppError {
	return &AppError{Code: code, Message: message, Status: 422}
}

func NewBadRequestError(message string) *AppError {
	return &AppError{Code: "BAD_REQUEST", Message: message, Status: 400}
}

func NewUpstreamError(service, message string) *AppError {
	return &AppError{
		Code:    fmt.Sprintf("%s_ERROR", service),
		Message: message,
		Status:  502,
	}
}

func NewRateLimitError() *AppError {
	return &AppError{
		Code:    "RATE_LIMITED",
		Message: "Generation queue is full, try again later",
		Status:  429,
	}
}
```

- [ ] **Step 3: Commit**

```bash
git add backend/internal/models/
git commit -m "feat: add data models and error types"
```

---

### Task 4: JSON Response Helpers

**Files:**
- Create: `backend/pkg/response/response.go`
- Test: `backend/pkg/response/response_test.go`

- [ ] **Step 1: Write failing test**

```go
// backend/pkg/response/response_test.go
package response_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/shivamsharma/videogeneration/internal/models"
	"github.com/shivamsharma/videogeneration/pkg/response"
)

func TestJSON(t *testing.T) {
	w := httptest.NewRecorder()
	data := map[string]string{"hello": "world"}

	response.JSON(w, http.StatusOK, data)

	if w.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", w.Code)
	}
	if w.Header().Get("Content-Type") != "application/json" {
		t.Fatal("expected Content-Type application/json")
	}

	var body response.Envelope
	json.NewDecoder(w.Body).Decode(&body)
	d := body.Data.(map[string]interface{})
	if d["hello"] != "world" {
		t.Fatalf("expected hello=world, got %v", d["hello"])
	}
	if body.Meta.Timestamp == "" {
		t.Fatal("expected timestamp in meta")
	}
}

func TestError(t *testing.T) {
	w := httptest.NewRecorder()
	appErr := &models.AppError{Code: "TEST", Message: "test error", Status: 422}

	response.Error(w, appErr)

	if w.Code != 422 {
		t.Fatalf("expected 422, got %d", w.Code)
	}

	var body response.ErrorEnvelope
	json.NewDecoder(w.Body).Decode(&body)
	if body.Error.Code != "TEST" {
		t.Fatalf("expected code TEST, got %s", body.Error.Code)
	}
}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd backend && go test ./pkg/response/ -v
```
Expected: FAIL — package does not exist

- [ ] **Step 3: Write implementation**

```go
// backend/pkg/response/response.go
package response

import (
	"encoding/json"
	"net/http"
	"time"

	"github.com/shivamsharma/videogeneration/internal/models"
)

type Meta struct {
	Timestamp string `json:"timestamp"`
}

type Envelope struct {
	Data interface{} `json:"data"`
	Meta Meta        `json:"meta"`
}

type ErrorEnvelope struct {
	Error models.AppError `json:"error"`
}

func JSON(w http.ResponseWriter, status int, data interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(Envelope{
		Data: data,
		Meta: Meta{Timestamp: time.Now().UTC().Format(time.RFC3339)},
	})
}

func Error(w http.ResponseWriter, err *models.AppError) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(err.Status)
	json.NewEncoder(w).Encode(ErrorEnvelope{Error: *err})
}

func Created(w http.ResponseWriter, data interface{}) {
	JSON(w, http.StatusCreated, data)
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd backend && go test ./pkg/response/ -v
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/pkg/response/
git commit -m "feat: add JSON response envelope helpers with tests"
```

---

### Task 5: Database Migrations

**Files:**
- Create: `backend/migrations/001_create_projects.up.sql`
- Create: `backend/migrations/001_create_projects.down.sql`
- Create: `backend/migrations/002_create_scenes.up.sql`
- Create: `backend/migrations/002_create_scenes.down.sql`
- Create: `backend/migrations/003_create_prompts.up.sql`
- Create: `backend/migrations/003_create_prompts.down.sql`
- Create: `backend/migrations/004_create_generations.up.sql`
- Create: `backend/migrations/004_create_generations.down.sql`

- [ ] **Step 1: Write migration files**

```sql
-- backend/migrations/001_create_projects.up.sql
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE projects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title TEXT NOT NULL,
    story_text TEXT NOT NULL,
    film_type VARCHAR(50),
    duration_target INTEGER,
    visual_style VARCHAR(50),
    resolution VARCHAR(10),
    status VARCHAR(20) NOT NULL DEFAULT 'draft',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);
```

```sql
-- backend/migrations/001_create_projects.down.sql
DROP TABLE IF EXISTS projects;
```

```sql
-- backend/migrations/002_create_scenes.up.sql
CREATE TABLE scenes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    order_index INTEGER NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    duration_estimate INTEGER NOT NULL DEFAULT 8,
    voiceover_text TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_scenes_project_id ON scenes(project_id);
```

```sql
-- backend/migrations/002_create_scenes.down.sql
DROP TABLE IF EXISTS scenes;
```

```sql
-- backend/migrations/003_create_prompts.up.sql
CREATE TABLE prompts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    scene_id UUID NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
    prompt_text TEXT NOT NULL,
    camera_direction TEXT,
    lighting TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_prompts_scene_id ON prompts(scene_id);
```

```sql
-- backend/migrations/003_create_prompts.down.sql
DROP TABLE IF EXISTS prompts;
```

```sql
-- backend/migrations/004_create_generations.up.sql
CREATE TABLE generations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    scene_id UUID NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
    prompt_id UUID NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
    veo_operation_id VARCHAR(255),
    status VARCHAR(20) NOT NULL DEFAULT 'queued',
    video_url TEXT,
    retry_count INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_generations_scene_id ON generations(scene_id);
CREATE INDEX idx_generations_status ON generations(status);
```

```sql
-- backend/migrations/004_create_generations.down.sql
DROP TABLE IF EXISTS generations;
```

- [ ] **Step 2: Verify migrations are syntactically valid by creating the local database and running migrations**

```bash
createdb videogen 2>/dev/null || true
cd backend && go run -tags 'postgres' github.com/golang-migrate/migrate/v4/cmd/migrate@latest \
  -path migrations -database "postgres://localhost:5432/videogen?sslmode=disable" up
```
Expected: Migrations applied successfully (4 tables created)

- [ ] **Step 3: Commit**

```bash
git add backend/migrations/
git commit -m "feat: add database migrations for projects, scenes, prompts, generations"
```

---

### Task 6: Project Repository

**Files:**
- Create: `backend/internal/repository/project_repo.go`
- Test: `backend/internal/repository/project_repo_test.go`

- [ ] **Step 1: Write failing test**

```go
// backend/internal/repository/project_repo_test.go
package repository_test

import (
	"context"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/models"
	"github.com/shivamsharma/videogeneration/internal/repository"
)

func setupTestDB(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		dbURL = "postgres://localhost:5432/videogen?sslmode=disable"
	}
	pool, err := pgxpool.New(context.Background(), dbURL)
	if err != nil {
		t.Fatalf("failed to connect: %v", err)
	}
	t.Cleanup(func() { pool.Close() })
	return pool
}

func TestProjectRepo_CreateAndGet(t *testing.T) {
	pool := setupTestDB(t)
	repo := repository.NewProjectRepo(pool)
	ctx := context.Background()

	project, err := repo.Create(ctx, "Test Film", "A hero walks into a dark forest and discovers a glowing artifact.")
	if err != nil {
		t.Fatalf("create failed: %v", err)
	}
	if project.ID.String() == "" {
		t.Fatal("expected UUID")
	}
	if project.Status != models.ProjectStatusDraft {
		t.Fatalf("expected draft, got %s", project.Status)
	}

	got, err := repo.GetByID(ctx, project.ID)
	if err != nil {
		t.Fatalf("get failed: %v", err)
	}
	if got.Title != "Test Film" {
		t.Fatalf("expected 'Test Film', got '%s'", got.Title)
	}

	// Cleanup
	repo.Delete(ctx, project.ID)
}

func TestProjectRepo_List(t *testing.T) {
	pool := setupTestDB(t)
	repo := repository.NewProjectRepo(pool)
	ctx := context.Background()

	p1, _ := repo.Create(ctx, "Film A", "Story A text here for testing purposes.")
	p2, _ := repo.Create(ctx, "Film B", "Story B text here for testing purposes.")

	projects, err := repo.List(ctx)
	if err != nil {
		t.Fatalf("list failed: %v", err)
	}
	if len(projects) < 2 {
		t.Fatalf("expected at least 2 projects, got %d", len(projects))
	}

	repo.Delete(ctx, p1.ID)
	repo.Delete(ctx, p2.ID)
}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd backend && go test ./internal/repository/ -v -run TestProjectRepo
```
Expected: FAIL — package does not exist

- [ ] **Step 3: Write implementation**

```go
// backend/internal/repository/project_repo.go
package repository

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/models"
)

type ProjectRepo struct {
	pool *pgxpool.Pool
}

func NewProjectRepo(pool *pgxpool.Pool) *ProjectRepo {
	return &ProjectRepo{pool: pool}
}

func (r *ProjectRepo) Create(ctx context.Context, title, storyText string) (*models.Project, error) {
	p := &models.Project{}
	err := r.pool.QueryRow(ctx,
		`INSERT INTO projects (title, story_text) VALUES ($1, $2)
		 RETURNING id, title, story_text, film_type, duration_target, visual_style, resolution, status, created_at, updated_at`,
		title, storyText,
	).Scan(&p.ID, &p.Title, &p.StoryText, &p.FilmType, &p.DurationTarget, &p.VisualStyle, &p.Resolution, &p.Status, &p.CreatedAt, &p.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return p, nil
}

func (r *ProjectRepo) GetByID(ctx context.Context, id uuid.UUID) (*models.Project, error) {
	p := &models.Project{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, title, story_text, film_type, duration_target, visual_style, resolution, status, created_at, updated_at
		 FROM projects WHERE id = $1`, id,
	).Scan(&p.ID, &p.Title, &p.StoryText, &p.FilmType, &p.DurationTarget, &p.VisualStyle, &p.Resolution, &p.Status, &p.CreatedAt, &p.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return p, nil
}

func (r *ProjectRepo) List(ctx context.Context) ([]models.Project, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT id, title, story_text, film_type, duration_target, visual_style, resolution, status, created_at, updated_at
		 FROM projects ORDER BY created_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var projects []models.Project
	for rows.Next() {
		var p models.Project
		if err := rows.Scan(&p.ID, &p.Title, &p.StoryText, &p.FilmType, &p.DurationTarget, &p.VisualStyle, &p.Resolution, &p.Status, &p.CreatedAt, &p.UpdatedAt); err != nil {
			return nil, err
		}
		projects = append(projects, p)
	}
	return projects, nil
}

func (r *ProjectRepo) Update(ctx context.Context, p *models.Project) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE projects SET title=$1, story_text=$2, film_type=$3, duration_target=$4, visual_style=$5, resolution=$6, status=$7, updated_at=NOW()
		 WHERE id=$8`,
		p.Title, p.StoryText, p.FilmType, p.DurationTarget, p.VisualStyle, p.Resolution, p.Status, p.ID)
	return err
}

func (r *ProjectRepo) Delete(ctx context.Context, id uuid.UUID) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM projects WHERE id = $1`, id)
	return err
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd backend && go test ./internal/repository/ -v -run TestProjectRepo
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/internal/repository/project_repo.go backend/internal/repository/project_repo_test.go
git commit -m "feat: add project repository with CRUD operations and tests"
```

---

### Task 7: Scene Repository

**Files:**
- Create: `backend/internal/repository/scene_repo.go`
- Test: `backend/internal/repository/scene_repo_test.go`

- [ ] **Step 1: Write failing test**

```go
// backend/internal/repository/scene_repo_test.go
package repository_test

import (
	"context"
	"testing"

	"github.com/shivamsharma/videogeneration/internal/models"
	"github.com/shivamsharma/videogeneration/internal/repository"
)

func TestSceneRepo_CreateAndListByProject(t *testing.T) {
	pool := setupTestDB(t)
	projectRepo := repository.NewProjectRepo(pool)
	sceneRepo := repository.NewSceneRepo(pool)
	ctx := context.Background()

	project, err := projectRepo.Create(ctx, "Scene Test Film", "A story about testing scenes in the database.")
	if err != nil {
		t.Fatalf("create project failed: %v", err)
	}
	defer projectRepo.Delete(ctx, project.ID)

	scene, err := sceneRepo.Create(ctx, &models.Scene{
		ProjectID:        project.ID,
		OrderIndex:       0,
		Title:            "Opening Scene",
		Description:      "The hero enters the forest.",
		DurationEstimate: 8,
		VoiceoverText:    "In a dark forest...",
	})
	if err != nil {
		t.Fatalf("create scene failed: %v", err)
	}
	if scene.Status != models.SceneStatusPending {
		t.Fatalf("expected pending, got %s", scene.Status)
	}

	scenes, err := sceneRepo.ListByProject(ctx, project.ID)
	if err != nil {
		t.Fatalf("list failed: %v", err)
	}
	if len(scenes) != 1 {
		t.Fatalf("expected 1 scene, got %d", len(scenes))
	}
	if scenes[0].Title != "Opening Scene" {
		t.Fatalf("expected 'Opening Scene', got '%s'", scenes[0].Title)
	}
}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd backend && go test ./internal/repository/ -v -run TestSceneRepo
```
Expected: FAIL

- [ ] **Step 3: Write implementation**

```go
// backend/internal/repository/scene_repo.go
package repository

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/models"
)

type SceneRepo struct {
	pool *pgxpool.Pool
}

func NewSceneRepo(pool *pgxpool.Pool) *SceneRepo {
	return &SceneRepo{pool: pool}
}

func (r *SceneRepo) Create(ctx context.Context, s *models.Scene) (*models.Scene, error) {
	err := r.pool.QueryRow(ctx,
		`INSERT INTO scenes (project_id, order_index, title, description, duration_estimate, voiceover_text)
		 VALUES ($1, $2, $3, $4, $5, $6)
		 RETURNING id, project_id, order_index, title, description, duration_estimate, voiceover_text, status, created_at, updated_at`,
		s.ProjectID, s.OrderIndex, s.Title, s.Description, s.DurationEstimate, s.VoiceoverText,
	).Scan(&s.ID, &s.ProjectID, &s.OrderIndex, &s.Title, &s.Description, &s.DurationEstimate, &s.VoiceoverText, &s.Status, &s.CreatedAt, &s.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return s, nil
}

func (r *SceneRepo) GetByID(ctx context.Context, id uuid.UUID) (*models.Scene, error) {
	s := &models.Scene{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, project_id, order_index, title, description, duration_estimate, voiceover_text, status, created_at, updated_at
		 FROM scenes WHERE id = $1`, id,
	).Scan(&s.ID, &s.ProjectID, &s.OrderIndex, &s.Title, &s.Description, &s.DurationEstimate, &s.VoiceoverText, &s.Status, &s.CreatedAt, &s.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return s, nil
}

func (r *SceneRepo) ListByProject(ctx context.Context, projectID uuid.UUID) ([]models.Scene, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT id, project_id, order_index, title, description, duration_estimate, voiceover_text, status, created_at, updated_at
		 FROM scenes WHERE project_id = $1 ORDER BY order_index`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var scenes []models.Scene
	for rows.Next() {
		var s models.Scene
		if err := rows.Scan(&s.ID, &s.ProjectID, &s.OrderIndex, &s.Title, &s.Description, &s.DurationEstimate, &s.VoiceoverText, &s.Status, &s.CreatedAt, &s.UpdatedAt); err != nil {
			return nil, err
		}
		scenes = append(scenes, s)
	}
	return scenes, nil
}

func (r *SceneRepo) Update(ctx context.Context, s *models.Scene) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE scenes SET order_index=$1, title=$2, description=$3, duration_estimate=$4, voiceover_text=$5, status=$6, updated_at=NOW()
		 WHERE id=$7`,
		s.OrderIndex, s.Title, s.Description, s.DurationEstimate, s.VoiceoverText, s.Status, s.ID)
	return err
}

func (r *SceneRepo) DeleteByProject(ctx context.Context, projectID uuid.UUID) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM scenes WHERE project_id = $1`, projectID)
	return err
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd backend && go test ./internal/repository/ -v -run TestSceneRepo
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/internal/repository/scene_repo.go backend/internal/repository/scene_repo_test.go
git commit -m "feat: add scene repository with CRUD operations and tests"
```

---

### Task 8: Prompt + Generation Repositories

**Files:**
- Create: `backend/internal/repository/prompt_repo.go`
- Create: `backend/internal/repository/generation_repo.go`
- Test: `backend/internal/repository/prompt_repo_test.go`
- Test: `backend/internal/repository/generation_repo_test.go`

- [ ] **Step 1: Write prompt repo test**

```go
// backend/internal/repository/prompt_repo_test.go
package repository_test

import (
	"context"
	"testing"

	"github.com/shivamsharma/videogeneration/internal/models"
	"github.com/shivamsharma/videogeneration/internal/repository"
)

func TestPromptRepo_CreateAndGetByScene(t *testing.T) {
	pool := setupTestDB(t)
	projectRepo := repository.NewProjectRepo(pool)
	sceneRepo := repository.NewSceneRepo(pool)
	promptRepo := repository.NewPromptRepo(pool)
	ctx := context.Background()

	project, _ := projectRepo.Create(ctx, "Prompt Test", "A story for testing prompt repo.")
	defer projectRepo.Delete(ctx, project.ID)

	scene, _ := sceneRepo.Create(ctx, &models.Scene{
		ProjectID: project.ID, OrderIndex: 0, Title: "Scene 1",
		Description: "Test scene", DurationEstimate: 8,
	})

	prompt, err := promptRepo.Create(ctx, &models.Prompt{
		SceneID:         scene.ID,
		PromptText:      "A cinematic wide shot of a forest at dawn",
		CameraDirection: "wide shot, slow dolly forward",
		Lighting:        "golden hour, volumetric fog",
	})
	if err != nil {
		t.Fatalf("create prompt failed: %v", err)
	}
	if prompt.Version != 1 {
		t.Fatalf("expected version 1, got %d", prompt.Version)
	}

	prompts, err := promptRepo.GetByScene(ctx, scene.ID)
	if err != nil {
		t.Fatalf("get by scene failed: %v", err)
	}
	if len(prompts) != 1 {
		t.Fatalf("expected 1 prompt, got %d", len(prompts))
	}
}
```

- [ ] **Step 2: Write generation repo test**

```go
// backend/internal/repository/generation_repo_test.go
package repository_test

import (
	"context"
	"testing"

	"github.com/shivamsharma/videogeneration/internal/models"
	"github.com/shivamsharma/videogeneration/internal/repository"
)

func TestGenerationRepo_CreateAndUpdateStatus(t *testing.T) {
	pool := setupTestDB(t)
	projectRepo := repository.NewProjectRepo(pool)
	sceneRepo := repository.NewSceneRepo(pool)
	promptRepo := repository.NewPromptRepo(pool)
	genRepo := repository.NewGenerationRepo(pool)
	ctx := context.Background()

	project, _ := projectRepo.Create(ctx, "Gen Test", "Story for generation testing.")
	defer projectRepo.Delete(ctx, project.ID)

	scene, _ := sceneRepo.Create(ctx, &models.Scene{
		ProjectID: project.ID, OrderIndex: 0, Title: "Scene 1",
		Description: "Test", DurationEstimate: 8,
	})
	prompt, _ := promptRepo.Create(ctx, &models.Prompt{
		SceneID: scene.ID, PromptText: "Test prompt",
	})

	gen, err := genRepo.Create(ctx, &models.Generation{
		SceneID:  scene.ID,
		PromptID: prompt.ID,
	})
	if err != nil {
		t.Fatalf("create generation failed: %v", err)
	}
	if gen.Status != models.GenerationStatusQueued {
		t.Fatalf("expected queued, got %s", gen.Status)
	}

	gen.Status = models.GenerationStatusSuccess
	gen.VideoURL = "https://example.com/video.mp4"
	err = genRepo.Update(ctx, gen)
	if err != nil {
		t.Fatalf("update failed: %v", err)
	}

	got, _ := genRepo.GetByID(ctx, gen.ID)
	if got.Status != models.GenerationStatusSuccess {
		t.Fatalf("expected success, got %s", got.Status)
	}
}
```

- [ ] **Step 3: Run tests to verify they fail**

```bash
cd backend && go test ./internal/repository/ -v -run "TestPromptRepo|TestGenerationRepo"
```
Expected: FAIL

- [ ] **Step 4: Write prompt repo implementation**

```go
// backend/internal/repository/prompt_repo.go
package repository

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/models"
)

type PromptRepo struct {
	pool *pgxpool.Pool
}

func NewPromptRepo(pool *pgxpool.Pool) *PromptRepo {
	return &PromptRepo{pool: pool}
}

func (r *PromptRepo) Create(ctx context.Context, p *models.Prompt) (*models.Prompt, error) {
	err := r.pool.QueryRow(ctx,
		`INSERT INTO prompts (scene_id, prompt_text, camera_direction, lighting)
		 VALUES ($1, $2, $3, $4)
		 RETURNING id, scene_id, prompt_text, camera_direction, lighting, version, created_at`,
		p.SceneID, p.PromptText, p.CameraDirection, p.Lighting,
	).Scan(&p.ID, &p.SceneID, &p.PromptText, &p.CameraDirection, &p.Lighting, &p.Version, &p.CreatedAt)
	if err != nil {
		return nil, err
	}
	return p, nil
}

func (r *PromptRepo) GetByID(ctx context.Context, id uuid.UUID) (*models.Prompt, error) {
	p := &models.Prompt{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, scene_id, prompt_text, camera_direction, lighting, version, created_at
		 FROM prompts WHERE id = $1`, id,
	).Scan(&p.ID, &p.SceneID, &p.PromptText, &p.CameraDirection, &p.Lighting, &p.Version, &p.CreatedAt)
	if err != nil {
		return nil, err
	}
	return p, nil
}

func (r *PromptRepo) GetByScene(ctx context.Context, sceneID uuid.UUID) ([]models.Prompt, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT id, scene_id, prompt_text, camera_direction, lighting, version, created_at
		 FROM prompts WHERE scene_id = $1 ORDER BY version DESC`, sceneID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var prompts []models.Prompt
	for rows.Next() {
		var p models.Prompt
		if err := rows.Scan(&p.ID, &p.SceneID, &p.PromptText, &p.CameraDirection, &p.Lighting, &p.Version, &p.CreatedAt); err != nil {
			return nil, err
		}
		prompts = append(prompts, p)
	}
	return prompts, nil
}

func (r *PromptRepo) Update(ctx context.Context, p *models.Prompt) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE prompts SET prompt_text=$1, camera_direction=$2, lighting=$3 WHERE id=$4`,
		p.PromptText, p.CameraDirection, p.Lighting, p.ID)
	return err
}

func (r *PromptRepo) GetLatestByScene(ctx context.Context, sceneID uuid.UUID) (*models.Prompt, error) {
	p := &models.Prompt{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, scene_id, prompt_text, camera_direction, lighting, version, created_at
		 FROM prompts WHERE scene_id = $1 ORDER BY version DESC LIMIT 1`, sceneID,
	).Scan(&p.ID, &p.SceneID, &p.PromptText, &p.CameraDirection, &p.Lighting, &p.Version, &p.CreatedAt)
	if err != nil {
		return nil, err
	}
	return p, nil
}
```

- [ ] **Step 5: Write generation repo implementation**

```go
// backend/internal/repository/generation_repo.go
package repository

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/models"
)

type GenerationRepo struct {
	pool *pgxpool.Pool
}

func NewGenerationRepo(pool *pgxpool.Pool) *GenerationRepo {
	return &GenerationRepo{pool: pool}
}

func (r *GenerationRepo) Create(ctx context.Context, g *models.Generation) (*models.Generation, error) {
	err := r.pool.QueryRow(ctx,
		`INSERT INTO generations (scene_id, prompt_id)
		 VALUES ($1, $2)
		 RETURNING id, scene_id, prompt_id, veo_operation_id, status, video_url, retry_count, error_message, created_at, updated_at`,
		g.SceneID, g.PromptID,
	).Scan(&g.ID, &g.SceneID, &g.PromptID, &g.VeoOperationID, &g.Status, &g.VideoURL, &g.RetryCount, &g.ErrorMessage, &g.CreatedAt, &g.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return g, nil
}

func (r *GenerationRepo) GetByID(ctx context.Context, id uuid.UUID) (*models.Generation, error) {
	g := &models.Generation{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, scene_id, prompt_id, veo_operation_id, status, video_url, retry_count, error_message, created_at, updated_at
		 FROM generations WHERE id = $1`, id,
	).Scan(&g.ID, &g.SceneID, &g.PromptID, &g.VeoOperationID, &g.Status, &g.VideoURL, &g.RetryCount, &g.ErrorMessage, &g.CreatedAt, &g.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return g, nil
}

func (r *GenerationRepo) Update(ctx context.Context, g *models.Generation) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE generations SET veo_operation_id=$1, status=$2, video_url=$3, retry_count=$4, error_message=$5, updated_at=NOW()
		 WHERE id=$6`,
		g.VeoOperationID, g.Status, g.VideoURL, g.RetryCount, g.ErrorMessage, g.ID)
	return err
}

func (r *GenerationRepo) ListByProject(ctx context.Context, projectID uuid.UUID) ([]models.Generation, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT g.id, g.scene_id, g.prompt_id, g.veo_operation_id, g.status, g.video_url, g.retry_count, g.error_message, g.created_at, g.updated_at
		 FROM generations g
		 JOIN scenes s ON g.scene_id = s.id
		 WHERE s.project_id = $1
		 ORDER BY s.order_index, g.created_at DESC`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var gens []models.Generation
	for rows.Next() {
		var g models.Generation
		if err := rows.Scan(&g.ID, &g.SceneID, &g.PromptID, &g.VeoOperationID, &g.Status, &g.VideoURL, &g.RetryCount, &g.ErrorMessage, &g.CreatedAt, &g.UpdatedAt); err != nil {
			return nil, err
		}
		gens = append(gens, g)
	}
	return gens, nil
}
```

- [ ] **Step 6: Run tests to verify they pass**

```bash
cd backend && go test ./internal/repository/ -v -run "TestPromptRepo|TestGenerationRepo"
```
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add backend/internal/repository/
git commit -m "feat: add prompt and generation repositories with tests"
```

---

### Task 9: Router + CORS + Project Handlers

**Files:**
- Create: `backend/internal/api/router.go`
- Create: `backend/internal/api/middleware.go`
- Create: `backend/internal/api/project_handler.go`
- Test: `backend/internal/api/project_handler_test.go`

- [ ] **Step 1: Write middleware helpers**

```go
// backend/internal/api/middleware.go
package api

import (
	"encoding/json"
	"net/http"

	"github.com/google/uuid"
	"github.com/go-chi/chi/v5"
	"github.com/shivamsharma/videogeneration/internal/models"
	"github.com/shivamsharma/videogeneration/pkg/response"
)

func parseUUID(r *http.Request, param string) (uuid.UUID, *models.AppError) {
	raw := chi.URLParam(r, param)
	id, err := uuid.Parse(raw)
	if err != nil {
		return uuid.Nil, models.NewBadRequestError("invalid UUID: " + param)
	}
	return id, nil
}

func decodeJSON(r *http.Request, dst interface{}) *models.AppError {
	if err := json.NewDecoder(r.Body).Decode(dst); err != nil {
		return models.NewBadRequestError("invalid JSON body")
	}
	return nil
}

func handleError(w http.ResponseWriter, err error) {
	if appErr, ok := err.(*models.AppError); ok {
		response.Error(w, appErr)
		return
	}
	response.Error(w, &models.AppError{Code: "INTERNAL", Message: err.Error(), Status: 500})
}
```

- [ ] **Step 2: Write project handler test**

```go
// backend/internal/api/project_handler_test.go
package api_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"context"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/api"
	"github.com/shivamsharma/videogeneration/internal/config"
	"github.com/shivamsharma/videogeneration/pkg/response"
)

func setupTestRouter(t *testing.T) http.Handler {
	t.Helper()
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		dbURL = "postgres://localhost:5432/videogen?sslmode=disable"
	}
	pool, err := pgxpool.New(context.Background(), dbURL)
	if err != nil {
		t.Fatalf("failed to connect: %v", err)
	}
	t.Cleanup(func() { pool.Close() })

	cfg := &config.Config{AllowedOrigins: "http://localhost:5173"}
	return api.NewRouter(cfg, pool)
}

func TestCreateProject(t *testing.T) {
	router := setupTestRouter(t)

	body := map[string]string{
		"title":      "My Test Film",
		"story_text": "A brave warrior discovers a hidden temple in the mountains.",
	}
	b, _ := json.Marshal(body)

	req := httptest.NewRequest("POST", "/api/projects", bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()

	router.ServeHTTP(w, req)

	if w.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", w.Code, w.Body.String())
	}

	var env response.Envelope
	json.NewDecoder(w.Body).Decode(&env)
	data := env.Data.(map[string]interface{})
	if data["title"] != "My Test Film" {
		t.Fatalf("expected 'My Test Film', got '%v'", data["title"])
	}
}

func TestListProjects(t *testing.T) {
	router := setupTestRouter(t)

	req := httptest.NewRequest("GET", "/api/projects", nil)
	w := httptest.NewRecorder()

	router.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", w.Code)
	}
}
```

- [ ] **Step 3: Write project handler**

```go
// backend/internal/api/project_handler.go
package api

import (
	"net/http"

	"github.com/shivamsharma/videogeneration/internal/models"
	"github.com/shivamsharma/videogeneration/internal/repository"
	"github.com/shivamsharma/videogeneration/pkg/response"
)

type ProjectHandler struct {
	repo *repository.ProjectRepo
}

func NewProjectHandler(repo *repository.ProjectRepo) *ProjectHandler {
	return &ProjectHandler{repo: repo}
}

type createProjectRequest struct {
	Title     string `json:"title"`
	StoryText string `json:"story_text"`
}

func (h *ProjectHandler) Create(w http.ResponseWriter, r *http.Request) {
	var req createProjectRequest
	if err := decodeJSON(r, &req); err != nil {
		response.Error(w, err)
		return
	}
	if req.Title == "" || req.StoryText == "" {
		response.Error(w, models.NewValidationError("MISSING_FIELDS", "title and story_text are required"))
		return
	}
	if len(req.StoryText) < 50 {
		response.Error(w, models.NewValidationError("STORY_TOO_SHORT", "Story must be at least 50 characters"))
		return
	}

	project, err := h.repo.Create(r.Context(), req.Title, req.StoryText)
	if err != nil {
		handleError(w, err)
		return
	}
	response.Created(w, project)
}

func (h *ProjectHandler) GetByID(w http.ResponseWriter, r *http.Request) {
	id, appErr := parseUUID(r, "id")
	if appErr != nil {
		response.Error(w, appErr)
		return
	}

	project, err := h.repo.GetByID(r.Context(), id)
	if err != nil {
		handleError(w, err)
		return
	}
	response.JSON(w, http.StatusOK, project)
}

func (h *ProjectHandler) List(w http.ResponseWriter, r *http.Request) {
	projects, err := h.repo.List(r.Context())
	if err != nil {
		handleError(w, err)
		return
	}
	response.JSON(w, http.StatusOK, projects)
}

type updateProjectRequest struct {
	Title          *string `json:"title,omitempty"`
	StoryText      *string `json:"story_text,omitempty"`
	FilmType       *string `json:"film_type,omitempty"`
	DurationTarget *int    `json:"duration_target,omitempty"`
	VisualStyle    *string `json:"visual_style,omitempty"`
	Resolution     *string `json:"resolution,omitempty"`
}

func (h *ProjectHandler) Update(w http.ResponseWriter, r *http.Request) {
	id, appErr := parseUUID(r, "id")
	if appErr != nil {
		response.Error(w, appErr)
		return
	}

	project, err := h.repo.GetByID(r.Context(), id)
	if err != nil {
		handleError(w, err)
		return
	}

	var req updateProjectRequest
	if appErr := decodeJSON(r, &req); appErr != nil {
		response.Error(w, appErr)
		return
	}

	if req.Title != nil {
		project.Title = *req.Title
	}
	if req.StoryText != nil {
		project.StoryText = *req.StoryText
	}
	if req.FilmType != nil {
		project.FilmType = req.FilmType
	}
	if req.DurationTarget != nil {
		project.DurationTarget = req.DurationTarget
	}
	if req.VisualStyle != nil {
		project.VisualStyle = req.VisualStyle
	}
	if req.Resolution != nil {
		project.Resolution = req.Resolution
	}

	if err := h.repo.Update(r.Context(), project); err != nil {
		handleError(w, err)
		return
	}
	response.JSON(w, http.StatusOK, project)
}
```

- [ ] **Step 4: Write router**

```go
// backend/internal/api/router.go
package api

import (
	"strings"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/config"
	"github.com/shivamsharma/videogeneration/internal/repository"
)

func NewRouter(cfg *config.Config, pool *pgxpool.Pool) *chi.Mux {
	r := chi.NewRouter()

	// Middleware
	r.Use(chimw.Logger)
	r.Use(chimw.Recoverer)
	r.Use(chimw.RequestID)
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   strings.Split(cfg.AllowedOrigins, ","),
		AllowedMethods:   []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Content-Type", "Authorization"},
		MaxAge:           86400,
	}))

	// Repositories
	projectRepo := repository.NewProjectRepo(pool)
	sceneRepo := repository.NewSceneRepo(pool)
	promptRepo := repository.NewPromptRepo(pool)
	generationRepo := repository.NewGenerationRepo(pool)

	// Handlers
	projectH := NewProjectHandler(projectRepo)
	_ = sceneRepo       // used in later tasks
	_ = promptRepo      // used in later tasks
	_ = generationRepo  // used in later tasks

	// Routes
	r.Route("/api", func(r chi.Router) {
		r.Post("/projects", projectH.Create)
		r.Get("/projects", projectH.List)
		r.Get("/projects/{id}", projectH.GetByID)
		r.Put("/projects/{id}", projectH.Update)
	})

	return r
}
```

- [ ] **Step 5: Fix project handler to use models.NewValidationError**

Replace the `newValidationErr` function in `project_handler.go` with direct calls to `models.NewValidationError`:

```go
// In project_handler.go, replace newValidationErr calls with:
import "github.com/shivamsharma/videogeneration/internal/models"

// Use: models.NewValidationError("STORY_TOO_SHORT", "Story must be at least 50 characters")
```

- [ ] **Step 6: Run tests**

```bash
cd backend && go test ./internal/api/ -v -run "TestCreateProject|TestListProjects"
```
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add backend/internal/api/
git commit -m "feat: add Chi router, CORS middleware, and project handlers with tests"
```

---

### Task 10: Server Entrypoint

**Files:**
- Create: `backend/cmd/server/main.go`

- [ ] **Step 1: Write main.go**

```go
// backend/cmd/server/main.go
package main

import (
	"context"
	"fmt"
	"log"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/api"
	"github.com/shivamsharma/videogeneration/internal/config"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("config error: %v", err)
	}

	pool, err := pgxpool.New(context.Background(), cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("database connection error: %v", err)
	}
	defer pool.Close()

	if err := pool.Ping(context.Background()); err != nil {
		log.Fatalf("database ping failed: %v", err)
	}
	log.Println("Connected to PostgreSQL")

	router := api.NewRouter(cfg, pool)

	addr := fmt.Sprintf(":%s", cfg.Port)
	log.Printf("Server starting on %s", addr)
	if err := http.ListenAndServe(addr, router); err != nil {
		log.Fatalf("server error: %v", err)
	}
}
```

- [ ] **Step 2: Verify server starts**

```bash
cd backend && cp .env.example .env
# Edit .env with your real DATABASE_URL and GEMINI_API_KEY
go run cmd/server/main.go
```
Expected: "Connected to PostgreSQL" + "Server starting on :8080"

- [ ] **Step 3: Test with curl**

```bash
curl -s http://localhost:8080/api/projects | jq .
```
Expected: JSON response with `data` array

- [ ] **Step 4: Commit**

```bash
git add backend/cmd/server/main.go
git commit -m "feat: add server entrypoint with DB connection and routing"
```

---

## Chunk 2: Gemini Service (Story Analysis + Prompt Generation)

### Task 11: Gemini Service — Story Analysis

**Files:**
- Create: `backend/internal/services/gemini_service.go`
- Test: `backend/internal/services/gemini_service_test.go`

- [ ] **Step 1: Write test for story analysis**

```go
// backend/internal/services/gemini_service_test.go
package services_test

import (
	"context"
	"os"
	"testing"

	"github.com/shivamsharma/videogeneration/internal/services"
)

func TestGeminiService_AnalyzeStory(t *testing.T) {
	apiKey := os.Getenv("GEMINI_API_KEY")
	if apiKey == "" {
		t.Skip("GEMINI_API_KEY not set")
	}

	svc := services.NewGeminiService(apiKey)
	ctx := context.Background()

	result, err := svc.AnalyzeStory(ctx, "A lone astronaut discovers an ancient alien temple on Mars. Inside, holographic beings teach her the history of the universe. She must decide whether to share this knowledge with Earth or protect the temple's secrets.")
	if err != nil {
		t.Fatalf("analyze failed: %v", err)
	}
	if !result.IsValid {
		t.Logf("suggestions: %v", result.Suggestions)
	}
	t.Logf("analysis: valid=%v, suggestions=%v", result.IsValid, result.Suggestions)
}

func TestGeminiService_SegmentStory(t *testing.T) {
	apiKey := os.Getenv("GEMINI_API_KEY")
	if apiKey == "" {
		t.Skip("GEMINI_API_KEY not set")
	}

	svc := services.NewGeminiService(apiKey)
	ctx := context.Background()

	scenes, err := svc.SegmentStory(ctx, "A lone astronaut discovers an ancient alien temple on Mars. Inside, holographic beings teach her the history of the universe. She must decide whether to share this knowledge with Earth or protect the temple's secrets.")
	if err != nil {
		t.Fatalf("segment failed: %v", err)
	}
	if len(scenes) == 0 {
		t.Fatal("expected at least 1 scene")
	}
	for i, s := range scenes {
		t.Logf("scene %d: title=%s, duration=%ds", i, s.Title, s.DurationEstimate)
		if s.Title == "" || s.Description == "" {
			t.Fatalf("scene %d has empty title or description", i)
		}
	}
}
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd backend && go test ./internal/services/ -v -run "TestGeminiService"
```
Expected: FAIL — package does not exist

- [ ] **Step 3: Write Gemini service**

```go
// backend/internal/services/gemini_service.go
package services

import (
	"context"
	"encoding/json"
	"fmt"

	"google.golang.org/genai"
)

type GeminiService struct {
	apiKey string
}

func NewGeminiService(apiKey string) *GeminiService {
	return &GeminiService{apiKey: apiKey}
}

type StoryAnalysis struct {
	IsValid     bool     `json:"is_valid"`
	Suggestions []string `json:"suggestions"`
	Questions   []string `json:"questions"`
}

type SceneSegment struct {
	Title            string `json:"title"`
	Description      string `json:"description"`
	DurationEstimate int    `json:"duration_estimate"`
	VoiceoverText    string `json:"voiceover_text"`
}

func (s *GeminiService) newClient(ctx context.Context) (*genai.Client, error) {
	client, err := genai.NewClient(ctx, &genai.ClientConfig{
		APIKey:  s.apiKey,
		Backend: genai.BackendGeminiAPI,
	})
	if err != nil {
		return nil, fmt.Errorf("failed to create Gemini client: %w", err)
	}
	return client, nil
}

func (s *GeminiService) AnalyzeStory(ctx context.Context, storyText string) (*StoryAnalysis, error) {
	client, err := s.newClient(ctx)
	if err != nil {
		return nil, err
	}

	prompt := fmt.Sprintf(`You are a film story analyst. Analyze the following story for a short AI-generated film.

Evaluate:
1. Is the story clear enough to visualize as distinct scenes?
2. Does it have a beginning, middle, and end?
3. Are the visual elements described well enough for AI video generation?

Story:
"""%s"""

Respond in JSON only (no markdown):
{
  "is_valid": true/false,
  "suggestions": ["suggestion 1", "suggestion 2"],
  "questions": ["clarifying question if needed"]
}`, storyText)

	result, err := client.Models.GenerateContent(ctx, "gemini-2.0-flash", genai.Text(prompt), nil)
	if err != nil {
		return nil, fmt.Errorf("Gemini API error: %w", err)
	}

	text := result.Text()
	var analysis StoryAnalysis
	if err := json.Unmarshal([]byte(text), &analysis); err != nil {
		return nil, fmt.Errorf("failed to parse Gemini response: %w (raw: %s)", err, text)
	}
	return &analysis, nil
}

func (s *GeminiService) SegmentStory(ctx context.Context, storyText string) ([]SceneSegment, error) {
	client, err := s.newClient(ctx)
	if err != nil {
		return nil, err
	}

	prompt := fmt.Sprintf(`You are a film director breaking a story into scenes for AI video generation using Google Veo 3.

Each scene should be 5-10 seconds of video. Break the story into sequential scenes.

Story:
"""%s"""

Respond in JSON only (no markdown), as an array:
[
  {
    "title": "Scene title",
    "description": "Detailed visual description of what happens in this scene. Include setting, character actions, camera angle suggestions, mood, and lighting.",
    "duration_estimate": 8,
    "voiceover_text": "Narration text for this scene (if applicable)"
  }
]`, storyText)

	result, err := client.Models.GenerateContent(ctx, "gemini-2.0-flash", genai.Text(prompt), nil)
	if err != nil {
		return nil, fmt.Errorf("Gemini API error: %w", err)
	}

	text := result.Text()
	var scenes []SceneSegment
	if err := json.Unmarshal([]byte(text), &scenes); err != nil {
		return nil, fmt.Errorf("failed to parse Gemini response: %w (raw: %s)", err, text)
	}
	return scenes, nil
}
```

- [ ] **Step 4: Run tests**

```bash
cd backend && GEMINI_API_KEY=your-key go test ./internal/services/ -v -run "TestGeminiService" -timeout 60s
```
Expected: PASS (with actual API calls to Gemini)

- [ ] **Step 5: Commit**

```bash
git add backend/internal/services/gemini_service.go backend/internal/services/gemini_service_test.go
git commit -m "feat: add Gemini service for story analysis and scene segmentation"
```

---

### Task 12: Gemini Service — Veo 3 Prompt Generation

**Files:**
- Modify: `backend/internal/services/gemini_service.go`
- Modify: `backend/internal/services/gemini_service_test.go`

- [ ] **Step 1: Add prompt generation test**

```go
// Append to backend/internal/services/gemini_service_test.go
func TestGeminiService_GenerateVeoPrompt(t *testing.T) {
	apiKey := os.Getenv("GEMINI_API_KEY")
	if apiKey == "" {
		t.Skip("GEMINI_API_KEY not set")
	}

	svc := services.NewGeminiService(apiKey)
	ctx := context.Background()

	result, err := svc.GenerateVeoPrompt(ctx, services.PromptContext{
		SceneDescription: "A lone astronaut steps out of her spacecraft onto the red surface of Mars. She looks up at the pink sky in wonder.",
		VisualStyle:      "cinematic",
		PreviousScene:    "",
	})
	if err != nil {
		t.Fatalf("generate prompt failed: %v", err)
	}
	if result.PromptText == "" {
		t.Fatal("expected non-empty prompt text")
	}
	t.Logf("prompt: %s", result.PromptText)
	t.Logf("camera: %s", result.CameraDirection)
	t.Logf("lighting: %s", result.Lighting)
}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd backend && GEMINI_API_KEY=your-key go test ./internal/services/ -v -run TestGeminiService_GenerateVeoPrompt
```
Expected: FAIL — GenerateVeoPrompt not defined

- [ ] **Step 3: Add GenerateVeoPrompt to Gemini service**

```go
// Append to backend/internal/services/gemini_service.go

type PromptContext struct {
	SceneDescription string
	VisualStyle      string
	PreviousScene    string
}

type VeoPromptResult struct {
	PromptText      string `json:"prompt_text"`
	CameraDirection string `json:"camera_direction"`
	Lighting        string `json:"lighting"`
}

func (s *GeminiService) GenerateVeoPrompt(ctx context.Context, pc PromptContext) (*VeoPromptResult, error) {
	client, err := s.newClient(ctx)
	if err != nil {
		return nil, err
	}

	continuityNote := ""
	if pc.PreviousScene != "" {
		continuityNote = fmt.Sprintf("\nPrevious scene for continuity: %s", pc.PreviousScene)
	}

	prompt := fmt.Sprintf(`You are an expert at writing prompts for Google Veo 3 AI video generation.

Convert this scene description into an optimized Veo 3 prompt. Include:
- Detailed visual description
- Camera movement (dolly, pan, tracking, static, crane, handheld)
- Lighting (natural, golden hour, neon, volumetric, etc.)
- Visual style: %s
- Motion and action details
- Atmosphere and mood
%s

Scene description:
"""%s"""

Respond in JSON only (no markdown):
{
  "prompt_text": "The complete Veo 3 prompt as a single paragraph",
  "camera_direction": "Camera movement description",
  "lighting": "Lighting description"
}`, pc.VisualStyle, continuityNote, pc.SceneDescription)

	result, err := client.Models.GenerateContent(ctx, "gemini-2.0-flash", genai.Text(prompt), nil)
	if err != nil {
		return nil, fmt.Errorf("Gemini API error: %w", err)
	}

	text := result.Text()
	var veoResult VeoPromptResult
	if err := json.Unmarshal([]byte(text), &veoResult); err != nil {
		return nil, fmt.Errorf("failed to parse Gemini response: %w (raw: %s)", err, text)
	}
	return &veoResult, nil
}
```

- [ ] **Step 4: Run test**

```bash
cd backend && GEMINI_API_KEY=your-key go test ./internal/services/ -v -run TestGeminiService_GenerateVeoPrompt -timeout 60s
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/internal/services/
git commit -m "feat: add Veo 3 prompt generation via Gemini service"
```

---

### Task 13: Scene + Prompt Handlers (Story → Scenes → Prompts API flow)

**Files:**
- Create: `backend/internal/api/scene_handler.go`
- Create: `backend/internal/api/prompt_handler.go`
- Modify: `backend/internal/api/router.go`

- [ ] **Step 1: Write scene handler**

```go
// backend/internal/api/scene_handler.go
package api

import (
	"net/http"

	"github.com/shivamsharma/videogeneration/internal/models"
	"github.com/shivamsharma/videogeneration/internal/repository"
	"github.com/shivamsharma/videogeneration/internal/services"
	"github.com/shivamsharma/videogeneration/pkg/response"
)

type SceneHandler struct {
	projectRepo *repository.ProjectRepo
	sceneRepo   *repository.SceneRepo
	gemini      *services.GeminiService
}

func NewSceneHandler(projectRepo *repository.ProjectRepo, sceneRepo *repository.SceneRepo, gemini *services.GeminiService) *SceneHandler {
	return &SceneHandler{projectRepo: projectRepo, sceneRepo: sceneRepo, gemini: gemini}
}

func (h *SceneHandler) Analyze(w http.ResponseWriter, r *http.Request) {
	id, appErr := parseUUID(r, "id")
	if appErr != nil {
		response.Error(w, appErr)
		return
	}

	project, err := h.projectRepo.GetByID(r.Context(), id)
	if err != nil {
		handleError(w, err)
		return
	}

	analysis, err := h.gemini.AnalyzeStory(r.Context(), project.StoryText)
	if err != nil {
		response.Error(w, models.NewUpstreamError("GEMINI", err.Error()))
		return
	}

	response.JSON(w, http.StatusOK, analysis)
}

func (h *SceneHandler) Segment(w http.ResponseWriter, r *http.Request) {
	id, appErr := parseUUID(r, "id")
	if appErr != nil {
		response.Error(w, appErr)
		return
	}

	project, err := h.projectRepo.GetByID(r.Context(), id)
	if err != nil {
		handleError(w, err)
		return
	}

	segments, err := h.gemini.SegmentStory(r.Context(), project.StoryText)
	if err != nil {
		response.Error(w, models.NewUpstreamError("GEMINI", err.Error()))
		return
	}

	// Delete existing scenes and recreate
	h.sceneRepo.DeleteByProject(r.Context(), project.ID)

	var scenes []models.Scene
	for i, seg := range segments {
		scene, err := h.sceneRepo.Create(r.Context(), &models.Scene{
			ProjectID:        project.ID,
			OrderIndex:       i,
			Title:            seg.Title,
			Description:      seg.Description,
			DurationEstimate: seg.DurationEstimate,
			VoiceoverText:    seg.VoiceoverText,
		})
		if err != nil {
			handleError(w, err)
			return
		}
		scenes = append(scenes, *scene)
	}

	response.Created(w, scenes)
}

func (h *SceneHandler) List(w http.ResponseWriter, r *http.Request) {
	id, appErr := parseUUID(r, "id")
	if appErr != nil {
		response.Error(w, appErr)
		return
	}

	scenes, err := h.sceneRepo.ListByProject(r.Context(), id)
	if err != nil {
		handleError(w, err)
		return
	}
	response.JSON(w, http.StatusOK, scenes)
}

func (h *SceneHandler) Update(w http.ResponseWriter, r *http.Request) {
	id, appErr := parseUUID(r, "id")
	if appErr != nil {
		response.Error(w, appErr)
		return
	}

	scene, err := h.sceneRepo.GetByID(r.Context(), id)
	if err != nil {
		handleError(w, err)
		return
	}

	var req struct {
		Title            string `json:"title,omitempty"`
		Description      string `json:"description,omitempty"`
		DurationEstimate int    `json:"duration_estimate,omitempty"`
		VoiceoverText    string `json:"voiceover_text,omitempty"`
		OrderIndex       int    `json:"order_index,omitempty"`
	}
	if appErr := decodeJSON(r, &req); appErr != nil {
		response.Error(w, appErr)
		return
	}

	if req.Title != "" {
		scene.Title = req.Title
	}
	if req.Description != "" {
		scene.Description = req.Description
	}
	if req.DurationEstimate > 0 {
		scene.DurationEstimate = req.DurationEstimate
	}
	if req.VoiceoverText != "" {
		scene.VoiceoverText = req.VoiceoverText
	}
	if req.OrderIndex > 0 {
		scene.OrderIndex = req.OrderIndex
	}

	if err := h.sceneRepo.Update(r.Context(), scene); err != nil {
		handleError(w, err)
		return
	}
	response.JSON(w, http.StatusOK, scene)
}
```

- [ ] **Step 2: Write prompt handler**

```go
// backend/internal/api/prompt_handler.go
package api

import (
	"net/http"

	"github.com/shivamsharma/videogeneration/internal/models"
	"github.com/shivamsharma/videogeneration/internal/repository"
	"github.com/shivamsharma/videogeneration/internal/services"
	"github.com/shivamsharma/videogeneration/pkg/response"
)

type PromptHandler struct {
	sceneRepo  *repository.SceneRepo
	promptRepo *repository.PromptRepo
	projectRepo *repository.ProjectRepo
	gemini     *services.GeminiService
}

func NewPromptHandler(projectRepo *repository.ProjectRepo, sceneRepo *repository.SceneRepo, promptRepo *repository.PromptRepo, gemini *services.GeminiService) *PromptHandler {
	return &PromptHandler{projectRepo: projectRepo, sceneRepo: sceneRepo, promptRepo: promptRepo, gemini: gemini}
}

func (h *PromptHandler) Generate(w http.ResponseWriter, r *http.Request) {
	sceneID, appErr := parseUUID(r, "id")
	if appErr != nil {
		response.Error(w, appErr)
		return
	}

	scene, err := h.sceneRepo.GetByID(r.Context(), sceneID)
	if err != nil {
		handleError(w, err)
		return
	}

	project, err := h.projectRepo.GetByID(r.Context(), scene.ProjectID)
	if err != nil {
		handleError(w, err)
		return
	}

	veoResult, err := h.gemini.GenerateVeoPrompt(r.Context(), services.PromptContext{
		SceneDescription: scene.Description,
		VisualStyle:      project.VisualStyle,
	})
	if err != nil {
		response.Error(w, models.NewUpstreamError("GEMINI", err.Error()))
		return
	}

	prompt, err := h.promptRepo.Create(r.Context(), &models.Prompt{
		SceneID:         scene.ID,
		PromptText:      veoResult.PromptText,
		CameraDirection: veoResult.CameraDirection,
		Lighting:        veoResult.Lighting,
	})
	if err != nil {
		handleError(w, err)
		return
	}

	response.Created(w, prompt)
}

func (h *PromptHandler) ListByScene(w http.ResponseWriter, r *http.Request) {
	sceneID, appErr := parseUUID(r, "id")
	if appErr != nil {
		response.Error(w, appErr)
		return
	}

	prompts, err := h.promptRepo.GetByScene(r.Context(), sceneID)
	if err != nil {
		handleError(w, err)
		return
	}
	response.JSON(w, http.StatusOK, prompts)
}

func (h *PromptHandler) Update(w http.ResponseWriter, r *http.Request) {
	id, appErr := parseUUID(r, "id")
	if appErr != nil {
		response.Error(w, appErr)
		return
	}

	prompt, err := h.promptRepo.GetByID(r.Context(), id)
	if err != nil {
		handleError(w, err)
		return
	}

	var req struct {
		PromptText      string `json:"prompt_text,omitempty"`
		CameraDirection string `json:"camera_direction,omitempty"`
		Lighting        string `json:"lighting,omitempty"`
	}
	if appErr := decodeJSON(r, &req); appErr != nil {
		response.Error(w, appErr)
		return
	}

	if req.PromptText != "" {
		prompt.PromptText = req.PromptText
	}
	if req.CameraDirection != "" {
		prompt.CameraDirection = req.CameraDirection
	}
	if req.Lighting != "" {
		prompt.Lighting = req.Lighting
	}

	if err := h.promptRepo.Update(r.Context(), prompt); err != nil {
		handleError(w, err)
		return
	}
	response.JSON(w, http.StatusOK, prompt)
}
```

- [ ] **Step 3: Update router to include scene + prompt routes**

Update `backend/internal/api/router.go` — add inside the `/api` route group:

```go
	// In NewRouter, after creating handlers:
	sceneH := NewSceneHandler(projectRepo, sceneRepo, geminiSvc)
	promptH := NewPromptHandler(projectRepo, sceneRepo, promptRepo, geminiSvc)

	// Add to routes:
	r.Post("/projects/{id}/analyze", sceneH.Analyze)
	r.Post("/projects/{id}/segment", sceneH.Segment)
	r.Get("/projects/{id}/scenes", sceneH.List)
	r.Put("/scenes/{id}", sceneH.Update)

	r.Post("/scenes/{id}/generate-prompt", promptH.Generate)
	r.Get("/scenes/{id}/prompts", promptH.ListByScene)
	r.Put("/prompts/{id}", promptH.Update)
```

The router needs the GeminiService. Add to `NewRouter` signature:

```go
func NewRouter(cfg *config.Config, pool *pgxpool.Pool) *chi.Mux {
	// ... existing code ...
	geminiSvc := services.NewGeminiService(cfg.GeminiAPIKey)
	// ... use geminiSvc in handlers ...
}
```

- [ ] **Step 4: Verify with curl (server must be running)**

```bash
# Create a project
curl -X POST http://localhost:8080/api/projects \
  -H "Content-Type: application/json" \
  -d '{"title":"Mars Film","story_text":"A lone astronaut discovers an ancient alien temple on Mars. Inside, holographic beings teach her the history of the universe. She must decide whether to share this knowledge with Earth or protect the temple secrets."}' | jq .

# Analyze story (use project ID from above)
curl -X POST http://localhost:8080/api/projects/PROJECT_ID/analyze | jq .

# Segment into scenes
curl -X POST http://localhost:8080/api/projects/PROJECT_ID/segment | jq .

# Generate Veo 3 prompt for a scene
curl -X POST http://localhost:8080/api/scenes/SCENE_ID/generate-prompt | jq .
```

- [ ] **Step 5: Commit**

```bash
git add backend/internal/api/
git commit -m "feat: add scene and prompt handlers with Gemini-powered analysis and prompt generation"
```

---

## Chunk 3: Veo 3 Video Generation + Generation Handler

### Task 14: Veo 3 Service

**Files:**
- Create: `backend/internal/services/veo_service.go`
- Test: `backend/internal/services/veo_service_test.go`

- [ ] **Step 1: Write test**

```go
// backend/internal/services/veo_service_test.go
package services_test

import (
	"context"
	"os"
	"testing"

	"github.com/shivamsharma/videogeneration/internal/services"
)

func TestVeoService_GenerateVideo(t *testing.T) {
	apiKey := os.Getenv("GEMINI_API_KEY")
	if apiKey == "" {
		t.Skip("GEMINI_API_KEY not set")
	}

	svc := services.NewVeoService(apiKey)
	ctx := context.Background()

	result, err := svc.GenerateVideo(ctx, "A cinematic wide shot of a lone astronaut stepping onto the red surface of Mars. The camera slowly dollies forward as she looks up at the pink sky. Golden hour lighting with volumetric dust particles. Photorealistic style.")
	if err != nil {
		t.Fatalf("generate video failed: %v", err)
	}

	t.Logf("operation: %+v", result)
	if result.OperationName == "" {
		t.Fatal("expected operation name")
	}
}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd backend && go test ./internal/services/ -v -run TestVeoService -timeout 120s
```
Expected: FAIL — package does not exist

- [ ] **Step 3: Write Veo 3 service**

```go
// backend/internal/services/veo_service.go
package services

import (
	"context"
	"fmt"
	"time"

	"google.golang.org/genai"
)

type VeoService struct {
	apiKey string
}

func NewVeoService(apiKey string) *VeoService {
	return &VeoService{apiKey: apiKey}
}

type VideoGenerationResult struct {
	OperationName string
	VideoURL      string
	Status        string // "processing", "success", "failed"
	Error         string
}

func (s *VeoService) newClient(ctx context.Context) (*genai.Client, error) {
	client, err := genai.NewClient(ctx, &genai.ClientConfig{
		APIKey:  s.apiKey,
		Backend: genai.BackendGeminiAPI,
	})
	if err != nil {
		return nil, fmt.Errorf("failed to create client: %w", err)
	}
	return client, nil
}

func (s *VeoService) GenerateVideo(ctx context.Context, prompt string) (*VideoGenerationResult, error) {
	client, err := s.newClient(ctx)
	if err != nil {
		return nil, err
	}

	config := &genai.GenerateVideosConfig{
		NumberOfVideos: 1,
		DurationSeconds: 8,
		PersonGeneration: "allow_adult",
	}

	op, err := client.Models.GenerateVideos(ctx, "veo-3.0-generate-preview", genai.Text(prompt), config)
	if err != nil {
		return nil, fmt.Errorf("Veo 3 API error: %w", err)
	}

	return &VideoGenerationResult{
		OperationName: op.Name,
		Status:        "processing",
	}, nil
}

func (s *VeoService) PollOperation(ctx context.Context, operationName string) (*VideoGenerationResult, error) {
	client, err := s.newClient(ctx)
	if err != nil {
		return nil, err
	}

	// Poll until complete or timeout
	timeout := time.After(10 * time.Minute)
	ticker := time.NewTicker(3 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-timeout:
			return &VideoGenerationResult{
				OperationName: operationName,
				Status:        "failed",
				Error:         "generation timed out after 10 minutes",
			}, nil
		case <-ticker.C:
			op, err := client.Operations.GetGenerateVideoOperation(ctx, operationName, nil)
			if err != nil {
				return nil, fmt.Errorf("poll error: %w", err)
			}

			if op.Done {
				if op.Response != nil && len(op.Response.GeneratedVideos) > 0 {
					video := op.Response.GeneratedVideos[0]
					videoURL := ""
					if video.Video != nil && video.Video.URI != "" {
						videoURL = video.Video.URI
					}
					return &VideoGenerationResult{
						OperationName: operationName,
						VideoURL:      videoURL,
						Status:        "success",
					}, nil
				}
				return &VideoGenerationResult{
					OperationName: operationName,
					Status:        "failed",
					Error:         "generation completed but no video returned",
				}, nil
			}
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
}
```

- [ ] **Step 4: Run test**

```bash
cd backend && GEMINI_API_KEY=your-key go test ./internal/services/ -v -run TestVeoService -timeout 120s
```
Expected: PASS (Veo 3 returns an operation name)

- [ ] **Step 5: Commit**

```bash
git add backend/internal/services/veo_service.go backend/internal/services/veo_service_test.go
git commit -m "feat: add Veo 3 video generation service with polling"
```

---

### Task 15: Generation Handler

**Files:**
- Create: `backend/internal/api/generation_handler.go`
- Modify: `backend/internal/api/router.go`

- [ ] **Step 1: Write generation handler**

```go
// backend/internal/api/generation_handler.go
package api

import (
	"context"
	"net/http"

	"github.com/google/uuid"
	"github.com/shivamsharma/videogeneration/internal/models"
	"github.com/shivamsharma/videogeneration/internal/repository"
	"github.com/shivamsharma/videogeneration/internal/services"
	"github.com/shivamsharma/videogeneration/pkg/response"
)

type GenerationHandler struct {
	generationRepo *repository.GenerationRepo
	promptRepo     *repository.PromptRepo
	sceneRepo      *repository.SceneRepo
	veo            *services.VeoService
}

func NewGenerationHandler(genRepo *repository.GenerationRepo, promptRepo *repository.PromptRepo, sceneRepo *repository.SceneRepo, veo *services.VeoService) *GenerationHandler {
	return &GenerationHandler{generationRepo: genRepo, promptRepo: promptRepo, sceneRepo: sceneRepo, veo: veo}
}

func (h *GenerationHandler) GenerateVideo(w http.ResponseWriter, r *http.Request) {
	promptID, appErr := parseUUID(r, "id")
	if appErr != nil {
		response.Error(w, appErr)
		return
	}

	prompt, err := h.promptRepo.GetByID(r.Context(), promptID)
	if err != nil {
		handleError(w, err)
		return
	}

	result, err := h.veo.GenerateVideo(r.Context(), prompt.PromptText)
	if err != nil {
		response.Error(w, models.NewUpstreamError("VEO3", err.Error()))
		return
	}

	gen, err := h.generationRepo.Create(r.Context(), &models.Generation{
		SceneID:        prompt.SceneID,
		PromptID:       prompt.ID,
		VeoOperationID: result.OperationName,
	})
	if err != nil {
		handleError(w, err)
		return
	}

	gen.Status = models.GenerationStatusProcessing
	h.generationRepo.Update(r.Context(), gen)

	go h.pollAndUpdate(gen.ID, result.OperationName)

	response.Created(w, gen)
}

func (h *GenerationHandler) pollAndUpdate(genID uuid.UUID, operationName string) {
	ctx := context.Background()
	result, err := h.veo.PollOperation(ctx, operationName)

	gen, getErr := h.generationRepo.GetByID(ctx, genID)
	if getErr != nil {
		return
	}

	if err != nil {
		gen.Status = models.GenerationStatusFailed
		gen.ErrorMessage = err.Error()
	} else if result.Status == "success" {
		gen.Status = models.GenerationStatusSuccess
		gen.VideoURL = result.VideoURL
	} else {
		gen.Status = models.GenerationStatusFailed
		gen.ErrorMessage = result.Error
	}

	h.generationRepo.Update(ctx, gen)
}

func (h *GenerationHandler) GetStatus(w http.ResponseWriter, r *http.Request) {
	id, appErr := parseUUID(r, "id")
	if appErr != nil {
		response.Error(w, appErr)
		return
	}

	gen, err := h.generationRepo.GetByID(r.Context(), id)
	if err != nil {
		handleError(w, err)
		return
	}
	response.JSON(w, http.StatusOK, gen)
}

func (h *GenerationHandler) BatchStatus(w http.ResponseWriter, r *http.Request) {
	projectID, appErr := parseUUID(r, "id")
	if appErr != nil {
		response.Error(w, appErr)
		return
	}

	gens, err := h.generationRepo.ListByProject(r.Context(), projectID)
	if err != nil {
		handleError(w, err)
		return
	}
	response.JSON(w, http.StatusOK, gens)
}

func (h *GenerationHandler) Approve(w http.ResponseWriter, r *http.Request) {
	id, appErr := parseUUID(r, "id")
	if appErr != nil {
		response.Error(w, appErr)
		return
	}

	gen, err := h.generationRepo.GetByID(r.Context(), id)
	if err != nil {
		handleError(w, err)
		return
	}

	scene, err := h.sceneRepo.GetByID(r.Context(), gen.SceneID)
	if err != nil {
		handleError(w, err)
		return
	}

	scene.Status = models.SceneStatusCompleted
	h.sceneRepo.Update(r.Context(), scene)

	response.JSON(w, http.StatusOK, gen)
}

func (h *GenerationHandler) Reject(w http.ResponseWriter, r *http.Request) {
	id, appErr := parseUUID(r, "id")
	if appErr != nil {
		response.Error(w, appErr)
		return
	}

	gen, err := h.generationRepo.GetByID(r.Context(), id)
	if err != nil {
		handleError(w, err)
		return
	}

	gen.Status = models.GenerationStatusFailed
	gen.ErrorMessage = "rejected by user"
	h.generationRepo.Update(r.Context(), gen)

	response.JSON(w, http.StatusOK, map[string]string{"status": "rejected"})
}
```

- [ ] **Step 2: Update router with generation routes and Veo service**

Add to `NewRouter` in `router.go`:

```go
	veoSvc := services.NewVeoService(cfg.GeminiAPIKey) // Veo 3 uses same Google AI API key
	genH := NewGenerationHandler(generationRepo, promptRepo, sceneRepo, veoSvc)

	// Add routes:
	r.Post("/prompts/{id}/generate-video", genH.GenerateVideo)
	r.Get("/generations/{id}/status", genH.GetStatus)
	r.Get("/projects/{id}/generation-status", genH.BatchStatus)
	r.Post("/generations/{id}/approve", genH.Approve)
	r.Post("/generations/{id}/reject", genH.Reject)
```

- [ ] **Step 3: Verify end-to-end with curl**

```bash
# Full flow:
# 1. Create project → 2. Segment → 3. Generate prompt → 4. Generate video → 5. Poll status
curl -X POST http://localhost:8080/api/prompts/PROMPT_ID/generate-video | jq .
curl http://localhost:8080/api/generations/GEN_ID/status | jq .
```

- [ ] **Step 4: Commit**

```bash
git add backend/internal/api/generation_handler.go backend/internal/api/router.go
git commit -m "feat: add generation handler with Veo 3 video generation and status polling"
```

---

## Chunk 4: React Frontend Scaffolding + Pages P1-P4

### Task 16: Initialize React App

**Files:**
- Create: `frontend/` (entire scaffolding)

- [ ] **Step 1: Create React app with Vite**

```bash
cd /Users/shivamsharma/VideoGeneration
npm create vite@latest frontend -- --template react
cd frontend
npm install
npm install react-router-dom tailwindcss @tailwindcss/vite
```

- [ ] **Step 2: Configure Tailwind**

Update `frontend/vite.config.js`:

```js
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': 'http://localhost:8080'
    }
  }
})
```

Update `frontend/src/index.css`:

```css
@import "tailwindcss";
```

- [ ] **Step 3: Create vercel.json**

```json
{
  "rewrites": [
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

- [ ] **Step 4: Create .env.example**

```bash
# frontend/.env.example
VITE_API_URL=http://localhost:8080
```

- [ ] **Step 5: Commit**

```bash
git add frontend/
git commit -m "feat: scaffold React app with Vite, Tailwind CSS, and React Router"
```

---

### Task 17: API Client + Project Context

**Files:**
- Create: `frontend/src/services/api.js`
- Create: `frontend/src/services/projectApi.js`
- Create: `frontend/src/services/sceneApi.js`
- Create: `frontend/src/services/promptApi.js`
- Create: `frontend/src/services/generationApi.js`
- Create: `frontend/src/store/ProjectContext.jsx`

- [ ] **Step 1: Write base API client**

```js
// frontend/src/services/api.js
const API_URL = import.meta.env.VITE_API_URL || '';

async function request(method, path, body = null) {
  const options = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body) {
    options.body = JSON.stringify(body);
  }

  const res = await fetch(`${API_URL}${path}`, options);
  const json = await res.json();

  if (!res.ok) {
    throw json.error || { code: 'UNKNOWN', message: 'Request failed', status: res.status };
  }

  return json.data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  put: (path, body) => request('PUT', path, body),
};
```

- [ ] **Step 2: Write service modules**

```js
// frontend/src/services/projectApi.js
import { api } from './api';

export const projectApi = {
  create: (title, storyText) => api.post('/api/projects', { title, story_text: storyText }),
  get: (id) => api.get(`/api/projects/${id}`),
  list: () => api.get('/api/projects'),
  update: (id, data) => api.put(`/api/projects/${id}`, data),
};
```

```js
// frontend/src/services/sceneApi.js
import { api } from './api';

export const sceneApi = {
  analyze: (projectId) => api.post(`/api/projects/${projectId}/analyze`),
  segment: (projectId) => api.post(`/api/projects/${projectId}/segment`),
  list: (projectId) => api.get(`/api/projects/${projectId}/scenes`),
  update: (id, data) => api.put(`/api/scenes/${id}`, data),
};
```

```js
// frontend/src/services/promptApi.js
import { api } from './api';

export const promptApi = {
  generate: (sceneId) => api.post(`/api/scenes/${sceneId}/generate-prompt`),
  update: (id, data) => api.put(`/api/prompts/${id}`, data),
  getByScene: (sceneId) => api.get(`/api/scenes/${sceneId}/prompts`),
};
```

```js
// frontend/src/services/generationApi.js
import { api } from './api';

export const generationApi = {
  generateVideo: (promptId) => api.post(`/api/prompts/${promptId}/generate-video`),
  getStatus: (id) => api.get(`/api/generations/${id}/status`),
  batchStatus: (projectId) => api.get(`/api/projects/${projectId}/generation-status`),
  approve: (id) => api.post(`/api/generations/${id}/approve`),
  reject: (id) => api.post(`/api/generations/${id}/reject`),
};
```

- [ ] **Step 3: Write ProjectContext**

```jsx
// frontend/src/store/ProjectContext.jsx
import { createContext, useContext, useReducer } from 'react';

const ProjectContext = createContext();

const initialState = {
  project: null,
  scenes: [],
  loading: false,
  error: null,
};

function reducer(state, action) {
  switch (action.type) {
    case 'SET_PROJECT':
      return { ...state, project: action.payload, error: null };
    case 'SET_SCENES':
      return { ...state, scenes: action.payload, error: null };
    case 'SET_LOADING':
      return { ...state, loading: action.payload };
    case 'SET_ERROR':
      return { ...state, error: action.payload, loading: false };
    case 'RESET':
      return initialState;
    default:
      return state;
  }
}

export function ProjectProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  return (
    <ProjectContext.Provider value={{ state, dispatch }}>
      {children}
    </ProjectContext.Provider>
  );
}

export function useProject() {
  const context = useContext(ProjectContext);
  if (!context) throw new Error('useProject must be used within ProjectProvider');
  return context;
}
```

- [ ] **Step 4: Commit**

```bash
git add frontend/src/services/ frontend/src/store/
git commit -m "feat: add API client, service modules, and ProjectContext state management"
```

---

### Task 18: Router + Pages (P1-P5)

**Files:**
- Create: `frontend/src/App.jsx`
- Modify: `frontend/src/main.jsx`
- Create: `frontend/src/pages/HomePage.jsx`
- Create: `frontend/src/pages/StoryPage.jsx`
- Create: `frontend/src/pages/ConfigPage.jsx`
- Create: `frontend/src/pages/ScenesPage.jsx`
- Create: `frontend/src/pages/GeneratePage.jsx`
- Create: `frontend/src/pages/ExportPage.jsx`

- [ ] **Step 1: Write main.jsx with router**

```jsx
// frontend/src/main.jsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ProjectProvider } from './store/ProjectContext';
import App from './App';
import './index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ProjectProvider>
        <App />
      </ProjectProvider>
    </BrowserRouter>
  </StrictMode>
);
```

- [ ] **Step 2: Write App.jsx with routes**

```jsx
// frontend/src/App.jsx
import { Routes, Route } from 'react-router-dom';
import HomePage from './pages/HomePage';
import StoryPage from './pages/StoryPage';
import ConfigPage from './pages/ConfigPage';
import ScenesPage from './pages/ScenesPage';
import GeneratePage from './pages/GeneratePage';
import ExportPage from './pages/ExportPage';

export default function App() {
  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <header className="border-b border-gray-800 px-6 py-4">
        <h1 className="text-xl font-bold">Veo 3 Film Generator</h1>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-8">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/project/:id/story" element={<StoryPage />} />
          <Route path="/project/:id/config" element={<ConfigPage />} />
          <Route path="/project/:id/scenes" element={<ScenesPage />} />
          <Route path="/project/:id/generate" element={<GeneratePage />} />
          <Route path="/project/:id/export" element={<ExportPage />} />
        </Routes>
      </main>
    </div>
  );
}
```

- [ ] **Step 3: Write HomePage**

```jsx
// frontend/src/pages/HomePage.jsx
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { projectApi } from '../services/projectApi';

export default function HomePage() {
  const [projects, setProjects] = useState([]);
  const [title, setTitle] = useState('');
  const [story, setStory] = useState('');
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    projectApi.list().then(setProjects).catch(console.error);
  }, []);

  async function handleCreate(e) {
    e.preventDefault();
    setCreating(true);
    try {
      const project = await projectApi.create(title, story);
      navigate(`/project/${project.id}/story`);
    } catch (err) {
      alert(err.message);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-2xl font-bold mb-4">New Film Project</h2>
        <form onSubmit={handleCreate} className="space-y-4">
          <input
            type="text"
            placeholder="Film title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded bg-gray-800 px-4 py-2 text-white placeholder-gray-500"
            required
          />
          <textarea
            placeholder="Write your story (min 50 characters)..."
            value={story}
            onChange={(e) => setStory(e.target.value)}
            rows={6}
            className="w-full rounded bg-gray-800 px-4 py-2 text-white placeholder-gray-500"
            required
            minLength={50}
          />
          <p className="text-sm text-gray-500">{story.length} characters</p>
          <button
            type="submit"
            disabled={creating || story.length < 50}
            className="rounded bg-blue-600 px-6 py-2 font-medium hover:bg-blue-700 disabled:opacity-50"
          >
            {creating ? 'Creating...' : 'Create Project'}
          </button>
        </form>
      </section>

      {projects.length > 0 && (
        <section>
          <h2 className="text-xl font-bold mb-4">Existing Projects</h2>
          <div className="space-y-2">
            {projects.map((p) => (
              <div
                key={p.id}
                onClick={() => navigate(`/project/${p.id}/story`)}
                className="cursor-pointer rounded bg-gray-800 p-4 hover:bg-gray-700"
              >
                <h3 className="font-medium">{p.title}</h3>
                <p className="text-sm text-gray-400">Status: {p.status}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Write StoryPage (P1)**

```jsx
// frontend/src/pages/StoryPage.jsx
import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { projectApi } from '../services/projectApi';
import { sceneApi } from '../services/sceneApi';

export default function StoryPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [project, setProject] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    projectApi.get(id).then(setProject);
  }, [id]);

  async function handleAnalyze() {
    setLoading(true);
    try {
      const result = await sceneApi.analyze(id);
      setAnalysis(result);
    } catch (err) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleSegment() {
    setLoading(true);
    try {
      await sceneApi.segment(id);
      navigate(`/project/${id}/config`);
    } catch (err) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  }

  if (!project) return <p>Loading...</p>;

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">{project.title}</h2>
      <div className="rounded bg-gray-800 p-4">
        <h3 className="font-medium mb-2">Your Story</h3>
        <p className="text-gray-300 whitespace-pre-wrap">{project.story_text}</p>
      </div>

      <div className="flex gap-4">
        <button onClick={handleAnalyze} disabled={loading} className="rounded bg-purple-600 px-4 py-2 hover:bg-purple-700 disabled:opacity-50">
          {loading ? 'Analyzing...' : 'Analyze Story'}
        </button>
        <button onClick={handleSegment} disabled={loading} className="rounded bg-green-600 px-4 py-2 hover:bg-green-700 disabled:opacity-50">
          {loading ? 'Segmenting...' : 'Segment into Scenes'}
        </button>
      </div>

      {analysis && (
        <div className="rounded bg-gray-800 p-4">
          <h3 className="font-medium mb-2">Analysis Result</h3>
          <p className={analysis.is_valid ? 'text-green-400' : 'text-yellow-400'}>
            {analysis.is_valid ? 'Story is ready for filming!' : 'Story needs improvements:'}
          </p>
          {analysis.suggestions?.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-gray-300">
              {analysis.suggestions.map((s, i) => <li key={i}>{s}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 5: Write ConfigPage (P2)**

```jsx
// frontend/src/pages/ConfigPage.jsx
import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { projectApi } from '../services/projectApi';

const FILM_TYPES = ['short_film', 'commercial', 'music_video', 'documentary'];
const STYLES = ['cinematic', 'anime', 'noir', 'documentary', 'fantasy', 'sci_fi'];
const RESOLUTIONS = ['720p', '1080p'];

export default function ConfigPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [config, setConfig] = useState({ film_type: '', visual_style: '', resolution: '1080p', duration_target: 60 });

  useEffect(() => {
    projectApi.get(id).then((p) => {
      setConfig({
        film_type: p.film_type || '',
        visual_style: p.visual_style || '',
        resolution: p.resolution || '1080p',
        duration_target: p.duration_target || 60,
      });
    });
  }, [id]);

  async function handleSave() {
    await projectApi.update(id, config);
    navigate(`/project/${id}/scenes`);
  }

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Film Configuration</h2>

      <div>
        <label className="block text-sm text-gray-400 mb-1">Film Type</label>
        <div className="flex flex-wrap gap-2">
          {FILM_TYPES.map((t) => (
            <button key={t} onClick={() => setConfig({ ...config, film_type: t })}
              className={`rounded px-4 py-2 ${config.film_type === t ? 'bg-blue-600' : 'bg-gray-800 hover:bg-gray-700'}`}>
              {t.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-sm text-gray-400 mb-1">Visual Style</label>
        <div className="flex flex-wrap gap-2">
          {STYLES.map((s) => (
            <button key={s} onClick={() => setConfig({ ...config, visual_style: s })}
              className={`rounded px-4 py-2 ${config.visual_style === s ? 'bg-blue-600' : 'bg-gray-800 hover:bg-gray-700'}`}>
              {s.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-sm text-gray-400 mb-1">Resolution</label>
        <div className="flex gap-2">
          {RESOLUTIONS.map((r) => (
            <button key={r} onClick={() => setConfig({ ...config, resolution: r })}
              className={`rounded px-4 py-2 ${config.resolution === r ? 'bg-blue-600' : 'bg-gray-800 hover:bg-gray-700'}`}>
              {r}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-sm text-gray-400 mb-1">Target Duration: {config.duration_target}s</label>
        <input type="range" min={30} max={300} step={30} value={config.duration_target}
          onChange={(e) => setConfig({ ...config, duration_target: parseInt(e.target.value) })}
          className="w-full" />
      </div>

      <button onClick={handleSave} className="rounded bg-green-600 px-6 py-2 font-medium hover:bg-green-700">
        Save & Review Scenes
      </button>
    </div>
  );
}
```

- [ ] **Step 6: Write ScenesPage (P3)**

```jsx
// frontend/src/pages/ScenesPage.jsx
import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { sceneApi } from '../services/sceneApi';
import { promptApi } from '../services/promptApi';

export default function ScenesPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [scenes, setScenes] = useState([]);
  const [prompts, setPrompts] = useState({});
  const [generating, setGenerating] = useState({});

  useEffect(() => {
    sceneApi.list(id).then(setScenes);
  }, [id]);

  async function handleGeneratePrompt(sceneId) {
    setGenerating((prev) => ({ ...prev, [sceneId]: true }));
    try {
      const prompt = await promptApi.generate(sceneId);
      setPrompts((prev) => ({ ...prev, [sceneId]: prompt }));
    } catch (err) {
      alert(err.message);
    } finally {
      setGenerating((prev) => ({ ...prev, [sceneId]: false }));
    }
  }

  function allPromptsReady() {
    return scenes.length > 0 && scenes.every((s) => prompts[s.id]);
  }

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Scenes & Prompts</h2>

      {scenes.map((scene) => (
        <div key={scene.id} className="rounded bg-gray-800 p-4 space-y-3">
          <div className="flex justify-between items-start">
            <div>
              <h3 className="font-medium">{scene.order_index + 1}. {scene.title}</h3>
              <p className="text-sm text-gray-400">{scene.duration_estimate}s</p>
            </div>
            <button
              onClick={() => handleGeneratePrompt(scene.id)}
              disabled={generating[scene.id]}
              className="rounded bg-purple-600 px-3 py-1 text-sm hover:bg-purple-700 disabled:opacity-50"
            >
              {generating[scene.id] ? 'Generating...' : prompts[scene.id] ? 'Regenerate' : 'Generate Prompt'}
            </button>
          </div>
          <p className="text-gray-300">{scene.description}</p>
          {scene.voiceover_text && (
            <p className="text-sm text-gray-500 italic">Voiceover: {scene.voiceover_text}</p>
          )}
          {prompts[scene.id] && (
            <div className="mt-2 rounded bg-gray-900 p-3">
              <p className="text-sm font-medium text-blue-400 mb-1">Veo 3 Prompt:</p>
              <p className="text-sm text-gray-300">{prompts[scene.id].prompt_text}</p>
            </div>
          )}
        </div>
      ))}

      <button
        onClick={() => navigate(`/project/${id}/generate`)}
        disabled={!allPromptsReady()}
        className="rounded bg-green-600 px-6 py-2 font-medium hover:bg-green-700 disabled:opacity-50"
      >
        Generate Videos
      </button>
    </div>
  );
}
```

- [ ] **Step 7: Write GeneratePage (P4)**

```jsx
// frontend/src/pages/GeneratePage.jsx
import { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { sceneApi } from '../services/sceneApi';
import { promptApi } from '../services/promptApi';
import { generationApi } from '../services/generationApi';

export default function GeneratePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [scenes, setScenes] = useState([]);
  const [prompts, setPrompts] = useState({}); // sceneId -> latest prompt
  const [generations, setGenerations] = useState({});
  const pollRef = useRef(null);

  useEffect(() => {
    sceneApi.list(id).then(async (sceneList) => {
      setScenes(sceneList);
      // Fetch latest prompt for each scene
      const promptMap = {};
      for (const scene of sceneList) {
        try {
          const scenePrompts = await promptApi.getByScene(scene.id);
          if (scenePrompts && scenePrompts.length > 0) {
            promptMap[scene.id] = scenePrompts[0]; // latest by version DESC
          }
        } catch (e) { /* no prompt yet */ }
      }
      setPrompts(promptMap);
    });
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [id]);

  useEffect(() => {
    const activeGens = Object.values(generations).filter((g) => g.status === 'processing' || g.status === 'queued');
    if (activeGens.length > 0 && !pollRef.current) {
      pollRef.current = setInterval(async () => {
        const statuses = await generationApi.batchStatus(id);
        const genMap = {};
        statuses.forEach((g) => { genMap[g.scene_id] = g; });
        setGenerations(genMap);

        const stillActive = statuses.filter((g) => g.status === 'processing' || g.status === 'queued');
        if (stillActive.length === 0) {
          clearInterval(pollRef.current);
          pollRef.current = null;
        }
      }, 3000);
    }
  }, [generations, id]);

  async function handleGenerate(sceneId) {
    const prompt = prompts[sceneId];
    if (!prompt) {
      alert('No prompt generated for this scene yet. Go back to Scenes page.');
      return;
    }
    const gen = await generationApi.generateVideo(prompt.id);
    setGenerations((prev) => ({ ...prev, [sceneId]: gen }));
  }

  function statusBadge(status) {
    const colors = { queued: 'bg-yellow-600', processing: 'bg-blue-600', success: 'bg-green-600', failed: 'bg-red-600' };
    return <span className={`rounded px-2 py-0.5 text-xs ${colors[status] || 'bg-gray-600'}`}>{status}</span>;
  }

  const allDone = scenes.length > 0 && scenes.every((s) => generations[s.id]?.status === 'success');

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Video Generation</h2>

      {scenes.map((scene) => {
        const gen = generations[scene.id];
        return (
          <div key={scene.id} className="rounded bg-gray-800 p-4 space-y-2">
            <div className="flex justify-between items-center">
              <h3 className="font-medium">{scene.order_index + 1}. {scene.title}</h3>
              {gen ? statusBadge(gen.status) : (
              <button onClick={() => handleGenerate(scene.id)}
                disabled={!prompts[scene.id]}
                className="rounded bg-blue-600 px-3 py-1 text-sm hover:bg-blue-700 disabled:opacity-50">
                Generate
              </button>
            )}
            </div>
            {gen?.status === 'success' && gen.video_url && (
              <video src={gen.video_url} controls className="w-full rounded mt-2" />
            )}
            {gen?.status === 'failed' && (
              <p className="text-red-400 text-sm">{gen.error_message}</p>
            )}
          </div>
        );
      })}

      {allDone && (
        <button onClick={() => navigate(`/project/${id}/export`)}
          className="rounded bg-green-600 px-6 py-2 font-medium hover:bg-green-700">
          Proceed to Export
        </button>
      )}
    </div>
  );
}
```

- [ ] **Step 8: Write ExportPage (P5) — placeholder for MVP**

```jsx
// frontend/src/pages/ExportPage.jsx
import { useParams } from 'react-router-dom';

export default function ExportPage() {
  const { id } = useParams();

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Export</h2>
      <p className="text-gray-400">Video assembly and export will be available in the next phase.</p>
      <p className="text-gray-500 text-sm">Project ID: {id}</p>
    </div>
  );
}
```

- [ ] **Step 9: Verify frontend starts**

```bash
cd frontend && npm run dev
```
Expected: Vite dev server on http://localhost:5173, pages render correctly

- [ ] **Step 10: Commit**

```bash
git add frontend/src/
git commit -m "feat: add all React pages (P1-P5) with routing, API integration, and Tailwind styling"
```

---

## Chunk 5: End-to-End Integration Verification

### Task 19: Full E2E Smoke Test

- [ ] **Step 1: Start PostgreSQL and run migrations**

```bash
createdb videogen 2>/dev/null || true
cd backend && go run -tags 'postgres' github.com/golang-migrate/migrate/v4/cmd/migrate@latest \
  -path migrations -database "postgres://localhost:5432/videogen?sslmode=disable" up
```

- [ ] **Step 2: Start backend**

```bash
cd backend && cp .env.example .env
# Edit .env with real GEMINI_API_KEY and DATABASE_URL
go run cmd/server/main.go
```

- [ ] **Step 3: Start frontend**

```bash
cd frontend && npm run dev
```

- [ ] **Step 4: Test the full flow in browser**

1. Open http://localhost:5173
2. Create a new project with title and story (50+ chars)
3. Click "Analyze Story" → see Gemini feedback
4. Click "Segment into Scenes" → redirects to config
5. Set film type, style, resolution → save
6. Review scenes → generate Veo 3 prompts for each
7. Click "Generate Videos" → watch polling status
8. Videos complete → see previews

- [ ] **Step 5: Commit any fixes discovered during testing**

```bash
git add -A
git commit -m "fix: address issues found during end-to-end testing"
```

- [ ] **Step 6: Final commit with clean state**

```bash
git add -A
git commit -m "feat: complete Phase 1 vertical slice - story to video generation pipeline"
```
