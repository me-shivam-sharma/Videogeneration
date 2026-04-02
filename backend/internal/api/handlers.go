package api

import (
	"encoding/json"
	"net/http"
	"strings"
	"sync"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shivamsharma/videogeneration/internal/models"
	"github.com/shivamsharma/videogeneration/internal/repository"
	"github.com/shivamsharma/videogeneration/internal/services"
	"github.com/shivamsharma/videogeneration/internal/storage"
	"github.com/shivamsharma/videogeneration/pkg/response"
)

type Handlers struct {
	Projects    *repository.ProjectRepo
	Scenes      *repository.SceneRepo
	Prompts     *repository.PromptRepo
	Generations *repository.GenerationRepo
	Characters  *repository.CharacterRepo
	Templates   *repository.TemplateRepo
	Audio       *repository.AudioRepo
	References  *repository.ReferenceRepo
	Assemblies  *repository.AssemblyRepo
	Timelines   *repository.TimelineRepo
	AI          services.AIProvider
	Veo         *services.VeoService
	Assembler   *services.AssemblerService
	Subtitles   *services.SubtitleService
	Storage      storage.Provider
	StoragePath  string
	GeminiAPIKey string

	// Mutex for hot-swapping AI/Veo at runtime
	mu sync.RWMutex

	// Current config (for settings panel)
	LLMProvider       string // "gemini" or "openrouter"
	OpenRouterAPIKey  string
	OpenRouterModel   string
	VeoAPIKey         string
}

// Thread-safe accessors
func (h *Handlers) GetAI() services.AIProvider {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return h.AI
}

func (h *Handlers) GetVeo() *services.VeoService {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return h.Veo
}

// --- Projects ---

type createProjectReq struct {
	Title     string `json:"title"`
	StoryText string `json:"story_text"`
}

func (h *Handlers) CreateProject(w http.ResponseWriter, r *http.Request) {
	var req createProjectReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON body"))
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

	p, err := h.Projects.Create(r.Context(), req.Title, req.StoryText)
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.Created(w, p)
}

func (h *Handlers) ListProjects(w http.ResponseWriter, r *http.Request) {
	projects, err := h.Projects.List(r.Context())
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	if projects == nil {
		projects = []models.Project{}
	}
	response.JSON(w, http.StatusOK, projects)
}

func (h *Handlers) GetProject(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project ID"))
		return
	}
	p, err := h.Projects.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("project"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.JSON(w, http.StatusOK, p)
}

type updateProjectReq struct {
	Title          *string `json:"title,omitempty"`
	StoryText      *string `json:"story_text,omitempty"`
	FilmType       *string `json:"film_type,omitempty"`
	DurationTarget *int    `json:"duration_target,omitempty"`
	VisualStyle    *string `json:"visual_style,omitempty"`
	Resolution     *string `json:"resolution,omitempty"`
}

func (h *Handlers) UpdateProject(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project ID"))
		return
	}

	p, err := h.Projects.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("project"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	var req updateProjectReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON body"))
		return
	}
	if req.Title != nil {
		p.Title = *req.Title
	}
	if req.StoryText != nil {
		p.StoryText = *req.StoryText
	}
	if req.FilmType != nil {
		p.FilmType = req.FilmType
	}
	if req.DurationTarget != nil {
		p.DurationTarget = req.DurationTarget
	}
	if req.VisualStyle != nil {
		p.VisualStyle = req.VisualStyle
	}
	if req.Resolution != nil {
		p.Resolution = req.Resolution
	}

	if err := h.Projects.Update(r.Context(), p); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.JSON(w, http.StatusOK, p)
}

// --- Story Analysis ---

func (h *Handlers) AnalyzeStory(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project ID"))
		return
	}

	p, err := h.Projects.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("project"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	analysis, err := h.GetAI().AnalyzeStory(r.Context(), p.StoryText)
	if err != nil {
		response.Error(w, models.NewUpstreamError("AI", err.Error()))
		return
	}
	response.JSON(w, http.StatusOK, analysis)
}

