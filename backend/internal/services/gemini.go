package services

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"google.golang.org/genai"
)

// GeminiService implements AIProvider using the Google Gemini API.
type GeminiService struct {
	client *genai.Client
	model  string
}

func NewGeminiService(apiKey string) (*GeminiService, error) {
	ctx := context.Background()
	client, err := genai.NewClient(ctx, &genai.ClientConfig{
		APIKey:  apiKey,
		Backend: genai.BackendGeminiAPI,
	})
	if err != nil {
		return nil, fmt.Errorf("failed to create Gemini client: %w", err)
	}
	return &GeminiService{client: client, model: "gemini-2.5-flash"}, nil
}

func (s *GeminiService) AnalyzeStory(ctx context.Context, storyText string) (*StoryAnalysis, error) {
	prompt := fmt.Sprintf(`Analyze this story for video generation suitability. Return JSON only, no markdown.
{
  "is_valid": bool,
  "quality": "low|medium|high",
  "suggestions": ["suggestion1", ...],
  "estimated_scene_count": int
}

Story:
%s`, storyText)

	result, err := s.client.Models.GenerateContent(ctx, s.model, genai.Text(prompt), nil)
	if err != nil {
		return nil, err
	}

	text := stripMarkdown(result.Text())
	var analysis StoryAnalysis
	if err := json.Unmarshal([]byte(text), &analysis); err != nil {
		return nil, fmt.Errorf("failed to parse Gemini response: %w", err)
	}
	return &analysis, nil
}

func (s *GeminiService) SegmentStory(ctx context.Context, storyText string) ([]SceneSegment, error) {
	prompt := fmt.Sprintf(`Break this story into video scenes. Return a JSON array only, no markdown.
Each scene: {"title": "...", "description": "...", "duration_estimate": seconds, "voiceover_text": "..."}

Story:
%s`, storyText)

	result, err := s.client.Models.GenerateContent(ctx, s.model, genai.Text(prompt), nil)
	if err != nil {
		return nil, err
	}

	text := stripMarkdown(result.Text())
	var segments []SceneSegment
	if err := json.Unmarshal([]byte(text), &segments); err != nil {
		return nil, fmt.Errorf("failed to parse Gemini response: %w", err)
	}
	return segments, nil
}

func (s *GeminiService) GenerateVeoPrompt(ctx context.Context, promptCtx PromptContext) (*GeneratedPrompt, error) {
	style := "cinematic"
	if promptCtx.Project.VisualStyle != "" {
		style = promptCtx.Project.VisualStyle
	}

	var sb strings.Builder
	sb.WriteString(`Generate a Veo 3 video generation prompt for this scene. Return JSON only, no markdown.
{"prompt_text": "detailed visual prompt for Veo 3", "camera_direction": "camera movements", "lighting": "lighting setup"}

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

	result, err := s.client.Models.GenerateContent(ctx, s.model, genai.Text(sb.String()), nil)
	if err != nil {
		return nil, err
	}

	text := stripMarkdown(result.Text())
	var generated GeneratedPrompt
	if err := json.Unmarshal([]byte(text), &generated); err != nil {
		return nil, fmt.Errorf("failed to parse Gemini response: %w", err)
	}
	return &generated, nil
}
