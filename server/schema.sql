-- ================================================================
-- FILE: schema.sql
-- Purpose: This file creates or changes database tables, fields, rules, or test data.
-- Read each SQL statement carefully because it directly changes saved data or database structure.
-- ================================================================

-- Main database layout for accounts, student/admin profiles, and login sessions.
-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS user_account (
    user_id BIGSERIAL PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL
        CHECK (role IN ('student', 'cashier', 'asbao')),
    account_status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (account_status IN ('active', 'inactive', 'locked')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS sessions (
    token_hash CHAR(64) PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES user_account(user_id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- This statement creates or changes a database table, field, or index.
CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions (expires_at);

-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS student (
    student_id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL UNIQUE REFERENCES user_account(user_id) ON DELETE CASCADE,
    student_no VARCHAR(20) NOT NULL UNIQUE,
    full_name VARCHAR(100) NOT NULL,
    course_program VARCHAR(100),
    contact_no VARCHAR(20)
);

-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS administrator (
    admin_id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL UNIQUE REFERENCES user_account(user_id) ON DELETE CASCADE,
    full_name VARCHAR(100) NOT NULL,
    position VARCHAR(50)
);

-- Catalog and purchase tables keep the server's prices and payment history.
-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS office (
    office_id BIGSERIAL PRIMARY KEY,
    office_name VARCHAR(100) NOT NULL UNIQUE
);

-- This statement adds, changes, or removes saved database records.
INSERT INTO office (office_name)
VALUES ('Cashier')
ON CONFLICT (office_name) DO NOTHING;

-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS item (
    item_id BIGSERIAL PRIMARY KEY,
    product_code VARCHAR(100) NOT NULL UNIQUE,
    item_name VARCHAR(100) NOT NULL,
    unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
    office_id BIGINT REFERENCES office(office_id),
    is_available BOOLEAN NOT NULL DEFAULT TRUE
);

-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS purchase (
    purchase_id BIGSERIAL PRIMARY KEY,
    purchase_ref VARCHAR(50) NOT NULL UNIQUE,
    user_id BIGINT NOT NULL REFERENCES user_account(user_id),
    student_id BIGINT REFERENCES student(student_id),
    purchase_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    total_amount NUMERIC(10, 2) NOT NULL CHECK (total_amount > 0),
    purchase_status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (purchase_status IN ('pending', 'paid', 'failed'))
);

-- This statement creates or changes a database table, field, or index.
CREATE INDEX IF NOT EXISTS purchase_user_date_idx
    ON purchase (user_id, purchase_date DESC);
-- This statement creates or changes a database table, field, or index.
CREATE INDEX IF NOT EXISTS purchase_status_idx ON purchase (purchase_status);

-- A purchase has one payment record. The Xendit invoice ID links it to checkout.
-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS payment (
    payment_id BIGSERIAL PRIMARY KEY,
    purchase_id BIGINT NOT NULL UNIQUE REFERENCES purchase(purchase_id) ON DELETE CASCADE,
    amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
    transaction_ref VARCHAR(50) NOT NULL UNIQUE,
    payment_date TIMESTAMPTZ,
    payment_status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (payment_status IN ('pending', 'paid', 'failed')),
    or_no VARCHAR(30) UNIQUE,
    xendit_invoice_id TEXT UNIQUE,
    payment_method VARCHAR(50) NOT NULL DEFAULT 'GCash',
    currency VARCHAR(10) NOT NULL DEFAULT 'PHP',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Receipts and receipt items are created after the payment is confirmed as paid.
-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS digital_receipt (
    receipt_id BIGSERIAL PRIMARY KEY,
    payment_id BIGINT NOT NULL UNIQUE REFERENCES payment(payment_id) ON DELETE CASCADE,
    office_id BIGINT NOT NULL REFERENCES office(office_id),
    receipt_no VARCHAR(30) NOT NULL UNIQUE,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    receipt_status VARCHAR(20) NOT NULL DEFAULT 'issued'
        CHECK (receipt_status IN ('issued', 'void'))
);

-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS purchase_item (
    purchase_item_id BIGSERIAL PRIMARY KEY,
    purchase_id BIGINT NOT NULL REFERENCES purchase(purchase_id) ON DELETE CASCADE,
    item_id BIGINT NOT NULL REFERENCES item(item_id),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
    subtotal NUMERIC(10, 2) NOT NULL CHECK (subtotal >= 0)
);

-- This statement creates or changes a database table, field, or index.
CREATE INDEX IF NOT EXISTS purchase_item_purchase_idx
    ON purchase_item (purchase_id);

-- Each purchased item can be claimed from its assigned office once.
-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS claim (
    claim_id BIGSERIAL PRIMARY KEY,
    purchase_item_id BIGINT NOT NULL UNIQUE
        REFERENCES purchase_item(purchase_item_id) ON DELETE CASCADE,
    claim_date TIMESTAMPTZ,
    received_by VARCHAR(100),
    claim_status VARCHAR(20) NOT NULL DEFAULT 'unclaimed'
        CHECK (claim_status IN ('unclaimed', 'claimed'))
);

-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS receipt_item (
    receipt_item_id BIGSERIAL PRIMARY KEY,
    receipt_id BIGINT NOT NULL REFERENCES digital_receipt(receipt_id) ON DELETE CASCADE,
    purchase_item_id BIGINT NOT NULL UNIQUE
        REFERENCES purchase_item(purchase_item_id) ON DELETE CASCADE
);

-- Save provider event IDs so a repeated callback is not processed twice.
-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS webhook_events (
    event_id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Notifications are saved per user and can be marked as read.
-- This statement creates or changes a database table, field, or index.
CREATE TABLE IF NOT EXISTS notifications (
    id BIGSERIAL PRIMARY KEY,
    recipient_id BIGINT NOT NULL REFERENCES user_account(user_id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('transaction')),
    payment_id BIGINT REFERENCES payment(payment_id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    related_id TEXT,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- This statement creates or changes a database table, field, or index.
CREATE INDEX IF NOT EXISTS notifications_recipient_created_idx
    ON notifications (recipient_id, created_at DESC);