func (h *Handlers) SegmentStory(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project ID"))
		return
	}

	p, err := h.Projects.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("project"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	segments, err := h.GetAI().SegmentStory(r.Context(), p.StoryText)
	if err != nil {
		response.Error(w, models.NewUpstreamError("AI", err.Error()))
		return
	}

	// Save scenes to DB
	var scenes []models.Scene
	for i, seg := range segments {
		scene, err := h.Scenes.Create(r.Context(), &models.Scene{
			ProjectID:        id,
			OrderIndex:       i + 1,
			Title:            seg.Title,
			Description:      seg.Description,
			DurationEstimate: seg.DurationEstimate,
			VoiceoverText:    seg.VoiceoverText,
		})
		if err != nil {
			response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
			return
		}
		scenes = append(scenes, *scene)
	}

	response.Created(w, scenes)
}

// --- Scenes ---

func (h *Handlers) ListScenes(w http.ResponseWriter, r *http.Request) {
	projectID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project ID"))
		return
	}
	scenes, err := h.Scenes.ListByProject(r.Context(), projectID)
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	if scenes == nil {
		scenes = []models.Scene{}
	}
	response.JSON(w, http.StatusOK, scenes)
}

type updateSceneReq struct {
	Title              *string  `json:"title,omitempty"`
	Description        *string  `json:"description,omitempty"`
	DurationEstimate   *int     `json:"duration_estimate,omitempty"`
	VoiceoverText      *string  `json:"voiceover_text,omitempty"`
	TransitionType     *string  `json:"transition_type,omitempty"`
	TransitionDuration *float64 `json:"transition_duration,omitempty"`
	ColorBrightness    *float64 `json:"color_brightness,omitempty"`
	ColorContrast      *float64 `json:"color_contrast,omitempty"`
	ColorSaturation    *float64 `json:"color_saturation,omitempty"`
	ColorTemperature   *float64 `json:"color_temperature,omitempty"`
	LutFilePath        *string  `json:"lut_file_path,omitempty"`
}

func (h *Handlers) UpdateScene(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid scene ID"))
		return
	}

	s, err := h.Scenes.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("scene"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	var req updateSceneReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON body"))
		return
	}

	// Validate color ranges before applying.
	if req.ColorBrightness != nil && (*req.ColorBrightness < -1.0 || *req.ColorBrightness > 1.0) {
		response.Error(w, models.NewValidationError("INVALID_COLOR_BRIGHTNESS", "color_brightness must be between -1.0 and 1.0"))
		return
	}
	if req.ColorContrast != nil && (*req.ColorContrast < 0.0 || *req.ColorContrast > 2.0) {
		response.Error(w, models.NewValidationError("INVALID_COLOR_CONTRAST", "color_contrast must be between 0.0 and 2.0"))
		return
	}
	if req.ColorSaturation != nil && (*req.ColorSaturation < 0.0 || *req.ColorSaturation > 3.0) {
		response.Error(w, models.NewValidationError("INVALID_COLOR_SATURATION", "color_saturation must be between 0.0 and 3.0"))
		return
	}
	if req.ColorTemperature != nil && (*req.ColorTemperature < -1.0 || *req.ColorTemperature > 1.0) {
		response.Error(w, models.NewValidationError("INVALID_COLOR_TEMPERATURE", "color_temperature must be between -1.0 and 1.0"))
		return
	}

	if req.Title != nil {
		s.Title = *req.Title
	}
	if req.Description != nil {
		s.Description = *req.Description
	}
	if req.DurationEstimate != nil {
		s.DurationEstimate = *req.DurationEstimate
	}
	if req.VoiceoverText != nil {
		s.VoiceoverText = *req.VoiceoverText
	}
	if req.TransitionType != nil {
		s.TransitionType = *req.TransitionType
	}
	if req.TransitionDuration != nil {
		s.TransitionDuration = *req.TransitionDuration
	}
	if req.ColorBrightness != nil {
		s.ColorBrightness = *req.ColorBrightness
	}
	if req.ColorContrast != nil {
		s.ColorContrast = *req.ColorContrast
	}
	if req.ColorSaturation != nil {
		s.ColorSaturation = *req.ColorSaturation
	}
	if req.ColorTemperature != nil {
		s.ColorTemperature = *req.ColorTemperature
	}
	if req.LutFilePath != nil {
		s.LutFilePath = req.LutFilePath
	}

	if err := h.Scenes.Update(r.Context(), s); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.JSON(w, http.StatusOK, s)
}

