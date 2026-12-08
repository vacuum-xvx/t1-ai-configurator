ALTER TABLE calculations
    ALTER COLUMN created_at TYPE TIMESTAMP WITH TIME ZONE
    USING created_at AT TIME ZONE 'UTC';

ALTER TABLE calculations
    ALTER COLUMN created_at SET DEFAULT NOW();