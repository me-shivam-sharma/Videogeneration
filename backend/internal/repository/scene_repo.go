package repository

import (
	"context"
	"fmt"
	"strings"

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

func (r *SceneRepo) Reorder(ctx context.Context, projectID string, sceneIDs []string) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	for i, id := range sceneIDs {
		_, err := tx.Exec(ctx,
			`UPDATE scenes SET order_index=$1, updated_at=NOW() WHERE id=$2 AND project_id=$3`,
			i, id, projectID)
		if err != nil {
			return err
		}
	}

	return tx.Commit(ctx)
}

func (r *SceneRepo) Split(ctx context.Context, sceneID string, splitAt int) (*models.Scene, *models.Scene, error) {
	id, err := uuid.Parse(sceneID)
	if err != nil {
		return nil, nil, fmt.Errorf("invalid scene ID: %w", err)
	}

	original, err := r.GetByID(ctx, id)
	if err != nil {
		return nil, nil, err
	}

	desc := original.Description
	if splitAt < 1 || splitAt >= len(desc) {
		return nil, nil, fmt.Errorf("split_at must be between 1 and %d", len(desc)-1)
	}

	firstHalf := desc[:splitAt]
	secondHalf := desc[splitAt:]

	// Split voiceover proportionally by character ratio
	voiceover := original.VoiceoverText
	var firstVoice, secondVoice string
	if len(voiceover) > 0 {
		splitVoice := splitAt * len(voiceover) / len(desc)
		if splitVoice < 1 {
			splitVoice = 1
		}
		if splitVoice >= len(voiceover) {
			splitVoice = len(voiceover) - 1
		}
		firstVoice = voiceover[:splitVoice]
		secondVoice = voiceover[splitVoice:]
	}

	// Calculate proportional durations
	totalDuration := original.DurationEstimate
	firstDuration := splitAt * totalDuration / len(desc)
	if firstDuration < 1 {
		firstDuration = 1
	}
	secondDuration := totalDuration - firstDuration
	if secondDuration < 1 {
		secondDuration = 1
	}

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, nil, err
	}
	defer tx.Rollback(ctx)

	// Shift all subsequent scenes' order_index up by 1
	_, err = tx.Exec(ctx,
		`UPDATE scenes SET order_index=order_index+1, updated_at=NOW()
		 WHERE project_id=$1 AND order_index > $2`,
		original.ProjectID, original.OrderIndex)
	if err != nil {
		return nil, nil, err
	}

	// Update the original scene to be part 1
	part1Title := strings.TrimSpace(original.Title) + " (Part 1)"
	_, err = tx.Exec(ctx,
		`UPDATE scenes SET title=$1, description=$2, duration_estimate=$3, voiceover_text=$4, updated_at=NOW()
		 WHERE id=$5`,
		part1Title, firstHalf, firstDuration, firstVoice, original.ID)
	if err != nil {
		return nil, nil, err
	}

	// Insert the new scene as part 2
	part2Title := strings.TrimSpace(original.Title) + " (Part 2)"
	newScene := &models.Scene{}
	err = tx.QueryRow(ctx,
		`INSERT INTO scenes (project_id, order_index, title, description, duration_estimate, voiceover_text, status)
		 VALUES ($1, $2, $3, $4, $5, $6, $7)
		 RETURNING id, project_id, order_index, title, description, duration_estimate, voiceover_text, status, created_at, updated_at`,
		original.ProjectID, original.OrderIndex+1, part2Title, secondHalf, secondDuration, secondVoice, models.SceneStatusPending,
	).Scan(&newScene.ID, &newScene.ProjectID, &newScene.OrderIndex, &newScene.Title, &newScene.Description,
		&newScene.DurationEstimate, &newScene.VoiceoverText, &newScene.Status, &newScene.CreatedAt, &newScene.UpdatedAt)
	if err != nil {
		return nil, nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, nil, err
	}

	// Reload the updated original scene
	updatedOriginal, err := r.GetByID(ctx, original.ID)
	if err != nil {
		return nil, nil, err
	}

	return updatedOriginal, newScene, nil
}

func (r *SceneRepo) Merge(ctx context.Context, sceneID string, targetSceneID string) (*models.Scene, error) {
	id, err := uuid.Parse(sceneID)
	if err != nil {
		return nil, fmt.Errorf("invalid scene ID: %w", err)
	}
	targetID, err := uuid.Parse(targetSceneID)
	if err != nil {
		return nil, fmt.Errorf("invalid target scene ID: %w", err)
	}

	sceneA, err := r.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	sceneB, err := r.GetByID(ctx, targetID)
	if err != nil {
		return nil, err
	}

	if sceneA.ProjectID != sceneB.ProjectID {
		return nil, fmt.Errorf("scenes must belong to the same project")
	}

	diff := sceneA.OrderIndex - sceneB.OrderIndex
	if diff != 1 && diff != -1 {
		return nil, fmt.Errorf("scenes must be adjacent")
	}

	// Determine order: first is lower order_index
	first, second := sceneA, sceneB
	if sceneB.OrderIndex < sceneA.OrderIndex {
		first, second = sceneB, sceneA
	}

	mergedDescription := first.Description + "\n\n" + second.Description
	mergedVoiceover := strings.TrimSpace(first.VoiceoverText + " " + second.VoiceoverText)
	mergedDuration := first.DurationEstimate + second.DurationEstimate

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	// Update first scene with merged content
	_, err = tx.Exec(ctx,
		`UPDATE scenes SET description=$1, voiceover_text=$2, duration_estimate=$3, updated_at=NOW()
		 WHERE id=$4`,
		mergedDescription, mergedVoiceover, mergedDuration, first.ID)
	if err != nil {
		return nil, err
	}

	// Delete the second scene
	_, err = tx.Exec(ctx, `DELETE FROM scenes WHERE id=$1`, second.ID)
	if err != nil {
		return nil, err
	}

	// Shift order_index down by 1 for all scenes after the deleted one
	_, err = tx.Exec(ctx,
		`UPDATE scenes SET order_index=order_index-1, updated_at=NOW()
		 WHERE project_id=$1 AND order_index > $2`,
		first.ProjectID, second.OrderIndex)
	if err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	return r.GetByID(ctx, first.ID)
}
