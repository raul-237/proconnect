const { spawnSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');

async function initialize() {
  if (process.env.VERCEL_ENV !== 'production') return 'skipped';
  const db = require('./src/config/database');
  try {
    const [schema] = await db.$queryRaw`
      SELECT current_schema() IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE n.nspname = current_schema() AND c.relkind IN ('r','p','v','m','f','S')
      ) AS vacant`;
    if (!schema.vacant) return 'existing_schema';
  } finally {
    await db.$disconnect();
  }
  const result = spawnSync(process.execPath, [__dirname + '/node_modules/prisma/build/index.js', 'migrate', 'deploy'],
    { encoding: 'utf8', timeout: 90000 });
  if (result.status === 0) return 'initialized';
  const output = result.stdout + result.stderr;
  return output.match(/\bP\d{4}\b/)?.[0] || 'migration_failed';
}

// Ne publier aucun détail de connexion dans le diagnostic de disponibilité.
initialize().catch(error => {
  const code = error.errorCode || error.code;
  return /^P\d{4}$/.test(code) ? code : 'initialization_failed';
}).then(status => {
  console.log('Initialisation PostgreSQL', status);
  writeFileSync(__dirname + '/src/config/initialization.json', JSON.stringify({status}));
});
