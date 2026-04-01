CREATE TABLE IF NOT EXISTS assemblies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    version INT NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    output_path TEXT,
    timeline_state JSONB,
    settings JSONB,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(project_id, version)
);
CREATE INDEX idx_assemblies_project_id ON assemblies(project_id);
