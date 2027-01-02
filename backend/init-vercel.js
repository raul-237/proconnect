const { execFileSync } = require('node:child_process');

async function initialize() {
  if (process.env.VERCEL_ENV !== 'production') return;
  const db = require('./src/config/database');
  let empty;
  try {
    const [schema] = await db.$queryRaw`
      SELECT current_schema() IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE n.nspname = current_schema() AND c.relkind IN ('r','p','v','m','f','S')
      ) AS empty`;
    empty = schema.empty;
  } finally {
    await db.$disconnect();
  }
  // Ne jamais modifier automatiquement une base déjà utilisée.
  if (empty === true) execFileSync('prisma', ['migrate', 'deploy'], { stdio: 'inherit' });
}

initialize().catch(error => {
  console.error('Initialisation PostgreSQL interrompue', error.code || error.name);
  process.exitCode = 1;
});
