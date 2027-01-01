import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const local = 'http://127.0.0.1:5001';
const target = process.env.ADMIN_BACKEND || local;
let backend;
let vite;
let stopping = false;

async function ready() {
  try {
    const response = await fetch(new URL('/health', target), { signal: AbortSignal.timeout(3000) });
    if (response.ok && (await response.json()).status === 'ok') return true;
    throw new Error('Réponse inattendue sur ' + target + '/health');
  } catch (error) {
    if (error.cause?.code === 'ECONNREFUSED') return false;
    throw error;
  }
}

async function start() {
  if (await ready()) {
    console.log('Backend déjà actif sur ' + target);
    return;
  }
  if (target !== local) throw new Error('Backend ADMIN_BACKEND inaccessible sur ' + target);
  console.log('Démarrage du backend ProConnect sur ' + local);
  const options = {
    cwd: fileURLToPath(new URL('../backend/', import.meta.url)),
    env: { ...process.env, HOST: '127.0.0.1', PORT: '5001' },
    stdio: 'inherit',
  };
  execFileSync(process.execPath, ['prepare.js'], options);
  backend = spawn(process.execPath, ['src/server.js'], options);
  backend.once('exit', () => {
    if (!stopping) {
      console.error('Le backend ProConnect a quitté. Vérifiez les messages ci-dessus.');
      shutdown(1);
    }
  });
  for (let n = 0; n < 100 && !stopping; n++) {
    await delay(150);
    if (await ready()) return;
  }
  if (!stopping) throw new Error('Le backend ne répond pas sur ' + local);
}

async function shutdown(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  backend?.kill('SIGTERM');
  await vite?.close();
}

process.once('SIGINT', () => shutdown(0));
process.once('SIGTERM', () => shutdown(0));
try {
  await start();
  if (!stopping) {
    vite = await createServer({ server: { port: 5173 } });
    await vite.listen();
    vite.printUrls();
  }
} catch (error) {
  console.error(error.message);
  await shutdown(1);
}
