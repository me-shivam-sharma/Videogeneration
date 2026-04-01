# Phase 1: Generation Accuracy — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make generated videos accurate and consistent by adding character profiles, cross-scene continuity, prompt templates, scene management, auto-retry, and video preview.

**Architecture:** Extends existing Go backend with new repositories/handlers for characters and templates. Enriches the AIProvider interface to accept character and continuity context. Frontend gets new panels on existing pages (no new routes).

**Tech Stack:** Go (Chi router, pgx), React 18, Tailwind CSS, PostgreSQL, Gemini API

**Spec:** `docs/superpowers/specs/2026-04-01-missing-features-design.md` — Phase 1

---

## Chunk 1: Character Profiles (Backend)

### Task 1: Database Migration — Characters & Scene-Characters

**Files:**
- Create: `backend/migrations/005_create_characters.up.sql`
- Create: `backend/migrations/005_create_characters.down.sql`
- Create: `backend/migrations/006_create_scene_characters.up.sql`
- Create: `backend/migrations/006_create_scene_characters.down.sql`

- [ ] **Step 1: Write characters migration**

```sql
-- 005_create_characters.up.sql
CREATE TABLE IF NOT EXISTS characters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    age VARCHAR(50),
    gender VARCHAR(50),
    physical_description TEXT,
    clothing TEXT,
    distinguishing_features TEXT,
    personality_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_characters_project_id ON characters(project_id);
```

```sql
-- 005_create_characters.down.sql
DROP TABLE IF EXISTS characters;
```

- [ ] **Step 2: Write scene_characters migration**

```sql
-- 006_create_scene_characters.up.sql
CREATE TABLE IF NOT EXISTS scene_characters (
    scene_id UUID NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
    character_id UUID NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    PRIMARY KEY (scene_id, character_id)
);
```

```sql
-- 006_create_scene_characters.down.sql
DROP TABLE IF EXISTS scene_characters;
```

- [ ] **Step 3: Apply migrations**

Run: `cd /Users/shivamsharma/VideoGeneration/backend && psql "$DATABASE_URL" -f migrations/005_create_characters.up.sql && psql "$DATABASE_URL" -f migrations/006_create_scene_characters.up.sql`

- [ ] **Step 4: Commit**

```bash
git add backend/migrations/005_create_characters.up.sql backend/migrations/005_create_characters.down.sql backend/migrations/006_create_scene_characters.up.sql backend/migrations/006_create_scene_characters.down.sql
git commit -m "feat: add characters and scene_characters migrations"
```

### Task 2: Character Model

**Files:**
- Modify: `backend/internal/models/models.go`

- [ ] **Step 1: Add Character struct to models.go**

Add after the Generation struct:

```go
type Character struct {
	ID                     string    `json:"id"`
	ProjectID              string    `json:"project_id"`
	Name                   string    `json:"name"`
	Age                    *string   `json:"age,omitempty"`
	Gender                 *string   `json:"gender,omitempty"`
	PhysicalDescription    *string   `json:"physical_description,omitempty"`
	Clothing               *string   `json:"clothing,omitempty"`
	DistinguishingFeatures *string   `json:"distinguishing_features,omitempty"`
	PersonalityNotes       *string   `json:"personality_notes,omitempty"`
	CreatedAt              time.Time `json:"created_at"`
	UpdatedAt              time.Time `json:"updated_at"`
}
```

- [ ] **Step 2: Commit**

```bash
git add backend/internal/models/models.go
git commit -m "feat: add Character model"
```

### Task 3: Character Repository

**Files:**
- Create: `backend/internal/repository/character_repo.go`

- [ ] **Step 1: Write CharacterRepo**

```go
package repository

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
	"videogen/internal/models"
)

type CharacterRepo struct {
	db *pgxpool.Pool
}

func NewCharacterRepo(db *pgxpool.Pool) *CharacterRepo {
	return &CharacterRepo{db: db}
}

func (r *CharacterRepo) Create(ctx context.Context, c *models.Character) error {
	return r.db.QueryRow(ctx,
		`INSERT INTO characters (project_id, name, age, gender, physical_description, clothing, distinguishing_features, personality_notes)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		 RETURNING id, created_at, updated_at`,
		c.ProjectID, c.Name, c.Age, c.Gender, c.PhysicalDescription, c.Clothing, c.DistinguishingFeatures, c.PersonalityNotes,
	).Scan(&c.ID, &c.CreatedAt, &c.UpdatedAt)
}

func (r *CharacterRepo) GetByID(ctx context.Context, id string) (*models.Character, error) {
	c := &models.Character{}
	err := r.db.QueryRow(ctx,
		`SELECT id, project_id, name, age, gender, physical_description, clothing, distinguishing_features, personality_notes, created_at, updated_at
		 FROM characters WHERE id = $1`, id,
	).Scan(&c.ID, &c.ProjectID, &c.Name, &c.Age, &c.Gender, &c.PhysicalDescription, &c.Clothing, &c.DistinguishingFeatures, &c.PersonalityNotes, &c.CreatedAt, &c.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return c, nil
}

func (r *CharacterRepo) ListByProject(ctx context.Context, projectID string) ([]models.Character, error) {
	rows, err := r.db.Query(ctx,
		`SELECT id, project_id, name, age, gender, physical_description, clothing, distinguishing_features, personality_notes, created_at, updated_at
		 FROM characters WHERE project_id = $1 ORDER BY created_at`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var chars []models.Character
	for rows.Next() {
		var c models.Character
		if err := rows.Scan(&c.ID, &c.ProjectID, &c.Name, &c.Age, &c.Gender, &c.PhysicalDescription, &c.Clothing, &c.DistinguishingFeatures, &c.PersonalityNotes, &c.CreatedAt, &c.UpdatedAt); err != nil {
			return nil, err
		}
		chars = append(chars, c)
	}
	return chars, nil
}

func (r *CharacterRepo) Update(ctx context.Context, c *models.Character) error {
	_, err := r.db.Exec(ctx,
		`UPDATE characters SET name=$1, age=$2, gender=$3, physical_description=$4, clothing=$5, distinguishing_features=$6, personality_notes=$7, updated_at=NOW()
		 WHERE id=$8`,
		c.Name, c.Age, c.Gender, c.PhysicalDescription, c.Clothing, c.DistinguishingFeatures, c.PersonalityNotes, c.ID)
	return err
}

func (r *CharacterRepo) Delete(ctx context.Context, id string) error {
	_, err := r.db.Exec(ctx, `DELETE FROM characters WHERE id = $1`, id)
	return err
}

func (r *CharacterRepo) SetSceneCharacters(ctx context.Context, sceneID string, characterIDs []string) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	_, err = tx.Exec(ctx, `DELETE FROM scene_characters WHERE scene_id = $1`, sceneID)
	if err != nil {
		return err
	}

	for _, cid := range characterIDs {
		_, err = tx.Exec(ctx, `INSERT INTO scene_characters (scene_id, character_id) VALUES ($1, $2)`, sceneID, cid)
		if err != nil {
			return err
		}
	}

	return tx.Commit(ctx)
}

func (r *CharacterRepo) GetSceneCharacters(ctx context.Context, sceneID string) ([]models.Character, error) {
	rows, err := r.db.Query(ctx,
		`SELECT c.id, c.project_id, c.name, c.age, c.gender, c.physical_description, c.clothing, c.distinguishing_features, c.personality_notes, c.created_at, c.updated_at
		 FROM characters c
		 JOIN scene_characters sc ON c.id = sc.character_id
		 WHERE sc.scene_id = $1 ORDER BY c.name`, sceneID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var chars []models.Character
	for rows.Next() {
		var c models.Character
		if err := rows.Scan(&c.ID, &c.ProjectID, &c.Name, &c.Age, &c.Gender, &c.PhysicalDescription, &c.Clothing, &c.DistinguishingFeatures, &c.PersonalityNotes, &c.CreatedAt, &c.UpdatedAt); err != nil {
			return nil, err
		}
		chars = append(chars, c)
	}
	return chars, nil
}
```

