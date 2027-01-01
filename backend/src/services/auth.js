const { randomBytes, createHash, scrypt, timingSafeEqual } = require('node:crypto');
const derive = require('node:util').promisify(scrypt);
const fs = require('node:fs/promises');
const path = require('node:path');
const mail = require('nodemailer');
const db = require('../config/database');
const { PORT, NODE_ENV } = require('../config/env');
const { SMTP_URL, MAIL_FROM, APP_URL } = process.env;
const local = NODE_ENV === 'development' && !SMTP_URL;
const transport = SMTP_URL && mail.createTransport(SMTP_URL);
const token = () => randomBytes(32).toString('hex');
const digest = value => createHash('sha256').update(value).digest('hex');
const retry = 'Service temporairement indisponible.';
const limits = new Map();
const minute = 60000;
setInterval(() => {
  for (const [key, entry] of limits) if (entry.until <= Date.now()) limits.delete(key);
}, minute).unref();

function limited(key, max) {
  let entry = limits.get(key);
  if (!entry || entry.until <= Date.now()) {
    entry = { count: 0, until: Date.now() + 10 * minute };
    limits.set(key, entry);
  }
  return ++entry.count > max;
}

async function hash(password, salt = token()) {
  const bytes = await derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
  return salt + ':' + bytes.toString('hex');
}

async function recover(email) {
  const user = await db.user.findUnique({ where: { email } });
  if (!user?.active || !user.password_hash) return;
  const code = token();
  const url = (APP_URL || 'http://localhost:' + PORT) + '/#reset=' + code;
  await db.user.update({ where: { id: user.id }, data: {
    reset_hash: digest(code), reset_until: new Date(Date.now() + 15 * minute)
  } });
  if (local) {
    const dir = path.resolve(__dirname, '../../.local/mail');
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    await fs.writeFile(path.join(dir, digest(email) + '.txt'), url, { mode: 0o600 });
    console.log('Récupération locale disponible dans backend/.local/mail/');
  } else {
    await transport.sendMail({ from: MAIL_FROM, to: { address: email },
      subject: 'PROCONNECT — Réinitialisation du mot de passe',
      text: 'Pour choisir un nouveau mot de passe, ouvrez ce lien dans les 15 minutes.\n' +
        url + '\nSi vous n’avez rien demandé, ignorez ce message.' });
  }
}