// --- Scene Reorder / Split / Merge ---

type reorderScenesReq struct {
	SceneIDs []string `json:"scene_ids"`
}

func (h *Handlers) ReorderScenes(w http.ResponseWriter, r *http.Request) {
	projectID := chi.URLParam(r, "id")
	if _, err := uuid.Parse(projectID); err != nil {
		response.Error(w, models.NewBadRequestError("invalid project ID"))
		return
	}

	var req reorderScenesReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON body"))
		return
	}
	if len(req.SceneIDs) == 0 {
		response.Error(w, models.NewValidationError("MISSING_FIELDS", "scene_ids must not be empty"))
		return
	}

	if err := h.Scenes.Reorder(r.Context(), projectID, req.SceneIDs); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	pid, _ := uuid.Parse(projectID)
	scenes, err := h.Scenes.ListByProject(r.Context(), pid)
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	if scenes == nil {
		scenes = []models.Scene{}
	}
	response.JSON(w, http.StatusOK, scenes)
}

type splitSceneReq struct {
	SplitAt int `json:"split_at"`
}

func (h *Handlers) SplitScene(w http.ResponseWriter, r *http.Request) {
	sceneID := chi.URLParam(r, "id")
	if _, err := uuid.Parse(sceneID); err != nil {
		response.Error(w, models.NewBadRequestError("invalid scene ID"))
		return
	}

	var req splitSceneReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON body"))
		return
	}
	if req.SplitAt <= 0 {
		response.Error(w, models.NewValidationError("INVALID_SPLIT_AT", "split_at must be greater than 0"))
		return
	}

	part1, part2, err := h.Scenes.Split(r.Context(), sceneID, req.SplitAt)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("scene"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.JSON(w, http.StatusOK, []*models.Scene{part1, part2})
}

type mergeSceneReq struct {
	TargetSceneID string `json:"target_scene_id"`
}

func (h *Handlers) MergeScene(w http.ResponseWriter, r *http.Request) {
	sceneID := chi.URLParam(r, "id")
	if _, err := uuid.Parse(sceneID); err != nil {
		response.Error(w, models.NewBadRequestError("invalid scene ID"))
		return
	}

	var req mergeSceneReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON body"))
		return
	}
	if req.TargetSceneID == "" {
		response.Error(w, models.NewValidationError("MISSING_FIELDS", "target_scene_id must not be empty"))
		return
	}

	merged, err := h.Scenes.Merge(r.Context(), sceneID, req.TargetSceneID)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("scene"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.JSON(w, http.StatusOK, merged)
}

// --- Prompts ---

