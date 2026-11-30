-- ================================================================
-- FILE: 004-remove-obsolete-payment-provider.sql
-- Purpose: This file creates or changes database tables, fields, rules, or test data.
-- Read each SQL statement carefully because it directly changes saved data or database structure.
-- ================================================================

-- Remove the unused checkout ID column left by the former payment provider.
-- This statement creates or changes a database table, field, or index.
ALTER TABLE payment
DROP COLUMN IF EXISTS paymongo_checkout_session_id;
