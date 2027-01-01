-- Base de test vide uniquement
BEGIN;
INSERT INTO users(id,name,email,role) VALUES(1,'Test','test@example.org','ADMIN');
INSERT INTO customers(id,name) VALUES(1,'Test');
INSERT INTO categories(id,name) VALUES(1,'Test');
INSERT INTO products(id,name,sku,price,condition,category_id,editor_id) VALUES(1,'Test','T',100,'NEW',1,1);
INSERT INTO stocks(id,product_id,location,quantity) VALUES(1,1,'A',2),(2,1,'B',0);
INSERT INTO orders(id,user_id,customer_id,reference) VALUES(1,1,1,'O');
INSERT INTO order_items(order_id,stock_id,quantity,unit_price) VALUES(1,2,1,100);
INSERT INTO sales(id,seller_id,customer_id,reference) VALUES(1,1,1,'S');
INSERT INTO sale_items(sale_id,stock_id,quantity,unit_price) VALUES(1,1,2,100),(1,2,1,100);
DO $$
BEGIN
 BEGIN
  UPDATE orders SET status='CONFIRMEE';
  ASSERT false;
 EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM='Insufficient stock';
 END;
 BEGIN
  UPDATE sales SET status='CONFIRMED';
  ASSERT false;
 EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM='Insufficient stock';
 END;
 ASSERT (SELECT quantity FROM stocks WHERE id=1)=2;
 UPDATE stocks SET quantity=1 WHERE id=2;
 UPDATE orders SET status='CONFIRMEE';
 UPDATE sales SET status='CONFIRMED';
 ASSERT (SELECT sum(quantity) FROM stocks)=0;
 ASSERT (SELECT count(*) FROM stock_movements)=2;
 INSERT INTO payments(reference,amount,method,sale_id,actor_id) VALUES('A',100,'cash',1,1),('B',200,'cash',1,1);
 INSERT INTO expenses(category,amount,spent_on,actor_id) VALUES('Transport',50,current_date,1);
 ASSERT (SELECT sum(CASE direction WHEN 'IN' THEN amount ELSE -amount END) FROM financial_transactions)=250;
END $$;
ROLLBACK;
