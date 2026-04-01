CREATE TABLE IF NOT EXISTS prompt_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category VARCHAR(50) NOT NULL,
    name VARCHAR(255) NOT NULL,
    template_text TEXT NOT NULL,
    tags TEXT[] DEFAULT '{}',
    is_builtin BOOLEAN NOT NULL DEFAULT false,
    project_id UUID REFERENCES projects(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_prompt_templates_category ON prompt_templates(category);
CREATE INDEX idx_prompt_templates_tags ON prompt_templates USING GIN (tags);
CREATE INDEX idx_prompt_templates_project_id ON prompt_templates(project_id);
