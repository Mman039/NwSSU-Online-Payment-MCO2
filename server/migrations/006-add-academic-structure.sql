-- ================================================================
-- FILE: 006-add-academic-structure.sql
-- Purpose: This file creates or changes database tables, fields, rules, or test data.
-- Read each SQL statement carefully because it directly changes saved data or database structure.
-- ================================================================

-- This statement creates or changes a database table, field, or index.
ALTER TABLE student
    ADD COLUMN IF NOT EXISTS email VARCHAR(254),
    ADD COLUMN IF NOT EXISTS address TEXT,
    ADD COLUMN IF NOT EXISTS department_id BIGINT,
    ADD COLUMN IF NOT EXISTS program_id BIGINT;

-- This statement creates or changes a database table, field, or index.
ALTER TABLE claim
    ADD COLUMN IF NOT EXISTS admin_id BIGINT;

-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS department (
    department_id BIGSERIAL PRIMARY KEY,
    department_code VARCHAR(20) NOT NULL UNIQUE,
    department_name VARCHAR(100) NOT NULL
);

-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS program (
    program_id BIGSERIAL PRIMARY KEY,
    department_id BIGINT NOT NULL REFERENCES department(department_id) ON DELETE CASCADE,
    program_code VARCHAR(20),
    program_name VARCHAR(100) NOT NULL,
    UNIQUE (department_id, program_name)
);

-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS subject (
    subject_id BIGSERIAL PRIMARY KEY,
    program_id BIGINT NOT NULL REFERENCES program(program_id) ON DELETE CASCADE,
    year_level SMALLINT NOT NULL CHECK (year_level BETWEEN 1 AND 4),
    semester VARCHAR(20) NOT NULL CHECK (semester IN ('1st Semester', '2nd Semester')),
    subject_code VARCHAR(20),
    subject_title VARCHAR(150) NOT NULL,
    units SMALLINT NOT NULL DEFAULT 3 CHECK (units > 0),
    UNIQUE (program_id, year_level, semester, subject_title)
);

-- This statement creates or changes a database table, field, or index.
ALTER TABLE student
    DROP CONSTRAINT IF EXISTS student_department_fk,
    DROP CONSTRAINT IF EXISTS student_program_fk;
-- This statement creates or changes a database table, field, or index.
ALTER TABLE student
    ADD CONSTRAINT student_department_fk
        FOREIGN KEY (department_id) REFERENCES department(department_id),
    ADD CONSTRAINT student_program_fk
        FOREIGN KEY (program_id) REFERENCES program(program_id);

-- This statement creates or changes a database table, field, or index.
ALTER TABLE claim
    DROP CONSTRAINT IF EXISTS claim_admin_fk;
-- This statement creates or changes a database table, field, or index.
ALTER TABLE claim
    ADD CONSTRAINT claim_admin_fk
        FOREIGN KEY (admin_id) REFERENCES administrator(admin_id);

DO $$
DECLARE role_constraint RECORD;
BEGIN
    FOR role_constraint IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.user_account'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%role%'
    LOOP
        EXECUTE format('ALTER TABLE public.user_account DROP CONSTRAINT %I',
                       role_constraint.conname);
    END LOOP;

    -- This statement adds, changes, or removes saved database records.
    UPDATE user_account SET role = 'cashier'
        WHERE role IN ('admin', 'staff');
    -- This statement adds, changes, or removes saved database records.
    UPDATE user_account SET role = 'asbao'
        WHERE role = 'admin2';
    -- This statement creates or changes a database table, field, or index.
    ALTER TABLE user_account
        ADD CONSTRAINT user_account_role_check
        CHECK (role IN ('student', 'cashier', 'asbao'));
END $$;

-- This statement adds, changes, or removes saved database records.
INSERT INTO department (department_code, department_name)
VALUES ('CCIS', 'College of Computing and Information Sciences')
ON CONFLICT (department_code) DO UPDATE
SET department_name = EXCLUDED.department_name;

-- This statement adds, changes, or removes saved database records.
INSERT INTO program (department_id, program_code, program_name)
SELECT department_id, 'BSCS', 'Bachelor of Science in Computer Science'
FROM department WHERE department_code = 'CCIS'
ON CONFLICT (department_id, program_name) DO UPDATE
SET program_code = EXCLUDED.program_code;

