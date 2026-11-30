-- ================================================================
-- FILE: 007-link-student-programs.sql
-- Purpose: This file creates or changes database tables, fields, rules, or test data.
-- Read each SQL statement carefully because it directly changes saved data or database structure.
-- ================================================================

-- This statement adds, changes, or removes saved database records.
UPDATE student
SET program_id = program.program_id,
    department_id = program.department_id
FROM program
WHERE student.program_id IS NULL
  AND (
      LOWER(BTRIM(student.course_program)) = LOWER(BTRIM(program.program_code))
      OR LOWER(BTRIM(student.course_program)) = LOWER(BTRIM(program.program_name))
  );
