const { randomBytes,createCipheriv,createDecipheriv,createHash } = require('node:crypto');
const db = require('../config/database');
const { recheck } = require('./auth');
const key = Buffer.from(process.env.CNI_KEY || '', 'base64');
const days = Number(process.env.CNI_RETENTION_DAYS);
const enabled = key.length === 32 && Number.isSafeInteger(days) && days > 0 && days <= 36500;
const keyId = createHash('sha256').update(key).digest('hex').slice(0,16);
const purposeCodes = ['VERIFICATION','LITIGE','CORRECTION'];
const context = r => Buffer.from([r.customer_id,r.sale_id,r.expires_at.toISOString()].join('/'));

async function store(tx, sale, number) {
  const record = {customer_id:sale.customer_id,sale_id:sale.id,key_id:keyId,
    expires_at:new Date(Date.now()+days*86400000)};
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(context(record));
  const ciphertext = Buffer.concat([iv,cipher.update(number,'utf8'),cipher.final(),cipher.getAuthTag()]);
  await tx.identityRecord.create({data:{...record,ciphertext}});
  await tx.identityAudit.create({data:{sale_id:sale.id,actor_id:sale.seller_id,action:'CREATE'}});
}

async function read(session,sale_id,body) {
  const actor = await db.user.findFirst({where:session,select:{id:true,can_read_identity:true,password_hash:true}});
  if (!actor) return null;
  const purpose = purposeCodes.includes(body.purpose) ? body.purpose : null;
  const audit = { actor_id:actor.id,sale_id,purpose };
  const authorized = purpose && actor.can_read_identity && await recheck(actor.id,body.password,actor.password_hash);
  return db.$transaction(async tx => {
    if (!await tx.sale.findUnique({where:{id:sale_id},select:{id:true}})) return null;
    const active = authorized && await tx.user.findFirst({where:{...session,session_until:{gt:new Date()},
      can_read_identity:true,password_hash:actor.password_hash},select:{id:true}});
    const record = active && await tx.identityRecord.findFirst({where:{sale_id,expires_at:{gt:new Date()}}});
    let number = null;
    if (record && record.key_id === keyId) {
      const bytes = Buffer.from(record.ciphertext);
      const cipher = createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
      cipher.setAAD(context(record));
      cipher.setAuthTag(bytes.subarray(-16));
      number = Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]).toString('utf8');
    }
    await tx.identityAudit.create({data:{...audit,action:number ? 'READ' : 'DENIED'}});
    return number;
  });
}

function purge() {
  return db.identityRecord.deleteMany({where:{sale_id:{not:null},expires_at:{lte:new Date()}}});
}
module.exports = { enabled, days, store, read, purge };