module.exports = async function auth(req, res, action, json) {
  const reply = (status, message) => json(res, status, { message });
  const cookie = (value, age) => res.setHeader('Set-Cookie',
    'pc_session=' + value + '; HttpOnly; SameSite=Lax; Path=/' +
    (age == null ? '' : '; Max-Age=' + age) + (NODE_ENV === 'production' ? '; Secure' : ''));
  const session = require('./session')(req);
  const select = { name: true, email: true, role: true };
  if (req.method === 'GET' && action === 'session') {
    const user = await db.user.findFirst({ where: {
      active: true, session_hash: session, session_until: { gt: new Date() }
    }, select });
    return json(res, 200, { user });
  }
  if (req.method !== 'POST' || !['register','login','forgot','reset','logout','password'].includes(action))
    return reply(404, 'Route inconnue.');
  if (req.headers['content-type']?.split(';')[0] !== 'application/json' ||
      req.headers['sec-fetch-site'] === 'cross-site') return reply(403, 'Requête refusée.');
  if (action === 'logout') {
    await db.user.updateMany({ where: { session_hash: session }, data: { session_hash: null, session_until: null } });
    cookie('', 0);
    return reply(200, 'Déconnexion effectuée.');
  }
  const tooMany = () => reply(429, 'Trop de tentatives. Réessayez dans 10 minutes.');
  if (limited(req.socket.remoteAddress, 60)) return tooMany();
  let raw = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 4096) return reply(413, 'Requête trop longue.');
  }
  let body;
  try { body = JSON.parse(raw) || {}; } catch { return reply(400, 'Requête invalide.'); }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = body.password;
  if (!['reset','password'].includes(action) && (email.length > 254 || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)))
    return reply(400, 'Adresse e-mail invalide.');
  if (action === 'forgot') {
    if (!local && (!transport || !MAIL_FROM || !APP_URL?.startsWith('https://'))) return reply(503, retry);
    if (!limited('forgot:' + email, 4)) recover(email).catch(() => console.error('Échec de récupération du compte.'));
    return reply(202, local ? 'Si le compte existe, le lien est dans backend/.local/mail/ (15 min).' :
      'Si le compte existe, vous recevrez un lien valable 15 minutes.');
  }
  if (typeof password !== 'string' || password.length > 128 || password.length < 12)
    return reply(400, 'Utilisez entre 12 et 128 caractères.');
  if (action === 'password') {
    const where = { active: true, session_hash: session, session_until: { gt: new Date() } };
    const user = await db.user.findFirst({ where });
    if (!user || !await module.exports.recheck(user.id, body.current, user.password_hash))
      return reply(403, 'Mot de passe actuel incorrect ou session expirée.');
    if (password === body.current) return reply(400, 'Choisissez un nouveau mot de passe.');
    const result = await db.user.updateMany({
      where: { ...where, id: user.id, password_hash: user.password_hash },
      data: { password_hash: await hash(password), reset_hash: null, reset_until: null, session_hash: null, session_until: null }
    });
    if (!result.count) return reply(401, 'Session expirée.');
    cookie('', 0);
    return reply(200, 'Mot de passe modifié.');
  }
  if (action === 'reset') {
    if (typeof body.token !== 'string' || !/^[a-f0-9]{64}$/.test(body.token)) return reply(400, 'Lien invalide.');
    const password_hash = await hash(password);
    const result = await db.user.updateMany({
      where: { reset_hash: digest(body.token), reset_until: { gt: new Date() }, active: true },
      data: { password_hash, reset_hash: null, reset_until: null, session_hash: null, session_until: null }
    });
    if (!result.count) return reply(400, 'Lien expiré ou déjà utilisé. Demandez un nouveau lien.');
    cookie('', 0);
    return reply(200, 'Mot de passe modifié. Connectez-vous.');
  }
  if (limited('login:' + email, 12)) return tooMany();
  const value = token();
  const age = body.remember === true ? 2592000 : 28800;
  const data = { session_hash: digest(value), session_until: new Date(Date.now() + age * 1000) };
  let user;
  if (action === 'register') {
    const name = typeof body.name === 'string' && body.name.trim();
    if (!name || name.length > 100) return reply(400, 'Indiquez votre nom.');
    try {
      user = await db.user.create({ data: { ...data, name, email, password_hash: await hash(password),
        customers: { create: { name, email } } }, select });
    } catch (e) {
      if (e.code === 'P2002') return reply(409, 'Cette adresse est déjà utilisée. Connectez-vous.');
      throw e;
    }
  } else {
    const account = await db.user.findUnique({ where: { email } });
    const candidate = await hash(password, account?.password_hash?.split(':')[0]);
    const invalid = () => reply(401, 'Adresse e-mail ou mot de passe incorrect.');
    if (!account?.active || !account.password_hash ||
        !timingSafeEqual(Buffer.from(candidate), Buffer.from(account.password_hash))) return invalid();
    const result = await db.user.updateMany({ where: { id: account.id, active: true, password_hash: candidate }, data });
    if (!result.count) return invalid();
    user = { name: account.name, email, role: account.role };
  }
  cookie(value, body.remember === true ? age : null);
  json(res, 200, { user });
};

// Reauthenticate sensitive operations without creating a new session.
module.exports.recheck = async function recheck(id,password,stored) {
  if (limited('reauth:' + id, 5) || !stored || typeof password !== 'string' || password.length > 128) return false;
  const candidate = await hash(password,stored.split(':')[0]);
  return candidate.length === stored.length && timingSafeEqual(Buffer.from(candidate),Buffer.from(stored));
};
module.exports.limited = limited;
