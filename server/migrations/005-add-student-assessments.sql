-- ================================================================
-- FILE: 005-add-student-assessments.sql
-- Purpose: This file creates or changes database tables, fields, rules, or test data.
-- Read each SQL statement carefully because it directly changes saved data or database structure.
-- ================================================================

-- Add profile fields and records for academic-term fees and student assessments.
-- This statement creates or changes a database table, field, or index.
ALTER TABLE student
    ADD COLUMN IF NOT EXISTS email VARCHAR(254),
    ADD COLUMN IF NOT EXISTS address TEXT,
    ADD COLUMN IF NOT EXISTS year_level SMALLINT
        CHECK (year_level IS NULL OR year_level BETWEEN 1 AND 8);

-- This statement creates or changes a database table, field, or index.
ALTER TABLE administrator
    ADD COLUMN IF NOT EXISTS employee_no VARCHAR(30);

-- This statement creates or changes a database table, field, or index.
DROP INDEX IF EXISTS administrator_employee_no_idx;

-- This statement creates or changes a database table, field, or index.
CREATE UNIQUE INDEX administrator_employee_no_idx
    ON administrator (LOWER(BTRIM(employee_no)))
    WHERE employee_no IS NOT NULL;

-- This statement creates or changes a database table, field, or index.
CREATE UNIQUE INDEX IF NOT EXISTS student_student_no_casefold_idx
    ON student (LOWER(BTRIM(student_no)));

-- This statement creates or changes a database table, field, or index.
ALTER TABLE item
    ADD COLUMN IF NOT EXISTS is_claimable BOOLEAN NOT NULL DEFAULT TRUE;

-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS academic_term (
    academic_term_id BIGSERIAL PRIMARY KEY,
    academic_year VARCHAR(20) NOT NULL,
    semester VARCHAR(30) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (academic_year, semester)
);

-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS program_fee (
    fee_id BIGSERIAL PRIMARY KEY,
    academic_term_id BIGINT NOT NULL
        REFERENCES academic_term(academic_term_id) ON DELETE CASCADE,
    course_program VARCHAR(100) NOT NULL,
    year_level SMALLINT CHECK (year_level IS NULL OR year_level BETWEEN 1 AND 8),
    fee_category VARCHAR(30) NOT NULL
        CHECK (fee_category IN ('tuition', 'miscellaneous', 'laboratory', 'other')),
    description VARCHAR(150) NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (academic_term_id, course_program, year_level, fee_category, description)
);

-- This statement creates or changes a database table, field, or index.
CREATE UNIQUE INDEX IF NOT EXISTS program_fee_unique_scope_idx
    ON program_fee (
        academic_term_id,
        LOWER(BTRIM(course_program)),
        COALESCE(year_level, 0),
        fee_category,
        LOWER(BTRIM(description))
    );

-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS student_assessment (
    assessment_id BIGSERIAL PRIMARY KEY,
    student_id BIGINT NOT NULL REFERENCES student(student_id) ON DELETE CASCADE,
    academic_term_id BIGINT NOT NULL
        REFERENCES academic_term(academic_term_id) ON DELETE CASCADE,
    total_cents BIGINT NOT NULL CHECK (total_cents > 0),
    status VARCHAR(20) NOT NULL DEFAULT 'unpaid'
        CHECK (status IN ('unpaid', 'paid')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_id, academic_term_id)
);

-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS assessment_item (
    assessment_item_id BIGSERIAL PRIMARY KEY,
    assessment_id BIGINT NOT NULL
        REFERENCES student_assessment(assessment_id) ON DELETE CASCADE,
    item_id BIGINT NOT NULL REFERENCES item(item_id),
    fee_category VARCHAR(30) NOT NULL,
    description VARCHAR(150) NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    UNIQUE (assessment_id, item_id)
);

-- This statement creates or changes a database table, field, or index.
ALTER TABLE purchase
    ADD COLUMN IF NOT EXISTS assessment_id BIGINT
        REFERENCES student_assessment(assessment_id);

-- This statement creates or changes a database table, field, or index.
ALTER TABLE payment
    ADD COLUMN IF NOT EXISTS xendit_invoice_url TEXT;

-- This statement creates or changes a database table, field, or index.
DROP INDEX IF EXISTS purchase_assessment_id_idx;

-- This statement creates or changes a database table, field, or index.
CREATE INDEX IF NOT EXISTS purchase_assessment_id_idx
    ON purchase (assessment_id)
    WHERE assessment_id IS NOT NULL;

-- This statement creates or changes a database table, field, or index.
CREATE INDEX IF NOT EXISTS student_assessment_student_idx
    ON student_assessment (student_id, created_at DESC);
