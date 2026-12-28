'use strict';
const crypto = require('crypto');
const scrypt = (pw, salt) => crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
function hashPassword(pw) { const salt = crypto.randomBytes(16).toString('hex'); return { salt, hash: scrypt(pw, salt) }; }
const derive = require('node:util').promisify(crypto.scrypt);
async function checkPassword(pw, salt, hash) { const a = await derive(pw, salt, 64, {N:16384,r:8,p:1}), b = Buffer.from(hash, 'hex'); return a.length === b.length && crypto.timingSafeEqual(a, b); }
function totp(secretHex, t = Date.now()) {
  const buf = Buffer.alloc(8); buf.writeUInt32BE(Math.floor(t / 30000), 4);
  const h = crypto.createHmac('sha1', Buffer.from(secretHex, 'hex')).update(buf).digest(), o = h[19] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0');
}
function matchStep(secret,code,now=Date.now()) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  // Allow ±3 steps (±90 seconds) to handle phone/PC clock drift
  for (const delta of [0,-1,1,-2,2,-3,3]) {
    const t=now+delta*30000;
    if (crypto.timingSafeEqual(Buffer.from(totp(secret,t)),Buffer.from(code))) return Math.floor(t/30000);
  }
  return null;
}
function checkTotp(secret,code) { return matchStep(secret,code)!==null; }
function base32(hex) { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '', out = ''; for (const b of Buffer.from(hex, 'hex')) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) out += A[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return out; }
const sessions = new Map();
function newSession(username) { const t = crypto.randomBytes(32).toString('hex'); sessions.set(t, { username, exp: Date.now() + 8 * 3600e3 }); return t; }
function getSession(t) { const s = sessions.get(t); if (!s) return null; if (s.exp < Date.now()) { sessions.delete(t); return null; } return s; }
const hits = new Map();
function rateLimit(key, max, windowMs) { const now = Date.now(), a = (hits.get(key) || []).filter(x => now - x < windowMs); if (a.length>=max) return false; a.push(now); hits.set(key, a); return a.length <= max; }
setInterval(()=>{
  const now=Date.now();
  for (const [id,s] of sessions) if (s.exp<=now) sessions.delete(id);
  for (const [id,a] of hits) if (a.at(-1)<now-60000) hits.delete(id);
},60000).unref();
module.exports = { matchStep, hashPassword, checkPassword, totp, checkTotp, base32, newSession, getSession, sessions, rateLimit };
