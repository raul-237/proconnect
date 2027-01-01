const db = require('./src/config/database');
async function change() {
  const [operation, email] = process.argv.slice(2);
  if (!['grant','revoke'].includes(operation) || !email) throw Error('Usage : npm run identity -- grant|revoke adresse');
  const grant = operation === 'grant';
  const result = await db.user.updateMany({
    where:{ email:email.trim().toLowerCase(), ...(grant ? {role:'ADMIN',active:true,password_hash:{not:null}} : {}) },
    data:{ can_read_identity:grant, session_hash:null,session_until:null,reset_hash:null,reset_until:null }
  });
  if (!result.count) throw Error('Compte non admissible.');
  console.log(grant ? 'Lecture CNI autorisée. Reconnexion requise.' : 'Habilitation retirée et session fermée.');
}
change().catch(e=>{ console.error(e.message); process.exitCode=1; }).finally(()=>db.$disconnect());
