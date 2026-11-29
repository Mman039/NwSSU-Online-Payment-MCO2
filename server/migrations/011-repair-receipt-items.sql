-- Repair receipts whose purchase-item relationship was not populated.
INSERT INTO receipt_item (receipt_id, purchase_item_id)
SELECT receipt.receipt_id, purchase_item.purchase_item_id
FROM digital_receipt receipt
JOIN payment ON payment.payment_id = receipt.payment_id
JOIN purchase_item ON purchase_item.purchase_id = payment.purchase_id
ON CONFLICT (purchase_item_id) DO NOTHING;
