BEGIN;
ALTER TABLE barter_transactions
 ADD COLUMN status TEXT NOT NULL DEFAULT 'LEGACY',
 ADD COLUMN received_category TEXT,
 ADD COLUMN received_brand TEXT,
 ADD COLUMN received_condition TEXT,
 ADD COLUMN given_condition TEXT,
 ADD COLUMN location TEXT,
 ADD COLUMN supplement DECIMAL(16,2),
 ADD COLUMN payment_method TEXT,
 ADD COLUMN reviewed_at TIMESTAMPTZ(3),
 ADD COLUMN reviewer_id INTEGER REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD COLUMN received_product_id INTEGER UNIQUE REFERENCES products(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 ADD CONSTRAINT barter_valid CHECK (status='LEGACY' OR (
   status IN ('PENDING','ACCEPTED','REJECTED') AND
   received_condition IS NOT NULL AND given_condition IS NOT NULL AND
   location IS NOT NULL AND received_category IS NOT NULL AND
   supplement IS NOT NULL AND supplement=given_value-received_value AND supplement>=0 AND
   ((supplement=0 AND payment_method IS NULL) OR (supplement>0 AND payment_method IS NOT NULL)) AND
   ((status='PENDING' AND reviewed_at IS NULL AND reviewer_id IS NULL) OR
    (status<>'PENDING' AND reviewed_at IS NOT NULL AND reviewer_id IS NOT NULL)) AND
   ((status='ACCEPTED')=(received_product_id IS NOT NULL))
 ));
ALTER TABLE barter_transactions ALTER COLUMN status SET DEFAULT 'PENDING';
COMMIT;
