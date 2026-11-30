-- ================================================================
-- FILE: 010-remove-obsolete-features-and-align-erd.sql
-- Purpose: This file creates or changes database tables, fields, rules, or test data.
-- Read each SQL statement carefully because it directly changes saved data or database structure.
-- ================================================================

-- Remove presentation features that are outside the approved SRS.
-- This statement creates or changes a database table, field, or index.
DROP TABLE IF EXISTS budget_documents CASCADE;
-- This statement creates or changes a database table, field, or index.
DROP TABLE IF EXISTS budget_requests CASCADE;
-- This statement creates or changes a database table, field, or index.
DROP TABLE IF EXISTS cash_advance_documents CASCADE;
-- This statement creates or changes a database table, field, or index.
DROP TABLE IF EXISTS cash_advances CASCADE;

-- This statement adds, changes, or removes saved database records.
DELETE FROM notifications
WHERE kind IN ('budget_request', 'cash_advance');

-- This statement creates or changes a database table, field, or index.
ALTER TABLE notifications
    ADD COLUMN IF NOT EXISTS payment_id BIGINT REFERENCES payment(payment_id) ON DELETE CASCADE;

DO $$
DECLARE notification_constraint RECORD;
BEGIN
    FOR notification_constraint IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.notifications'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%kind%'
    LOOP
        EXECUTE format('ALTER TABLE public.notifications DROP CONSTRAINT %I',
                       notification_constraint.conname);
    END LOOP;
    -- This statement creates or changes a database table, field, or index.
    ALTER TABLE notifications
        ADD CONSTRAINT notifications_kind_check
        CHECK (kind IN ('transaction'));
END $$;

-- This statement creates or changes a database table, field, or index.
CREATE INDEX IF NOT EXISTS notifications_payment_idx
    ON notifications (payment_id)
    WHERE payment_id IS NOT NULL;

-- This statement creates or changes a database table, field, or index.
ALTER TABLE administrator
    ADD COLUMN IF NOT EXISTS office_id BIGINT REFERENCES office(office_id);

-- This statement creates or changes a database table, field, or index.
ALTER TABLE program_fee
    ADD COLUMN IF NOT EXISTS program_id BIGINT REFERENCES program(program_id);

-- This statement adds, changes, or removes saved database records.
UPDATE program_fee fee
SET program_id = program.program_id
FROM program
WHERE fee.program_id IS NULL
  AND LOWER(BTRIM(fee.course_program)) = LOWER(BTRIM(program.program_code));

-- This statement creates or changes a database table, field, or index.
ALTER TABLE assessment_item
    ADD COLUMN IF NOT EXISTS fee_id BIGINT REFERENCES program_fee(fee_id);

-- This statement adds, changes, or removes saved database records.
UPDATE user_account
SET role = 'cashier'
WHERE role = 'staff';

-- This statement adds, changes, or removes saved database records.
UPDATE booklet_configuration
SET booklet_count = cardinality(subject_ids) * 2,
    updated_at = NOW();
