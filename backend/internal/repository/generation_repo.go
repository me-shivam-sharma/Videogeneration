package repository

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/models"
)

type GenerationRepo struct {
	pool *pgxpool.Pool
}

func NewGenerationRepo(pool *pgxpool.Pool) *GenerationRepo {
	return &GenerationRepo{pool: pool}
}

func (r *GenerationRepo) Create(ctx context.Context, g *models.Generation) (*models.Generation, error) {
	err := r.pool.QueryRow(ctx,
		`INSERT INTO generations (scene_id, prompt_id, max_retries)
		 VALUES ($1, $2, $3)
		 RETURNING id, scene_id, prompt_id, veo_operation_id, status, video_url, retry_count, max_retries, error_message, created_at, updated_at`,
		g.SceneID, g.PromptID, g.MaxRetries,
	).Scan(&g.ID, &g.SceneID, &g.PromptID, &g.VeoOperationID, &g.Status, &g.VideoURL, &g.RetryCount, &g.MaxRetries, &g.ErrorMessage, &g.CreatedAt, &g.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return g, nil
}

func (r *GenerationRepo) GetByID(ctx context.Context, id uuid.UUID) (*models.Generation, error) {
	g := &models.Generation{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, scene_id, prompt_id, veo_operation_id, status, video_url, retry_count, max_retries, error_message, created_at, updated_at
		 FROM generations WHERE id = $1`, id,
	).Scan(&g.ID, &g.SceneID, &g.PromptID, &g.VeoOperationID, &g.Status, &g.VideoURL, &g.RetryCount, &g.MaxRetries, &g.ErrorMessage, &g.CreatedAt, &g.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return g, nil
}

func (r *GenerationRepo) Update(ctx context.Context, g *models.Generation) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE generations SET veo_operation_id=$1, status=$2, video_url=$3, retry_count=$4, max_retries=$5, error_message=$6, updated_at=NOW()
		 WHERE id=$7`,
		g.VeoOperationID, g.Status, g.VideoURL, g.RetryCount, g.MaxRetries, g.ErrorMessage, g.ID)
	return err
}

func (r *GenerationRepo) ListByProject(ctx context.Context, projectID uuid.UUID) ([]models.Generation, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT g.id, g.scene_id, g.prompt_id, g.veo_operation_id, g.status, g.video_url, g.retry_count, g.max_retries, g.error_message, g.created_at, g.updated_at
		 FROM generations g
		 JOIN scenes s ON g.scene_id = s.id
		 WHERE s.project_id = $1
		 ORDER BY s.order_index, g.created_at DESC`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var gens []models.Generation
	for rows.Next() {
		var g models.Generation
		if err := rows.Scan(&g.ID, &g.SceneID, &g.PromptID, &g.VeoOperationID, &g.Status, &g.VideoURL, &g.RetryCount, &g.MaxRetries, &g.ErrorMessage, &g.CreatedAt, &g.UpdatedAt); err != nil {
			return nil, err
		}
		gens = append(gens, g)
	}
	return gens, nil
}
