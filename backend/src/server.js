const { createServer } = require('node:http');
const { PORT } = require('./config/env');
const database = require('./config/database');
const app = require('./app');

const purgeExpired = () => require("./services/identity").purge().catch(() => console.error("Purge CNI indisponible"));
purgeExpired();
setInterval(purgeExpired, 3600000).unref();

const server = createServer(app);
server.on('error', (error) => {
  console.error('Erreur du serveur HTTP', error.code);
  process.exitCode = 1;
});

server.listen(PORT, process.env.NODE_ENV === 'development' ? (process.env.HOST || '127.0.0.1') : undefined, () => console.log('Serveur PROCONNECT en écoute sur le port', PORT));

function shutdown() {
  server.close(async () => {
    await database.$disconnect();
  });
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
