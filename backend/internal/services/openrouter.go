package services

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
)

const openRouterBaseURL = "https://openrouter.ai/api/v1"

// OpenRouterService calls the OpenRouter API (OpenAI-compatible).
type OpenRouterService struct {
	apiKey string
	model  string
	client *http.Client
}

func NewOpenRouterService(apiKey, model string) (*OpenRouterService, error) {
	if apiKey == "" {
		return nil, fmt.Errorf("OPENROUTER_API_KEY is required")
	}
	if model == "" {
		model = "anthropic/claude-3.5-sonnet"
	}
	return &OpenRouterService{
		apiKey: apiKey,
		model:  model,
		client: &http.Client{},
	}, nil
}

// --- OpenAI-compatible request/response types ---

type orMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type orRequest struct {
	Model    string      `json:"model"`
	Messages []orMessage `json:"messages"`
}

type orResponse struct {
	Choices []struct {
		Message orMessage `json:"message"`
	} `json:"choices"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error,omitempty"`
}

func (s *OpenRouterService) complete(ctx context.Context, prompt string) (string, error) {
	body, _ := json.Marshal(orRequest{
		Model:    s.model,
		Messages: []orMessage{{Role: "user", Content: prompt}},
	})

	req, err := http.NewRequestWithContext(ctx, "POST", openRouterBaseURL+"/chat/completions", bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+s.apiKey)
	req.Header.Set("Content-Type", "application/json")

	resp, err := s.client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", err
	}

	var orResp orResponse
	if err := json.Unmarshal(data, &orResp); err != nil {
		return "", fmt.Errorf("failed to parse OpenRouter response: %w", err)
	}
	if orResp.Error != nil {
		return "", fmt.Errorf("OpenRouter error: %s", orResp.Error.Message)
	}
	if len(orResp.Choices) == 0 {
		return "", fmt.Errorf("OpenRouter returned no choices")
	}
	return orResp.Choices[0].Message.Content, nil
}

func (s *OpenRouterService) AnalyzeStory(ctx context.Context, storyText string) (*StoryAnalysis, error) {
	prompt := fmt.Sprintf(`Analyze this story for video generation suitability. Return JSON only, no markdown.
{"is_valid": bool, "quality": "low|medium|high", "suggestions": ["..."], "estimated_scene_count": int}

Story:
%s`, storyText)

	text, err := s.complete(ctx, prompt)
	if err != nil {
		return nil, err
	}
	var out StoryAnalysis
	if err := json.Unmarshal([]byte(stripMarkdown(text)), &out); err != nil {
		return nil, fmt.Errorf("failed to parse AI response: %w", err)
	}
	return &out, nil
}

func (s *OpenRouterService) SegmentStory(ctx context.Context, storyText string) ([]SceneSegment, error) {
	prompt := fmt.Sprintf(`Break this story into video scenes. Return a JSON array only, no markdown.
Each scene: {"title": "...", "description": "...", "duration_estimate": seconds, "voiceover_text": "..."}

Story:
%s`, storyText)

	text, err := s.complete(ctx, prompt)
	if err != nil {
		return nil, err
	}
	var out []SceneSegment
	if err := json.Unmarshal([]byte(stripMarkdown(text)), &out); err != nil {
		return nil, fmt.Errorf("failed to parse AI response: %w", err)
	}
	return out, nil
}

func (s *OpenRouterService) GenerateVeoPrompt(ctx context.Context, promptCtx PromptContext) (*GeneratedPrompt, error) {
	style := "cinematic"
	if promptCtx.Project.VisualStyle != "" {
		style = promptCtx.Project.VisualStyle
	}

	var sb strings.Builder
	sb.WriteString(`Generate a Veo 3 video generation prompt for this scene. Return JSON only, no markdown.
{"prompt_text": "detailed visual prompt", "camera_direction": "camera movements", "lighting": "lighting setup"}

`)

	if len(promptCtx.Characters) > 0 {
		sb.WriteString("CHARACTERS IN THIS SCENE:\n")
		for _, c := range promptCtx.Characters {
			line := fmt.Sprintf("- %s: %s, wearing %s, %s %s.", c.Name, c.PhysicalDescription, c.Clothing, c.Age, c.Gender)
			if c.DistinguishingFeatures != "" {
				line += " " + c.DistinguishingFeatures
			}
			sb.WriteString(line + "\n")
		}
		sb.WriteString("\n")
	}

	if promptCtx.PreviousPrompt != nil {
		sb.WriteString("PREVIOUS SCENE VISUAL:\n")
		sb.WriteString(*promptCtx.PreviousPrompt + "\n")
		sb.WriteString("Maintain visual continuity with the above.\n\n")
	}

	if len(promptCtx.Templates) > 0 {
		sb.WriteString("AVAILABLE PROMPT PATTERNS (select and adapt the most appropriate):\n")
		for _, t := range promptCtx.Templates {
			sb.WriteString(fmt.Sprintf("- [%s] %s: %s\n", t.Category, t.Name, t.TemplateText))
		}
		sb.WriteString("\n")
	}

	if promptCtx.Project.FilmType != "" {
		sb.WriteString(fmt.Sprintf("Film type: %s\n", promptCtx.Project.FilmType))
	}
	sb.WriteString(fmt.Sprintf("Visual style: %s\n", style))
	sb.WriteString(fmt.Sprintf("Scene title: %s\n", promptCtx.Scene.Title))
	sb.WriteString(fmt.Sprintf("Scene description: %s\n", promptCtx.Scene.Description))
	sb.WriteString(fmt.Sprintf("Voiceover: %s", promptCtx.Scene.VoiceoverText))

	text, err := s.complete(ctx, sb.String())
	if err != nil {
		return nil, err
	}
	var out GeneratedPrompt
	if err := json.Unmarshal([]byte(stripMarkdown(text)), &out); err != nil {
		return nil, fmt.Errorf("failed to parse AI response: %w", err)
	}
	return &out, nil
}