- [ ] **Step 2: Verify compilation**

Run: `cd /Users/shivamsharma/VideoGeneration/backend && go build ./...`
Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add backend/internal/repository/character_repo.go
git commit -m "feat: add character repository with CRUD and scene associations"
```

### Task 4: Character API Handlers

**Files:**
- Modify: `backend/internal/api/handlers.go` (add CharacterRepo field and handler methods)
- Modify: `backend/internal/api/router.go` (add character routes)
- Modify: `backend/cmd/server/main.go` (wire CharacterRepo)

- [ ] **Step 1: Add CharacterRepo to Handlers struct**

In `handlers.go`, add to the Handlers struct:

```go
CharacterRepo *repository.CharacterRepo
```

- [ ] **Step 2: Add character handler methods to handlers.go**

Append these methods to handlers.go:

```go
func (h *Handlers) CreateCharacter(w http.ResponseWriter, r *http.Request) {
	projectID := chi.URLParam(r, "id")

	var input struct {
		Name                   string  `json:"name"`
		Age                    *string `json:"age"`
		Gender                 *string `json:"gender"`
		PhysicalDescription    *string `json:"physical_description"`
		Clothing               *string `json:"clothing"`
		DistinguishingFeatures *string `json:"distinguishing_features"`
		PersonalityNotes       *string `json:"personality_notes"`
	}
	if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON"))
		return
	}
	if input.Name == "" {
		response.Error(w, models.NewValidationError("name is required"))
		return
	}

	c := &models.Character{
		ProjectID:              projectID,
		Name:                   input.Name,
		Age:                    input.Age,
		Gender:                 input.Gender,
		PhysicalDescription:    input.PhysicalDescription,
		Clothing:               input.Clothing,
		DistinguishingFeatures: input.DistinguishingFeatures,
		PersonalityNotes:       input.PersonalityNotes,
	}
	if err := h.CharacterRepo.Create(r.Context(), c); err != nil {
		response.Error(w, models.NewUpstreamError("failed to create character: "+err.Error()))
		return
	}
	response.Created(w, c)
}

func (h *Handlers) ListCharacters(w http.ResponseWriter, r *http.Request) {
	projectID := chi.URLParam(r, "id")
	chars, err := h.CharacterRepo.ListByProject(r.Context(), projectID)
	if err != nil {
		response.Error(w, models.NewUpstreamError("failed to list characters: "+err.Error()))
		return
	}
	if chars == nil {
		chars = []models.Character{}
	}
	response.JSON(w, http.StatusOK, chars)
}

func (h *Handlers) GetCharacter(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	c, err := h.CharacterRepo.GetByID(r.Context(), id)
	if err != nil {
		response.Error(w, models.NewNotFoundError("character not found"))
		return
	}
	response.JSON(w, http.StatusOK, c)
}

func (h *Handlers) UpdateCharacter(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	c, err := h.CharacterRepo.GetByID(r.Context(), id)
	if err != nil {
		response.Error(w, models.NewNotFoundError("character not found"))
		return
	}

	var input struct {
		Name                   *string `json:"name"`
		Age                    *string `json:"age"`
		Gender                 *string `json:"gender"`
		PhysicalDescription    *string `json:"physical_description"`
		Clothing               *string `json:"clothing"`
		DistinguishingFeatures *string `json:"distinguishing_features"`
		PersonalityNotes       *string `json:"personality_notes"`
	}
	if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON"))
		return
	}

	if input.Name != nil {
		c.Name = *input.Name
	}
	if input.Age != nil {
		c.Age = input.Age
	}
	if input.Gender != nil {
		c.Gender = input.Gender
	}
	if input.PhysicalDescription != nil {
		c.PhysicalDescription = input.PhysicalDescription
	}
	if input.Clothing != nil {
		c.Clothing = input.Clothing
	}
	if input.DistinguishingFeatures != nil {
		c.DistinguishingFeatures = input.DistinguishingFeatures
	}
	if input.PersonalityNotes != nil {
		c.PersonalityNotes = input.PersonalityNotes
	}

	if err := h.CharacterRepo.Update(r.Context(), c); err != nil {
		response.Error(w, models.NewUpstreamError("failed to update character: "+err.Error()))
		return
	}
	response.JSON(w, http.StatusOK, c)
}

