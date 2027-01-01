ALTER TABLE stock_movements
  ADD COLUMN location_snapshot TEXT,
  ADD COLUMN quantity_after INTEGER;

-- Include movements created by the sales trigger and the catalogue.
CREATE FUNCTION snapshot_stock_movement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT location, quantity INTO STRICT NEW.location_snapshot, NEW.quantity_after
  FROM stocks WHERE id = NEW.stock_id;
  RETURN NEW;
END $$;

CREATE TRIGGER snapshot_movement BEFORE INSERT ON stock_movements
FOR EACH ROW EXECUTE FUNCTION snapshot_stock_movement();
