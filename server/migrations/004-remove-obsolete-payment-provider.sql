-- Remove the unused checkout ID column left by the former payment provider.
ALTER TABLE payment
DROP COLUMN IF EXISTS paymongo_checkout_session_id;
