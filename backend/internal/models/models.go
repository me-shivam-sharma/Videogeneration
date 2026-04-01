package models

import (
	"time"

	"github.com/google/uuid"
)

type Project struct {
	ID             uuid.UUID `json:"id"`
	Title          string    `json:"title"`
	StoryText      string    `json:"story_text"`
	FilmType       *string   `json:"film_type,omitempty"`
	DurationTarget *int      `json:"duration_target,omitempty"`
	VisualStyle    *string   `json:"visual_style,omitempty"`
	Resolution     *string   `json:"resolution,omitempty"`
	Status         string    `json:"status"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

type Scene struct {
	ID               uuid.UUID `json:"id"`
	ProjectID        uuid.UUID `json:"project_id"`
	OrderIndex       int       `json:"order_index"`
	Title            string    `json:"title"`
	Description      string    `json:"description"`
	DurationEstimate int       `json:"duration_estimate"`
	VoiceoverText    string    `json:"voiceover_text,omitempty"`
	Status           string    `json:"status"`
	CreatedAt        time.Time `json:"created_at"`
	UpdatedAt        time.Time `json:"updated_at"`
}

type Prompt struct {
	ID              uuid.UUID `json:"id"`
	SceneID         uuid.UUID `json:"scene_id"`
	PromptText      string    `json:"prompt_text"`
	CameraDirection string    `json:"camera_direction,omitempty"`
	Lighting        string    `json:"lighting,omitempty"`
	Version         int       `json:"version"`
	CreatedAt       time.Time `json:"created_at"`
}

type Generation struct {
	ID             uuid.UUID `json:"id"`
	SceneID        uuid.UUID `json:"scene_id"`
	PromptID       uuid.UUID `json:"prompt_id"`
	VeoOperationID *string   `json:"veo_operation_id,omitempty"`
	Status         string    `json:"status"`
	VideoURL       *string   `json:"video_url,omitempty"`
	RetryCount     int       `json:"retry_count"`
	MaxRetries     int       `json:"max_retries"`
	ErrorMessage   *string   `json:"error_message,omitempty"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

type Character struct {
	ID                     uuid.UUID `json:"id"`
	ProjectID              uuid.UUID `json:"project_id"`
	Name                   string    `json:"name"`
	Age                    *string   `json:"age,omitempty"`
	Gender                 *string   `json:"gender,omitempty"`
	PhysicalDescription    *string   `json:"physical_description,omitempty"`
	Clothing               *string   `json:"clothing,omitempty"`
	DistinguishingFeatures *string   `json:"distinguishing_features,omitempty"`
	PersonalityNotes       *string   `json:"personality_notes,omitempty"`
	CreatedAt              time.Time `json:"created_at"`
	UpdatedAt              time.Time `json:"updated_at"`
}

type PromptTemplate struct {
	ID           string    `json:"id"`
	Category     string    `json:"category"`
	Name         string    `json:"name"`
	TemplateText string    `json:"template_text"`
	Tags         []string  `json:"tags"`
	IsBuiltin    bool      `json:"is_builtin"`
	ProjectID    *string   `json:"project_id,omitempty"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

const (
	ProjectStatusDraft      = "draft"
	ProjectStatusGenerating = "generating"
	ProjectStatusCompleted  = "completed"

	SceneStatusPending    = "pending"
	SceneStatusApproved   = "approved"
	SceneStatusGenerating = "generating"
	SceneStatusCompleted  = "completed"

	GenerationStatusQueued     = "queued"
	GenerationStatusProcessing = "processing"
	GenerationStatusSuccess    = "success"
	GenerationStatusFailed     = "failed"
)