-- This statement adds, changes, or removes saved database records.
INSERT INTO subject (program_id, year_level, semester, subject_code, subject_title, units)
SELECT p.program_id, v.year_level, v.semester, v.subject_code, v.subject_title, v.units
FROM program p
CROSS JOIN (VALUES
    (1, '1st Semester', 'GE-US', 'Understanding the Self', 3),
    (1, '1st Semester', 'GE-RPH', 'Reading in Philippine History', 3),
    (1, '1st Semester', 'GE-ES', 'Environmental Science', 3),
    (1, '1st Semester', 'CC-IT', 'Introduction to Computing', 3),
    (1, '1st Semester', 'CC-CP1', 'Computer Programming 1', 3),
    (1, '1st Semester', 'CC-DIS1', 'Discrete Structures 1', 3),
    (1, '1st Semester', 'PE-1', 'PathFit 1', 2),
    (1, '1st Semester', 'NSTP-1', 'NSTP 1', 3),
    (1, '2nd Semester', 'CC-DSA', 'Data Structures and Algorithms', 3),
    (1, '2nd Semester', 'CC-CP2', 'Computer Programming 2', 3),
    (1, '2nd Semester', 'CC-DIS2', 'Discrete Structures 2', 3),
    (1, '2nd Semester', 'GE-MMW', 'Mathematics in the Modern World', 3),
    (1, '2nd Semester', 'GE-LIT', 'Living in the IT Era', 3),
    (1, '2nd Semester', 'GE-TCW', 'The Contemporary World', 3),
    (1, '2nd Semester', 'PE-2', 'PathFit 2', 2),
    (1, '2nd Semester', 'NSTP-2', 'NSTP 2', 3),
    (2, '1st Semester', 'GE-PC', 'Purposive Communication', 3),
    (2, '1st Semester', 'GE-STS', 'Science, Technology and Society', 3),
    (2, '1st Semester', 'CC-ALGO', 'Algorithms and Complexity', 3),
    (2, '1st Semester', 'CC-OOP', 'Object Oriented Programming', 3),
    (2, '1st Semester', 'CC-MCS', 'Math for Computer Science', 3),
    (2, '1st Semester', 'CC-IM', 'Information Management', 3),
    (2, '1st Semester', 'PE-3', 'PathFit 3', 2),
    (2, '2nd Semester', 'GE-AA', 'Art Appreciation', 3),
    (2, '2nd Semester', 'GE-ETH', 'Ethics', 3),
    (2, '2nd Semester', 'CC-AET', 'Application Development and Emerging Technologies', 3),
    (2, '2nd Semester', 'CC-ARCH', 'Architecture and Organization', 3),
    (2, '2nd Semester', 'CC-OS', 'Operating Systems', 3),
    (2, '2nd Semester', 'CC-HCI', 'Human Computer Interaction', 3),
    (2, '2nd Semester', 'PE-4', 'PathFit 4', 2),
    (3, '1st Semester', 'CC-PL', 'Programming Languages', 3),
    (3, '1st Semester', 'CC-SE1', 'Software Engineering 1', 3),
    (3, '1st Semester', 'CC-AF', 'Automata Theory and Formal Languages', 3),
    (3, '1st Semester', 'GE-RVA', 'Reading Visual Arts', 3),
    (3, '2nd Semester', 'CC-SE2', 'Software Engineering 2', 3),
    (3, '2nd Semester', 'GE-SIPP', 'Social Issues and Professional Practice', 3),
    (3, '2nd Semester', 'CC-MM2', 'Multimedia 2', 3),
    (3, '1st Semester', 'PE-EL1', 'Professional Elective 1 (Multimedia 1)', 3),
    (3, '2nd Semester', 'PE-EL2', 'Professional Elective 2', 3),
    (3, '2nd Semester', 'PE-EL3', 'Professional Elective 3', 3),
    (4, '1st Semester', 'CC-TH1', 'CS Thesis Writing 1', 3),
    (4, '1st Semester', 'CC-DM', 'Data Mining', 3),
    (4, '1st Semester', 'GE-RIZ', 'Rizals Life and Work', 3),
    (4, '2nd Semester', 'CC-TH2', 'CS Thesis Writing 2', 3),
    (4, '1st Semester', 'CC-NC', 'Networks and Communication', 3),
    (4, '2nd Semester', 'CC-IAS', 'Information Assurance and Security', 3),
    (4, '1st Semester', 'CC-IP1', 'Integrative Programming Language 1', 3),
    (4, '2nd Semester', 'CC-IP2', 'Integrative Programming Language 2', 3),
    (4, '2nd Semester', 'CC-DM2', 'Data Mining 2', 3),
    (4, '2nd Semester', 'CC-AA', 'Advanced Algorithm', 3)
) AS v(year_level, semester, subject_code, subject_title, units)
WHERE p.program_code = 'BSCS'
  AND NOT EXISTS (
      SELECT 1
      FROM subject existing_subject
      WHERE existing_subject.program_id = p.program_id
        AND existing_subject.year_level = v.year_level
        AND existing_subject.subject_code = v.subject_code
  )
ON CONFLICT DO NOTHING;
