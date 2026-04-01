package repository

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shivamsharma/videogeneration/internal/models"
)

type TemplateRepo struct {
	pool *pgxpool.Pool
}

func NewTemplateRepo(pool *pgxpool.Pool) *TemplateRepo {
	return &TemplateRepo{pool: pool}
}

func (r *TemplateRepo) Create(ctx context.Context, t *models.PromptTemplate) error {
	return r.pool.QueryRow(ctx,
		`INSERT INTO prompt_templates (category, name, template_text, tags, is_builtin, project_id)
		 VALUES ($1, $2, $3, $4, $5, $6)
		 RETURNING id, created_at, updated_at`,
		t.Category, t.Name, t.TemplateText, t.Tags, t.IsBuiltin, t.ProjectID,
	).Scan(&t.ID, &t.CreatedAt, &t.UpdatedAt)
}

func (r *TemplateRepo) GetByID(ctx context.Context, id string) (*models.PromptTemplate, error) {
	t := &models.PromptTemplate{}
	err := r.pool.QueryRow(ctx,
		`SELECT id, category, name, template_text, tags, is_builtin, project_id, created_at, updated_at
		 FROM prompt_templates WHERE id = $1`, id,
	).Scan(&t.ID, &t.Category, &t.Name, &t.TemplateText, &t.Tags, &t.IsBuiltin, &t.ProjectID, &t.CreatedAt, &t.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return t, nil
}

func (r *TemplateRepo) List(ctx context.Context, category string, projectID string, tags []string) ([]models.PromptTemplate, error) {
	args := []any{}
	argIdx := 1

	// Base WHERE: always include built-in templates.
	whereClauses := []string{"is_builtin = true"}

	// Also include templates for the given project (union-style via OR).
	if projectID != "" {
		whereClauses = []string{fmt.Sprintf("(is_builtin = true OR project_id = $%d)", argIdx)}
		args = append(args, projectID)
		argIdx++
	}

	whereSQL := strings.Join(whereClauses, " AND ")

	if category != "" {
		whereSQL += fmt.Sprintf(" AND category = $%d", argIdx)
		args = append(args, category)
		argIdx++
	}

	if len(tags) > 0 {
		whereSQL += fmt.Sprintf(" AND tags @> $%d", argIdx)
		args = append(args, tags)
		argIdx++
	}

	query := fmt.Sprintf(
		`SELECT id, category, name, template_text, tags, is_builtin, project_id, created_at, updated_at
		 FROM prompt_templates
		 WHERE %s
		 ORDER BY is_builtin DESC, name ASC`,
		whereSQL,
	)

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var templates []models.PromptTemplate
	for rows.Next() {
		var t models.PromptTemplate
		if err := rows.Scan(&t.ID, &t.Category, &t.Name, &t.TemplateText, &t.Tags, &t.IsBuiltin, &t.ProjectID, &t.CreatedAt, &t.UpdatedAt); err != nil {
			return nil, err
		}
		templates = append(templates, t)
	}
	return templates, nil
}

func (r *TemplateRepo) Update(ctx context.Context, t *models.PromptTemplate) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE prompt_templates
		 SET category=$1, name=$2, template_text=$3, tags=$4, updated_at=NOW()
		 WHERE id=$5 AND is_builtin=false`,
		t.Category, t.Name, t.TemplateText, t.Tags, t.ID)
	return err
}

func (r *TemplateRepo) Delete(ctx context.Context, id string) error {
	_, err := r.pool.Exec(ctx,
		`DELETE FROM prompt_templates WHERE id=$1 AND is_builtin=false`, id)
	return err
}