func (h *Handlers) DeleteCharacter(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if err := h.CharacterRepo.Delete(r.Context(), id); err != nil {
		response.Error(w, models.NewUpstreamError("failed to delete character: "+err.Error()))
		return
	}
	response.JSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}

func (h *Handlers) SetSceneCharacters(w http.ResponseWriter, r *http.Request) {
	sceneID := chi.URLParam(r, "id")

	var input struct {
		CharacterIDs []string `json:"character_ids"`
	}
	if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON"))
		return
	}

	if err := h.CharacterRepo.SetSceneCharacters(r.Context(), sceneID, input.CharacterIDs); err != nil {
		response.Error(w, models.NewUpstreamError("failed to set scene characters: "+err.Error()))
		return
	}

	chars, err := h.CharacterRepo.GetSceneCharacters(r.Context(), sceneID)
	if err != nil {
		response.Error(w, models.NewUpstreamError("failed to get scene characters: "+err.Error()))
		return
	}
	response.JSON(w, http.StatusOK, chars)
}
```

- [ ] **Step 3: Add routes to router.go**

In `router.go`, inside the `r.Route("/api", ...)` block, add:

```go
// Characters
r.Post("/projects/{id}/characters", h.CreateCharacter)
r.Get("/projects/{id}/characters", h.ListCharacters)
r.Get("/characters/{id}", h.GetCharacter)
r.Put("/characters/{id}", h.UpdateCharacter)
r.Delete("/characters/{id}", h.DeleteCharacter)
r.Put("/scenes/{id}/characters", h.SetSceneCharacters)
```

- [ ] **Step 4: Wire CharacterRepo in main.go**

In `main.go`, after the existing repo initializations, add:

```go
characterRepo := repository.NewCharacterRepo(pool)
```

And add `CharacterRepo: characterRepo,` to the `Handlers` struct initialization.

- [ ] **Step 5: Verify compilation**

Run: `cd /Users/shivamsharma/VideoGeneration/backend && go build ./...`
Expected: no errors

- [ ] **Step 6: Commit**

```bash
git add backend/internal/api/handlers.go backend/internal/api/router.go backend/cmd/server/main.go
git commit -m "feat: add character CRUD API endpoints and scene associations"
```

### Task 5: Character Frontend — API Service + FilmConfig Panel

**Files:**
- Create: `frontend/src/services/characterApi.js`
- Modify: `frontend/src/pages/FilmConfig.jsx`

- [ ] **Step 1: Create characterApi.js**

```javascript
const API_BASE = '/api';

