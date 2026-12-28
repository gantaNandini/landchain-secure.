'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const random=()=>require('node:crypto').randomBytes(32).toString('hex');
Object.assign(process.env,{DATA_DIR:fs.mkdtempSync('/tmp/registry-'),NODE_ENV:'production',INSPECTOR_CODE:random(),ENROLLMENT_KEY:random(),STORAGE_KEY:random()});
global.C=require('../public/js/crypto');
const LC=require('../public/js/client'),auth=require('../lib/auth'),enroll=require('../lib/enrollment');
const identity=require('../public/js/identity');
const person={name:'Registrar Mehta',role:'inspector',aadhaar:'612044889014',pan:'GOVPM9087Q'};
let server,base;
async function start(){
  delete require.cache[require.resolve('../server')];
  server=require('../server').server;
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  base='http://127.0.0.1:'+server.address().port;
  return LC.make({base,fetch,storage:{setItem(){}}});
}
async function main(){
  const t=Date.now();
  Date.now=()=>t;
  assert.equal(auth.totp(Buffer.from('12345678901234567890').toString('hex'),59000),'287082');
  assert.throws(()=>identity({...person,aadhaar:'612044889015'}),/checksum/);
  assert.throws(()=>identity({...person,pan:'ABCDEFGHIJ'}),/PAN/);
  const key=process.env.ENROLLMENT_KEY,ticket=enroll.ticket(key,person,t+60000);
  assert(!enroll.valid(key,{...person,role:'buyer'},ticket));
  assert(!enroll.valid(key,person,enroll.ticket(key,person,t-1)));
  const cl=await start();
  assert(!('setupCode' in await cl.getMeta()));
  const username='registrar',password=random();
  const data={...person,username,password,kyc:person,setupCode:process.env.INSPECTOR_CODE};
  await assert.rejects(cl.register(data),/enrollment/);
  const reg=await cl.register({...data,ticket});
  const qr=require('../public/js/qrcode')(0,'M');
  qr.addData(reg.otpauth);qr.make();assert.match(qr.createImgTag(4),/data:image/);
  const secret=C.b32dec(reg.totpSecret);
  const login=async (c,code)=>c.api('POST','/api/login',{username,password,code});
  const first=await C.totp(secret,t);
  await login(cl,first);
  await new Promise(r=>server.close(r));
  const raw=fs.readFileSync(process.env.DATA_DIR+'/db.json','utf8');
  assert(JSON.parse(raw).sealed && !raw.includes(secret));
  assert.throws(()=>require('../lib/storage')(random()).decode(raw,'registry'));
  const next=await start();
  await assert.rejects(login(next,first),/already used/);
  Date.now=()=>t+86400000;
  const fresh=await C.totp(secret,Date.now());
  await login(next,fresh);
  console.log('PASS • production enrollment, identity validation, QR, RFC vector, encrypted restart, replay rejection and next-day login');
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server?.close());
