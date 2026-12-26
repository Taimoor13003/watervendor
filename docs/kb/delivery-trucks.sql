-- Delivery trucks and the truck of each customer. Run once on live BEFORE the code
-- that uses them is deployed. Only adds two empty tables; safe to re-run.
-- A re-import with replace-data-from-staging.sh empties every table: save these two
-- first (pg_dump --data-only -t delivery_trucks -t customer_trucks) and load them after.
BEGIN;

CREATE TABLE IF NOT EXISTS delivery_trucks (
  id SERIAL PRIMARY KEY,
  name VARCHAR(50) NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS delivery_trucks_name_key ON delivery_trucks (name);

CREATE TABLE IF NOT EXISTS customer_trucks (
  customerid INTEGER PRIMARY KEY,
  truckid INTEGER NOT NULL REFERENCES delivery_trucks (id) ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS customer_trucks_truckid_idx ON customer_trucks (truckid);

-- As on every table made through Supabase: closed to the public API. The app
-- connects as the owner and is not affected.
ALTER TABLE delivery_trucks ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_trucks ENABLE ROW LEVEL SECURITY;

COMMIT;
