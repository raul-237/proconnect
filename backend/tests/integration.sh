#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$(pg_config --bindir):$PATH"
export PGHOST="$PWD/.local" PGPORT=5432 NODE_ENV=development SMTP_URL=''
export CNI_KEY="$(node -p "require('crypto').randomBytes(32).toString('base64')")"
export CNI_RETENTION_DAYS=30
export CHECKPOINT_DISABLE=1
export JWT_SECRET="$(node -p "require('crypto').randomBytes(32).toString('hex')")" 
suites=(integration checkout dashboard)
if [[ ${1:-} == --qa ]]; then
  npm test
  test -s ../mobile/dist/index.html || { echo "Export web mobile manquant"; exit 1; }
  suites=(http integration checkout dashboard auth-redirect products mobile)
fi
bash local-db.sh
npm --prefix ../admin run build
template=pc_schema_$$
name=pc_test_$$
restore=pc_restore_$$
export DATABASE_URL="postgresql://$(whoami)@localhost/$name?host=$PGHOST"
cleanup(){
  if [[ ${restoring:-} == yes ]]; then dropdb --if-exists "$restore"; fi
  if [[ ${testing:-} == yes ]]; then dropdb --if-exists "$name"; fi
  dropdb --if-exists "$template"
}
createdb "$template"
trap cleanup EXIT
DATABASE_URL="postgresql://$(whoami)@localhost/$template?host=$PGHOST" node_modules/.bin/prisma migrate deploy >/dev/null
for suite in "${suites[@]}"; do
  createdb -T "$template" "$name"
  testing=yes
  if [[ $suite == http ]]; then
    node_modules/.bin/jest --runInBand tests/http.test.cjs
    TEST_LOCAL_API=isolated node --test ../mobile/tests/api.cjs
    createdb "$restore"
    restoring=yes
    pg_dump -Fc "$name" | pg_restore --exit-on-error --no-owner -d "$restore"
    test "$(psql -XAt -d "$restore" -c "SELECT count(*) FROM users u JOIN customers c ON c.user_id=u.id WHERE u.email='qa@example.org'")" = 1
    echo "Restauration PostgreSQL OK"
    dropdb "$restore"
    restoring=no
  else
    node "tests/$suite.cjs"
  fi
  dropdb "$name"
  testing=no
done
