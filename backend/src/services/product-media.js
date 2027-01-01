const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const { createReadStream } = require('node:fs');
const { pipeline } = require('node:stream/promises');
const directory = require('node:path').resolve(__dirname, '../../.local/products');
const types = { jpg:'image/jpeg', png:'image/png', webp:'image/webp', mp4:'video/mp4', webm:'video/webm' };
const filePath = url => directory + '/' + url.split('/').pop();
function reject(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

async function readForm(req) {
  const limit = 64 * 1024 * 1024;
  const type = req.headers['content-type'];
  if (!type?.startsWith('multipart/form-data;')) reject('Formulaire attendu.');
  let size = 0;
  const chunks = [];
  if (+req.headers['content-length'] > limit) reject('Envoi limité à 64 Mo.', 413);
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) reject('Envoi limité à 64 Mo.', 413);
    chunks.push(chunk);
  }
  try {
    return await new Response(Buffer.concat(chunks), { headers: { 'Content-Type': type } }).formData();
  } catch { reject('Formulaire illisible.'); }
}

async function store(file) {
  if (!(file instanceof File)) reject('Fichier manquant.');
  const bytes = Buffer.from(await file.arrayBuffer());
  const head = bytes.toString('hex', 0, 12);
  const ext = head.startsWith('ffd8ff') ? 'jpg' :
    head.startsWith('89504e470d0a1a0a') ? 'png' :
    /^52494646.{8}57454250/.test(head) ? 'webp' :
    /^.{8}66747970/.test(head) ? 'mp4' :
    head.startsWith('1a45dfa3') ? 'webm' : null;
  if (!ext || file.type !== types[ext]) reject('Format accepté : JPEG, PNG, WebP, MP4 ou WebM.');
  const video = file.type.startsWith('video/');
  if (bytes.length > (video ? 50 : 8) * 1024 * 1024) reject('Limite de 8 Mo par photo et 50 Mo par vidéo.', 413);
  const url = '/api/products/media/' + randomUUID() + '.' + ext;
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  await fs.writeFile(filePath(url), bytes, { flag: 'wx', mode: 0o600 });
  return { url, kind: video ? 'VIDEO' : 'PHOTO' };
}

async function remove(images) {
  for (const { url } of images) {
    if (/^\/api\/products\/media\/[a-f0-9-]{36}\.\w+$/.test(url))
      await fs.unlink(filePath(url)).catch(() => console.warn('Fichier média à vérifier', url));
  }
}

async function serve(req, res, url) {
  const filename = filePath(url);
  const { size } = await fs.stat(filename).catch(() => reject('Média introuvable.', 404));
  const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
  const start = range ? Number(range[1]) : 0;
  const end = range?.[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
  if (start > end) reject('Plage invalide.', 416);
  if (range) res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
  res.writeHead(range ? 206 : 200, { 'Accept-Ranges':'bytes', 'Content-Length':end-start+1,
    'Content-Type':types[url.split('.').pop()], 'X-Content-Type-Options':'nosniff', 'Cache-Control':'private, no-store' });
  await pipeline(createReadStream(filename, { start, end }), res);
}
module.exports = { reject, readForm, store, remove, serve };
