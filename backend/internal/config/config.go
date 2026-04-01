package config

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"os"

	secretmanager "cloud.google.com/go/secretmanager/apiv1"
	"cloud.google.com/go/secretmanager/apiv1/secretmanagerpb"
	"github.com/joho/godotenv"
)

type Config struct {
	DatabaseURL      string
	GeminiAPIKey     string
	Veo3APIKey       string
	AIProvider       string // "gemini" | "openrouter"
	OpenRouterAPIKey string
	OpenRouterModel  string
	Port             string
	Environment      string
	AllowedOrigins   string
	StoragePath      string
}

func Load() (*Config, error) {
	// Always try to load a local .env first (no-op if file absent).
	_ = godotenv.Load()

	// Resolve GCP project ID — accept either variable name.
	projectID := firstNonEmpty(
		os.Getenv("GCP_PROJECT"),
		os.Getenv("GOOGLE_CLOUD_PROJECT"),
	)

	masterSecretID := os.Getenv("MASTER_SECRET_ID")
	masterSecretVersion := firstNonEmpty(os.Getenv("MASTER_SECRET_VERSION"), "latest")

	secrets := map[string]string{}

	if projectID != "" && masterSecretID != "" {
		log.Printf("Loading secrets from Secret Manager: project=%s secret=%s version=%s",
			projectID, masterSecretID, masterSecretVersion)

		var err error
		secrets, err = loadMasterSecret(projectID, masterSecretID, masterSecretVersion)
		if err != nil {
			return nil, fmt.Errorf("secret manager: %w", err)
		}
	} else {
		log.Println("GCP_PROJECT or MASTER_SECRET_ID not set — using local environment variables")
	}

	// Helper: prefer Secret Manager value, fall back to env var.
	get := func(key string) string {
		if v, ok := secrets[key]; ok && v != "" {
			return v
		}
		return os.Getenv(key)
	}

	cfg := &Config{
		DatabaseURL:      get("DATABASE_URL"),
		GeminiAPIKey:     get("GEMINI_API_KEY"),
		Veo3APIKey:       get("VEO3_API_KEY"),
		AIProvider:       get("AI_PROVIDER"),
		OpenRouterAPIKey: get("OPENROUTER_API_KEY"),
		OpenRouterModel:  get("OPENROUTER_MODEL"),
		Port:             os.Getenv("PORT"),
		Environment:      os.Getenv("ENVIRONMENT"),
		AllowedOrigins:   get("ALLOWED_ORIGINS"),
		StoragePath:      os.Getenv("STORAGE_PATH"),
	}

	if cfg.DatabaseURL == "" {
		return nil, fmt.Errorf("DATABASE_URL is required")
	}

	// Auto-detect provider if not explicitly set.
	if cfg.AIProvider == "" {
		if cfg.OpenRouterAPIKey != "" {
			cfg.AIProvider = "openrouter"
		} else {
			cfg.AIProvider = "gemini"
		}
	}

	// Validate that the selected provider has its key.
	switch cfg.AIProvider {
	case "openrouter":
		if cfg.OpenRouterAPIKey == "" {
			return nil, fmt.Errorf("OPENROUTER_API_KEY is required when AI_PROVIDER=openrouter")
		}
	default:
		cfg.AIProvider = "gemini"
		if cfg.GeminiAPIKey == "" {
			return nil, fmt.Errorf("GEMINI_API_KEY is required when AI_PROVIDER=gemini")
		}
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
	if cfg.StoragePath == "" {
		cfg.StoragePath = "./media"
	}

	log.Printf("AI provider: %s", cfg.AIProvider)
	return cfg, nil
}

// loadMasterSecret fetches a single secret from GCP Secret Manager.
//
// It supports two formats for the secret value:
//
//  1. JSON object (recommended for multiple keys):
//     {"GEMINI_API_KEY": "...", "DATABASE_URL": "...", ...}
//
//  2. Raw string (single API key) — treated as GEMINI_API_KEY directly:
//     AIzaSy...
func loadMasterSecret(projectID, secretID, version string) (map[string]string, error) {
	ctx := context.Background()

	client, err := secretmanager.NewClient(ctx)
	if err != nil {
		return nil, fmt.Errorf("create client: %w", err)
	}
	defer client.Close()

	name := fmt.Sprintf("projects/%s/secrets/%s/versions/%s", projectID, secretID, version)

	resp, err := client.AccessSecretVersion(ctx, &secretmanagerpb.AccessSecretVersionRequest{
		Name: name,
	})
	if err != nil {
		return nil, fmt.Errorf("access secret %s: %w", name, err)
	}

	payload := resp.Payload.Data

	// Try JSON first.
	var secrets map[string]string
	if err := json.Unmarshal(payload, &secrets); err == nil {
		log.Printf("Secret Manager: loaded %d keys from %s (JSON format)", len(secrets), secretID)
		return secrets, nil
	}

	// Fall back: treat the raw value as the Gemini API key.
	rawKey := string(payload)
	log.Printf("Secret Manager: loaded %s as raw GEMINI_API_KEY", secretID)
	return map[string]string{
		"GEMINI_API_KEY": rawKey,
		"VEO3_API_KEY":   rawKey,
	}, nil
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if v != "" {
			return v
		}
	}
	return ""
}
