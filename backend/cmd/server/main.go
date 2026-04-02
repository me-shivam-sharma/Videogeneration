package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/shivamsharma/videogeneration/internal/api"
	"github.com/shivamsharma/videogeneration/internal/config"
	"github.com/shivamsharma/videogeneration/internal/repository"
	"github.com/shivamsharma/videogeneration/internal/services"
	"github.com/shivamsharma/videogeneration/internal/storage"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("Failed to load config: %v", err)
	}

	ctx := context.Background()
	pool, err := pgxpool.New(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("Failed to connect to database: %v", err)
	}
	defer pool.Close()

	if err := pool.Ping(ctx); err != nil {
		log.Fatalf("Failed to ping database: %v", err)
	}
	log.Println("Connected to database")

	// Select AI provider based on configuration.
	var aiProvider services.AIProvider
	switch cfg.AIProvider {
	case "openrouter":
		svc, err := services.NewOpenRouterService(cfg.OpenRouterAPIKey, cfg.OpenRouterModel)
		if err != nil {
			log.Fatalf("Failed to init OpenRouter service: %v", err)
		}
		aiProvider = svc
		log.Printf("Using OpenRouter model: %s", cfg.OpenRouterModel)
	default:
		svc, err := services.NewGeminiService(cfg.GeminiAPIKey)
		if err != nil {
			log.Fatalf("Failed to init Gemini service: %v", err)
		}
		aiProvider = svc
	}

	genRepo := repository.NewGenerationRepo(pool)

	veo, err := services.NewVeoService(cfg.GeminiAPIKey, genRepo)
	if err != nil {
		log.Fatalf("Failed to init Veo service: %v", err)
	}

	characterRepo := repository.NewCharacterRepo(pool)
	templateRepo := repository.NewTemplateRepo(pool)
	audioRepo := repository.NewAudioRepo(pool)
	referenceRepo := repository.NewReferenceRepo(pool)
	assemblyRepo := repository.NewAssemblyRepo(pool)
	timelineRepo := repository.NewTimelineRepo(pool)
	store := storage.NewLocalStorage(cfg.StoragePath)
	assemblerSvc := services.NewAssemblerService(cfg.StoragePath)
	subtitleSvc := services.NewSubtitleService()

	handlers := &api.Handlers{
		Projects:    repository.NewProjectRepo(pool),
		Scenes:      repository.NewSceneRepo(pool),
		Prompts:     repository.NewPromptRepo(pool),
		Generations: genRepo,
		Characters:  characterRepo,
		Templates:   templateRepo,
		Audio:       audioRepo,
		References:  referenceRepo,
		Assemblies:  assemblyRepo,
		Timelines:   timelineRepo,
		AI:          aiProvider,
		Veo:         veo,
		Assembler:   assemblerSvc,
		Subtitles:   subtitleSvc,
		Storage:          store,
		StoragePath:      cfg.StoragePath,
		GeminiAPIKey:     cfg.GeminiAPIKey,
		LLMProvider:      cfg.AIProvider,
		OpenRouterAPIKey: cfg.OpenRouterAPIKey,
		OpenRouterModel:  cfg.OpenRouterModel,
		VeoAPIKey:        cfg.GeminiAPIKey, // default: same key for Veo
	}

	router := api.NewRouter(cfg, handlers)

	srv := &http.Server{
		Addr:         ":" + cfg.Port,
		Handler:      router,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 60 * time.Second,
		IdleTimeout:  120 * time.Second,
	}

	go func() {
		log.Printf("Server starting on :%s", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("Server failed: %v", err)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit
	log.Println("Shutting down server...")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Fatalf("Server shutdown failed: %v", err)
	}
	log.Println("Server stopped")
}
