package api

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shivamsharma/videogeneration/internal/models"
	"github.com/shivamsharma/videogeneration/internal/services"
	"github.com/shivamsharma/videogeneration/pkg/response"
)

// assembleRequest holds export settings submitted by the client.
type assembleRequest struct {
	Format       string `json:"format"`
	Resolution   string `json:"resolution"`
	AspectRatio  string `json:"aspect_ratio"`
	FrameRate    int    `json:"frame_rate"`
	Quality      int    `json:"quality"`
	SubtitleBurnIn bool `json:"subtitle_burn_in"`
}

// StartAssembly — POST /api/projects/{id}/assemble
// Creates an assembly record and kicks off a background render goroutine.
func (h *Handlers) StartAssembly(w http.ResponseWriter, r *http.Request) {
	projectID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project ID"))
		return
	}

	// Verify project exists.
	if _, err := h.Projects.GetByID(r.Context(), projectID); err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("project"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	var req assembleRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, models.NewBadRequestError("invalid JSON body"))
		return
	}

	// Apply defaults.
	if req.Format == "" {
		req.Format = "mp4"
	}
	if req.Resolution == "" {
		req.Resolution = "1080p"
	}
	if req.AspectRatio == "" {
		req.AspectRatio = "16:9"
	}
	if req.FrameRate == 0 {
		req.FrameRate = 24
	}
	if req.Quality == 0 {
		req.Quality = 18
	}

	settingsJSON, err := json.Marshal(req)
	if err != nil {
		response.Error(w, &models.AppError{Code: "INTERNAL_ERROR", Message: "failed to encode settings", Status: 500})
		return
	}

	assembly := &models.Assembly{
		ProjectID: projectID,
		Status:    models.AssemblyStatusPending,
		Settings:  json.RawMessage(settingsJSON),
	}
	if err := h.Assemblies.Create(r.Context(), assembly); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	// Kick off the render in the background.
	go h.runAssembly(assembly.ID, projectID, req)

	response.Created(w, assembly)
}

