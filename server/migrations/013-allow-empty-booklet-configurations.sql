-- ================================================================
-- FILE: 013-allow-empty-booklet-configurations.sql
-- Purpose: This file creates or changes database tables, fields, rules, or test data.
-- Read each SQL statement carefully because it directly changes saved data or database structure.
-- ================================================================

-- This statement creates or changes a database table, field, or index.
ALTER TABLE booklet_configuration
    DROP CONSTRAINT IF EXISTS booklet_configuration_subject_ids_check;

-- This statement creates or changes a database table, field, or index.
ALTER TABLE booklet_configuration
    DROP CONSTRAINT IF EXISTS booklet_configuration_booklet_count_check;

-- This statement creates or changes a database table, field, or index.
ALTER TABLE booklet_configuration
    ADD CONSTRAINT booklet_configuration_booklet_count_check
    CHECK (
        booklet_count BETWEEN 0 AND 2000
        AND booklet_count = cardinality(subject_ids) * 2
    );
