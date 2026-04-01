package repository

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/models"
)

type AssemblyRepo struct {
	pool *pgxpool.Pool
}

func NewAssemblyRepo(pool *pgxpool.Pool) *AssemblyRepo {
	return &AssemblyRepo{pool: pool}
}

func (r *AssemblyRepo) Create(ctx context.Context, a *models.Assembly) error {
	return r.pool.QueryRow(ctx,
		`INSERT INTO assemblies (project_id, version, status, settings)
		 VALUES ($1, (SELECT COALESCE(MAX(version), 0) + 1 FROM assemblies WHERE project_id = $1), $2, $3)
		 RETURNING id, version, created_at`,
		a.ProjectID, a.Status, a.Settings,
	).Scan(&a.ID, &a.Version, &a.CreatedAt)
}

func (r *AssemblyRepo) GetByID(ctx context.Context, id uuid.UUID) (*models.Assembly, error) {
	a := &models.Assembly{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, project_id, version, status, output_path, timeline_state, settings, error_message, created_at
		 FROM assemblies WHERE id = $1`, id,
	).Scan(
		&a.ID, &a.ProjectID, &a.Version, &a.Status, &a.OutputPath,
		&a.TimelineState, &a.Settings, &a.ErrorMessage, &a.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	return a, nil
}

func (r *AssemblyRepo) ListByProject(ctx context.Context, projectID uuid.UUID) ([]models.Assembly, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT id, project_id, version, status, output_path, timeline_state, settings, error_message, created_at
		 FROM assemblies WHERE project_id = $1 ORDER BY version DESC`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var assemblies []models.Assembly
	for rows.Next() {
		var a models.Assembly
		if err := rows.Scan(
			&a.ID, &a.ProjectID, &a.Version, &a.Status, &a.OutputPath,
			&a.TimelineState, &a.Settings, &a.ErrorMessage, &a.CreatedAt,
		); err != nil {
			return nil, err
		}
		assemblies = append(assemblies, a)
	}
	return assemblies, nil
}

func (r *AssemblyRepo) Update(ctx context.Context, a *models.Assembly) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE assemblies SET status=$1, output_path=$2, error_message=$3 WHERE id=$4`,
		a.Status, a.OutputPath, a.ErrorMessage, a.ID)
	return err
}

func (r *AssemblyRepo) Delete(ctx context.Context, id uuid.UUID) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM assemblies WHERE id = $1`, id)
	return err
}