// runAssembly performs the actual FFmpeg render in a background goroutine.
func (h *Handlers) runAssembly(assemblyID, projectID uuid.UUID, req assembleRequest) {
	ctx := context.Background()

	// Mark as processing.
	assembly, err := h.Assemblies.GetByID(ctx, assemblyID)
	if err != nil {
		log.Printf("assembly %s: failed to fetch record: %v", assemblyID, err)
		return
	}
	assembly.Status = models.AssemblyStatusProcessing
	if err := h.Assemblies.Update(ctx, assembly); err != nil {
		log.Printf("assembly %s: failed to update status to processing: %v", assemblyID, err)
		return
	}

	failAssembly := func(msg string) {
		assembly.Status = models.AssemblyStatusFailed
		assembly.ErrorMessage = &msg
		if err := h.Assemblies.Update(ctx, assembly); err != nil {
			log.Printf("assembly %s: failed to persist failure: %v", assemblyID, err)
		}
	}

	// Fetch approved scenes ordered by order_index.
	allScenes, err := h.Scenes.ListByProject(ctx, projectID)
	if err != nil {
		failAssembly(fmt.Sprintf("failed to fetch scenes: %v", err))
		return
	}

	var approvedScenes []models.Scene
	for _, s := range allScenes {
		if s.Status == models.SceneStatusApproved {
			approvedScenes = append(approvedScenes, s)
		}
	}
	if len(approvedScenes) == 0 {
		failAssembly("no approved scenes found for project")
		return
	}

	// Fetch all project generations to build a scene→video map.
	allGens, err := h.Generations.ListByProject(ctx, projectID)
	if err != nil {
		failAssembly(fmt.Sprintf("failed to fetch generations: %v", err))
		return
	}

	// Index the most-recent successful generation per scene.
	latestGen := make(map[uuid.UUID]*models.Generation)
	for i := range allGens {
		g := &allGens[i]
		if g.Status == models.GenerationStatusSuccess && g.VideoURL != nil {
			if existing, ok := latestGen[g.SceneID]; !ok || g.CreatedAt.After(existing.CreatedAt) {
				latestGen[g.SceneID] = g
			}
		}
	}

	// Build SceneInput array.
	var sceneInputs []services.SceneInput
	var timings []services.SceneTimingInfo
	var currentTime float64

	for _, scene := range approvedScenes {
		gen, ok := latestGen[scene.ID]
		if !ok || gen.VideoURL == nil {
			failAssembly(fmt.Sprintf("scene %s has no approved video generation", scene.ID))
			return
		}

		videoPath := *gen.VideoURL
		// If the URL is not a remote HTTP(S) URL, treat it as a local path
		// relative to the storage root.
		if !strings.HasPrefix(videoPath, "http://") && !strings.HasPrefix(videoPath, "https://") {
			videoPath = filepath.Join(h.StoragePath, videoPath)
		}

		sceneInputs = append(sceneInputs, services.SceneInput{
			VideoPath:          videoPath,
			TransitionType:     scene.TransitionType,
			TransitionDuration: scene.TransitionDuration,
			ColorBrightness:    scene.ColorBrightness,
			ColorContrast:      scene.ColorContrast,
			ColorSaturation:    scene.ColorSaturation,
			ColorTemperature:   scene.ColorTemperature,
			LutFilePath:        scene.LutFilePath,
		})

		duration := float64(scene.DurationEstimate)
		if duration <= 0 {
			duration = 5.0
		}
		timings = append(timings, services.SceneTimingInfo{
			StartTime:     currentTime,
			EndTime:       currentTime + duration,
			VoiceoverText: scene.VoiceoverText,
		})
		currentTime += duration
	}

	// Fetch audio tracks.
	audioTracks, err := h.Audio.ListByProject(ctx, projectID)
	if err != nil {
		failAssembly(fmt.Sprintf("failed to fetch audio tracks: %v", err))
		return
	}

	var audioInputs []services.AudioInput
	for _, at := range audioTracks {
		audioPath := at.FilePath
		if !strings.HasPrefix(audioPath, "http://") && !strings.HasPrefix(audioPath, "https://") {
			audioPath = filepath.Join(h.StoragePath, audioPath)
		}
		audioInputs = append(audioInputs, services.AudioInput{
			FilePath:  audioPath,
			Volume:    at.Volume,
			FadeIn:    at.FadeIn,
			FadeOut:   at.FadeOut,
			StartTime: at.StartTime,
		})
	}

	// Generate SRT if subtitle burn-in is requested or any scene has voiceover.
	var srtPath string
	hasVoiceover := false
	for _, t := range timings {
		if strings.TrimSpace(t.VoiceoverText) != "" {
			hasVoiceover = true
			break
		}
	}

	if req.SubtitleBurnIn || hasVoiceover {
		srtContent := h.Subtitles.GenerateSRT(timings)
		if srtContent != "" {
			srtFile := filepath.Join(h.StoragePath, fmt.Sprintf("projects/%s/exports/%s.srt", projectID, assemblyID))
			if err := os.MkdirAll(filepath.Dir(srtFile), 0o755); err != nil {
				log.Printf("assembly %s: failed to create exports dir: %v", assemblyID, err)
			} else if err := os.WriteFile(srtFile, []byte(srtContent), 0o644); err != nil {
				log.Printf("assembly %s: failed to write SRT: %v", assemblyID, err)
			} else {
				srtPath = srtFile
			}
		}
	}

	// Determine output path.
	outputRelPath := fmt.Sprintf("projects/%s/exports/v%d.%s", projectID, assembly.Version, req.Format)
	outputAbsPath := filepath.Join(h.StoragePath, outputRelPath)

	if err := os.MkdirAll(filepath.Dir(outputAbsPath), 0o755); err != nil {
		failAssembly(fmt.Sprintf("failed to create output directory: %v", err))
		return
	}

	assemblyConfig := services.AssemblyConfig{
		Format:        req.Format,
		Resolution:    req.Resolution,
		AspectRatio:   req.AspectRatio,
		FrameRate:     req.FrameRate,
		Quality:       req.Quality,
		BurnSubtitles: req.SubtitleBurnIn && srtPath != "",
	}

	if err := h.Assembler.Assemble(ctx, sceneInputs, audioInputs, srtPath, assemblyConfig, outputAbsPath); err != nil {
		failAssembly(fmt.Sprintf("assembly failed: %v", err))
		return
	}

	// Mark completed.
	assembly.Status = models.AssemblyStatusCompleted
	assembly.OutputPath = &outputRelPath
	if err := h.Assemblies.Update(ctx, assembly); err != nil {
		log.Printf("assembly %s: failed to mark completed: %v", assemblyID, err)
	}
}

