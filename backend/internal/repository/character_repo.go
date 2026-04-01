package repository

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/models"
)

type CharacterRepo struct {
	pool *pgxpool.Pool
}

func NewCharacterRepo(pool *pgxpool.Pool) *CharacterRepo {
	return &CharacterRepo{pool: pool}
}

func (r *CharacterRepo) Create(ctx context.Context, c *models.Character) error {
	return r.pool.QueryRow(ctx,
		`INSERT INTO characters (project_id, name, age, gender, physical_description, clothing, distinguishing_features, personality_notes)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		 RETURNING id, created_at, updated_at`,
		c.ProjectID, c.Name, c.Age, c.Gender, c.PhysicalDescription, c.Clothing, c.DistinguishingFeatures, c.PersonalityNotes,
	).Scan(&c.ID, &c.CreatedAt, &c.UpdatedAt)
}

func (r *CharacterRepo) GetByID(ctx context.Context, id uuid.UUID) (*models.Character, error) {
	c := &models.Character{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, project_id, name, age, gender, physical_description, clothing, distinguishing_features, personality_notes, created_at, updated_at
		 FROM characters WHERE id = $1`, id,
	).Scan(&c.ID, &c.ProjectID, &c.Name, &c.Age, &c.Gender, &c.PhysicalDescription, &c.Clothing, &c.DistinguishingFeatures, &c.PersonalityNotes, &c.CreatedAt, &c.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return c, nil
}

func (r *CharacterRepo) ListByProject(ctx context.Context, projectID uuid.UUID) ([]models.Character, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT id, project_id, name, age, gender, physical_description, clothing, distinguishing_features, personality_notes, created_at, updated_at
		 FROM characters WHERE project_id = $1 ORDER BY created_at`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var characters []models.Character
	for rows.Next() {
		var c models.Character
		if err := rows.Scan(&c.ID, &c.ProjectID, &c.Name, &c.Age, &c.Gender, &c.PhysicalDescription, &c.Clothing, &c.DistinguishingFeatures, &c.PersonalityNotes, &c.CreatedAt, &c.UpdatedAt); err != nil {
			return nil, err
		}
		characters = append(characters, c)
	}
	return characters, nil
}

func (r *CharacterRepo) Update(ctx context.Context, c *models.Character) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE characters SET name=$1, age=$2, gender=$3, physical_description=$4, clothing=$5, distinguishing_features=$6, personality_notes=$7, updated_at=NOW()
		 WHERE id=$8`,
		c.Name, c.Age, c.Gender, c.PhysicalDescription, c.Clothing, c.DistinguishingFeatures, c.PersonalityNotes, c.ID)
	return err
}

func (r *CharacterRepo) Delete(ctx context.Context, id uuid.UUID) error {
	_, err := r.pool.Exec(ctx, `DELETE FROM characters WHERE id = $1`, id)
	return err
}

func (r *CharacterRepo) SetSceneCharacters(ctx context.Context, sceneID uuid.UUID, characterIDs []uuid.UUID) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	if _, err := tx.Exec(ctx, `DELETE FROM scene_characters WHERE scene_id = $1`, sceneID); err != nil {
		return err
	}

	for _, charID := range characterIDs {
		if _, err := tx.Exec(ctx,
			`INSERT INTO scene_characters (scene_id, character_id) VALUES ($1, $2)`,
			sceneID, charID,
		); err != nil {
			return err
		}
	}

	return tx.Commit(ctx)
}

func (r *CharacterRepo) GetSceneCharacters(ctx context.Context, sceneID uuid.UUID) ([]models.Character, error) {
	rows, err := r.pool.Query(ctx,
		`SELECT c.id, c.project_id, c.name, c.age, c.gender, c.physical_description, c.clothing, c.distinguishing_features, c.personality_notes, c.created_at, c.updated_at
		 FROM characters c
		 JOIN scene_characters sc ON sc.character_id = c.id
		 WHERE sc.scene_id = $1
		 ORDER BY c.created_at`, sceneID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var characters []models.Character
	for rows.Next() {
		var c models.Character
		if err := rows.Scan(&c.ID, &c.ProjectID, &c.Name, &c.Age, &c.Gender, &c.PhysicalDescription, &c.Clothing, &c.DistinguishingFeatures, &c.PersonalityNotes, &c.CreatedAt, &c.UpdatedAt); err != nil {
			return nil, err
		}
		characters = append(characters, c)
	}
	return characters, nil
}
