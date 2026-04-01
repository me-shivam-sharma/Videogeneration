ALTER TABLE scenes DROP COLUMN IF EXISTS lut_file_path;
ALTER TABLE scenes DROP COLUMN IF EXISTS color_temperature;
ALTER TABLE scenes DROP COLUMN IF EXISTS color_saturation;
ALTER TABLE scenes DROP COLUMN IF EXISTS color_contrast;
ALTER TABLE scenes DROP COLUMN IF EXISTS color_brightness;
ALTER TABLE scenes DROP COLUMN IF EXISTS transition_duration;
ALTER TABLE scenes DROP COLUMN IF EXISTS transition_type;
