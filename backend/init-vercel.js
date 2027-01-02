const { spawnSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');
const { PrismaClient } = require('@prisma/client');

async function inspect(url) {
  const db = new PrismaClient({ datasourceUrl: url });
  try {
    const [history] = await db.$queryRaw`SELECT to_regclass('_prisma_migrations') IS NOT NULL AS present`;
    if (history.present) {
      const [failure] = await db.$queryRaw`SELECT migration_name, logs FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL LIMIT 1`;
      if (failure) {
        const logs = failure.logs || '';
        const message = logs.split('Database error:').pop().split('DbError')[0].toLowerCase();
        const terms = message.match(/\b(?:permission|denied|schema|trigger|public|proconnect|create|function|language|plpgsql|role|owner|table|sequence|database|revoke|not|allowed|policy|restricted|disabled|extension|identity_records|superuser|grant|privileges|user|must|be|for|to|access|cannot|execute|unsafe|query|command|alter|default|system|security|requires|set|transaction|read|only|operation|supported|violation|sql|routine|view|event|service|statement|config|parameter|lock|timeout)\b/g);
        return { failed: 'migration_' + (failure.migration_name.match(/^\d+/)?.[0] || '') + '_' + (terms || []).slice(0,16).join('_') };
      }
    }
    const [row] = await db.$queryRaw`
      SELECT to_regclass('users') IS NOT NULL AS ready,
        EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
          WHERE n.nspname = current_schema() AND c.relname IN ('orders','products','stocks','sales','customers')) AS partial,
        EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
          WHERE n.nspname = current_schema() AND c.relkind IN ('r','p','v','m','f','S')) AS occupied`;
    return row;
  } finally {
    await db.$disconnect();
  }
}

async function initialize() {
  if (process.env.VERCEL_ENV !== 'production') return 'skipped';
  const url = new URL(process.env.DATABASE_URL);
  const current = await inspect(url.href);
  if (current.ready || current.partial) return 'existing_schema';
  if (current.occupied || current.failed) {
    // Isoler la boutique des tables déjà présentes chez l’hébergeur.
    url.searchParams.set('schema', 'proconnect');
    const isolated = await inspect(url.href);
    if (isolated.failed) return isolated.failed;
    if (isolated.ready) return 'isolated';
    if (isolated.occupied) return 'occupied';
  }
  const result = spawnSync(process.execPath, [__dirname + '/node_modules/prisma/build/index.js', 'migrate', 'deploy'],
    { env: { ...process.env, DATABASE_URL: url.href }, encoding: 'utf8', timeout: 90000 });
  if (result.status === 0) return current.occupied ? 'isolated' : 'initialized';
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
