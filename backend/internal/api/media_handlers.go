package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shivamsharma/videogeneration/internal/models"
	"github.com/shivamsharma/videogeneration/pkg/response"
)

// --- Audio ---

func (h *Handlers) UploadAudio(w http.ResponseWriter, r *http.Request) {
	projectID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project ID"))
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 500<<20)
	if err := r.ParseMultipartForm(32 << 20); err != nil {
		response.Error(w, models.NewBadRequestError("failed to parse multipart form: "+err.Error()))
		return
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		response.Error(w, models.NewBadRequestError("missing file field"))
		return
	}
	defer file.Close()

	trackType := r.FormValue("track_type")
	displayName := r.FormValue("display_name")
	if displayName == "" {
		displayName = header.Filename
	}

	fileID := uuid.New().String()
	relPath := fmt.Sprintf("projects/%s/audio/%s_%s", projectID, fileID, header.Filename)

	if err := h.Storage.Save(r.Context(), relPath, file); err != nil {
		response.Error(w, &models.AppError{Code: "STORAGE_ERROR", Message: err.Error(), Status: 500})
		return
	}

	// Extract duration via ffprobe; fall back to 0 on any failure.
	duration := 0.0
	fullPath := filepath.Join(h.StoragePath, filepath.FromSlash(relPath))
	out, ffErr := exec.Command(
		"ffprobe", "-v", "quiet",
		"-show_entries", "format=duration",
		"-of", "csv=p=0",
		fullPath,
	).Output()
	if ffErr == nil {
		trimmed := strings.TrimSpace(string(out))
		if parsed, pErr := strconv.ParseFloat(trimmed, 64); pErr == nil {
			duration = parsed
		}
	}

	track := &models.AudioTrack{
		ProjectID:   projectID,
		TrackType:   trackType,
		FilePath:    relPath,
		DisplayName: displayName,
		Duration:    duration,
		Volume:      1.0,
	}
	if err := h.Audio.Create(r.Context(), track); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.Created(w, track)
}

func (h *Handlers) ListAudio(w http.ResponseWriter, r *http.Request) {
	projectID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project ID"))
		return
	}
	tracks, err := h.Audio.ListByProject(r.Context(), projectID)
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	if tracks == nil {
		tracks = []models.AudioTrack{}
	}
	response.JSON(w, http.StatusOK, tracks)
}

type updateAudioReq struct {
	Volume      *float64 `json:"volume,omitempty"`
	FadeIn      *float64 `json:"fade_in,omitempty"`
	FadeOut     *float64 `json:"fade_out,omitempty"`
	StartTime   *float64 `json:"start_time,omitempty"`
	DisplayName *string  `json:"display_name,omitempty"`
}

func (h *Handlers) UpdateAudio(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid audio ID"))
		return
	}

	track, err := h.Audio.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("audio track"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	var req updateAudioReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON body"))
		return
	}

	if req.Volume != nil {
		track.Volume = *req.Volume
	}
	if req.FadeIn != nil {
		track.FadeIn = *req.FadeIn
	}
	if req.FadeOut != nil {
		track.FadeOut = *req.FadeOut
	}
	if req.StartTime != nil {
		track.StartTime = *req.StartTime
	}
	if req.DisplayName != nil {
		track.DisplayName = *req.DisplayName
	}

	if err := h.Audio.Update(r.Context(), track); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.JSON(w, http.StatusOK, track)
}

func (h *Handlers) DeleteAudio(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid audio ID"))
		return
	}

	track, err := h.Audio.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("audio track"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	// Delete file from storage (non-fatal on error).
	_ = h.Storage.Delete(r.Context(), track.FilePath)

	if err := h.Audio.Delete(r.Context(), id); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// --- References ---

func (h *Handlers) UploadReference(w http.ResponseWriter, r *http.Request) {
	projectID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project ID"))
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 100<<20)
	if err := r.ParseMultipartForm(32 << 20); err != nil {
		response.Error(w, models.NewBadRequestError("failed to parse multipart form: "+err.Error()))
		return
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		response.Error(w, models.NewBadRequestError("missing file field"))
		return
	}
	defer file.Close()

	displayName := r.FormValue("display_name")
	if displayName == "" {
		displayName = header.Filename
	}
	description := r.FormValue("description")

	ext := strings.ToLower(strings.TrimPrefix(filepath.Ext(header.Filename), "."))
	fileType := ext
	if fileType == "" {
		fileType = "unknown"
	}

	fileID := uuid.New().String()
	relPath := fmt.Sprintf("projects/%s/references/%s_%s", projectID, fileID, header.Filename)

	if err := h.Storage.Save(r.Context(), relPath, file); err != nil {
		response.Error(w, &models.AppError{Code: "STORAGE_ERROR", Message: err.Error(), Status: 500})
		return
	}

	var descPtr *string
	if description != "" {
		descPtr = &description
	}

	mat := &models.ReferenceMaterial{
		ProjectID:   projectID,
		FilePath:    relPath,
		FileType:    fileType,
		DisplayName: displayName,
		Description: descPtr,
	}
	if err := h.References.Create(r.Context(), mat); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.Created(w, mat)
}

func (h *Handlers) ListReferences(w http.ResponseWriter, r *http.Request) {
	projectID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project ID"))
		return
	}
	materials, err := h.References.ListByProject(r.Context(), projectID)
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	if materials == nil {
		materials = []models.ReferenceMaterial{}
	}
	response.JSON(w, http.StatusOK, materials)
}

func (h *Handlers) DeleteReference(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid reference ID"))
		return
	}

	mat, err := h.References.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("reference material"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	_ = h.Storage.Delete(r.Context(), mat.FilePath)

	if err := h.References.Delete(r.Context(), id); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// --- LUT Upload ---

type uploadLUTResponse struct {
	FilePath string `json:"file_path"`
	URL      string `json:"url"`
}

func (h *Handlers) UploadLUT(w http.ResponseWriter, r *http.Request) {
	projectID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project ID"))
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 10<<20)
	if err := r.ParseMultipartForm(10 << 20); err != nil {
		response.Error(w, models.NewBadRequestError("failed to parse multipart form: "+err.Error()))
		return
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		response.Error(w, models.NewBadRequestError("missing file field"))
		return
	}
	defer file.Close()

	ext := strings.ToLower(filepath.Ext(header.Filename))
	if ext != ".cube" {
		response.Error(w, models.NewValidationError("INVALID_FILE_TYPE", "only .cube LUT files are accepted"))
		return
	}

	relPath := fmt.Sprintf("projects/%s/luts/%s", projectID, header.Filename)

	if err := h.Storage.Save(r.Context(), relPath, file); err != nil {
		response.Error(w, &models.AppError{Code: "STORAGE_ERROR", Message: err.Error(), Status: 500})
		return
	}

	url, err := h.Storage.GetURL(r.Context(), relPath)
	if err != nil {
		url = "/media/" + relPath
	}

	response.Created(w, uploadLUTResponse{
		FilePath: relPath,
		URL:      url,
	})
}
