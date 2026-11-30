-- ================================================================
-- FILE: 011-repair-receipt-items.sql
-- Purpose: This file creates or changes database tables, fields, rules, or test data.
-- Read each SQL statement carefully because it directly changes saved data or database structure.
-- ================================================================

-- Repair receipts whose purchase-item relationship was not populated.
-- This statement adds, changes, or removes saved database records.
INSERT INTO receipt_item (receipt_id, purchase_item_id)
SELECT receipt.receipt_id, purchase_item.purchase_item_id
FROM digital_receipt receipt
JOIN payment ON payment.payment_id = receipt.payment_id
JOIN purchase_item ON purchase_item.purchase_id = payment.purchase_id
ON CONFLICT (purchase_item_id) DO NOTHING;