async function request(url, options = {}) {
  const res = await fetch(`${API_BASE}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message || 'Request failed');
  return json.data;
}

export const characterApi = {
  list: (projectId) => request(`/projects/${projectId}/characters`),
  get: (id) => request(`/characters/${id}`),
  create: (projectId, data) => request(`/projects/${projectId}/characters`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  update: (id, data) => request(`/characters/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  delete: (id) => request(`/characters/${id}`, { method: 'DELETE' }),
  setSceneCharacters: (sceneId, characterIds) => request(`/scenes/${sceneId}/characters`, {
    method: 'PUT',
    body: JSON.stringify({ character_ids: characterIds }),
  }),
};
```

- [ ] **Step 2: Add character panel to FilmConfig.jsx**

Add a character management section below the existing configuration form. This includes:
- A list of existing characters as cards
- An "Add Character" button that opens an inline form
- Each card has edit/delete buttons
- Form fields: name (required), age, gender, physical_description, clothing, distinguishing_features, personality_notes

The component should load characters on mount via `characterApi.list(projectId)` and manage local state for the character list and form visibility.

- [ ] **Step 3: Verify in browser**

Run backend: `cd /Users/shivamsharma/VideoGeneration/backend && go run cmd/server/main.go`
Run frontend: `cd /Users/shivamsharma/VideoGeneration/frontend && npm run dev`
Navigate to `/project/{id}/config`, verify character CRUD works.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/services/characterApi.js frontend/src/pages/FilmConfig.jsx
git commit -m "feat: add character management UI to film config page"
```

---

## Chunk 2: Cross-Scene Continuity & Prompt Templates (Backend)

### Task 6: Enrich AI Provider with Character + Continuity Context

**Files:**
- Modify: `backend/internal/services/ai_provider.go`
- Modify: `backend/internal/services/gemini.go`
- Modify: `backend/internal/api/handlers.go` (update GeneratePrompt handler)

- [ ] **Step 1: Update AIProvider interface**

In `ai_provider.go`, update `GenerateVeoPrompt` signature and add a context struct:

```go
type PromptContext struct {
	Scene             SceneSegment
	Project           ProjectContext
	Characters        []CharacterContext
	PreviousPrompt    *string // prompt_text from scene N-1
	ContinuitySummary *string // optional continuity notes
}

type ProjectContext struct {
	FilmType    string
	VisualStyle string
	Resolution  string
}

type CharacterContext struct {
	Name                   string
	Age                    string
	Gender                 string
	PhysicalDescription    string
	Clothing               string
	DistinguishingFeatures string
}
```

Update the interface method:
```go
GenerateVeoPrompt(ctx context.Context, promptCtx PromptContext) (*GeneratedPrompt, error)
```

- [ ] **Step 2: Update GeminiService.GenerateVeoPrompt**

In `gemini.go`, update the method to accept `PromptContext` and build a richer system prompt:
- Serialize characters into the prompt: "CHARACTERS IN THIS SCENE: ..."
- Include previous scene prompt: "PREVIOUS SCENE VISUAL: ..."
- Include continuity instructions: "Maintain visual continuity with the previous scene..."

- [ ] **Step 3: Update GeneratePrompt handler**

In `handlers.go`, the `GeneratePrompt` handler should:
1. Fetch the scene and its project (already done)
2. Fetch characters for this scene via `CharacterRepo.GetSceneCharacters()`. If empty, fall back to `CharacterRepo.ListByProject()`.
3. Fetch the previous scene's latest prompt (scene with `order_index - 1` for the same project) via `PromptRepo.GetLatestByScene()`.
4. Build the `PromptContext` and call `AIProvider.GenerateVeoPrompt(ctx, promptCtx)`.

- [ ] **Step 4: Update OpenRouter service if it exists**

If `backend/internal/services/openrouter.go` implements `AIProvider`, update its `GenerateVeoPrompt` to accept the new `PromptContext` signature.

- [ ] **Step 5: Verify compilation**

Run: `cd /Users/shivamsharma/VideoGeneration/backend && go build ./...`

- [ ] **Step 6: Commit**

```bash
git add backend/internal/services/ai_provider.go backend/internal/services/gemini.go backend/internal/api/handlers.go
git commit -m "feat: enrich prompt generation with character profiles and cross-scene continuity"
```

### Task 7: Database Migration — Prompt Templates

**Files:**
- Create: `backend/migrations/007_create_prompt_templates.up.sql`
- Create: `backend/migrations/007_create_prompt_templates.down.sql`

- [ ] **Step 1: Write migration**

```sql
-- 007_create_prompt_templates.up.sql
CREATE TABLE IF NOT EXISTS prompt_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category VARCHAR(50) NOT NULL,
    name VARCHAR(255) NOT NULL,
    template_text TEXT NOT NULL,
    tags TEXT[] DEFAULT '{}',
    is_builtin BOOLEAN NOT NULL DEFAULT false,
    project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_prompt_templates_category ON prompt_templates(category);
CREATE INDEX idx_prompt_templates_tags ON prompt_templates USING GIN (tags);
CREATE INDEX idx_prompt_templates_project_id ON prompt_templates(project_id);
```

```sql
-- 007_create_prompt_templates.down.sql
DROP TABLE IF EXISTS prompt_templates;
```

- [ ] **Step 2: Apply migration**

Run: `cd /Users/shivamsharma/VideoGeneration/backend && psql "$DATABASE_URL" -f migrations/007_create_prompt_templates.up.sql`

- [ ] **Step 3: Commit**

```bash
git add backend/migrations/007_create_prompt_templates.up.sql backend/migrations/007_create_prompt_templates.down.sql
git commit -m "feat: add prompt_templates table with GIN index on tags"
```

### Task 8: Prompt Template Seed Data

**Files:**
- Create: `backend/migrations/008_seed_prompt_templates.up.sql`
- Create: `backend/migrations/008_seed_prompt_templates.down.sql`

- [ ] **Step 1: Write seed data migration**

```sql
-- 008_seed_prompt_templates.up.sql
INSERT INTO prompt_templates (category, name, template_text, tags, is_builtin) VALUES
-- Camera
('camera', 'Wide Establishing Shot', 'Wide establishing shot capturing the full environment, showing spatial relationships and setting context. Static or slow pan.', '{establishing, wide, static}', true),
('camera', 'Close-Up Portrait', 'Tight close-up on the subject''s face, capturing micro-expressions and emotional nuance. Shallow depth of field with bokeh background.', '{close-up, portrait, emotion}', true),
('camera', 'Over-the-Shoulder', 'Over-the-shoulder framing from behind one character, focusing on the other. Creates intimacy in dialogue scenes.', '{dialogue, ots, conversation}', true),
('camera', 'Tracking Shot', 'Smooth tracking shot following the subject through the environment. Steadicam-style movement revealing the space.', '{tracking, steadicam, movement}', true),
('camera', 'Dolly Zoom', 'Dolly zoom (Vertigo effect) — camera moves forward while zooming out, creating disorienting perspective shift.', '{dolly-zoom, vertigo, dramatic}', true),
('camera', 'Aerial Drone', 'High aerial drone shot looking down at the scene, establishing scale and geography. Slow descent or lateral movement.', '{aerial, drone, establishing}', true),
('camera', 'POV Shot', 'First-person point-of-view shot from the character''s perspective, creating immersion and subjective experience.', '{pov, subjective, immersive}', true),
('camera', 'Dutch Angle', 'Tilted Dutch angle shot creating visual unease and psychological tension. 15-30 degree tilt.', '{dutch-angle, tension, horror}', true),
('camera', 'Crane Shot', 'Sweeping crane shot rising from ground level upward, revealing the broader scene. Smooth vertical movement.', '{crane, reveal, vertical}', true),
('camera', 'Steadicam Walk-and-Talk', 'Steadicam following characters as they walk and talk, maintaining consistent framing during movement.', '{steadicam, walk-talk, dialogue}', true),
-- Lighting
('lighting', 'Golden Hour', 'Warm golden hour sunlight with long shadows and rich amber tones. Soft, directional light from low sun angle.', '{golden-hour, warm, natural}', true),
('lighting', 'High-Key', 'Bright, even high-key lighting minimizing shadows. Clean, optimistic, commercial feel.', '{high-key, bright, commercial}', true),
('lighting', 'Low-Key Noir', 'Dramatic low-key lighting with deep shadows and high contrast. Single hard light source creating mystery.', '{low-key, noir, dramatic}', true),
('lighting', 'Rim Lighting', 'Strong rim/backlight separating subject from background, creating a glowing edge outline. Moody and cinematic.', '{rim-light, backlight, cinematic}', true),
('lighting', 'Chiaroscuro', 'Renaissance-style chiaroscuro lighting with extreme contrast between light and dark areas. Painterly quality.', '{chiaroscuro, contrast, artistic}', true),
('lighting', 'Neon Glow', 'Colorful neon lighting with blue, pink, and purple tones reflecting off wet surfaces. Cyberpunk/urban night feel.', '{neon, cyberpunk, night}', true),
('lighting', 'Natural Window', 'Soft natural window light falling across the subject. Diffused, directional, creating gentle shadows.', '{window-light, natural, soft}', true),
('lighting', 'Candlelight', 'Warm, flickering candlelight with orange tones and dancing shadows. Intimate, period-appropriate ambience.', '{candlelight, warm, intimate}', true),
('lighting', 'Moonlight', 'Cool blue moonlight with soft, ambient illumination. Night exterior with gentle shadows and ethereal quality.', '{moonlight, night, blue}', true),
('lighting', 'Studio Three-Point', 'Classic three-point lighting setup: key light, fill light, and backlight. Clean, professional, balanced.', '{studio, three-point, professional}', true),
-- Motion
('motion', 'Slow Motion', 'Slow motion at 120fps+ capturing fluid movement and dramatic impact. Time stretches for emphasis.', '{slow-mo, dramatic, impact}', true),
('motion', 'Time-Lapse', 'Time-lapse compression showing passage of time. Clouds moving, shadows shifting, environments transforming.', '{time-lapse, passage-of-time}', true),
('motion', 'Static Locked', 'Completely static locked-off camera. No movement. Compositions are deliberate and tableau-like.', '{static, locked, tableau}', true),
('motion', 'Handheld Organic', 'Handheld camera with subtle organic movement. Documentary feel, creating immediacy and raw authenticity.', '{handheld, documentary, raw}', true),
('motion', 'Whip Pan', 'Fast whip pan transitioning between subjects or scenes. Motion blur conveys energy and urgency.', '{whip-pan, fast, transition}', true),
('motion', 'Rack Focus', 'Rack focus shifting depth of field from foreground to background (or vice versa), redirecting attention.', '{rack-focus, depth, attention}', true),
('motion', 'Pull Focus', 'Gradual pull focus from subject to background element, revealing new information or context.', '{pull-focus, reveal}', true),
('motion', 'Parallax', 'Lateral camera movement creating parallax effect between foreground and background layers. Adds depth.', '{parallax, depth, lateral}', true),
-- Genre
('genre', 'Film Noir', 'Film noir aesthetic: high contrast black and white or desaturated color, Venetian blind shadows, fedoras, rainy streets, femme fatale framing.', '{noir, detective, moody}', true),
('genre', 'Documentary', 'Documentary style: natural lighting, handheld camera, interview framing, observational distance, text overlays.', '{documentary, real, observational}', true);

```

```sql
-- 008_seed_prompt_templates.down.sql
DELETE FROM prompt_templates WHERE is_builtin = true;
```

- [ ] **Step 2: Apply seed data**

Run: `cd /Users/shivamsharma/VideoGeneration/backend && psql "$DATABASE_URL" -f migrations/008_seed_prompt_templates.up.sql`

- [ ] **Step 3: Commit**

```bash
git add backend/migrations/008_seed_prompt_templates.up.sql backend/migrations/008_seed_prompt_templates.down.sql
git commit -m "feat: seed 30 built-in prompt templates for camera, lighting, motion, genre"
```

### Task 9: Prompt Template Model + Repository

**Files:**
- Modify: `backend/internal/models/models.go`
- Create: `backend/internal/repository/template_repo.go`

- [ ] **Step 1: Add PromptTemplate model**

```go
type PromptTemplate struct {
	ID           string    `json:"id"`
	Category     string    `json:"category"`
	Name         string    `json:"name"`
	TemplateText string    `json:"template_text"`
	Tags         []string  `json:"tags"`
	IsBuiltin    bool      `json:"is_builtin"`
	ProjectID    *string   `json:"project_id,omitempty"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}
