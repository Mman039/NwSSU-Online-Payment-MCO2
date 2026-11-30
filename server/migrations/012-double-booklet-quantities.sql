-- ================================================================
-- FILE: 012-double-booklet-quantities.sql
-- Purpose: This file creates or changes database tables, fields, rules, or test data.
-- Read each SQL statement carefully because it directly changes saved data or database structure.
-- ================================================================

-- This statement creates or changes a database table, field, or index.
ALTER TABLE booklet_configuration
    DROP CONSTRAINT IF EXISTS booklet_configuration_booklet_count_check;

-- This statement adds, changes, or removes saved database records.
UPDATE booklet_configuration
SET booklet_count = cardinality(subject_ids) * 2
WHERE booklet_count = cardinality(subject_ids);

-- This statement creates or changes a database table, field, or index.
ALTER TABLE booklet_configuration
    ADD CONSTRAINT booklet_configuration_booklet_count_check
    CHECK (booklet_count BETWEEN 1 AND 2000);
