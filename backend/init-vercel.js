const { spawnSync } = require('node:child_process');
const { writeFileSync, readFileSync, cpSync, mkdtempSync } = require('node:fs');
const { PrismaClient } = require('@prisma/client');
const { tmpdir } = require('node:os');

async function inspect(url) {
  const db = new PrismaClient({ datasourceUrl: url });
  try {
    const [row] = await db.$queryRaw`
      SELECT to_regclass('users') IS NOT NULL AS ready,
        to_regclass('_prisma_migrations') IS NOT NULL AS history,
        EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
          WHERE n.nspname = current_schema() AND c.relname IN ('orders','products','stocks','sales','customers')) AS partial,
        EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
          WHERE n.nspname = current_schema() AND c.relname <> '_prisma_migrations'
          AND c.relkind IN ('r','p','v','m','f','S')) AS occupied`;
    if (row.history && !row.occupied) {
      const entries = await db.$queryRaw`SELECT migration_name, logs, finished_at, rolled_back_at FROM _prisma_migrations`;
      row.retry = entries.length === 1 && !entries[0].finished_at && !entries[0].rolled_back_at &&
        entries[0].migration_name === '202612230001_init' && /42501/.test(entries[0].logs) && /revoke/i.test(entries[0].logs);
    }
    return row;
  } finally {
    await db.$disconnect();
  }
}

// Sur les bases gérées sans droit REVOKE, refuser la migration si PUBLIC a
// le moindre privilège sur les tables CNI. Les migrations locales restent intactes.
function managedSchema() {
  const dir = mkdtempSync(tmpdir() + '/proconnect-');
  cpSync(__dirname + '/prisma', dir, {recursive: true});
  for (const [migration, table] of [['202612230001_init','identity_records'], ['202612240005_sales_identity','identity_audits']]) {
    const file = dir + '/migrations/' + migration + '/migration.sql';
    const sql = readFileSync(file, 'utf8');
    writeFileSync(file, sql.replace('REVOKE ALL ON ' + table + ' FROM PUBLIC;', `
      DO $privacy$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_class c,
          LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
          WHERE c.oid = '${table}'::regclass AND a.grantee = 0)
        THEN RAISE EXCEPTION 'Unsafe public table privileges'; END IF;
      END $privacy$;`));
  }
  return dir + '/schema.prisma';
}

async function initialize() {
  if (process.env.VERCEL_ENV !== 'production') return 'skipped';
  const url = new URL(process.env.DATABASE_URL);
  const current = await inspect(url.href);
  if (current.ready || current.partial) return 'existing_schema';
  url.searchParams.set('schema', 'proconnect');
  const isolated = await inspect(url.href);
  if (isolated.ready) return 'isolated';
  if (isolated.occupied || (isolated.history && !isolated.retry)) return 'occupied';
  const schema = managedSchema();
  const migrate = (...args) => spawnSync(process.execPath,
    [__dirname + '/node_modules/prisma/build/index.js', 'migrate', ...args, '--schema', schema],
    { env: { ...process.env, DATABASE_URL: url.href }, encoding: 'utf8', timeout: 90000 });
  if (isolated.retry && migrate('resolve', '--rolled-back', '202612230001_init').status !== 0) return 'resolve_failed';
  const result = migrate('deploy');
  if (result.status === 0) return 'isolated';
  const output = result.stdout + result.stderr;
  return [output.match(/\bP\d{4}\b/)?.[0] || 'migration_failed', output.match(/Database error code: ([A-Z0-9]{5})/)?.[1]].filter(Boolean).join('_');
}

initialize().catch(error => {
  const code = error.errorCode || error.code;
  return /^P\d{4}$/.test(code) ? code : 'initialization_failed';
}).then(status => {
  console.log('Initialisation PostgreSQL', status);
  writeFileSync(__dirname + '/src/config/initialization.json', JSON.stringify({status}));
});
