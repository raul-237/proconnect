const db = require('./src/config/database');
async function promote() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw Error('Indiquez l’adresse du compte inscrit.');
  const { count } = await db.user.updateMany({
    where: { email, active: true, password_hash: { not: null } },
    data: { role: 'ADMIN', session_hash: null, session_until: null, reset_hash: null, reset_until: null }
  });
  if (!count) throw Error('Compte actif introuvable.');
  console.log('Rôle administrateur attribué. Reconnectez-vous.');
}
promote().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => db.$disconnect());