func (h *Handlers) GeneratePrompt(w http.ResponseWriter, r *http.Request) {
	sceneID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid scene ID"))
		return
	}

	scene, err := h.Scenes.GetByID(r.Context(), sceneID)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("scene"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	project, err := h.Projects.GetByID(r.Context(), scene.ProjectID)
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	// Fetch characters: prefer scene-specific, fall back to all project characters.
	characters, err := h.Characters.GetSceneCharacters(r.Context(), sceneID)
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	if len(characters) == 0 {
		characters, err = h.Characters.ListByProject(r.Context(), project.ID)
		if err != nil {
			response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
			return
		}
	}

	// Build CharacterContext slice.
	charCtxs := make([]services.CharacterContext, 0, len(characters))
	for _, c := range characters {
		cc := services.CharacterContext{Name: c.Name}
		if c.Age != nil {
			cc.Age = *c.Age
		}
		if c.Gender != nil {
			cc.Gender = *c.Gender
		}
		if c.PhysicalDescription != nil {
			cc.PhysicalDescription = *c.PhysicalDescription
		}
		if c.Clothing != nil {
			cc.Clothing = *c.Clothing
		}
		if c.DistinguishingFeatures != nil {
			cc.DistinguishingFeatures = *c.DistinguishingFeatures
		}
		charCtxs = append(charCtxs, cc)
	}

	// Find the previous scene and its latest prompt for continuity.
	var previousPrompt *string
	allScenes, err := h.Scenes.ListByProject(r.Context(), project.ID)
	if err == nil {
		for _, s := range allScenes {
			if s.OrderIndex == scene.OrderIndex-1 {
				if prev, err := h.Prompts.GetLatestByScene(r.Context(), s.ID); err == nil {
					previousPrompt = &prev.PromptText
				}
				break
			}
		}
	}

	// Build ProjectContext.
	projCtx := services.ProjectContext{
		VisualStyle: func() string {
			if project.VisualStyle != nil {
				return *project.VisualStyle
			}
			return ""
		}(),
		FilmType: func() string {
			if project.FilmType != nil {
				return *project.FilmType
			}
			return ""
		}(),
		Resolution: func() string {
			if project.Resolution != nil {
				return *project.Resolution
			}
			return ""
		}(),
	}

	// Fetch relevant templates (built-in + project-specific).
	projectIDStr := project.ID.String()
	rawTemplates, err := h.Templates.List(r.Context(), "", projectIDStr, nil)
	if err != nil {
		rawTemplates = nil // non-fatal; proceed without templates
	}
	tmplCtxs := make([]services.TemplateContext, 0, len(rawTemplates))
	for _, t := range rawTemplates {
		tmplCtxs = append(tmplCtxs, services.TemplateContext{
			Category:     t.Category,
			Name:         t.Name,
			TemplateText: t.TemplateText,
		})
	}

	promptCtx := services.PromptContext{
		Scene: services.SceneSegment{
			Title:            scene.Title,
			Description:      scene.Description,
			DurationEstimate: scene.DurationEstimate,
			VoiceoverText:    scene.VoiceoverText,
		},
		Project:        projCtx,
		Characters:     charCtxs,
		PreviousPrompt: previousPrompt,
		Templates:      tmplCtxs,
	}

	generated, err := h.GetAI().GenerateVeoPrompt(r.Context(), promptCtx)
	if err != nil {
		response.Error(w, models.NewUpstreamError("AI", err.Error()))
		return
	}

	prompt, err := h.Prompts.Create(r.Context(), &models.Prompt{
		SceneID:         sceneID,
		PromptText:      generated.PromptText,
		CameraDirection: generated.CameraDirection,
		Lighting:        generated.Lighting,
	})
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.Created(w, prompt)
}

type updatePromptReq struct {
	PromptText      *string `json:"prompt_text,omitempty"`
	CameraDirection *string `json:"camera_direction,omitempty"`
	Lighting        *string `json:"lighting,omitempty"`
}

func (h *Handlers) ListPromptsByScene(w http.ResponseWriter, r *http.Request) {
	sceneID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid scene ID"))
		return
	}
	prompts, err := h.Prompts.GetByScene(r.Context(), sceneID)
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	if prompts == nil {
		prompts = []models.Prompt{}
	}
	response.JSON(w, http.StatusOK, prompts)
}

func (h *Handlers) UpdatePrompt(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid prompt ID"))
		return
	}

	p, err := h.Prompts.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("prompt"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	var req updatePromptReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON body"))
		return
	}
	if req.PromptText != nil {
		p.PromptText = *req.PromptText
	}
	if req.CameraDirection != nil {
		p.CameraDirection = *req.CameraDirection
	}
	if req.Lighting != nil {
		p.Lighting = *req.Lighting
	}

	if err := h.Prompts.Update(r.Context(), p); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.JSON(w, http.StatusOK, p)
}

// --- Video Generation ---

func (h *Handlers) GenerateVideo(w http.ResponseWriter, r *http.Request) {
	promptID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid prompt ID"))
		return
	}

	prompt, err := h.Prompts.GetByID(r.Context(), promptID)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("prompt"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	gen, err := h.Generations.Create(r.Context(), &models.Generation{
		SceneID:    prompt.SceneID,
		PromptID:   promptID,
		MaxRetries: 3,
	})
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	// Start async video generation
	go h.GetVeo().StartGeneration(gen, prompt.PromptText)

	response.Created(w, gen)
}

func (h *Handlers) GetGenerationStatus(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid generation ID"))
		return
	}
	gen, err := h.Generations.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("generation"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.JSON(w, http.StatusOK, gen)
}

