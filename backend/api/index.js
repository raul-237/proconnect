// Charger l'application au premier appel pour signaler les erreurs de démarrage en JSON.
let app;
module.exports = async function handler(req, res) {
  if (!app) {
    try {
      app = require('../src/app');
    } catch (error) {
      const reason = error.message.startsWith('DATABASE_URL') ? 'database_url_invalid'
        : error.message.includes('JWT_SECRET') ? 'jwt_config_invalid'
        : error.message.includes('Prisma') || error.message.includes('prisma') ? 'prisma_init'
        : error.code === 'MODULE_NOT_FOUND' ? 'missing_module' : 'startup_error';
      console.error('Démarrage', reason, error.code || error.name, error.stack?.split('\n').filter(s => /^ +at /.test(s)).slice(0, 4));
      res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ message: 'Service indisponible.', reason }));
    }
  }
  return app(req, res);
};
