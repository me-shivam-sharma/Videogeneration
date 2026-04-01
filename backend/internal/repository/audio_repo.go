package repository

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/models"
)

type AudioRepo struct {
	pool *pgxpool.Pool
}

func NewAudioRepo(pool *pgxpool.Pool) *AudioRepo {
	return &AudioRepo{pool: pool}
}

func (r *AudioRepo) Create(ctx context.Context, a *models.AudioTrack) error {
	return r.pool.QueryRow(ctx,
		`INSERT INTO audio_tracks
		   (project_id, track_type, file_path, display_name, duration, volume, fade_in, fade_out, start_time, waveform_data)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
		 RETURNING id, created_at, updated_at`,
		a.ProjectID, a.TrackType, a.FilePath, a.DisplayName,
		a.Duration, a.Volume, a.FadeIn, a.FadeOut, a.StartTime, a.WaveformData,
	).Scan(&a.ID, &a.CreatedAt, &a.UpdatedAt)
}

func (r *AudioRepo) GetByID(ctx context.Context, id uuid.UUID) (*models.AudioTrack, error) {
	a := &models.AudioTrack{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, project_id, track_type, file_path, display_name, duration, volume, fade_in, fade_out, start_time, waveform_data, created_at, updated_at
		 FROM audio_tracks WHERE id = $1`, id,
	).Scan(
		&a.ID, &a.ProjectID, &a.TrackType, &a.FilePath, &a.DisplayName,
		&a.Duration, &a.Volume, &a.FadeIn, &a.FadeOut, &a.StartTime, &a.WaveformData,
		&a.CreatedAt, &a.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	return a, nil
}

func (r *AudioRepo) ListByProject(ctx context.Context, projectID uuid.UUID) ([]models.AudioTrack, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT id, project_id, track_type, file_path, display_name, duration, volume, fade_in, fade_out, start_time, waveform_data, created_at, updated_at
		 FROM audio_tracks WHERE project_id = $1 ORDER BY created_at`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var tracks []models.AudioTrack
	for rows.Next() {
		var a models.AudioTrack
		if err := rows.Scan(
			&a.ID, &a.ProjectID, &a.TrackType, &a.FilePath, &a.DisplayName,
			&a.Duration, &a.Volume, &a.FadeIn, &a.FadeOut, &a.StartTime, &a.WaveformData,
			&a.CreatedAt, &a.UpdatedAt,
		); err != nil {
			return nil, err
		}
		tracks = append(tracks, a)
	}
	return tracks, nil
}

func (r *AudioRepo) Update(ctx context.Context, a *models.AudioTrack) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE audio_tracks
		 SET volume=$1, fade_in=$2, fade_out=$3, start_time=$4, display_name=$5, updated_at=NOW()
		 WHERE id=$6`,
		a.Volume, a.FadeIn, a.FadeOut, a.StartTime, a.DisplayName, a.ID)
	return err
}

func (r *AudioRepo) Delete(ctx context.Context, id uuid.UUID) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM audio_tracks WHERE id = $1`, id)
	return err
}
