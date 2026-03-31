package repository

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/models"
)

type PromptRepo struct {
	pool *pgxpool.Pool
}

func NewPromptRepo(pool *pgxpool.Pool) *PromptRepo {
	return &PromptRepo{pool: pool}
}

func (r *PromptRepo) Create(ctx context.Context, p *models.Prompt) (*models.Prompt, error) {
	err := r.pool.QueryRow(ctx,
		`INSERT INTO prompts (scene_id, prompt_text, camera_direction, lighting)
		 VALUES ($1, $2, $3, $4)
		 RETURNING id, scene_id, prompt_text, camera_direction, lighting, version, created_at`,
		p.SceneID, p.PromptText, p.CameraDirection, p.Lighting,
	).Scan(&p.ID, &p.SceneID, &p.PromptText, &p.CameraDirection, &p.Lighting, &p.Version, &p.CreatedAt)
	if err != nil {
		return nil, err
	}
	return p, nil
}

func (r *PromptRepo) GetByID(ctx context.Context, id uuid.UUID) (*models.Prompt, error) {
	p := &models.Prompt{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, scene_id, prompt_text, camera_direction, lighting, version, created_at
		 FROM prompts WHERE id = $1`, id,
	).Scan(&p.ID, &p.SceneID, &p.PromptText, &p.CameraDirection, &p.Lighting, &p.Version, &p.CreatedAt)
	if err != nil {
		return nil, err
	}
	return p, nil
}

func (r *PromptRepo) GetByScene(ctx context.Context, sceneID uuid.UUID) ([]models.Prompt, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT id, scene_id, prompt_text, camera_direction, lighting, version, created_at
		 FROM prompts WHERE scene_id = $1 ORDER BY version DESC`, sceneID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var prompts []models.Prompt
	for rows.Next() {
		var p models.Prompt
		if err := rows.Scan(&p.ID, &p.SceneID, &p.PromptText, &p.CameraDirection, &p.Lighting, &p.Version, &p.CreatedAt); err != nil {
			return nil, err
		}
		prompts = append(prompts, p)
	}
	return prompts, nil
}

func (r *PromptRepo) Update(ctx context.Context, p *models.Prompt) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE prompts SET prompt_text=$1, camera_direction=$2, lighting=$3 WHERE id=$4`,
		p.PromptText, p.CameraDirection, p.Lighting, p.ID)
	return err
}

func (r *PromptRepo) GetLatestByScene(ctx context.Context, sceneID uuid.UUID) (*models.Prompt, error) {
	p := &models.Prompt{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, scene_id, prompt_text, camera_direction, lighting, version, created_at
		 FROM prompts WHERE scene_id = $1 ORDER BY version DESC LIMIT 1`, sceneID,
	).Scan(&p.ID, &p.SceneID, &p.PromptText, &p.CameraDirection, &p.Lighting, &p.Version, &p.CreatedAt)
	if err != nil {
		return nil, err
	}
	return p, nil
}