// GetAssemblyStatus — GET /api/assemblies/{id}/status
func (h *Handlers) GetAssemblyStatus(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid assembly ID"))
		return
	}

	assembly, err := h.Assemblies.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("assembly"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	response.JSON(w, http.StatusOK, assembly)
}

// DownloadAssembly — GET /api/assemblies/{id}/download
func (h *Handlers) DownloadAssembly(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid assembly ID"))
		return
	}

	assembly, err := h.Assemblies.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("assembly"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	if assembly.Status != models.AssemblyStatusCompleted {
		response.Error(w, models.NewBadRequestError("assembly is not completed"))
		return
	}
	if assembly.OutputPath == nil || *assembly.OutputPath == "" {
		response.Error(w, &models.AppError{Code: "NO_OUTPUT", Message: "assembly has no output file", Status: 500})
		return
	}

	absPath := filepath.Join(h.StoragePath, *assembly.OutputPath)
	if _, err := os.Stat(absPath); os.IsNotExist(err) {
		response.Error(w, &models.AppError{Code: "FILE_NOT_FOUND", Message: "output file not found on disk", Status: 404})
		return
	}

	filename := filepath.Base(absPath)
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filename))
	http.ServeFile(w, r, absPath)
}

// GetSubtitles — GET /api/assemblies/{id}/subtitles
// Generates and returns an SRT file for the assembly's project scenes.
func (h *Handlers) GetSubtitles(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid assembly ID"))
		return
	}

	assembly, err := h.Assemblies.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("assembly"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	scenes, err := h.Scenes.ListByProject(r.Context(), assembly.ProjectID)
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	var timings []services.SceneTimingInfo
	var currentTime float64
	for _, scene := range scenes {
		duration := float64(scene.DurationEstimate)
		if duration <= 0 {
			duration = 5.0
		}
		timings = append(timings, services.SceneTimingInfo{
			StartTime:     currentTime,
			EndTime:       currentTime + duration,
			VoiceoverText: scene.VoiceoverText,
		})
		currentTime += duration
	}

	srtContent := h.Subtitles.GenerateSRT(timings)

	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="assembly-%s.srt"`, id))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(srtContent))
}

// ListAssemblies — GET /api/projects/{id}/assemblies
func (h *Handlers) ListAssemblies(w http.ResponseWriter, r *http.Request) {
	projectID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid project ID"))
		return
	}

	assemblies, err := h.Assemblies.ListByProject(r.Context(), projectID)
	if err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}
	if assemblies == nil {
		assemblies = []models.Assembly{}
	}
	response.JSON(w, http.StatusOK, assemblies)
}

// DeleteAssembly — DELETE /api/assemblies/{id}
func (h *Handlers) DeleteAssembly(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, models.NewBadRequestError("invalid assembly ID"))
		return
	}

	assembly, err := h.Assemblies.GetByID(r.Context(), id)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, models.NewNotFoundError("assembly"))
			return
		}
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	// Remove the output file from storage if it exists.
	if assembly.OutputPath != nil && *assembly.OutputPath != "" {
		if err := h.Storage.Delete(r.Context(), *assembly.OutputPath); err != nil {
			// Log but don't block the delete if the file is already gone.
			log.Printf("assembly %s: failed to delete output file %s: %v", id, *assembly.OutputPath, err)
		}
	}

	if err := h.Assemblies.Delete(r.Context(), id); err != nil {
		response.Error(w, &models.AppError{Code: "DB_ERROR", Message: err.Error(), Status: 500})
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
