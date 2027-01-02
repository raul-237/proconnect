const auth = require("./services/auth");
const page = require("node:path").resolve(__dirname, "../../admin/dist/index.html");
const database = require('./config/database');

function logFailure(label, error) {
  // Ne journaliser ni les données de la requête ni la chaîne de connexion.
  const frames = error.stack?.split('\n').filter(line => /^ +at /.test(line)).slice(0, 4);
  console.error(label, error.errorCode || error.code || error.name, frames);
}

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

module.exports = async function app(request, response) {
  const path = request.url.split('?')[0];
  const origin = request.headers.origin;
  if (request.method === 'GET' && ['/app.webmanifest', '/pc-192.png', '/pc-512.png', '/install.js'].includes(path)) {
    const type = path.endsWith('.png') ? 'image/png' : path.endsWith('.js') ? 'text/javascript' : 'application/manifest+json';
    response.setHeader('Content-Type', type);
    require('node:fs').createReadStream(require('node:path').join(require('node:path').dirname(page), path))
      .on('error', () => json(response, 404, { error: 'Fichier indisponible' })).pipe(response);
    return;
  }
  if (process.env.NODE_ENV === 'development' && /^http:\/\/(localhost|127\.0\.0\.1):8081$/.test(origin || '') &&
      /^\/api\/(shop|auth|orders)(\/|$)/.test(path)) {
    response.setHeader('Access-Control-Allow-Origin',origin);
    response.setHeader('Access-Control-Allow-Credentials','true');
    response.setHeader('Access-Control-Allow-Headers','Content-Type, X-Proconnect, X-Shop');
    response.setHeader('Access-Control-Allow-Methods','GET,POST,PATCH');
    response.setHeader('Vary','Origin');
    if (request.method === 'OPTIONS') { response.writeHead(204); return response.end(); }
  }
  if (path === '/api/shop' || path.startsWith('/api/shop/')) return require('./services/shop')(request,response,path,json);
  if (path === '/api/dashboard') return require('./services/dashboard')(request,response,json);
  if (path === '/api/finance') return require('./services/finance')(request,response,json);
  if (path === '/api/barter' || path.startsWith('/api/barter/')) return require('./services/barter')(request,response,path,json);
  if (path === '/api/sales' || path.startsWith('/api/sales/')) return require('./services/sales')(request,response,path,json);
  if (path === '/api/orders' || path.startsWith('/api/orders/')) return require('./services/orders')(request,response,path,json);
  if (path === '/api/stock' || path === '/api/stock/movements') return require('./services/stock')(request, response, json);
  if (path === "/api/products"  || path.startsWith("/api/products/")) return require("./services/products")(request, response, path, json);
  if (request.method === 'GET' && (path === '/' || path === '/dashboard' || path === '/products' || path === '/stock' || path === '/orders' || path === '/sales' || path === '/barter' || path === '/finance')) {
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'no-referrer');
    require('node:fs').createReadStream(path === '/' ? page : page.replace('index.html', path.slice(1) + '.html')).on('error', () => {
      json(response, 503, { message: 'Interface à compiler.' });
    }).pipe(response);
    return;
  }
  if (path.startsWith('/api/auth/')) {
    try {
      return await auth(request, response, path.slice(10), json);
    } catch (error) {
      logFailure('Erreur authentification', error);
      return json(response, 503, { message: 'Service indisponible. Réessayez plus tard.' });
    }
  }
  if (request.method === 'GET' && path === '/health') {
    return json(response, 200, { status: 'ok' });
  }
  if (request.method === 'GET' && path === '/health/db') {
    try {
      await database.$queryRaw`SELECT session_hash, session_until, password_hash FROM "users" LIMIT 0`;
      return json(response, 200, { status: 'ok' });
    } catch (error) {
      const code = error.meta?.code || error.errorCode || error.code || error.name;
      logFailure('Connexion PostgreSQL impossible', error);
      const reason = {
        "42P01": "schema_missing", "42703": "schema_incomplete", P1000: 'credentials', P1001: 'unreachable', P1002: 'timeout',
        P1003: 'database_missing', P1010: 'access_denied', P1011: 'tls',
        P1013: 'invalid_url', P2024: 'pool_timeout'
      }[code] || (typeof database.$queryRaw !== 'function' ? 'client_unavailable' : 'database_error');
      return json(response, 503, { status: 'unavailable', reason, initialization: require('./config/initialization.json').status });
    }
  }
  json(response, 404, { error: 'Route introuvable' });
};
