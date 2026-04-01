package repository

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/models"
)

type ReferenceRepo struct {
	pool *pgxpool.Pool
}

func NewReferenceRepo(pool *pgxpool.Pool) *ReferenceRepo {
	return &ReferenceRepo{pool: pool}
}

func (r *ReferenceRepo) Create(ctx context.Context, m *models.ReferenceMaterial) error {
	return r.pool.QueryRow(ctx,
		`INSERT INTO reference_materials (project_id, file_path, file_type, display_name, description)
		 VALUES ($1, $2, $3, $4, $5)
		 RETURNING id, created_at`,
		m.ProjectID, m.FilePath, m.FileType, m.DisplayName, m.Description,
	).Scan(&m.ID, &m.CreatedAt)
}

func (r *ReferenceRepo) GetByID(ctx context.Context, id uuid.UUID) (*models.ReferenceMaterial, error) {
	m := &models.ReferenceMaterial{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, project_id, file_path, file_type, display_name, description, created_at
		 FROM reference_materials WHERE id = $1`, id,
	).Scan(&m.ID, &m.ProjectID, &m.FilePath, &m.FileType, &m.DisplayName, &m.Description, &m.CreatedAt)
	if err != nil {
		return nil, err
	}
	return m, nil
}

func (r *ReferenceRepo) ListByProject(ctx context.Context, projectID uuid.UUID) ([]models.ReferenceMaterial, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT id, project_id, file_path, file_type, display_name, description, created_at
		 FROM reference_materials WHERE project_id = $1 ORDER BY created_at`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var materials []models.ReferenceMaterial
	for rows.Next() {
		var m models.ReferenceMaterial
		if err := rows.Scan(&m.ID, &m.ProjectID, &m.FilePath, &m.FileType, &m.DisplayName, &m.Description, &m.CreatedAt); err != nil {
			return nil, err
		}
		materials = append(materials, m)
	}
	return materials, nil
}

func (r *ReferenceRepo) Delete(ctx context.Context, id uuid.UUID) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM reference_materials WHERE id = $1`, id)
	return err
}