func (h *Handlers) GetProjectGenerationStatus(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project ID"))
		return
	}
	gens, err := h.Generations.ListByProject(r.Context(), id)
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.JSON(w, http.StatusOK, gens)
}

func (h *Handlers) ApproveGeneration(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid generation ID"))
		return
	}
	gen, err := h.Generations.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("generation"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	if gen.Status != models.GenerationStatusSuccess {
		response.Error(w, models.NewBadRequestError("generation is not in success state"))
		return
	}
	scene, err := h.Scenes.GetByID(r.Context(), gen.SceneID)
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	scene.Status = models.SceneStatusApproved
	if err := h.Scenes.Update(r.Context(), scene); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.JSON(w, http.StatusOK, scene)
}

func (h *Handlers) RejectGeneration(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid generation ID"))
		return
	}
	gen, err := h.Generations.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("generation"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	scene, err := h.Scenes.GetByID(r.Context(), gen.SceneID)
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	scene.Status = models.SceneStatusPending
	if err := h.Scenes.Update(r.Context(), scene); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.JSON(w, http.StatusOK, scene)
}

// --- Characters ---

type createCharacterReq struct {
	Name                   string  `json:"name"`
	Age                    *string `json:"age,omitempty"`
	Gender                 *string `json:"gender,omitempty"`
	PhysicalDescription    *string `json:"physical_description,omitempty"`
	Clothing               *string `json:"clothing,omitempty"`
	DistinguishingFeatures *string `json:"distinguishing_features,omitempty"`
	PersonalityNotes       *string `json:"personality_notes,omitempty"`
}

func (h *Handlers) CreateCharacter(w http.ResponseWriter, r *http.Request) {
	projectID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project ID"))
		return
	}

	var req createCharacterReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON body"))
		return
	}
	if req.Name == "" {
		response.Error(w, models.NewValidationError("MISSING_FIELDS", "name is required"))
		return
	}

	c := &models.Character{
		ProjectID:              projectID,
		Name:                   req.Name,
		Age:                    req.Age,
		Gender:                 req.Gender,
		PhysicalDescription:    req.PhysicalDescription,
		Clothing:               req.Clothing,
		DistinguishingFeatures: req.DistinguishingFeatures,
		PersonalityNotes:       req.PersonalityNotes,
	}
	if err := h.Characters.Create(r.Context(), c); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.Created(w, c)
}

func (h *Handlers) ListCharacters(w http.ResponseWriter, r *http.Request) {
	projectID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project ID"))
		return
	}
	characters, err := h.Characters.ListByProject(r.Context(), projectID)
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	if characters == nil {
		characters = []models.Character{}
	}
	response.JSON(w, http.StatusOK, characters)
}

func (h *Handlers) GetCharacter(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid character ID"))
		return
	}
	c, err := h.Characters.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("character"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.JSON(w, http.StatusOK, c)
}

type updateCharacterReq struct {
	Name                   *string `json:"name,omitempty"`
	Age                    *string `json:"age,omitempty"`
	Gender                 *string `json:"gender,omitempty"`
	PhysicalDescription    *string `json:"physical_description,omitempty"`
	Clothing               *string `json:"clothing,omitempty"`
	DistinguishingFeatures *string `json:"distinguishing_features,omitempty"`
	PersonalityNotes       *string `json:"personality_notes,omitempty"`
}

func (h *Handlers) UpdateCharacter(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid character ID"))
		return
	}

	c, err := h.Characters.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("character"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	var req updateCharacterReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON body"))
		return
	}
	if req.Name != nil {
		c.Name = *req.Name
	}
	if req.Age != nil {
		c.Age = req.Age
	}
	if req.Gender != nil {
		c.Gender = req.Gender
	}
	if req.PhysicalDescription != nil {
		c.PhysicalDescription = req.PhysicalDescription
	}
	if req.Clothing != nil {
		c.Clothing = req.Clothing
	}
	if req.DistinguishingFeatures != nil {
		c.DistinguishingFeatures = req.DistinguishingFeatures
	}
	if req.PersonalityNotes != nil {
		c.PersonalityNotes = req.PersonalityNotes
	}

	if err := h.Characters.Update(r.Context(), c); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.JSON(w, http.StatusOK, c)
}

