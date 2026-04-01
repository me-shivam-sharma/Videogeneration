CREATE TABLE IF NOT EXISTS audio_tracks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    track_type VARCHAR(50) NOT NULL,
    file_path TEXT NOT NULL,
    display_name VARCHAR(255) NOT NULL,
    duration FLOAT NOT NULL DEFAULT 0,
    volume FLOAT NOT NULL DEFAULT 1.0,
    fade_in FLOAT NOT NULL DEFAULT 0.0,
    fade_out FLOAT NOT NULL DEFAULT 0.0,
    start_time FLOAT NOT NULL DEFAULT 0.0,
    waveform_data JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audio_tracks_project_id ON audio_tracks(project_id);
