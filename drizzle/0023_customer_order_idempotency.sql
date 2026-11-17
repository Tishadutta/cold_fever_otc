ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS client_request_id varchar(64),
  ADD COLUMN IF NOT EXISTS request_fingerprint text;

CREATE UNIQUE INDEX IF NOT EXISTS orders_customer_client_request
  ON orders (customer_id, client_request_id);
