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
