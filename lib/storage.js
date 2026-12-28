'use strict';
const crypto = require('node:crypto');
module.exports = function storage(secret) {
  if (secret && secret.length < 32) throw Error('STORAGE_KEY too short');
  const key = secret && crypto.createHash('sha256').update(secret).digest();
  function encode(value,label) {
    const raw = JSON.stringify(value);
    if (!key) return raw;
    const iv=crypto.randomBytes(12);
    const cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from(label));
    const body=Buffer.concat([cipher.update(raw),cipher.final()]);
    return JSON.stringify({sealed:1,iv:iv.toString('hex'),tag:cipher.getAuthTag().toString('hex'),body:body.toString('base64')});
  }
  function decode(raw,label) {
    const rec = JSON.parse(raw);
    if (!rec.sealed) {
      if (key && process.env.MIGRATE_PLAINTEXT!=='yes') throw Error('Back up existing data before migration. See DEPLOY.md');
      return rec;
    }
    if (!key) throw Error('Missing STORAGE_KEY');
    const cipher=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(rec.iv,'hex'));
    cipher.setAAD(Buffer.from(label));
    cipher.setAuthTag(Buffer.from(rec.tag,'hex'));
    return JSON.parse(Buffer.concat([cipher.update(Buffer.from(rec.body,'base64')),cipher.final()]));
  }
  return {encode,decode};
};
