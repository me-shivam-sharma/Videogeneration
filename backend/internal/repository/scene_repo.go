package repository

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/models"
)

type SceneRepo struct {
	pool *pgxpool.Pool
}

func NewSceneRepo(pool *pgxpool.Pool) *SceneRepo {
	return &SceneRepo{pool: pool}
}

func (r *SceneRepo) Create(ctx context.Context, s *models.Scene) (*models.Scene, error) {
	err := r.pool.QueryRow(ctx,
		`INSERT INTO scenes (project_id, order_index, title, description, duration_estimate, voiceover_text)
		 VALUES ($1, $2, $3, $4, $5, $6)
		 RETURNING id, project_id, order_index, title, description, duration_estimate, voiceover_text, status, created_at, updated_at`,
		s.ProjectID, s.OrderIndex, s.Title, s.Description, s.DurationEstimate, s.VoiceoverText,
	).Scan(&s.ID, &s.ProjectID, &s.OrderIndex, &s.Title, &s.Description, &s.DurationEstimate, &s.VoiceoverText, &s.Status, &s.CreatedAt, &s.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return s, nil
}

func (r *SceneRepo) GetByID(ctx context.Context, id uuid.UUID) (*models.Scene, error) {
	s := &models.Scene{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, project_id, order_index, title, description, duration_estimate, voiceover_text, status, created_at, updated_at
		 FROM scenes WHERE id = $1`, id,
	).Scan(&s.ID, &s.ProjectID, &s.OrderIndex, &s.Title, &s.Description, &s.DurationEstimate, &s.VoiceoverText, &s.Status, &s.CreatedAt, &s.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return s, nil
}

func (r *SceneRepo) ListByProject(ctx context.Context, projectID uuid.UUID) ([]models.Scene, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT id, project_id, order_index, title, description, duration_estimate, voiceover_text, status, created_at, updated_at
		 FROM scenes WHERE project_id = $1 ORDER BY order_index`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var scenes []models.Scene
	for rows.Next() {
		var s models.Scene
		if err := rows.Scan(&s.ID, &s.ProjectID, &s.OrderIndex, &s.Title, &s.Description, &s.DurationEstimate, &s.VoiceoverText, &s.Status, &s.CreatedAt, &s.UpdatedAt); err != nil {
			return nil, err
		}
		scenes = append(scenes, s)
	}
	return scenes, nil
}

func (r *SceneRepo) Update(ctx context.Context, s *models.Scene) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE scenes SET order_index=$1, title=$2, description=$3, duration_estimate=$4, voiceover_text=$5, status=$6, updated_at=NOW()
		 WHERE id=$7`,
		s.OrderIndex, s.Title, s.Description, s.DurationEstimate, s.VoiceoverText, s.Status, s.ID)
	return err
}

func (r *SceneRepo) DeleteByProject(ctx context.Context, projectID uuid.UUID) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM scenes WHERE project_id = $1`, projectID)
	return err
}