```

- [ ] **Step 2: Write TemplateRepo**

```go
package repository

import (
	"context"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
	"videogen/internal/models"
)

type TemplateRepo struct {
	db *pgxpool.Pool
}

func NewTemplateRepo(db *pgxpool.Pool) *TemplateRepo {
	return &TemplateRepo{db: db}
}

func (r *TemplateRepo) Create(ctx context.Context, t *models.PromptTemplate) error {
	return r.db.QueryRow(ctx,
		`INSERT INTO prompt_templates (category, name, template_text, tags, is_builtin, project_id)
		 VALUES ($1, $2, $3, $4, $5, $6)
		 RETURNING id, created_at, updated_at`,
		t.Category, t.Name, t.TemplateText, t.Tags, t.IsBuiltin, t.ProjectID,
	).Scan(&t.ID, &t.CreatedAt, &t.UpdatedAt)
}

func (r *TemplateRepo) List(ctx context.Context, category, projectID string, tags []string) ([]models.PromptTemplate, error) {
	query := `SELECT id, category, name, template_text, tags, is_builtin, project_id, created_at, updated_at
		 FROM prompt_templates WHERE (is_builtin = true`
	args := []interface{}{}
	argIdx := 1

	if projectID != "" {
		query += ` OR project_id = $` + itoa(argIdx)
		args = append(args, projectID)
		argIdx++
	}
	query += `)`

	if category != "" {
		query += ` AND category = $` + itoa(argIdx)
		args = append(args, category)
		argIdx++
	}

	if len(tags) > 0 {
		query += ` AND tags @> $` + itoa(argIdx)
		args = append(args, tags)
		argIdx++
	}

	query += ` ORDER BY is_builtin DESC, name`

	rows, err := r.db.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var templates []models.PromptTemplate
	for rows.Next() {
		var t models.PromptTemplate
		if err := rows.Scan(&t.ID, &t.Category, &t.Name, &t.TemplateText, &t.Tags, &t.IsBuiltin, &t.ProjectID, &t.CreatedAt, &t.UpdatedAt); err != nil {
			return nil, err
		}
		templates = append(templates, t)
	}
	return templates, nil
}

