-- ================================================================
-- FILE: 002-migrate-transactions.sql
-- Purpose: This file creates or changes database tables, fields, rules, or test data.
-- Read each SQL statement carefully because it directly changes saved data or database structure.
-- ================================================================

-- Move old transaction records into the current purchase, payment, and receipt
-- tables. If the old transaction tables are absent, this migration does nothing.
DO $$
BEGIN
    IF to_regclass('public.transactions') IS NULL
       OR to_regclass('public.transaction_items') IS NULL THEN
        RETURN;
    END IF;

    -- This statement adds, changes, or removes saved database records.
    INSERT INTO office (office_name)
    SELECT DISTINCT claim_office
    FROM transaction_items
    WHERE claim_office IS NOT NULL
    ON CONFLICT (office_name) DO NOTHING;

    -- This statement adds, changes, or removes saved database records.
    INSERT INTO item (product_code, item_name, unit_price, office_id)
    SELECT DISTINCT ON (legacy.product_id)
           legacy.product_id,
           legacy.name,
           legacy.unit_price_cents::NUMERIC / 100,
           office.office_id
    FROM transaction_items legacy
    LEFT JOIN office ON office.office_name = legacy.claim_office
    ORDER BY legacy.product_id, legacy.id
    ON CONFLICT (product_code) DO NOTHING;

    -- This statement adds, changes, or removes saved database records.
    INSERT INTO purchase
        (purchase_ref, user_id, student_id, purchase_date, total_amount, purchase_status)
    SELECT legacy.id,
           legacy.user_id,
           student.student_id,
           legacy.created_at,
           legacy.total_cents::NUMERIC / 100,
           legacy.status
    FROM transactions legacy
    LEFT JOIN student ON student.user_id = legacy.user_id
    ON CONFLICT (purchase_ref) DO NOTHING;

    -- This statement adds, changes, or removes saved database records.
    INSERT INTO payment
        (purchase_id, amount, transaction_ref, payment_date, payment_status, or_no,
         payment_method, currency, created_at)
    SELECT purchase.purchase_id,
           purchase.total_amount,
           legacy.id,
           legacy.paid_at,
           legacy.status,
           CASE WHEN legacy.status = 'paid'
                THEN 'OR-' || purchase.purchase_id::TEXT
                ELSE NULL
           END,
           legacy.payment_method,
           legacy.currency,
           legacy.created_at
    FROM transactions legacy
    JOIN purchase ON purchase.purchase_ref = legacy.id
    ON CONFLICT (transaction_ref) DO NOTHING;

    -- This statement creates or changes a database table, field, or index.
    ALTER TABLE purchase_item ADD COLUMN legacy_transaction_item_id BIGINT;

    -- This statement adds, changes, or removes saved database records.
    INSERT INTO purchase_item
        (purchase_id, item_id, quantity, unit_price, subtotal, legacy_transaction_item_id)
    SELECT purchase.purchase_id,
           item.item_id,
           legacy.quantity,
           legacy.unit_price_cents::NUMERIC / 100,
           (legacy.unit_price_cents::NUMERIC * legacy.quantity) / 100,
           legacy.id
    FROM transaction_items legacy
    JOIN purchase ON purchase.purchase_ref = legacy.transaction_id
    JOIN item ON item.product_code = legacy.product_id;

    -- This statement adds, changes, or removes saved database records.
    INSERT INTO claim
        (purchase_item_id, claim_date, claim_status)
    SELECT purchase_item.purchase_item_id,
           legacy.claimed_at,
           legacy.claim_status
    FROM purchase_item
    JOIN transaction_items legacy
      ON legacy.id = purchase_item.legacy_transaction_item_id
    ON CONFLICT (purchase_item_id) DO NOTHING;

    -- This statement adds, changes, or removes saved database records.
    INSERT INTO digital_receipt
        (payment_id, office_id, receipt_no, issued_at, receipt_status)
    SELECT payment.payment_id,
           office.office_id,
           'RCPT-' || payment.payment_id::TEXT,
           COALESCE(payment.payment_date, NOW()),
           'issued'
    FROM payment
    JOIN purchase ON purchase.purchase_id = payment.purchase_id
    JOIN office ON office.office_name = 'Cashier'
    WHERE payment.payment_status = 'paid'
    ON CONFLICT (payment_id) DO NOTHING;

    -- This statement adds, changes, or removes saved database records.
    INSERT INTO receipt_item (receipt_id, purchase_item_id)
    SELECT receipt.receipt_id, purchase_item.purchase_item_id
    FROM digital_receipt receipt
    JOIN payment ON payment.payment_id = receipt.payment_id
    JOIN purchase_item ON purchase_item.purchase_id = payment.purchase_id
    ON CONFLICT (purchase_item_id) DO NOTHING;

    -- This statement creates or changes a database table, field, or index.
    ALTER TABLE purchase_item DROP COLUMN legacy_transaction_item_id;
    -- This statement creates or changes a database table, field, or index.
    DROP TABLE transaction_items;
    -- This statement creates or changes a database table, field, or index.
    DROP TABLE transactions;
END
$$;
