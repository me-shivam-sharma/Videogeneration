package repository

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/models"
)

type ProjectRepo struct {
	pool *pgxpool.Pool
}

func NewProjectRepo(pool *pgxpool.Pool) *ProjectRepo {
	return &ProjectRepo{pool: pool}
}

func (r *ProjectRepo) Create(ctx context.Context, title, storyText string) (*models.Project, error) {
	p := &models.Project{}
	err := r.pool.QueryRow(ctx,
		`INSERT INTO projects (title, story_text) VALUES ($1, $2)
		 RETURNING id, title, story_text, film_type, duration_target, visual_style, resolution, status, created_at, updated_at`,
		title, storyText,
	).Scan(&p.ID, &p.Title, &p.StoryText, &p.FilmType, &p.DurationTarget, &p.VisualStyle, &p.Resolution, &p.Status, &p.CreatedAt, &p.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return p, nil
}

func (r *ProjectRepo) GetByID(ctx context.Context, id uuid.UUID) (*models.Project, error) {
	p := &models.Project{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, title, story_text, film_type, duration_target, visual_style, resolution, status, created_at, updated_at
		 FROM projects WHERE id = $1`, id,
	).Scan(&p.ID, &p.Title, &p.StoryText, &p.FilmType, &p.DurationTarget, &p.VisualStyle, &p.Resolution, &p.Status, &p.CreatedAt, &p.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return p, nil
}

func (r *ProjectRepo) List(ctx context.Context) ([]models.Project, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT id, title, story_text, film_type, duration_target, visual_style, resolution, status, created_at, updated_at
		 FROM projects ORDER BY created_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var projects []models.Project
	for rows.Next() {
		var p models.Project
		if err := rows.Scan(&p.ID, &p.Title, &p.StoryText, &p.FilmType, &p.DurationTarget, &p.VisualStyle, &p.Resolution, &p.Status, &p.CreatedAt, &p.UpdatedAt); err != nil {
			return nil, err
		}
		projects = append(projects, p)
	}
	return projects, nil
}

func (r *ProjectRepo) Update(ctx context.Context, p *models.Project) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE projects SET title=$1, story_text=$2, film_type=$3, duration_target=$4, visual_style=$5, resolution=$6, status=$7, updated_at=NOW()
		 WHERE id=$8`,
		p.Title, p.StoryText, p.FilmType, p.DurationTarget, p.VisualStyle, p.Resolution, p.Status, p.ID)
	return err
}

func (r *ProjectRepo) Delete(ctx context.Context, id uuid.UUID) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM projects WHERE id = $1`, id)
	return err
}
