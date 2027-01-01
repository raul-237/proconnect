ALTER TABLE users
  ADD COLUMN password_hash TEXT,
  ADD COLUMN session_hash TEXT UNIQUE,
  ADD COLUMN session_until TIMESTAMPTZ(3),
  ADD COLUMN reset_hash TEXT UNIQUE,
  ADD COLUMN reset_until TIMESTAMPTZ(3);
CREATE UNIQUE INDEX users_lower_email ON users (lower(email));
