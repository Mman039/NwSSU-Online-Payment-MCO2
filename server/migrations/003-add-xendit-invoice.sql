-- Add the Xendit invoice link to databases created before Xendit checkout.
ALTER TABLE payment
ADD COLUMN IF NOT EXISTS xendit_invoice_id TEXT UNIQUE;