func (r *TemplateRepo) GetByID(ctx context.Context, id string) (*models.PromptTemplate, error) {
	t := &models.PromptTemplate{}
	err := r.db.QueryRow(ctx,
		`SELECT id, category, name, template_text, tags, is_builtin, project_id, created_at, updated_at
		 FROM prompt_templates WHERE id = $1`, id,
	).Scan(&t.ID, &t.Category, &t.Name, &t.TemplateText, &t.Tags, &t.IsBuiltin, &t.ProjectID, &t.CreatedAt, &t.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return t, nil
}

func (r *TemplateRepo) Update(ctx context.Context, t *models.PromptTemplate) error {
	_, err := r.db.Exec(ctx,
		`UPDATE prompt_templates SET category=$1, name=$2, template_text=$3, tags=$4, updated_at=NOW()
		 WHERE id=$5 AND is_builtin=false`,
		t.Category, t.Name, t.TemplateText, t.Tags, t.ID)
	return err
}

func (r *TemplateRepo) Delete(ctx context.Context, id string) error {
	_, err := r.db.Exec(ctx, `DELETE FROM prompt_templates WHERE id=$1 AND is_builtin=false`, id)
	return err
}

func (r *TemplateRepo) ListByCategory(ctx context.Context, category string) ([]models.PromptTemplate, error) {
	return r.List(ctx, category, "", nil)
}

func itoa(i int) string {
	return strings.Repeat("", 0) + string(rune('0'+i))
}
```

Note: The `itoa` helper is naive — replace with `strconv.Itoa` import. The implementer should use `fmt.Sprintf("$%d", argIdx)` for proper parameter indexing.

- [ ] **Step 3: Verify compilation**

Run: `cd /Users/shivamsharma/VideoGeneration/backend && go build ./...`

- [ ] **Step 4: Commit**

```bash
git add backend/internal/models/models.go backend/internal/repository/template_repo.go
git commit -m "feat: add prompt template model and repository with tag filtering"
```

### Task 10: Prompt Template API Handlers + AI Integration

**Files:**
- Modify: `backend/internal/api/handlers.go`
- Modify: `backend/internal/api/router.go`
- Modify: `backend/cmd/server/main.go`
- Modify: `backend/internal/services/gemini.go` (inject templates into prompt generation)

- [ ] **Step 1: Add TemplateRepo to Handlers and wire in main.go**

Add `TemplateRepo *repository.TemplateRepo` to Handlers struct.
Create and wire in main.go like other repos.

- [ ] **Step 2: Add template handler methods**

Add to handlers.go:
- `ListTemplates` — reads `category`, `tags`, `project_id` from query params, calls `TemplateRepo.List()`
- `CreateTemplate` — validates category/name/template_text required, sets `is_builtin=false`, uses project_id from URL
- `UpdateTemplate` — partial update, rejects if `is_builtin=true`
- `DeleteTemplate` — rejects if `is_builtin=true`

- [ ] **Step 3: Add routes**

```go
r.Get("/prompt-templates", h.ListTemplates)
r.Post("/projects/{id}/prompt-templates", h.CreateTemplate)
r.Put("/prompt-templates/{id}", h.UpdateTemplate)
r.Delete("/prompt-templates/{id}", h.DeleteTemplate)
```

- [ ] **Step 4: Integrate templates into Gemini prompt generation**

In `gemini.go`, within `GenerateVeoPrompt`:
1. Accept a `[]models.PromptTemplate` parameter (relevant templates for this scene)
2. Serialize them into the system prompt: "AVAILABLE PROMPT PATTERNS: ..."
3. Instruct Gemini: "Select and adapt the most appropriate patterns from the list above. Combine camera, lighting, and motion patterns that best serve this scene."

The handler should fetch relevant templates by querying the TemplateRepo (e.g., filter by category matching scene context — action scenes get 'motion' templates with 'action' tag).

- [ ] **Step 5: Verify compilation and test manually**

Run: `cd /Users/shivamsharma/VideoGeneration/backend && go build ./... && go run cmd/server/main.go`
Test: `curl localhost:8080/api/prompt-templates?category=camera`

- [ ] **Step 6: Commit**

```bash
git add backend/internal/api/handlers.go backend/internal/api/router.go backend/cmd/server/main.go backend/internal/services/gemini.go
git commit -m "feat: add prompt template CRUD endpoints and AI integration"
```

---

## Chunk 3: Scene Management + Auto-Retry + Video Preview

### Task 11: Scene Reorder/Split/Merge Backend

**Files:**
- Modify: `backend/internal/repository/scene_repo.go`
- Modify: `backend/internal/api/handlers.go`
- Modify: `backend/internal/api/router.go`

- [ ] **Step 1: Add reorder method to SceneRepo**

```go
func (r *SceneRepo) Reorder(ctx context.Context, projectID string, sceneIDs []string) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	for i, id := range sceneIDs {
		_, err = tx.Exec(ctx, `UPDATE scenes SET order_index=$1, updated_at=NOW() WHERE id=$2 AND project_id=$3`, i, id, projectID)
		if err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}
```

- [ ] **Step 2: Add split method to SceneRepo**

```go
func (r *SceneRepo) Split(ctx context.Context, sceneID string, splitAt int) (*models.Scene, *models.Scene, error) {
	scene, err := r.GetByID(ctx, sceneID)
	if err != nil {
		return nil, nil, err
	}

	if splitAt <= 0 || splitAt >= len(scene.Description) {
		return nil, nil, fmt.Errorf("split_at must be between 1 and %d", len(scene.Description)-1)
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return nil, nil, err
	}
	defer tx.Rollback(ctx)

	// Shift order_index for scenes after this one
	_, err = tx.Exec(ctx,
		`UPDATE scenes SET order_index = order_index + 1, updated_at=NOW()
		 WHERE project_id=$1 AND order_index > $2`, scene.ProjectID, scene.OrderIndex)
	if err != nil {
		return nil, nil, err
	}

	// Update original scene (first half)
	desc1 := strings.TrimSpace(scene.Description[:splitAt])
	ratio := float64(splitAt) / float64(len(scene.Description))
	dur1 := int(float64(scene.DurationEstimate) * ratio)
	_, err = tx.Exec(ctx,
		`UPDATE scenes SET description=$1, duration_estimate=$2, title=$3, updated_at=NOW() WHERE id=$4`,
		desc1, dur1, scene.Title+" (Part 1)", scene.ID)
	if err != nil {
		return nil, nil, err
	}

	// Create second scene
	desc2 := strings.TrimSpace(scene.Description[splitAt:])
	dur2 := scene.DurationEstimate - dur1
	var scene2 models.Scene
	err = tx.QueryRow(ctx,
		`INSERT INTO scenes (project_id, order_index, title, description, duration_estimate, voiceover_text, status)
		 VALUES ($1, $2, $3, $4, $5, $6, $7)
		 RETURNING id, project_id, order_index, title, description, duration_estimate, voiceover_text, status, created_at, updated_at`,
		scene.ProjectID, scene.OrderIndex+1, scene.Title+" (Part 2)", desc2, dur2, "", models.SceneStatusPending,
	).Scan(&scene2.ID, &scene2.ProjectID, &scene2.OrderIndex, &scene2.Title, &scene2.Description, &scene2.DurationEstimate, &scene2.VoiceoverText, &scene2.Status, &scene2.CreatedAt, &scene2.UpdatedAt)
	if err != nil {
		return nil, nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, nil, err
	}

	updated, _ := r.GetByID(ctx, sceneID)
	return updated, &scene2, nil
}
```

- [ ] **Step 3: Add merge method to SceneRepo**

```go
func (r *SceneRepo) Merge(ctx context.Context, sceneID, targetSceneID string) (*models.Scene, error) {
	scene, err := r.GetByID(ctx, sceneID)
	if err != nil {
		return nil, err
	}
	target, err := r.GetByID(ctx, targetSceneID)
	if err != nil {
		return nil, err
	}

	if scene.ProjectID != target.ProjectID {
		return nil, fmt.Errorf("scenes must belong to the same project")
	}

	// Ensure adjacent
	diff := scene.OrderIndex - target.OrderIndex
	if diff != 1 && diff != -1 {
		return nil, fmt.Errorf("scenes must be adjacent")
	}

	// Determine order: first scene absorbs second
	first, second := scene, target
	if target.OrderIndex < scene.OrderIndex {
		first, second = target, scene
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	// Merge into first scene
	mergedDesc := first.Description + "\n\n" + second.Description
	mergedVoiceover := first.VoiceoverText + " " + second.VoiceoverText
	mergedDuration := first.DurationEstimate + second.DurationEstimate

	_, err = tx.Exec(ctx,
		`UPDATE scenes SET description=$1, voiceover_text=$2, duration_estimate=$3, updated_at=NOW() WHERE id=$4`,
		mergedDesc, strings.TrimSpace(mergedVoiceover), mergedDuration, first.ID)
	if err != nil {
		return nil, err
	}

	// Delete second scene
	_, err = tx.Exec(ctx, `DELETE FROM scenes WHERE id=$1`, second.ID)
	if err != nil {
		return nil, err
	}

	// Re-index remaining scenes
	_, err = tx.Exec(ctx,
		`UPDATE scenes SET order_index = order_index - 1, updated_at=NOW()
		 WHERE project_id=$1 AND order_index > $2`, first.ProjectID, second.OrderIndex)
	if err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	return r.GetByID(ctx, first.ID)
}
```

- [ ] **Step 4: Add handler methods and routes**

Handlers:
- `ReorderScenes` — reads `{ "scene_ids": [...] }`, calls `SceneRepo.Reorder()`
- `SplitScene` — reads `{ "split_at": N }`, calls `SceneRepo.Split()`
- `MergeScene` — reads `{ "target_scene_id": "uuid" }`, calls `SceneRepo.Merge()`

Routes:
```go
r.Put("/projects/{id}/scenes/reorder", h.ReorderScenes)
r.Post("/scenes/{id}/split", h.SplitScene)
r.Post("/scenes/{id}/merge", h.MergeScene)
```

- [ ] **Step 5: Verify compilation**

Run: `cd /Users/shivamsharma/VideoGeneration/backend && go build ./...`

- [ ] **Step 6: Commit**

```bash
git add backend/internal/repository/scene_repo.go backend/internal/api/handlers.go backend/internal/api/router.go
git commit -m "feat: add scene reorder, split, and merge endpoints"
```

### Task 12: Auto-Retry Logic

**Files:**
- Create: `backend/migrations/009_add_max_retries.up.sql`
- Create: `backend/migrations/009_add_max_retries.down.sql`
- Modify: `backend/internal/models/models.go` (add MaxRetries field)
- Modify: `backend/internal/services/veo.go` (add retry loop)

- [ ] **Step 1: Write migration**

```sql
-- 009_add_max_retries.up.sql
ALTER TABLE generations ADD COLUMN max_retries INTEGER NOT NULL DEFAULT 3;
```

```sql
-- 009_add_max_retries.down.sql
ALTER TABLE generations DROP COLUMN max_retries;
```

- [ ] **Step 2: Apply migration**

Run: `psql "$DATABASE_URL" -f backend/migrations/009_add_max_retries.up.sql`

- [ ] **Step 3: Add MaxRetries to Generation model**

In `models.go`, add to Generation struct:
```go
MaxRetries   int       `json:"max_retries"`
```

Update `generation_repo.go` to include `max_retries` in all queries.

- [ ] **Step 4: Add retry loop to VeoService**

In `veo.go`, modify `StartGeneration` to:
1. After a failure, check `gen.RetryCount < gen.MaxRetries`
2. If retryable: increment retry_count, wait with exponential backoff (5s, 15s, 45s), resubmit
3. If content policy error: log warning, mark failed (future: call Gemini to rephrase)
4. Update generation record in DB after each retry attempt

```go
func (v *VeoService) StartGeneration(gen *models.Generation, promptText string) {
	go func() {
		ctx := context.Background()
		gen.Status = models.GenerationStatusProcessing
		v.repo.Update(ctx, gen)

		for attempt := 0; attempt <= gen.MaxRetries; attempt++ {
			if attempt > 0 {
				backoff := time.Duration(math.Pow(3, float64(attempt))) * 5 * time.Second
				time.Sleep(backoff)
				gen.RetryCount = attempt
				v.repo.Update(ctx, gen)
			}

			videoURL, err := v.generateVideo(ctx, promptText)
			if err == nil {
				gen.Status = models.GenerationStatusSuccess
				gen.VideoURL = &videoURL
				v.repo.Update(ctx, gen)
				return
			}

			errMsg := err.Error()
			gen.ErrorMessage = &errMsg

			if attempt == gen.MaxRetries {
				gen.Status = models.GenerationStatusFailed
				v.repo.Update(ctx, gen)
				return
			}
		}
	}()
}
```

- [ ] **Step 5: Verify compilation**

Run: `cd /Users/shivamsharma/VideoGeneration/backend && go build ./...`

- [ ] **Step 6: Commit**

```bash
git add backend/migrations/009_add_max_retries.up.sql backend/migrations/009_add_max_retries.down.sql backend/internal/models/models.go backend/internal/services/veo.go backend/internal/repository/generation_repo.go
git commit -m "feat: add auto-retry logic with exponential backoff for video generation"
```

### Task 13: Scene Management + Video Preview Frontend

**Files:**
- Modify: `frontend/src/services/sceneApi.js` (add reorder, split, merge)
- Modify: `frontend/src/pages/ScenesPage.jsx` (drag reorder, split/merge buttons)
- Modify: `frontend/src/pages/GeneratePage.jsx` (video player + retry display)

- [ ] **Step 1: Add scene management API methods**

In `sceneApi.js`, add:
```javascript
reorder: (projectId, sceneIds) => request(`/projects/${projectId}/scenes/reorder`, {
  method: 'PUT',
  body: JSON.stringify({ scene_ids: sceneIds }),
}),
split: (sceneId, splitAt) => request(`/scenes/${sceneId}/split`, {
  method: 'POST',
  body: JSON.stringify({ split_at: splitAt }),
}),
merge: (sceneId, targetSceneId) => request(`/scenes/${sceneId}/merge`, {
  method: 'POST',
  body: JSON.stringify({ target_scene_id: targetSceneId }),
}),
```

- [ ] **Step 2: Add drag-and-drop reorder to ScenesPage**

Implement drag-and-drop using HTML5 native drag events:
- Each scene card gets `draggable` attribute and drag event handlers
- On drop: reorder the local scenes array and call `sceneApi.reorder()`
- Visual feedback: drag handle icon, highlighted drop target

- [ ] **Step 3: Add split/merge buttons to ScenesPage**

- Split button (scissors icon) on each scene card
- On click: prompt user for split position (character index) or use a text selection UI
- Merge button between adjacent scene cards
- On click: calls `sceneApi.merge()`, refreshes scene list

- [ ] **Step 4: Enhance GeneratePage video preview**

The GeneratePage already renders a `<video>` element when `status === 'success'`. Enhance:
- Show retry count: "Retry 2/3..." when `retry_count > 0` and status is processing
- Show "Retry" button when status is failed (calls `generationApi.generateVideo` again)
- Side-by-side layout: prompt text on left, video on right

- [ ] **Step 5: Verify in browser**

Test all scene management operations and video preview in the browser.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/services/sceneApi.js frontend/src/pages/ScenesPage.jsx frontend/src/pages/GeneratePage.jsx
git commit -m "feat: add scene reorder/split/merge UI and enhanced video preview"
```

### Task 14: Template Browser Frontend

**Files:**
- Create: `frontend/src/services/templateApi.js`
- Modify: `frontend/src/pages/ScenesPage.jsx` (add template browser panel)

- [ ] **Step 1: Create templateApi.js**

```javascript
const API_BASE = '/api';

async function request(url, options = {}) {
  const res = await fetch(`${API_BASE}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message || 'Request failed');
  return json.data;
}

