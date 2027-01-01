const { loadEnvFile } = require('node:process');
const { resolve } = require('node:path');

try {
  loadEnvFile(resolve(__dirname, '../../.env'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const { PORT = '5000', DATABASE_URL, JWT_SECRET, NODE_ENV = 'development' } = process.env;

if (!/^\d+$/.test(PORT) || Number(PORT) < 1 || Number(PORT) > 65535) {
  throw new Error('PORT doit être compris entre 1 et 65535.');
}
if (!URL.canParse(DATABASE_URL) || !['postgresql:', 'postgres:'].includes(new URL(DATABASE_URL).protocol)) {
  throw new Error('DATABASE_URL doit être une URL PostgreSQL.');
}
if (!JWT_SECRET?.trim() || (NODE_ENV === 'production' && JWT_SECRET === 'change_this_secret')) {
  throw new Error('Configurez JWT_SECRET avant de démarrer le serveur.');
}

module.exports = Object.freeze({ PORT: Number(PORT), DATABASE_URL, JWT_SECRET, NODE_ENV });
