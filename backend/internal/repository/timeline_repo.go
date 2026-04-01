package repository

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/models"
)

type TimelineRepo struct {
	pool *pgxpool.Pool
}

func NewTimelineRepo(pool *pgxpool.Pool) *TimelineRepo {
	return &TimelineRepo{pool: pool}
}

// Create inserts a new timeline state version, auto-incrementing the version number.
func (r *TimelineRepo) Create(ctx context.Context, t *models.TimelineState) error {
	return r.pool.QueryRow(ctx,
		`INSERT INTO timeline_states (project_id, version, state)
		 VALUES ($1, (SELECT COALESCE(MAX(version), 0) + 1 FROM timeline_states WHERE project_id = $1), $2)
		 RETURNING id, version, created_at`,
		t.ProjectID, t.State,
	).Scan(&t.ID, &t.Version, &t.CreatedAt)
}

// GetLatest returns the most recent timeline state for a project.
func (r *TimelineRepo) GetLatest(ctx context.Context, projectID uuid.UUID) (*models.TimelineState, error) {
	t := &models.TimelineState{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, project_id, version, state, created_at
		 FROM timeline_states
		 WHERE project_id = $1
		 ORDER BY version DESC
		 LIMIT 1`,
		projectID,
	).Scan(&t.ID, &t.ProjectID, &t.Version, &t.State, &t.CreatedAt)
	if err != nil {
		return nil, err
	}
	return t, nil
}

// GetByVersion returns the timeline state for a specific version.
func (r *TimelineRepo) GetByVersion(ctx context.Context, projectID uuid.UUID, version int) (*models.TimelineState, error) {
	t := &models.TimelineState{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, project_id, version, state, created_at
		 FROM timeline_states
		 WHERE project_id = $1 AND version = $2`,
		projectID, version,
	).Scan(&t.ID, &t.ProjectID, &t.Version, &t.State, &t.CreatedAt)
	if err != nil {
		return nil, err
	}
	return t, nil
}

// ListVersions returns all timeline versions for a project (without the state JSONB field).
func (r *TimelineRepo) ListVersions(ctx context.Context, projectID uuid.UUID) ([]models.TimelineState, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT id, project_id, version, created_at
		 FROM timeline_states
		 WHERE project_id = $1
		 ORDER BY version DESC`,
		projectID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var states []models.TimelineState
	for rows.Next() {
		var t models.TimelineState
		if err := rows.Scan(&t.ID, &t.ProjectID, &t.Version, &t.CreatedAt); err != nil {
			return nil, err
		}
		states = append(states, t)
	}
	return states, nil
}

// Delete removes a timeline state by its ID.
func (r *TimelineRepo) Delete(ctx context.Context, id uuid.UUID) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM timeline_states WHERE id = $1`, id)
	return err
}
