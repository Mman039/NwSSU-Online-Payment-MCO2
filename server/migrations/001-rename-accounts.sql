-- ================================================================
-- FILE: 001-rename-accounts.sql
-- Purpose: This file creates or changes database tables, fields, rules, or test data.
-- Read each SQL statement carefully because it directly changes saved data or database structure.
-- ================================================================

-- Rename the old accounts table only when the new table does not already exist.
-- This keeps older installations working without overwriting current accounts.
DO $$
BEGIN
    IF to_regclass('public.user_account') IS NULL
       AND EXISTS (
           SELECT 1
           FROM pg_class c
           JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public'
             AND c.relname = 'users'
             AND c.relkind = 'r'
       ) THEN
        -- This statement creates or changes a database table, field, or index.
        ALTER TABLE public.users RENAME TO user_account;
    END IF;

    IF to_regclass('public.user_account') IS NOT NULL THEN
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'user_account'
              AND column_name = 'id'
        ) AND NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'user_account'
              AND column_name = 'user_id'
        ) THEN
            -- This statement creates or changes a database table, field, or index.
            ALTER TABLE public.user_account RENAME COLUMN id TO user_id;
        END IF;

        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'user_account'
              AND column_name = 'password_hash'
        ) AND NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'user_account'
              AND column_name = 'password'
        ) THEN
            -- This statement creates or changes a database table, field, or index.
            ALTER TABLE public.user_account RENAME COLUMN password_hash TO password;
        END IF;

        -- This statement creates or changes a database table, field, or index.
        ALTER TABLE public.user_account
            ALTER COLUMN username TYPE VARCHAR(50) USING username::VARCHAR(50),
            ALTER COLUMN role TYPE VARCHAR(20) USING role::VARCHAR(20),
            ALTER COLUMN password TYPE VARCHAR(255) USING password::VARCHAR(255);
        -- This statement creates or changes a database table, field, or index.
        ALTER TABLE public.user_account
            ADD COLUMN IF NOT EXISTS account_status VARCHAR(20) NOT NULL DEFAULT 'active';
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = 'user_account_account_status_check'
              AND conrelid = 'public.user_account'::regclass
        ) THEN
            -- This statement creates or changes a database table, field, or index.
            ALTER TABLE public.user_account
                ADD CONSTRAINT user_account_account_status_check
                CHECK (account_status IN ('active', 'inactive', 'locked'));
        END IF;
    END IF;
END
$$;
