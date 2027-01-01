BEGIN;
ALTER TABLE expenses ADD COLUMN request_id TEXT UNIQUE;
CREATE TABLE refunds (
  id SERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reference TEXT NOT NULL UNIQUE,
  amount DECIMAL(16,2) NOT NULL CHECK (amount>0),
  method TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (trim(reason)<>''),
  refunded_at TIMESTAMPTZ(3) NOT NULL,
  payment_id INTEGER NOT NULL REFERENCES payments(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  actor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX refunds_payment_id_idx ON refunds(payment_id);
CREATE TABLE sale_costs (
  id SERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  amount DECIMAL(16,2) NOT NULL CHECK (amount>=0),
  sale_id INTEGER NOT NULL UNIQUE REFERENCES sales(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  actor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE
);
ALTER TABLE financial_transactions DROP CONSTRAINT financial_transactions_check,
 ADD COLUMN refund_id INTEGER UNIQUE REFERENCES refunds(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT financial_transactions_check CHECK(amount>0 AND num_nonnulls(payment_id,expense_id,refund_id)=1
 AND ((direction='IN' AND payment_id IS NOT NULL) OR (direction='OUT' AND payment_id IS NULL)));
CREATE FUNCTION post_refund() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO financial_transactions(direction,amount,actor_id,refund_id)
 VALUES('OUT',NEW.amount,NEW.actor_id,NEW.id);
 RETURN NEW;
END $$;
CREATE TRIGGER post_refund AFTER INSERT ON refunds FOR EACH ROW EXECUTE FUNCTION post_refund();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON refunds FOR EACH ROW EXECUTE FUNCTION reject_change();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON sale_costs FOR EACH ROW EXECUTE FUNCTION reject_change();
COMMIT;
