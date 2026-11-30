-- ================================================================
-- FILE: 008-add-booklet-configurations.sql
-- Purpose: This file creates or changes database tables, fields, rules, or test data.
-- Read each SQL statement carefully because it directly changes saved data or database structure.
-- ================================================================

-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS booklet_configuration (
    program_id BIGINT NOT NULL REFERENCES program(program_id) ON DELETE CASCADE,
    year_level SMALLINT NOT NULL CHECK (year_level BETWEEN 1 AND 4),
    semester VARCHAR(20) NOT NULL
        CHECK (semester IN ('1st Semester', '2nd Semester')),
    subject_ids BIGINT[] NOT NULL CHECK (cardinality(subject_ids) > 0),
    booklet_count INTEGER NOT NULL CHECK (booklet_count BETWEEN 1 AND 1000),
    updated_by BIGINT REFERENCES user_account(user_id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (program_id, year_level, semester)
);
