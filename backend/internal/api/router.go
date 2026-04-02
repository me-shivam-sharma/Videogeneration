package api

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/cors"
	"github.com/shivamsharma/videogeneration/internal/config"
)

func NewRouter(cfg *config.Config, h *Handlers) *chi.Mux {
	r := chi.NewRouter()

	r.Use(cors.Handler(cors.Options{
		AllowedOrigins: []string{cfg.AllowedOrigins},
		AllowedMethods: []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowedHeaders: []string{"Content-Type", "Authorization"},
		MaxAge:         86400,
	}))
	r.Use(Logger)

	// Serve uploaded media files outside the /api group.
	r.Handle("/media/*", http.StripPrefix("/media/", http.FileServer(http.Dir(cfg.StoragePath))))

	r.Route("/api", func(r chi.Router) {
		r.Get("/settings", h.GetSettings)
		r.Put("/settings", h.UpdateSettings)

		r.Post("/projects", h.CreateProject)
		r.Get("/projects", h.ListProjects)
		r.Get("/projects/{id}", h.GetProject)
		r.Put("/projects/{id}", h.UpdateProject)

		r.Post("/projects/{id}/analyze", h.AnalyzeStory)
		r.Post("/projects/{id}/segment", h.SegmentStory)

		r.Get("/projects/{id}/scenes", h.ListScenes)
		r.Put("/projects/{id}/scenes/reorder", h.ReorderScenes)
		r.Put("/scenes/{id}", h.UpdateScene)
		r.Post("/scenes/{id}/split", h.SplitScene)
		r.Post("/scenes/{id}/merge", h.MergeScene)

		r.Post("/scenes/{id}/generate-prompt", h.GeneratePrompt)
		r.Get("/scenes/{id}/prompts", h.ListPromptsByScene)
		r.Put("/prompts/{id}", h.UpdatePrompt)

		r.Post("/prompts/{id}/generate-video", h.GenerateVideo)
		r.Get("/generations/{id}/status", h.GetGenerationStatus)
		r.Get("/projects/{id}/generation-status", h.GetProjectGenerationStatus)
		r.Post("/generations/{id}/approve", h.ApproveGeneration)
		r.Post("/generations/{id}/reject", h.RejectGeneration)
		r.Get("/generations/{id}/video", h.ProxyVideo)

		r.Post("/projects/{id}/characters", h.CreateCharacter)
		r.Get("/projects/{id}/characters", h.ListCharacters)
		r.Get("/characters/{id}", h.GetCharacter)
		r.Put("/characters/{id}", h.UpdateCharacter)
		r.Delete("/characters/{id}", h.DeleteCharacter)
		r.Put("/scenes/{id}/characters", h.SetSceneCharacters)

		r.Get("/prompt-templates", h.ListTemplates)
		r.Post("/projects/{id}/prompt-templates", h.CreateTemplate)
		r.Put("/prompt-templates/{id}", h.UpdateTemplate)
		r.Delete("/prompt-templates/{id}", h.DeleteTemplate)

		r.Post("/projects/{id}/audio", h.UploadAudio)
		r.Get("/projects/{id}/audio", h.ListAudio)
		r.Put("/audio/{id}", h.UpdateAudio)
		r.Delete("/audio/{id}", h.DeleteAudio)

		r.Post("/projects/{id}/references", h.UploadReference)
		r.Get("/projects/{id}/references", h.ListReferences)
		r.Delete("/references/{id}", h.DeleteReference)

		r.Post("/projects/{id}/luts", h.UploadLUT)

		r.Post("/projects/{id}/assemble", h.StartAssembly)
		r.Get("/projects/{id}/assemblies", h.ListAssemblies)
		r.Get("/assemblies/{id}/status", h.GetAssemblyStatus)
		r.Get("/assemblies/{id}/download", h.DownloadAssembly)
		r.Get("/assemblies/{id}/subtitles", h.GetSubtitles)
		r.Delete("/assemblies/{id}", h.DeleteAssembly)

		r.Get("/projects/{id}/timeline", h.GetTimeline)
		r.Put("/projects/{id}/timeline", h.SaveTimeline)
		r.Get("/projects/{id}/timeline/versions", h.ListTimelineVersions)
		r.Get("/projects/{id}/timeline/versions/{version}", h.GetTimelineVersion)
		r.Get("/projects/{id}/export-edl", h.ExportEDL)
		r.Post("/projects/{id}/import-edl", h.ImportEDL)
	})

	return r
}
