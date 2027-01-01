BEGIN;
ALTER TABLE users ADD COLUMN can_read_identity BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE sales ADD COLUMN sold_at TIMESTAMPTZ(3);
-- Preserve existing sales without updating locked rows.
ALTER TABLE sales DISABLE TRIGGER check_document;
UPDATE sales SET sold_at=created_at;
ALTER TABLE sales ENABLE TRIGGER check_document;
ALTER TABLE sales ALTER COLUMN sold_at SET DEFAULT CURRENT_TIMESTAMP,
  ALTER COLUMN sold_at SET NOT NULL;
CREATE INDEX sales_sold_at_idx ON sales(sold_at);
ALTER TABLE sale_items ADD COLUMN product_label TEXT, ADD COLUMN location_snapshot TEXT;
ALTER TABLE identity_records ADD COLUMN sale_id INTEGER UNIQUE REFERENCES sales(id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE TABLE identity_audits (
  id SERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  action TEXT NOT NULL,
  purpose TEXT
);
CREATE INDEX identity_audits_sale_id_idx ON identity_audits(sale_id);
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON identity_audits FOR EACH ROW EXECUTE FUNCTION reject_change();
REVOKE ALL ON identity_audits FROM PUBLIC;
COMMIT;