export const templateApi = {
  list: (params = {}) => {
    const query = new URLSearchParams();
    if (params.category) query.set('category', params.category);
    if (params.tags) query.set('tags', params.tags);
    if (params.project_id) query.set('project_id', params.project_id);
    return request(`/prompt-templates?${query}`);
  },
  create: (projectId, data) => request(`/projects/${projectId}/prompt-templates`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  update: (id, data) => request(`/prompt-templates/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  delete: (id) => request(`/prompt-templates/${id}`, { method: 'DELETE' }),
};
```

- [ ] **Step 2: Add template browser to ScenesPage**

Add a collapsible "Prompt Templates" panel on the ScenesPage:
- Category tabs: Camera, Lighting, Motion, Genre
- Template cards showing name + preview text
- "Use in Prompt" button that copies template text to the active prompt editor
- "Save as Template" button after a prompt is generated — saves current prompt as a user template

- [ ] **Step 3: Verify in browser**

Navigate to Scenes page, verify template browser loads, filtering works, and "Use in Prompt" inserts text.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/services/templateApi.js frontend/src/pages/ScenesPage.jsx
git commit -m "feat: add prompt template browser with category filtering and save-as-template"
```

---

## Summary

| Task | Component | Files Changed |
|------|-----------|---------------|
| 1 | Character DB migration | 4 SQL files |
| 2 | Character model | models.go |
| 3 | Character repository | character_repo.go (new) |
| 4 | Character API handlers | handlers.go, router.go, main.go |
| 5 | Character frontend | characterApi.js (new), FilmConfig.jsx |
| 6 | Cross-scene continuity | ai_provider.go, gemini.go, handlers.go |
| 7 | Template DB migration | 2 SQL files |
| 8 | Template seed data | 2 SQL files |
| 9 | Template model + repo | models.go, template_repo.go (new) |
| 10 | Template API + AI integration | handlers.go, router.go, main.go, gemini.go |
| 11 | Scene reorder/split/merge backend | scene_repo.go, handlers.go, router.go |
| 12 | Auto-retry logic | 2 SQL files, models.go, veo.go, generation_repo.go |
| 13 | Scene management + preview frontend | sceneApi.js, ScenesPage.jsx, GeneratePage.jsx |
| 14 | Template browser frontend | templateApi.js (new), ScenesPage.jsx |

**New files:** 12 (4 SQL migrations, 2 seed SQL, character_repo.go, template_repo.go, characterApi.js, templateApi.js, 2 down migrations)
**Modified files:** 10 (handlers.go, router.go, main.go, models.go, ai_provider.go, gemini.go, veo.go, generation_repo.go, scene_repo.go, FilmConfig.jsx, ScenesPage.jsx, GeneratePage.jsx, sceneApi.js)
