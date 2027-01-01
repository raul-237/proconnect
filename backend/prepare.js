const { execFileSync } = require('node:child_process');
const { NODE_ENV, DATABASE_URL } = require('./src/config/env');
if (NODE_ENV === 'development' && new URL(DATABASE_URL).searchParams.get('host') === __dirname + '/.local') {
  execFileSync('bash', ['local-db.sh'], { stdio: 'inherit' });
}
require('../admin/build');