func (h *Handlers) DeleteCharacter(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid character ID"))
		return
	}
	if err := h.Characters.Delete(r.Context(), id); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.JSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}

type setSceneCharactersReq struct {
	CharacterIDs []uuid.UUID `json:"character_ids"`
}

func (h *Handlers) SetSceneCharacters(w http.ResponseWriter, r *http.Request) {
	sceneID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid scene ID"))
		return
	}

	var req setSceneCharactersReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON body"))
		return
	}

	if err := h.Characters.SetSceneCharacters(r.Context(), sceneID, req.CharacterIDs); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	characters, err := h.Characters.GetSceneCharacters(r.Context(), sceneID)
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	if characters == nil {
		characters = []models.Character{}
	}
	response.JSON(w, http.StatusOK, characters)
}

// --- Prompt Templates ---

func (h *Handlers) ListTemplates(w http.ResponseWriter, r *http.Request) {
	category := r.URL.Query().Get("category")
	projectID := r.URL.Query().Get("project_id")
	tagsParam := r.URL.Query().Get("tags")

	var tags []string
	if tagsParam != "" {
		for _, t := range splitComma(tagsParam) {
			if t != "" {
				tags = append(tags, t)
			}
		}
	}

	templates, err := h.Templates.List(r.Context(), category, projectID, tags)
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	if templates == nil {
		templates = []models.PromptTemplate{}
	}
	response.JSON(w, http.StatusOK, templates)
}

type createTemplateReq struct {
	Category     string   `json:"category"`
	Name         string   `json:"name"`
	TemplateText string   `json:"template_text"`
	Tags         []string `json:"tags"`
}

func (h *Handlers) CreateTemplate(w http.ResponseWriter, r *http.Request) {
	projectID := chi.URLParam(r, "id")
	if _, err := uuid.Parse(projectID); err != nil {
		response.Error(w, models.NewBadRequestError("invalid project ID"))
		return
	}

	var req createTemplateReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON body"))
		return
	}
	if req.Category == "" || req.Name == "" || req.TemplateText == "" {
		response.Error(w, models.NewValidationError("MISSING_FIELDS", "category, name, and template_text are required"))
		return
	}

	t := &models.PromptTemplate{
		Category:     req.Category,
		Name:         req.Name,
		TemplateText: req.TemplateText,
		Tags:         req.Tags,
		IsBuiltin:    false,
		ProjectID:    &projectID,
	}
	if err := h.Templates.Create(r.Context(), t); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.Created(w, t)
}

type updateTemplateReq struct {
	Category     *string  `json:"category,omitempty"`
	Name         *string  `json:"name,omitempty"`
	TemplateText *string  `json:"template_text,omitempty"`
	Tags         []string `json:"tags,omitempty"`
}

func (h *Handlers) UpdateTemplate(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")

	t, err := h.Templates.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("prompt template"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	if t.IsBuiltin {
		response.Error(w, &models.AppError{Code: "FORBIDDEN", Message: "cannot modify built-in templates", Status: 403})
		return
	}

	var req updateTemplateReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON body"))
		return
	}
	if req.Category != nil {
		t.Category = *req.Category
	}
	if req.Name != nil {
		t.Name = *req.Name
	}
	if req.TemplateText != nil {
		t.TemplateText = *req.TemplateText
	}
	if req.Tags != nil {
		t.Tags = req.Tags
	}

	if err := h.Templates.Update(r.Context(), t); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.JSON(w, http.StatusOK, t)
}

func (h *Handlers) DeleteTemplate(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")

	t, err := h.Templates.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("prompt template"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	if t.IsBuiltin {
		response.Error(w, &models.AppError{Code: "FORBIDDEN", Message: "cannot delete built-in templates", Status: 403})
		return
	}

	if err := h.Templates.Delete(r.Context(), id); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.JSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}

func splitComma(s string) []string {
	parts := strings.Split(s, ",")
	result := make([]string, 0, len(parts))
	for _, p := range parts {
		if t := strings.TrimSpace(p); t != "" {
			result = append(result, t)
		}
	}
	return result
}
