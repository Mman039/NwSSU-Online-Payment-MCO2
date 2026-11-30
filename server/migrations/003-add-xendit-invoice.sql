-- ================================================================
-- FILE: 003-add-xendit-invoice.sql
-- Purpose: This file creates or changes database tables, fields, rules, or test data.
-- Read each SQL statement carefully because it directly changes saved data or database structure.
-- ================================================================

-- Add the Xendit invoice link to databases created before Xendit checkout.
-- This statement creates or changes a database table, field, or index.
ALTER TABLE payment
ADD COLUMN IF NOT EXISTS xendit_invoice_id TEXT UNIQUE;
