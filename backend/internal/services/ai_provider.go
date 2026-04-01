package services

import (
	"context"
	"strings"
)

// AIProvider is the common interface implemented by both GeminiService and OpenRouterService.
type AIProvider interface {
	AnalyzeStory(ctx context.Context, storyText string) (*StoryAnalysis, error)
	SegmentStory(ctx context.Context, storyText string) ([]SceneSegment, error)
	GenerateVeoPrompt(ctx context.Context, promptCtx PromptContext) (*GeneratedPrompt, error)
}

// --- Shared response types ---

type StoryAnalysis struct {
	IsValid     bool     `json:"is_valid"`
	Quality     string   `json:"quality"`
	Suggestions []string `json:"suggestions"`
	SceneCount  int      `json:"estimated_scene_count"`
}

type SceneSegment struct {
	Title            string `json:"title"`
	Description      string `json:"description"`
	DurationEstimate int    `json:"duration_estimate"`
	VoiceoverText    string `json:"voiceover_text"`
}

type GeneratedPrompt struct {
	PromptText      string `json:"prompt_text"`
	CameraDirection string `json:"camera_direction"`
	Lighting        string `json:"lighting"`
}

// TemplateContext carries a prompt template for use in generation.
type TemplateContext struct {
	Category     string
	Name         string
	TemplateText string
}

// PromptContext holds all context needed to generate a rich Veo 3 prompt.
type PromptContext struct {
	Scene             SceneSegment
	Project           ProjectContext
	Characters        []CharacterContext
	PreviousPrompt    *string
	ContinuitySummary *string
	Templates         []TemplateContext
}

// ProjectContext carries film configuration fields from models.Project.
type ProjectContext struct {
	FilmType    string
	VisualStyle string
	Resolution  string
}

// CharacterContext carries character profile fields used in prompt generation.
type CharacterContext struct {
	Name                   string
	Age                    string
	Gender                 string
	PhysicalDescription    string
	Clothing               string
	DistinguishingFeatures string
}

// stripMarkdown removes markdown code fences that LLMs sometimes wrap JSON in.
// e.g. ```json\n{...}\n``` → {...}
func stripMarkdown(s string) string {
	s = strings.TrimSpace(s)
	if strings.HasPrefix(s, "```") {
		// Drop the opening fence line (```json or ```)
		if idx := strings.Index(s, "\n"); idx != -1 {
			s = s[idx+1:]
		}
		// Drop the closing fence
		if i := strings.LastIndex(s, "```"); i != -1 {
			s = s[:i]
		}
		s = strings.TrimSpace(s)
	}
	return s
}

