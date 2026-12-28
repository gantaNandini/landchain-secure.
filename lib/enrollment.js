'use strict';
const crypto = require('node:crypto');
const identity = require('../public/js/identity');
function tags(key, input) {
  const {aadhaar,pan} = identity(input);
  const tag = value => crypto.createHmac('sha256',key).update(value).digest('hex');
  return {aad:tag('aad:'+aadhaar), pan:tag('pan:'+pan)};
}
function ticket(key, person, expiry) {
  const data = JSON.stringify(['enroll-v1', person.name, person.role, ...Object.values(tags(key, person)), expiry]);
  return expiry+'.'+crypto.createHmac('sha256',key).update(data).digest('hex');
}
function valid(key, person, token) {
  if (typeof token !== 'string' || !/^\d{13}\.[a-f0-9]{64}$/.test(token)) return false;
  const exp = Number(token.split('.')[0]);
  return exp>Date.now() && crypto.timingSafeEqual(Buffer.from(ticket(key,person,exp)),Buffer.from(token));
}
module.exports = {tags,valid,ticket};
if (require.main === module) {
  const key = process.env.ENROLLMENT_KEY;
  if (!key || key.length<32) throw Error('Set ENROLLMENT_KEY first');
  const person = JSON.parse(require('fs').readFileSync(0,'utf8'));
  console.log(ticket(key,person,Date.now()+86400000));
}
