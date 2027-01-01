BEGIN;
DROP TRIGGER check_document ON orders;
ALTER TABLE orders DROP CONSTRAINT orders_status_check;
UPDATE orders SET status = CASE status WHEN 'DRAFT' THEN 'EN_ATTENTE'
  WHEN 'VALIDATED' THEN 'CONFIRMEE' WHEN 'CANCELLED' THEN 'ANNULEE' END;
ALTER TABLE orders ALTER COLUMN status SET DEFAULT 'EN_ATTENTE',
  ADD CHECK (status IN ('EN_ATTENTE','CONFIRMEE','EN_PREPARATION','EN_LIVRAISON','LIVREE','ANNULEE'));

CREATE TABLE order_events (
  id SERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  actor_id INTEGER REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  status TEXT NOT NULL,
  action TEXT NOT NULL
);
CREATE INDEX order_events_order_id_id_idx ON order_events(order_id,id);
INSERT INTO order_events(order_id,status,action) SELECT id,status,'État à la migration' FROM orders;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON order_events FOR EACH ROW EXECUTE FUNCTION reject_change();

CREATE FUNCTION check_order() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE item record;
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.status<>'EN_ATTENTE' THEN RAISE EXCEPTION 'Pending order required'; END IF;
   RETURN NEW;
 END IF;
 IF NOT (CASE OLD.status
   WHEN 'EN_ATTENTE' THEN NEW.status IN ('CONFIRMEE','ANNULEE')
   WHEN 'CONFIRMEE' THEN NEW.status IN ('EN_PREPARATION','ANNULEE')
   WHEN 'EN_PREPARATION' THEN NEW.status IN ('EN_LIVRAISON','LIVREE','ANNULEE')
   WHEN 'EN_LIVRAISON' THEN NEW.status='LIVREE'
   ELSE false END) THEN RAISE EXCEPTION 'Invalid transition'; END IF;
 IF NEW.status='CONFIRMEE' THEN
   FOR item IN SELECT stock_id,quantity FROM order_items WHERE order_id=NEW.id ORDER BY stock_id LOOP
     PERFORM 1 FROM stocks WHERE id=item.stock_id AND quantity>=item.quantity FOR UPDATE;
     IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient stock'; END IF;
   END LOOP;
   IF NOT FOUND THEN RAISE EXCEPTION 'Empty order'; END IF;
 END IF;
 IF NEW.status='ANNULEE' AND (EXISTS(SELECT FROM sales WHERE order_id=NEW.id AND status='CONFIRMED')
    OR EXISTS(SELECT FROM payments WHERE order_id=NEW.id)) THEN RAISE EXCEPTION 'Payment or sale exists'; END IF;
 IF NEW.status='EN_LIVRAISON' AND NOT EXISTS(SELECT FROM deliveries WHERE order_id=NEW.id AND trim(address)<>'')
 THEN RAISE EXCEPTION 'Delivery required'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER check_order BEFORE INSERT OR UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION check_order();

CREATE OR REPLACE FUNCTION guard_items() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE state text;
BEGIN
 IF TG_TABLE_NAME='sale_items' THEN
   IF TG_OP='UPDATE' AND NEW.sale_id<>OLD.sale_id THEN RAISE EXCEPTION 'Sale change forbidden'; END IF;
   SELECT status INTO state FROM sales WHERE id=COALESCE(NEW.sale_id,OLD.sale_id) FOR UPDATE;
 ELSE
   IF TG_OP='UPDATE' AND NEW.order_id<>OLD.order_id THEN RAISE EXCEPTION 'Order change forbidden'; END IF;
   SELECT status INTO state FROM orders WHERE id=COALESCE(NEW.order_id,OLD.order_id) FOR UPDATE;
 END IF;
 IF state IS DISTINCT FROM (CASE WHEN TG_TABLE_NAME='order_items' THEN 'EN_ATTENTE' ELSE 'DRAFT' END) THEN RAISE EXCEPTION 'Document locked'; END IF;
 RETURN COALESCE(NEW,OLD);
END $$;
CREATE OR REPLACE FUNCTION check_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE item record;
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.status<>'DRAFT' THEN RAISE EXCEPTION 'Draft required'; END IF;
   RETURN NEW;
 END IF;
 IF OLD.status<>'DRAFT' THEN RAISE EXCEPTION 'Document locked'; END IF;
 IF NEW.status='CONFIRMED' THEN
   IF NEW.order_id IS NOT NULL THEN
     PERFORM 1 FROM orders WHERE id=NEW.order_id AND status IN ('CONFIRMEE','EN_PREPARATION','EN_LIVRAISON','LIVREE') AND customer_id=NEW.customer_id FOR UPDATE;
     IF NOT FOUND THEN RAISE EXCEPTION 'Invalid order'; END IF;
   END IF;
   FOR item IN SELECT stock_id,quantity FROM sale_items WHERE sale_id=NEW.id ORDER BY stock_id LOOP
     UPDATE stocks SET quantity=quantity-item.quantity WHERE id=item.stock_id AND quantity>=item.quantity;
     IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient stock'; END IF;
     INSERT INTO stock_movements(stock_id,kind,delta,actor_id,sale_id)
       VALUES(item.stock_id,'OUT',-item.quantity,NEW.seller_id,NEW.id);
   END LOOP;
   IF NOT FOUND THEN RAISE EXCEPTION 'Empty sale'; END IF;
 END IF;
 RETURN NEW;
END $$;
COMMIT;
