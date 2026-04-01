ALTER TABLE scenes ADD COLUMN IF NOT EXISTS transition_type VARCHAR(50) NOT NULL DEFAULT 'cut';
ALTER TABLE scenes ADD COLUMN IF NOT EXISTS transition_duration FLOAT NOT NULL DEFAULT 0.5;
ALTER TABLE scenes ADD COLUMN IF NOT EXISTS color_brightness FLOAT NOT NULL DEFAULT 0.0 CHECK (color_brightness >= -1.0 AND color_brightness <= 1.0);
ALTER TABLE scenes ADD COLUMN IF NOT EXISTS color_contrast FLOAT NOT NULL DEFAULT 1.0 CHECK (color_contrast >= 0.0 AND color_contrast <= 2.0);
ALTER TABLE scenes ADD COLUMN IF NOT EXISTS color_saturation FLOAT NOT NULL DEFAULT 1.0 CHECK (color_saturation >= 0.0 AND color_saturation <= 3.0);
ALTER TABLE scenes ADD COLUMN IF NOT EXISTS color_temperature FLOAT NOT NULL DEFAULT 0.0 CHECK (color_temperature >= -1.0 AND color_temperature <= 1.0);
ALTER TABLE scenes ADD COLUMN IF NOT EXISTS lut_file_path TEXT;
