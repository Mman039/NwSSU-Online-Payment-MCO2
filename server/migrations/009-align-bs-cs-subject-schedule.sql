-- ================================================================
-- FILE: 009-align-bs-cs-subject-schedule.sql
-- Purpose: This file creates or changes database tables, fields, rules, or test data.
-- Read each SQL statement carefully because it directly changes saved data or database structure.
-- ================================================================

-- This statement adds, changes, or removes saved database records.
UPDATE subject
SET semester = CASE
    WHEN year_level = 1 AND subject_code IN ('CC-CP1', 'CC-DIS1')
        THEN '1st Semester'
    WHEN year_level = 1 AND subject_code IN ('GE-MMW', 'GE-LIT', 'GE-TCW')
        THEN '2nd Semester'
    WHEN year_level = 2 AND subject_code = 'GE-AA'
        THEN '2nd Semester'
    WHEN year_level = 3 AND subject_code IN ('CC-SE1', 'GE-RVA')
        THEN '1st Semester'
    WHEN year_level = 3 AND subject_code IN ('CC-SE2', 'GE-SIPP')
        THEN '2nd Semester'
    WHEN year_level = 4 AND subject_code IN ('CC-DM', 'GE-RIZ')
        THEN '1st Semester'
END
FROM program
WHERE subject.program_id = program.program_id
  AND program.program_code = 'BSCS'
  AND (
      (subject.year_level = 1 AND subject.subject_code IN
          ('CC-CP1', 'CC-DIS1', 'GE-MMW', 'GE-LIT', 'GE-TCW'))
      OR (subject.year_level = 2 AND subject.subject_code = 'GE-AA')
      OR (subject.year_level = 3 AND subject.subject_code IN
          ('CC-SE1', 'GE-RVA', 'CC-SE2', 'GE-SIPP'))
      OR (subject.year_level = 4 AND subject.subject_code IN ('CC-DM', 'GE-RIZ'))
  );

-- This statement adds, changes, or removes saved database records.
DELETE FROM booklet_configuration configuration
USING program
WHERE configuration.program_id = program.program_id
  AND program.program_code = 'BSCS'
  AND NOT EXISTS (
      SELECT 1
      FROM unnest(configuration.subject_ids) AS selected(subject_id)
      JOIN subject ON subject.subject_id = selected.subject_id
      WHERE subject.program_id = configuration.program_id
        AND subject.year_level = configuration.year_level
        AND subject.semester = configuration.semester
  );

-- This statement adds, changes, or removes saved database records.
UPDATE booklet_configuration configuration
SET subject_ids = ARRAY(
        SELECT selected.subject_id
        FROM unnest(configuration.subject_ids) AS selected(subject_id)
        JOIN subject ON subject.subject_id = selected.subject_id
        WHERE subject.program_id = configuration.program_id
          AND subject.year_level = configuration.year_level
          AND subject.semester = configuration.semester
        ORDER BY selected.subject_id
    ),
    booklet_count = (
        SELECT COUNT(*)::int * 2
        FROM unnest(configuration.subject_ids) AS selected(subject_id)
        JOIN subject ON subject.subject_id = selected.subject_id
        WHERE subject.program_id = configuration.program_id
          AND subject.year_level = configuration.year_level
          AND subject.semester = configuration.semester
    )
FROM program
WHERE configuration.program_id = program.program_id
  AND program.program_code = 'BSCS';
