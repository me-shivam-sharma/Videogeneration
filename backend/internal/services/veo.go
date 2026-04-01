package services

import (
	"context"
	"fmt"
	"log"
	"time"

	"google.golang.org/genai"

	"github.com/shivamsharma/videogeneration/internal/models"
	"github.com/shivamsharma/videogeneration/internal/repository"
)

type VeoService struct {
	client      *genai.Client
	generations *repository.GenerationRepo
}

func NewVeoService(apiKey string, generations *repository.GenerationRepo) (*VeoService, error) {
	ctx := context.Background()
	client, err := genai.NewClient(ctx, &genai.ClientConfig{
		APIKey:  apiKey,
		Backend: genai.BackendGeminiAPI,
	})
	if err != nil {
		return nil, fmt.Errorf("failed to create Veo client: %w", err)
	}
	return &VeoService{client: client, generations: generations}, nil
}

func (s *VeoService) StartGeneration(gen *models.Generation, promptText string) {
	go func() {
		ctx := context.Background()

		gen.Status = models.GenerationStatusProcessing
		_ = s.generations.Update(ctx, gen)

		for {
			videoURL, err := s.generateVideo(ctx, promptText)
			if err == nil {
				gen.Status = models.GenerationStatusSuccess
				gen.VideoURL = &videoURL
				_ = s.generations.Update(ctx, gen)
				log.Printf("Veo generation completed for %s", gen.ID)
				return
			}

			log.Printf("Veo generation failed for %s (attempt %d): %v", gen.ID, gen.RetryCount+1, err)

			if gen.RetryCount < gen.MaxRetries {
				gen.RetryCount++
				errMsg := err.Error()
				gen.ErrorMessage = &errMsg
				_ = s.generations.Update(ctx, gen)

				// Exponential backoff: 5s * 3^(attempt-1)
				// attempt 1 → 5s, attempt 2 → 15s, attempt 3 → 45s
				backoff := 5 * time.Second
				for i := 1; i < gen.RetryCount; i++ {
					backoff *= 3
				}
				log.Printf("Retrying Veo generation for %s in %s (retry %d/%d)", gen.ID, backoff, gen.RetryCount, gen.MaxRetries)
				time.Sleep(backoff)
				continue
			}

			// All retries exhausted
			errMsg := err.Error()
			gen.Status = models.GenerationStatusFailed
			gen.ErrorMessage = &errMsg
			_ = s.generations.Update(ctx, gen)
			log.Printf("Veo generation permanently failed for %s after %d retries", gen.ID, gen.RetryCount)
			return
		}
	}()
}

func (s *VeoService) generateVideo(ctx context.Context, promptText string) (string, error) {
	config := &genai.GenerateVideosConfig{
		NumberOfVideos: 1,
	}

	// Try models in order: veo-3.0-generate-001 (stable), then veo-2.0-generate-001 (fallback)
	op, err := s.client.Models.GenerateVideos(ctx, "veo-3.0-generate-001", promptText, nil, config)
	if err != nil {
		return "", fmt.Errorf("failed to start Veo generation: %w", err)
	}

	// Poll until complete (up to 10 minutes)
	timeout := time.After(10 * time.Minute)
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-timeout:
			return "", fmt.Errorf("Veo generation timed out after 10 minutes")
		case <-ticker.C:
			op, err = s.client.Operations.GetVideosOperation(ctx, op, nil)
			if err != nil {
				return "", fmt.Errorf("failed to poll Veo operation: %w", err)
			}
			if op.Done {
				if op.Error != nil {
					return "", fmt.Errorf("Veo generation error: %v", op.Error)
				}
				if op.Response == nil || len(op.Response.GeneratedVideos) == 0 {
					return "", fmt.Errorf("Veo returned no videos")
				}
				video := op.Response.GeneratedVideos[0]
				if video.Video != nil && video.Video.URI != "" {
					return video.Video.URI, nil
				}
				return "", fmt.Errorf("Veo video has no URI")
			}
		case <-ctx.Done():
			return "", ctx.Err()
		}
	}
}
