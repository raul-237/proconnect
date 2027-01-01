ALTER TABLE orders ADD COLUMN payment_preference TEXT CHECK (payment_preference IN ('Espèces','MTN MoMo','Orange Money','Carte'));
