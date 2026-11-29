-- Main database layout for accounts, student/admin profiles, and login sessions.
CREATE TABLE IF NOT EXISTS user_account (
    user_id BIGSERIAL PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL
        CHECK (role IN ('student', 'staff', 'admin', 'admin2')),
    account_status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (account_status IN ('active', 'inactive', 'locked')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
    token_hash CHAR(64) PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES user_account(user_id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS student (
    student_id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL UNIQUE REFERENCES user_account(user_id) ON DELETE CASCADE,
    student_no VARCHAR(20) NOT NULL UNIQUE,
    full_name VARCHAR(100) NOT NULL,
    course_program VARCHAR(100),
    contact_no VARCHAR(20)
);

CREATE TABLE IF NOT EXISTS administrator (
    admin_id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL UNIQUE REFERENCES user_account(user_id) ON DELETE CASCADE,
    full_name VARCHAR(100) NOT NULL,
    position VARCHAR(50)
);

-- Catalog and purchase tables keep the server's prices and payment history.
CREATE TABLE IF NOT EXISTS office (
    office_id BIGSERIAL PRIMARY KEY,
    office_name VARCHAR(100) NOT NULL UNIQUE
);

INSERT INTO office (office_name)
VALUES ('Cashier')
ON CONFLICT (office_name) DO NOTHING;

CREATE TABLE IF NOT EXISTS item (
    item_id BIGSERIAL PRIMARY KEY,
    product_code VARCHAR(100) NOT NULL UNIQUE,
    item_name VARCHAR(100) NOT NULL,
    unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
    office_id BIGINT REFERENCES office(office_id),
    is_available BOOLEAN NOT NULL DEFAULT TRUE
);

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

CREATE INDEX IF NOT EXISTS purchase_user_date_idx
    ON purchase (user_id, purchase_date DESC);
CREATE INDEX IF NOT EXISTS purchase_status_idx ON purchase (purchase_status);

-- A purchase has one payment record. The Xendit invoice ID links it to checkout.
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
CREATE TABLE IF NOT EXISTS digital_receipt (
    receipt_id BIGSERIAL PRIMARY KEY,
    payment_id BIGINT NOT NULL UNIQUE REFERENCES payment(payment_id) ON DELETE CASCADE,
    office_id BIGINT NOT NULL REFERENCES office(office_id),
    receipt_no VARCHAR(30) NOT NULL UNIQUE,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    receipt_status VARCHAR(20) NOT NULL DEFAULT 'issued'
        CHECK (receipt_status IN ('issued', 'void'))
);

CREATE TABLE IF NOT EXISTS purchase_item (
    purchase_item_id BIGSERIAL PRIMARY KEY,
    purchase_id BIGINT NOT NULL REFERENCES purchase(purchase_id) ON DELETE CASCADE,
    item_id BIGINT NOT NULL REFERENCES item(item_id),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
    subtotal NUMERIC(10, 2) NOT NULL CHECK (subtotal >= 0)
);

CREATE INDEX IF NOT EXISTS purchase_item_purchase_idx
    ON purchase_item (purchase_id);

-- Each purchased item can be claimed from its assigned office once.
CREATE TABLE IF NOT EXISTS claim (
    claim_id BIGSERIAL PRIMARY KEY,
    purchase_item_id BIGINT NOT NULL UNIQUE
        REFERENCES purchase_item(purchase_item_id) ON DELETE CASCADE,
    claim_date TIMESTAMPTZ,
    received_by VARCHAR(100),
    claim_status VARCHAR(20) NOT NULL DEFAULT 'unclaimed'
        CHECK (claim_status IN ('unclaimed', 'claimed'))
);

CREATE TABLE IF NOT EXISTS receipt_item (
    receipt_item_id BIGSERIAL PRIMARY KEY,
    receipt_id BIGINT NOT NULL REFERENCES digital_receipt(receipt_id) ON DELETE CASCADE,
    purchase_item_id BIGINT NOT NULL UNIQUE
        REFERENCES purchase_item(purchase_item_id) ON DELETE CASCADE
);

-- Save provider event IDs so a repeated callback is not processed twice.
CREATE TABLE IF NOT EXISTS webhook_events (
    event_id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Staff budget requests and their uploaded documents.
CREATE TABLE IF NOT EXISTS budget_requests (
    id TEXT PRIMARY KEY,
    requester_id BIGINT NOT NULL REFERENCES user_account(user_id),
    department TEXT NOT NULL,
    purpose TEXT NOT NULL,
    requested_cents BIGINT NOT NULL CHECK (requested_cents > 0),
    needed_date DATE,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected')),
    decision_note TEXT,
    decided_by BIGINT REFERENCES user_account(user_id),
    decided_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS budget_requests_status_created_idx
    ON budget_requests (status, created_at DESC);

CREATE TABLE IF NOT EXISTS budget_documents (
    id BIGSERIAL PRIMARY KEY,
    request_id TEXT NOT NULL REFERENCES budget_requests(id) ON DELETE CASCADE,
    original_name TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size INTEGER NOT NULL CHECK (file_size >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Staff cash advances, returned amounts, and their supporting documents.
CREATE TABLE IF NOT EXISTS cash_advances (
    id TEXT PRIMARY KEY,
    submitter_id BIGINT NOT NULL REFERENCES user_account(user_id),
    department TEXT NOT NULL,
    purpose TEXT NOT NULL,
    original_advance_cents BIGINT NOT NULL CHECK (original_advance_cents > 0),
    total_expenses_cents BIGINT NOT NULL CHECK (total_expenses_cents >= 0),
    cash_returned_cents BIGINT NOT NULL CHECK (cash_returned_cents >= 0),
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'verified', 'discrepancy')),
    verification_note TEXT,
    verified_by BIGINT REFERENCES user_account(user_id),
    verified_at TIMESTAMPTZ,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS cash_advances_status_received_idx
    ON cash_advances (status, received_at DESC);

CREATE TABLE IF NOT EXISTS cash_advance_documents (
    id BIGSERIAL PRIMARY KEY,
    advance_id TEXT NOT NULL REFERENCES cash_advances(id) ON DELETE CASCADE,
    original_name TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size INTEGER NOT NULL CHECK (file_size >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Notifications are saved per user and can be marked as read.
CREATE TABLE IF NOT EXISTS notifications (
    id BIGSERIAL PRIMARY KEY,
    recipient_id BIGINT NOT NULL REFERENCES user_account(user_id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('budget_request', 'cash_advance', 'transaction')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    related_id TEXT,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS notifications_recipient_created_idx
    ON notifications (recipient_id, created_at DESC);
