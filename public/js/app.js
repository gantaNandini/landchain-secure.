/* LandChain Secure – browser UI. All secrets (private keys, document keys) stay in this browser. */
const cl = LC.make({ fetch: (...a) => fetch(...a), storage: window.localStorage });
const U = { tab: 'market', busy: false, authTab: 'login', st: null, dir: [], pend: [], audit: null, chain: null, modal: null, reg: null, inspectorExists: false, setupCode: '' };
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = n => '₹ ' + Number(n).toLocaleString('en-IN');
const nameOf = a => (U.dir.find(d => d.addr === a) || {}).name || (a ? a.slice(0, 8) + '…' : '—');
const ROLE = { seller: 'Seller', buyer: 'Buyer', inspector: 'Land Inspector' };
const STATUS = { pending: ['awaiting inspector', 'a'], available: ['available', 'g'], reserved: ['reserved', 'a'], paid: ['paid – transfer pending', 'a'], sold: ['sold', ''] };

function toast(m, k) { const d = document.createElement('div'); d.className = 't ' + k; d.textContent = m; $('#toast').append(d); setTimeout(() => d.remove(), 4500); }
const pretty = o => JSON.stringify(o, (k, v) => typeof v === 'string' && v.length > 60 ? `${v.slice(0, 16)}…${v.slice(-6)} (${v.length >> 1} bytes)` : v, 2);

/* ---------- password show/hide (called after render, not inside html string) ---------- */
function attachPasswordToggles() {
  document.querySelectorAll('[data-pwfor]').forEach(btn => {
    btn.onclick = () => {
      const inp = document.getElementById(btn.dataset.pwfor);
      if (!inp) return;
      inp.type = inp.type === 'password' ? 'text' : 'password';
      btn.textContent = inp.type === 'password' ? 'Show' : 'Hide';
    };
  });
}

/* ---------- aadhaar: digits only, max 12 ---------- */
function attachAadhaarFormat() {
  const inp = document.getElementById('r_aad');
  if (!inp) return;
  inp.addEventListener('input', () => {
    inp.value = inp.value.replace(/\D/g, '').slice(0, 12);
  });
}

/* ---------- views ---------- */
function authView() {
  if (U.reg) {
    const qr = qrcode(0,'M');
    qr.addData(U.reg.otpauth);
    qr.make();
    return `<div class="card narrow">
      <h2>Connect your authenticator</h2>
      <p>In Microsoft Authenticator choose Add account → Other account. Scan once and keep this entry for future logins.</p>
      <div style="text-align:center">${qr.createImgTag(4)}</div>
      <p class="small" style="text-align:center">Or enter this key manually in the authenticator app:</p>
      <div class="otp" style="font-size:15px;letter-spacing:2px;text-align:center;user-select:all;word-break:break-all">${esc(U.reg.totpSecret)}</div>
      <p class="small">Download your key backup — you need it to sign or decrypt on another laptop. Keep it private.</p>
      <div class="row">
        <button data-act="backup">Download key backup</button>
        <button class="ghost" data-act="regdone">Continue to login</button>
      </div>
      ${U.reg.role !== 'inspector' ? '<p class="small mut">The Land Inspector must verify your KYC before you can transact.</p>' : ''}
    </div>`;
  }

  const reg = U.authTab === 'register';
  if (reg) {
    return `<div class="card narrow">
      <div class="row">
        <button class="ghost" data-act="authtab" data-k="login">Sign in</button>
        <button data-act="authtab" data-k="register">Create account</button>
      </div>
      ${!U.inspectorExists ? `<div class="banner a small"><b>First time setup:</b> No Land Inspector registered yet. Select the <b>Land Inspector</b> role below — enter the private setup code from the operator.</div>` : ''}
      <div class="banner g small">
        <b>Which role should I choose?</b><br>
        <b>Seller</b> — I own land and want to register or sell it.<br>
        <b>Buyer</b> — I want to search and purchase land.
        ${!U.inspectorExists ? '<br><b>Land Inspector</b> — I am the government registrar (admin).' : ''}
      </div>
      <label>Username (a-z 0-9 _ only)</label>
      <input id="r_user" autocomplete="username">
      <label>Password (min 8 characters)</label>
      <div style="display:flex;gap:6px">
        <input id="r_pass" type="password" style="flex:1" autocomplete="new-password">
        <button type="button" class="ghost sm" data-pwfor="r_pass">Show</button>
      </div>
      <label>Full name</label>
      <input id="r_name">
      <label>Role</label>
      <select id="r_role">
        <option value="seller">Seller — I want to register / sell land</option>
        <option value="buyer">Buyer — I want to purchase land</option>
        ${!U.inspectorExists ? '<option value="inspector">Land Inspector — Government registrar (admin)</option>' : ''}
      </select>
      <div class="cols">
        <div>
          <label>Aadhaar (12 digits)</label>
          <div style="display:flex;gap:6px">
            <input id="r_aad" type="password" placeholder="Enter 12-digit Aadhaar" maxlength="24" inputmode="numeric" style="flex:1" autocomplete="off">
            <button type="button" class="ghost sm" data-pwfor="r_aad">Show</button>
          </div>
        </div>
        <div>
          <label>PAN</label>
          <input id="r_pan" placeholder="ABCDE1234F" maxlength="10" style="text-transform:uppercase">
        </div>
      </div>
      <label>Phone</label>
      <input id="r_phone" inputmode="tel">
      <label>Address</label>
      <input id="r_addr">
      <div id="r_setup" style="display:none">
        <label>Registrar setup code</label>
        <input id="r_code" type="password">
        <p class="small mut">Use the operator’s setup code. Do not share it.</p>
      </div>
      ${U.requiresTicket ? '<label>Signed enrollment code from your identity reviewer</label><input id="ticket" type="password">' : '<p class="banner a">Demo only. Use synthetic identities.</p>'}
      <p class="small mut">Your KYC is <b>encrypted in your browser (AES-256-GCM)</b> before being sent. Aadhaar and PAN are also sent to the registry for validation. It retains keyed identifiers.</p>
      <button data-act="register">Create account</button>
    </div>`;
  }

  /* login form */
  return `<div class="card narrow">
    <div class="row">
      <button data-act="authtab" data-k="login">Sign in</button>
      <button class="ghost" data-act="authtab" data-k="register">Create account</button>
    </div>
    <h2>Welcome back</h2><p class="mut">Sign in to your LandChain account.</p><label>Username</label>
    <input id="l_user" placeholder="Enter your username" autocomplete="username">
    <label>Password</label>
    <div style="display:flex;gap:6px">
      <input id="l_pass" placeholder="Enter your password" type="password" style="flex:1" autocomplete="current-password">
      <button type="button" class="ghost sm" data-pwfor="l_pass">Show</button>
    </div>
    <label>Authenticator code</label>
    <input id="l_code" placeholder="6-digit code" autocomplete="one-time-code" inputmode="numeric" maxlength="6">
    <p class="small">Each code works once. Wait for a new code if you already used it.</p>
    <div id="loginError" role="alert"></div><button data-act="login">Sign in <span>→</span></button>
  </div>`;
}

function landCard(l) {
  const [sl, sc] = STATUS[l.status] || ['', ''], me = cl.me, has = !!l.wraps[me.addr], myReq = (U.st.requests || []).find(r => r.landId === l.id && r.buyer === me.addr);
  return `<div class="card">
    <div class="row"><h3>Land #${l.id} · ${l.area} acres</h3><span class="sp"></span><span class="chip ${sc}">${sl}</span></div>
    <div class="kv"><span>Location</span><span>${esc(l.city)}, ${esc(l.state)}</span><span>Survey no.</span><span>${esc(l.survey)}</span><span>Price</span><b>${inr(l.price)}</b><span>Owner</span><span>${esc(nameOf(l.owner))}</span></div>
    <details class="vault"><summary>Encrypted documents · AES-256-GCM</summary><div class="hex">CID ${esc(l.cid)}</div>
      <div class="small">Keys held by: ${Object.keys(l.wraps).map(a => esc(nameOf(a))).join(', ')}<br>
      ${has ? 'You hold a decryption key' : 'You have no key — the owner must approve you first'}</div>
    </details>
    <div class="row">
      ${has ? `<button class="sm ghost" data-act="open" data-id="${l.id}">Decrypt &amp; open documents</button>` : ''}
      ${me.role === 'buyer' && l.status === 'available' && !myReq && me.verified ? `<button class="sm green" data-act="buy" data-id="${l.id}">Request to buy</button>` : ''}
      ${myReq ? `<span class="chip a">your request: ${myReq.status}</span>` : ''}
    </div>
  </div>`;
}

const parties=['seller','buyer','inspector'];
function transferPanel(){
  const rows=U.st.requests.filter(r=>['approved','paid','completed'].includes(r.status));
  if(!rows.length)return '';
  return `<section class="card deals"><h3>Land registrations</h3>${rows.sort((a,b)=>Number(a.status==='completed')-Number(b.status==='completed')).map(r=>{
    const l=U.st.lands.find(x=>x.id===r.landId), t=U.st.transfers.find(x=>x.reqId===r.id);
    if(!l)return '';
    const done=r.status==='completed', signed=k=>done||!!t?.cosigs[k];
    const next=parties.find(k=>!signed(k));
    const status=done?'Registered':!t?'Buyer reviews documents and confirms simulated payment':next?'Waiting for '+ROLE[next]+' signature':'Inspector can now register ownership';
    return `<article class="tx"><div class="row"><b>Parcel #${l.id} · ${esc(l.city)} · ${inr(l.price)}</b><span class="sp"></span><span class="chip ${done?'g':'a'}">${done?'Registered':t?'Signing':'Reserved'}</span></div>
      <p>${esc(nameOf(r.seller))} → ${esc(nameOf(r.buyer))}</p>
      <div class="signatures">${parties.map(k=>`<span class="${signed(k)?'yes':''}">${signed(k)?'✓':'○'} ${ROLE[k]} · ${signed(k)?'Signed':'Pending'}</span>`).join('')}</div>
      <div class="row"><span class="mut">${status}</span><span class="sp"></span>
      <button data-act="open" data-id="${l.id}">${done?'View registration':t?'Review transfer':'Review documents'}</button></div></article>`;
  }).join('')}</section>`;
}

async function reviewDeal(r,l){
  const t=U.st.transfers.find(x=>x.reqId===r.id), done=r.status==='completed';
  const role=cl.me.role;
  const docs=cl.wallet?await cl.decryptLand(l):null;
  U.docs=docs;
  let action='', record='';
  if(done){
    const blocks=await cl.api('GET','/api/chain');
    const block=blocks.find(b=>b.txs.some(x=>x.type==='TRANSFER'&&x.payload.reqId===r.id));
    if(!block)throw Error('Registration block unavailable. Refresh and retry.');
    const tx=block.txs.find(x=>x.type==='TRANSFER'&&x.payload.reqId===r.id);
    record=`<div class="banner g">Registered · ${esc(new Date(tx.ts).toLocaleString())} · Block #${block.index}</div>
      <b>Block hash</b><pre>${esc(block.hash)}</pre><b>Transaction ID</b><pre>${esc(tx.id)}</pre>
      ${parties.map(k=>{
        const addr=k==='inspector'?tx.from:r[k];
        return `<b>${ROLE[k]} · ${esc(nameOf(addr))}</b><pre>${esc(addr)}\n${esc(tx.cosigs.find(c=>c.addr===addr)?.sig)}</pre>`;
      }).join('')}`;
    action='<button data-act="printRecord">Print / Save as PDF</button>';
  }else if(!docs){
    action='Unlock your keys or import your account backup to continue.';
  }else if(!t){
    action=role==='buyer'?`<button data-act="checkout" data-r="${r.id}">Continue to payment →</button>`:'Waiting for buyer payment.';
  }else{
    const next=parties.find(k=>!t.cosigs[k]);
    action=next===role?`<button data-act="sign" data-r="${r.id}">Sign transfer as ${ROLE[role]}</button>`:
      next?'Waiting for '+ROLE[next]+' signature.':role==='inspector'?`<button data-act="final" data-r="${r.id}">Register ownership on blockchain</button>`:'Awaiting final registration by the inspector.';
  }
  U.modal={title:done?'Ownership transfer record':'Review land transfer',html:`
    <section class="record"><p class="mut">LandChain · Demo registry ${esc(cl.meta.ca.addr.slice(2,10))} · No legal title or real payment</p>
    <h3>Parcel #${l.id} · ${esc(l.city)}, ${esc(l.state)}</h3>
    <p>Survey ${esc(l.survey)} · ${esc(l.area)} acres · ${inr(l.price)}</p>
    <p>Seller · ${esc(nameOf(r.seller))}<br>Buyer · ${esc(nameOf(r.buyer))}<br>Request #${r.id} · ${esc(r.pay?.ref||'Payment pending')}</p>
    <b>Encrypted document ID</b><pre>${esc(l.cid)}</pre>
    ${t?`<p>${t.documentId?'Signatures cover the transfer parties, parcel, request and encrypted document ID.':'Legacy transfer signatures cover the parties, parcel and request.'}</p>`:''}
    ${record}</section><div class="attachments">${docs?docsHtml(docs):'Unlock keys to view attachments.'}</div>
    <div class="decision">${action}</div>`};
}
function dashView() {
  const me = cl.me, st = U.st; let h = '';
  if (me.role === 'seller') {
    h += `<div class="card"><h3>List a parcel</h3>
      <div class="cols">
        <div><label>Area (acres)</label><input id="f_area" value="2.4"></div>
        <div><label>City</label><input id="f_city" value="Visakhapatnam"></div>
        <div><label>State</label><input id="f_state" value="Andhra Pradesh"></div>
        <div><label>Price (Rs)</label><input id="f_price" value="4800000"></div>
        <div><label>Survey no.</label><input id="f_survey" value="112/3A"></div>
      </div>
      <label>Documents (sale deed, survey sketch, encumbrance certificate) max 8 MB</label>
      <input id="f_files" type="file" multiple>
      <p class="small mut">Files are encrypted in your browser before upload. The server never sees them in plain text.</p>
      <button data-act="list">Encrypt &amp; list land</button>
    </div>`;
    const rq = st.requests.filter(r => r.seller === me.addr && r.status === 'pending' && st.lands.some(l=>l.id===r.landId&&l.status==='available'));
    h += `<div class="card"><h3>Buy requests on my lands</h3>
      ${rq.map(r => `<div class="tx row"><span>Land #${r.landId} · <b>${esc(nameOf(r.buyer))}</b></span><span class="sp"></span><button class="sm green" data-act="grant" data-r="${r.id}">Approve &amp; share document key</button></div>`).join('') || '<p class="mut small">No pending requests.</p>'}
    </div>`;
  }
  if (me.role === 'buyer') {
    h += `<div class="card"><h3>Other purchase requests</h3>
      ${st.requests.filter(r => r.buyer === me.addr && ['pending','rejected'].includes(r.status)).map(r => {
        const l = st.lands.find(x => x.id === r.landId) || {};
        return `<div class="tx row">
          <span>Land #${r.landId} · ${esc(l.city || '')} · ${inr(l.price || 0)}</span>
          <span class="chip a">${r.status}</span><span class="sp"></span>
        </div>`;
      }).join('') || '<p class="mut small">No other requests.</p>'}
    </div>`;
  }
  if (me.role === 'inspector') {
    h += `<div class="card"><h3>Identity reviews</h3>
      ${U.pend.map(p => `<div class="tx row"><span><b>${esc(p.name)}</b> <span class="chip">${esc(p.role)}</span></span><span class="sp"></span><button class="sm ghost" data-act="kyc" data-a="${esc(p.addr)}">Review KYC →</button></div>`).join('') || `<p class="caught">${icon('check')} All caught up</p>`}
    </div>`;
    h += `<div class="card"><h3>Parcel reviews</h3>
      ${st.lands.filter(l => !l.verified).map(l => `<div class="tx row"><span>Land #${l.id} · ${esc(l.city)} · by ${esc(nameOf(l.owner))}</span><span class="sp"></span><button class="sm green" data-act="verifyland" data-id="${l.id}">Review &amp; verify</button></div>`).join('') || `<p class="caught">${icon('check')} All caught up</p>`}
    </div>`;
  }

  if(me.role==="inspector") return h;
  const mine = st.lands.filter(l => l.owner === me.addr);
  h += `<div class="card"><h3>${me.role === 'seller' ? 'My listings' : 'Lands I own'}</h3>
    ${mine.map(l => `<div class="tx"><b>Land #${l.id}</b> · ${esc(l.city)} · ${inr(l.price)} <span class="chip ${STATUS[l.status][1]}">${STATUS[l.status][0]}</span>
      ${l.history.length ? `<div class="small mut">History: ${l.history.map(x => esc(nameOf(x.from)) + ' to ' + esc(nameOf(x.to)) + ' (' + new Date(x.ts).toLocaleDateString() + ')').join(' → ')}</div>` : ''}
    </div>`).join('') || '<p class="mut small">No parcels recorded yet.</p>'}
  </div>`;
  return h;
}

function ledgerView() {
  const ch = U.chain || [], au = U.audit?.tip === ch.at(-1)?.hash ? U.audit : null;
  return `<div class="card">
    <div class="row"><h2>Blockchain explorer</h2><span class="sp"></span><button data-act="audit">Verify blockchain</button></div>
    <p class="small mut">${ch.length} blocks · SHA-256 hash chain + Merkle roots · BFT 3-of-4 voting · every transaction ECDSA-signed.</p>
    <input type="search" id="findBlock" aria-label="Search blocks" placeholder="Search by block number, hash or transaction type"><p id="matches" role="status"></p>
    ${au ? `<div class="banner ${au.ok ? 'g' : 'r'}">${au.ok ? 'Audit passed: every hash, Merkle root, link and signature is valid.' : 'Audit FAILED — the chain was tampered with.'}</div>` : ''}
  </div>
  ${[...ch].reverse().map(b => {
    const a = au && au.blocks[b.index];
    return `<div class="card block ${a ? (a.ok ? 'good' : 'bad') : ''}">
      <div class="row">
        <b>Block #${b.index}</b>
        <span class="mono small">${esc(b.hash.slice(0, 20))}…</span>
        <span class="sp"></span>
        ${a ? `<span class="chip ${a.ok ? 'g' : 'r'}">${a.ok ? 'valid' : 'INVALID'}</span>` : ''}
        <span class="chip">proposer ${esc(b.proposer)}</span>
        <span class="chip">${b.votes.length ? b.votes.filter(v => v.vote === 'accept').length + '/' + b.votes.length + ' votes' : 'genesis'}</span>
      </div>
      <p class="mut">${new Date(b.ts).toLocaleString()} · ${b.txs.length} transaction(s)</p>
      <details><summary>Block details</summary><pre>Hash    ${esc(b.hash)}
Parent  ${esc(b.prev)}
Merkle  ${esc(b.merkle)}</pre></details>
      ${a && !a.ok ? `<div class="banner r small">${a.problems.map(esc).join('<br>')}</div>` : ''}
      ${b.txs.map(t => `<div class="tx">
        <span class="chip">${esc(t.type)}</span>
        ${t.sig ? `<span class="chip g">ECDSA ${esc(t.sig.slice(0, 8))}…</span>` : ''}
        ${t.cosigs ? `<span class="chip g">${t.cosigs.length}-of-3 multisig</span>` : ''}
        <details><summary>payload</summary><pre>${esc(pretty(t.payload))}</pre></details>
      </div>`).join('')}
    </div>`;
  }).join('')}`;
}

function secView() {
  const me = cl.me, c = me.cert;
  return `<div class="card"><h2>My digital identity</h2>
    ${c ? `<div class="banner g">Certificate issued by <b>${esc(c.issuer)}</b>, valid until ${new Date(c.notAfter).toLocaleDateString()}</div>
      <div class="kv">
        <span>Name</span><span>${esc(c.subject)}</span>
        <span>Role</span><span>${esc(c.role)}</span>
        <span>Address</span><span class="mono">${esc(c.addr)}</span>
        <span>Serial</span><span class="mono">${esc(c.serial)}</span>
        <span>CA signature</span><span class="mono">${esc(c.caSig.slice(0, 40))}…</span>
      </div>`
    : '<div class="banner a">No certificate yet. The Land Inspector must verify your KYC first.</div>'}
    <div class="row" style="margin-top:10px"><button class="ghost" data-act="backup">Download key backup</button></div>
  </div>
  <div class="card"><h3>Security features active on your account</h3><ul>
    <li><b>Password</b>: scrypt-hashed, never stored in plain text. Account locks after 5 failed attempts.</li>
    <li><b>MFA</b>: 6-digit TOTP code required at every login.</li>
    <li><b>Private keys</b>: generated in your browser, encrypted with your password (PBKDF2 + AES-GCM), never sent to the server.</li>
    <li><b>KYC and documents</b>: AES-256-GCM encrypted in your browser. The server only stores ciphertext.</li>
    <li><b>Every transaction</b>: ECDSA P-256 signed and verified against your CA-issued certificate.</li>
    <li><b>Ownership transfer</b>: requires signatures from seller + buyer + inspector (3-of-3).</li>
  </ul></div>`;
}

const logo = `<div class="brand"><svg width="38" height="38" viewBox="0 0 40 40" aria-hidden="true"><path fill="currentColor" d="M1 12 20 2 39 12 20 22Z"/><path fill="none" stroke="currentColor" stroke-width="4" d="m2 20 18 10 18-10M2 28l18 10 18-10"/></svg>LandChain <span>Secure</span></div>`;
const intro = `<section class="intro">
<div class="eyebrow">Blockchain land registry</div>
<h1>Land ownership,<br><em>secured.</em></h1>
<p>Register land, verify ownership and track every transfer on a single blockchain ledger.</p>
<div class="network"><svg width="34" height="34" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M16 2 29 9v14l-13 7-13-7V9ZM3 9l13 7 13-7M16 16v14M10 6l13 7"/></svg>
<div><small>Latest block</small><b id="height">—</b></div><div><small>Block hash</small><b id="hash">—</b></div><div><small>Recorded</small><b id="when">—</b></div></div>
</section>`;
async function heartbeat(){
  const status = $('#connection');
  if (!status) return;
  try {
    const response = await fetch('/api/health',{cache:'no-store',signal:AbortSignal.timeout(7000)});
    const data = await response.json();
    if(!response.ok || !data.ok) throw Error();
    if(status !== $('#connection')) return;
    status.textContent='Registry online · '+(cl.meta?.ca.addr.slice(2,10)||'');
    status.classList.add('online');
    if($('#height')){
      $('#height').textContent='#'+(data.height-1);
      $('#hash').textContent=data.tip.slice(0,6)+'…'+data.tip.slice(-5);
      $('#hash').title=data.tip;
      $('#when').textContent=new Date(data.time).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
    }
  } catch {
    status.classList.remove('online');
    status.textContent='Connection lost';
    if(status === $('#connection')) document.querySelectorAll('.network b').forEach(el=>el.textContent='—');
  }
}
setInterval(heartbeat,15000);
document.addEventListener('keydown',e=>{
  if(e.key==='Enter' && e.target.matches('#l_user,#l_pass,#l_code')) $('[data-act=login]').click();
});
function paymentPage(){
  const orders=U.st.requests.filter(r=>r.buyer===cl.me.addr&&(r.status==='approved'||r.pay));
  const r=orders.find(x=>x.id===U.order)||orders.find(x=>!x.pay)||orders.at(-1);
  if(!r)return `<section class="card"><h3>No payments due</h3><p>When a seller approves your request, the parcel will appear here.</p><button data-act="tab" data-k="market">Browse parcels</button></section>`;
  const l=U.st.lands.find(x=>x.id===r.landId), paid=r.pay;
  const reviewed=U.reviewed===cl.me.addr+'/'+r.id+'/'+l.cid;
  const fields=[['Seller',nameOf(r.seller)],['Buyer',cl.me.name],['Survey number',l.survey],['Area',l.area+' acres'],['Request','#'+r.id]];
  const methods=[['Net banking','Simulate a bank transfer','ledger'],['UPI','Simulate a UPI approval','swap'],['Card','Simulate a card payment','payments']];
  return `${orders.length>1?`<select id="orderChoice" aria-label="Choose purchase">${orders.map(o=>`<option value="${o.id}" ${r.id===o.id?'selected':''}>Parcel #${o.landId} · Request #${o.id} · ${o.pay?'Receipt':'Payment due'}</option>`).join('')}</select>`:''}
   <section class="checkout">
   <div class="card paymentForm">
   <div class="row"><h3>${paid?'Payment receipt':'Choose payment method'}</h3><span class="sp"></span><span class="chip a">Simulation</span></div>
   ${paid?`<div class="successMark">${icon('check')}</div><h2>Payment recorded</h2><strong>${inr(paid.amount)}</strong>
     <p>${esc(paid.method||'Simulated payment')} · ${esc(new Date(paid.ts).toLocaleString())}</p><p>Reference <code>${esc(paid.ref)}</code></p>
     <p class="banner g">${r.status==='completed'?'Registration complete.':'Ownership changes after three signatures and final registration by the inspector.'}</p>
     <button data-act="receipt" data-r="${r.id}">Print / Save receipt</button>
     <button class="ghost" data-act="tab" data-k="dash">My Dashboard →</button>`:
   `<p class="mut">Choose a demo method. No money will move or banking details be collected.</p>
    <fieldset aria-label="Demo payment method">${methods.map(([title,desc,k],i)=>`<label>${icon(k)}<span>${title}<small>${desc}</small></span><input type="radio" name="method" value="${title}" ${i?'':'checked'}></label>`).join('')}</fieldset>
    ${reviewed?`<label class="agree"><input id="agree" type="checkbox">I reviewed the documents and confirm the amount.</label>
    <button class="submitPay" data-act="pay" data-r="${r.id}" disabled>Simulate payment · ${inr(l.price)} →</button>`:`<button class="submitPay" data-act="open" data-id="${l.id}">Review documents to continue →</button>`}
    <button class="ghost" data-act="tab" data-k="dash">Back to dashboard</button>`}
   </div>
   <aside class="card summary"><div class="plot"><span>PARCEL #${l.id}</span><h2>${esc(l.city)}</h2>${esc(l.state)}</div>
    <div class="kv">${fields.map(([k,v])=>`<span>${k}</span><b>${esc(v)}</b>`).join('')}</div>
    <div class="due">${paid?'Amount recorded':'Total due'}<strong>${inr(l.price)}</strong></div>
    <p class="small mut">Registry ${esc(cl.meta.ca.addr.slice(2,10))} · INR</p>
   </aside></section>`;
}
document.addEventListener('change',e=>{
  if(e.target.id==='orderChoice'){U.order=Number(e.target.value);render();}
  if(e.target.id==='agree')$('[data-act=pay]').disabled=!e.target.checked;
});
const glyphs={
 payments:'M2 5h20v14H2zM2 10h20M6 15h4',
 dash:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 market:'M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15M15 6v15',
 ledger:'M12 2l10 5v10l-10 5-10-5V7zM2 7l10 5 10-5M12 12v10',
 sec:'M12 2l9 4v5q0 7-9 11-9-4-9-11V6zM8 12l3 3 5-6',
 people:'M15 21v-3q0-4-6-4t-6 4v3M9 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8M16 4q6 3 0 7M18 15q4 1 3 6',
 swap:'M3 7h18l-5-5M21 17H3l5 5',
 refresh:'M21 10A9 9 0 1 0 19 18M21 4v6h-6',
 exit:'M10 3H3v18h7M9 12h13l-5-5M22 12l-5 5',
 check:'M4 12l5 5L20 6'
};
const icon=k=>`<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphs[k]}"/></svg>`;
function overview(me){
  const {lands,requests,transfers}=U.st;
  const inspector=me.role==='inspector',seller=me.role==='seller';
  const mine=lands.filter(l=>l.owner===me.addr);
  const stats=inspector?
    [['people','Pending KYC',U.pend.length],['market','Parcel reviews',lands.filter(l=>!l.verified).length],['swap','Open transfers',transfers.filter(t=>!t.done).length],['sec','Verified parcels',lands.filter(l=>l.verified).length]]:
    [['market','My parcels',mine.length],['people',seller?'Buyer requests':'My requests',requests.length],['swap','Open transfers',transfers.filter(t=>!t.done).length],['ledger','Available parcels',lands.filter(l=>l.status==='available').length]];
  return `<section class="welcome"><div class="eyebrow">${ROLE[me.role]} workspace</div>
    <h2>Welcome, ${esc(me.name.split(' ')[0])}</h2>
    <p>${inspector?'Review identities, verify parcels and approve transfers.':seller?'List your land and manage offers from buyers.':'Track your purchases and ownership records.'}</p>
    </section><div class="metrics">${stats.map(([key,label,value])=>`<div><i>${icon(key)}</i><span>${label}</span><strong>${value}</strong></div>`).join('')}</div>`;
}
function render() {
  document.body.classList.toggle('guest', !cl.me);
  if (!cl.me) {
    $('#hdr').innerHTML = logo + '<span id="connection" role="status">Connecting</span>';
    $('#app').innerHTML = intro + authView();
    heartbeat();
    document.querySelectorAll('.narrow label').forEach(label=>{
      const next=label.nextElementSibling;
      const field=next?.matches('input,select')?next:next?.querySelector('input');
      if(field?.id) label.htmlFor=field.id;
    });
    $('#modal').innerHTML = '';
    attachPasswordToggles();
    attachAadhaarFormat();
    const s = $('#r_role');
    if (s) s.onchange = () => { const d = $('#r_setup'); if (d) d.style.display = s.value === 'inspector' ? 'block' : 'none'; };
    return;
  }
  const me = cl.me, tabs = {dash:'My Dashboard',market:'Land Marketplace',...(me.role==='buyer'?{payments:'Payments'}:{}),ledger:'Blockchain Ledger',sec:'My Security'};
  const initials=esc(me.name.trim().split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase());
  $('#hdr').innerHTML = `${logo}<nav class="rail">${Object.entries(tabs).map(([k,l])=>`<button ${k===U.tab?'aria-current="page"':''} data-act="tab" data-k="${k}">${icon(k)}<span>${l}</span></button>`).join('')}</nav>
    <div class="registry">${icon('ledger')} Registry ID <code>${esc(cl.meta.ca.addr.slice(2,10))}</code></div>
    <button class="leave" data-act="logout">${icon('exit')} Sign out</button>`;
  let body = `<div class="topbar"><h2>${U.tab==='dash'?'Overview':tabs[U.tab]}</h2>
    <button class="sync" data-act="tab" data-k="${U.tab}" title="Check for updates">${icon('refresh')}<span>Check for updates</span></button>
    <div class="person"><i>${initials}</i><div><b>${esc(me.name)}</b><small>${ROLE[me.role]}</small></div></div></div>`;
  if (!cl.wallet) body += `<div class="banner r"><b>Signed in · Read-only access</b><p>To sign or decrypt, unlock your saved keys or import your own backup from My Security on the original browser.</p>
    <input type="file" id="walletfile" style="width:auto">
    <input id="walletpw" type="password" placeholder="Key password" style="width:150px">
    ${cl.hasWallet(me.username)?'<button class="sm" data-act="unlock">Unlock saved keys</button>':''}
    <button class="sm" data-act="importwallet">Import backup</button>
  </div>`;
  if (!me.verified) body += `<div class="banner a">Your KYC is awaiting verification by the Land Inspector. You can log in but cannot transact yet.</div>`;
  body += U.tab === 'market'
    ? transferPanel()+`<section class="market"><h2>Find a parcel</h2>
    <p>Explore registered parcels. Owners control access to encrypted documents.</p>
    <div class="row"><input type="search" id="parcel" aria-label="Find land" placeholder="City, state, survey number or land ID">
    <select id="availability" aria-label="Land status"><option value="">All statuses</option>${Object.entries(STATUS).map(([k,v])=>`<option value="${k}">${v[0]}</option>`).join('')}</select>
    <button data-act="clearSearch">Clear filters</button></div></section>
    <p id="total" role="status">${U.st.lands.length} parcels</p><div class="grid" id="parcels">${U.st.lands.map(landCard).join('') || '<p>No parcels to show yet. Verified listings will appear here.</p>'}</div>`
    : U.tab === 'dash' ? overview(me)+transferPanel()+dashView()
    : U.tab === 'payments' ? paymentPage() : U.tab === 'ledger' ? ledgerView()
    : secView();
  $('#app').innerHTML = body;
  const m = U.modal;
  $('#modal').innerHTML = m
    ? `<div class="ov"><div class="box">
        <div class="row"><h3>${esc(m.title)}</h3><span class="sp"></span><button class="ghost sm" data-act="close">X</button></div>
        ${m.html}
        ${m.parcel ? '<button class="green" data-act="confirmParcel">Confirm verification</button> <button class="ghost" data-act="close">Cancel</button>' : ''}
        ${m.onApprove ? `<button class="green" data-act="approve" style="margin-top:8px">Approve user</button>` : ''}
      </div></div>`
    : '';
}

async function refresh() {
  if (!cl.me) return;
  U.st = await cl.state();
  U.dir = await cl.api('GET', '/api/directory').catch(() => []);
  if (cl.me.role === 'inspector') U.pend = await cl.api('GET', '/api/pending').catch(() => []);
  const current = await cl.api('GET', '/api/me');
  if(current.addr!==cl.me.addr) throw Error('not logged in');
  cl.me = current;
  if (U.tab === 'ledger') U.chain = await cl.api('GET', '/api/chain');
}

async function run(fn, ok) {
  if (U.busy) return;
  U.busy = true; document.body.classList.add('busy');
  try {
    const r = await fn();
    if (ok || (r && r.block !== undefined)) toast(ok || `Committed in block #${r.block}`, 'ok');
    await refresh();
  } catch (e) {
    if (e.message === 'not logged in' || (e.message && e.message.includes('401'))) {
      cl.me = null; cl.wallet = null; sessionStorage.removeItem('activeAccount');
      Object.assign(U,{reviewed:null,order:null,st:null,docs:null,modal:null,pend:[],dir:[],chain:null,audit:null});
      toast('Session ended. Sign in again with a fresh code.', 'bad');
    } else {
      if($('#loginError')){
        $('#loginError').textContent=e.message==='invalid credentials or code'?'Check your username, password and fresh code. Confirm the registry ID matches the laptop where you registered.':e.message;
        $('#loginError').className='banner r small';
        $('#l_code').value='';
      } else toast(e.message, 'bad');
      if (!cl.me) { U.busy=false; document.body.classList.remove('busy'); return; }
    }
  }
  U.busy = false; document.body.classList.remove('busy');
  render();
}

const val = id => ($('#' + id) || {}).value || '';
const readFile = f => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok({ name: f.name, type: f.type || 'application/octet-stream', data: String(r.result).split(',')[1] || '' });
  r.onerror = no; r.readAsDataURL(f);
});
function docsHtml(d) {
  return (d.files || []).map((f, i) => {
    let txt = '';
    if (f.type.startsWith('text/')) try { txt = decodeURIComponent(escape(atob(f.data))); } catch (e) { txt = atob(f.data); }
    return `<div class="doc"><h4>${esc(f.name)} <button class="sm ghost" data-act="dl" data-i="${i}">download</button></h4>
      ${txt ? `<pre>${esc(txt)}</pre>` : '<pre class="mut">(binary file — use download)</pre>'}
    </div>`;
  }).join('') || '<p class="mut">No files.</p>';
}

const ACT = {
  clearSearch: () => { $('#parcel').value=''; $('#availability').value=''; $('#parcel').dispatchEvent(new Event('input',{bubbles:true})); },
  authtab: d => { U.authTab = d.k; render(); },
  register: () => run(async () => {
    const aad = val('r_aad').replace(/\s/g, '');
    const role = val('r_role');
    identity({aadhaar:aad,pan:val('r_pan')});
    const r = await cl.register({
      ticket:val('ticket').trim(),
      username: val('r_user').trim(),
      password: val('r_pass'),
      name: val('r_name').trim(),
      role,
      setupCode: val('r_code'),
      kyc: { aadhaar: aad, pan: val('r_pan').toUpperCase(), phone: val('r_phone'), address: val('r_addr') }
    });
    U.inspectorExists = true;
    U.reg = { ...r, role, username: val('r_user').trim() };
  }),
  regdone: () => { U.reg = null; U.authTab = 'login'; render(); },
  backup: () => {
    const u = U.reg ? U.reg.username : cl.me.username, raw = cl.exportWallet(u);
    if (!raw) return toast('No key found in this browser', 'bad');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
    a.download = `landchain-keys-${u}.json`; a.click();
  },
  login: () => run(async () => {
    const code=val('l_code').trim();
    if(!/^\d{6}$/.test(code)) throw Error('Enter the six digits from your authenticator.');
    await cl.login(val('l_user').trim().toLowerCase(), val('l_pass'), code);
    sessionStorage.setItem('activeAccount',cl.me.addr);
    U.tab = cl.me.role==='buyer'?'market':'dash';
  }),
  logout: async () => { await cl.logout(); sessionStorage.removeItem('activeAccount'); Object.assign(U,{reviewed:null,order:null,st:null,docs:null,modal:null,pend:[],dir:[],chain:null,audit:null}); render(); },
  tab: d => {
    if(U.tab!==d.k) window.scrollTo(0,0); U.tab = d.k; render();
    if (d.k === 'ledger') run(async () => { U.chain = await cl.api('GET', '/api/chain'); });
    else run(async () => {});
  },
  close: () => { U.modal = null; render(); },
  unlock: () => run(async () => {
    try { await cl.unlock(val('walletpw')); } catch { throw Error('Check your password or import the backup for this account.'); }
  }, 'Keys unlocked'),
  importwallet: () => run(async () => {
    const f = $('#walletfile').files[0]; if (!f) throw new Error('choose the backup file');
    await cl.importWallet(cl.me.username, val('walletpw'), await f.text());
    if (cl.wallet.addr !== cl.me.addr) { cl.wallet = null; throw new Error('this backup belongs to a different account'); }
  }, 'Keys imported'),
  printRecord: () => window.print(),
  open: d => run(async () => {
    const deal=U.st.requests.find(r=>r.landId===+d.id && ['approved','paid','completed'].includes(r.status));
    if(deal)return reviewDeal(deal,U.st.lands.find(l=>l.id===+d.id));
    if(!cl.wallet)throw Error('Unlock your signing keys first.');
    const l = U.st.lands.find(x => x.id === +d.id), docs = await cl.decryptLand(l); U.docs = docs;
    U.modal = { title: `Land #${l.id} documents (decrypted in your browser)`, html: `<div class="banner g small">Decrypted locally with your private key. The server only holds ciphertext.</div>${docsHtml(docs)}` };
  }),
  dl: d => {
    const f = U.docs.files[+d.i], b = Uint8Array.from(atob(f.data), c => c.charCodeAt(0)), a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([b], { type: f.type })); a.download = f.name; a.click();
  },
  buy: d => run(async () => { const result=await cl.requestBuy(+d.id); U.tab='dash'; return result; }, 'Request sent to seller'),
  list: () => run(async () => {
    const files = await Promise.all([...($('#f_files').files || [])].map(readFile));
    if (files.reduce((s, f) => s + f.data.length, 0) > 8e6) throw new Error('documents too large (max 8 MB)');
    const r = await cl.listLand({ area: val('f_area'), city: val('f_city'), state: val('f_state'), price: val('f_price'), survey: val('f_survey'), files });
    U.tab = 'dash'; return r;
  }),
  grant: d => run(() => { const r = U.st.requests.find(x => x.id === +d.r); return cl.grant(r, U.st.lands.find(l => l.id === r.landId)); }),
  checkout: d => {
    const r=U.st.requests.find(x=>x.id===+d.r);
    U.reviewed=cl.me.addr+'/'+r.id+'/'+U.st.lands.find(l=>l.id===r.landId).cid;
    U.modal=null; U.docs=null; U.order=r.id; U.tab='payments'; render(); window.scrollTo(0,0);
  },
  pay: d => run(async () => {
    const r=U.st.requests.find(x=>x.id===+d.r && x.buyer===cl.me.addr && x.status==='approved');
    if(!r || !$('#agree')?.checked || !cl.wallet) throw Error('Review the purchase and unlock your keys first.');
    const l=U.st.lands.find(x=>x.id===r.landId);
    if(U.reviewed!==cl.me.addr+'/'+r.id+'/'+l.cid)throw Error('Review the parcel documents again.');
    const result=await cl.pay(r,l,$('input[name=method]:checked').value);
    U.order=r.id; U.reviewed=null; window.scrollTo(0,0);
    return result;
  }),
  receipt: d => {
    const r=U.st.requests.find(x=>x.id===+d.r && x.buyer===cl.me.addr && x.pay);
    const l=U.st.lands.find(x=>x.id===r.landId);
    U.modal={title:'LandChain · Simulated payment receipt',html:`<section class="record">
    <h3>${inr(r.pay.amount)} · ${esc(r.pay.method||'Simulation')}</h3>
    <p>${esc(new Date(r.pay.ts).toLocaleString())} · ${esc(r.pay.ref)}</p>
    <p>Parcel #${l.id} · ${esc(l.city)} · Survey ${esc(l.survey)} · ${esc(l.area)} acres</p>
    <p>Buyer · ${esc(cl.me.name)}<br>Seller · ${esc(nameOf(r.seller))}</p>
    <p>Request #${r.id} · Registry ${esc(cl.meta.ca.addr.slice(2,10))}</p>
    <p>Demo only. This receipt has no monetary or legal value.</p></section><button data-act="printRecord">Print / Save as PDF</button>`};
    render();
  },
  verifyland: d => run(async () => {
    const l = U.st.lands.find(x => x.id === +d.id), docs = await cl.decryptLand(l); U.docs = docs;
    U.modal = { title: `Reviewing Land #${l.id}`, html: docsHtml(docs) + '<p class="small">Check the supporting documents before confirming. Closing this review leaves the parcel pending.</p>' };
    U.modal.parcel = l;
  }),
  confirmParcel: () => run(async () => {
    const result = await cl.verifyLand(U.modal.parcel);
    U.modal = null;
    return result;
  }, 'Parcel verified'),
  kyc: d => run(async () => {
    const p = U.pend.find(x => x.addr === d.a), k = await cl.decryptKyc(p);
    identity(k);
    /* show only last 4 digits of Aadhaar */
    const digits = String(k.aadhaar || '').replace(/\D/g, '');
    const masked = { ...k, aadhaar: digits.length >= 4 ? 'XXXX XXXX ' + digits.slice(-4) : '—' };
    U.modal = {
      title: `KYC details — ${p.name}`,
      html: `<div class="doc"><h4>Decrypted with the Land Inspector private key</h4>
        <pre>${esc(Object.entries(masked).map(([a, b]) => a.padEnd(10) + ': ' + b).join('\n'))}</pre>
      </div>`,
      onApprove: p.addr
    };
  }),
  approve: () => run(async () => { const a = U.modal.onApprove; U.modal = null; return cl.approveUser(a); }),
  sign: d => run(async () => { U.modal=null; U.tab="dash";
    const t = U.st.transfers.find(x => x.reqId === +d.r);
    await cl.signTransfer(t, U.st.lands.find(l => l.id === t.landId));
  }, 'Signature recorded'),
  final: d => run(() => { U.modal=null; U.tab="dash"; const t = U.st.transfers.find(x => x.reqId === +d.r); return cl.finalizeTransfer(t, U.st.lands.find(l => l.id === t.landId)); }),
  audit: () => run(async () => { U.chain = await cl.api('GET', '/api/chain'); U.audit = null;
    const result = await cl.api('GET', '/api/audit');
    if(result.blocks.length === U.chain.length) U.audit = {...result,tip:U.chain.at(-1).hash};
    else toast('New blocks arrived. Run the audit again.', 'bad'); })
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el && ACT[el.dataset.act]) ACT[el.dataset.act](el.dataset);
});

document.addEventListener('change', e => {
  if (e.target.id === 'r_role') {
    const d = $('#r_setup');
    if (d) d.style.display = e.target.value === 'inspector' ? 'block' : 'none';
  }
});

/* load meta on startup */
async function start(){
  try {
    const m=await cl.getMeta();
    U.inspectorExists=!!m.inspectorExists;
    U.requiresTicket=m.requiresTicket;
    if(m.temporaryDemo){
      const notice=document.createElement('div');
      notice.className='demoNotice';
      notice.textContent='Temporary demo · Use fictional data only. Accounts and records can disappear when the server sleeps or redeploys.';
      document.body.prepend(notice);
    }
    const active=sessionStorage.getItem('activeAccount');
    if(active){
      const me=await cl.api('GET','/api/me').catch(()=>null);
      if(me?.addr===active){
        cl.me=me;
        U.tab=me.role==='buyer'?'market':'dash';
        await refresh();
      } else sessionStorage.removeItem('activeAccount');
    }
  } catch { cl.me=null; toast('Could not connect to the registry. Check the host and reload.', 'bad'); }
  render();
}
start();
document.addEventListener('input', e=>{
  if(e.target.id!=='findBlock') return;
  const term=e.target.value.trim().toLowerCase();
  let count=0;
  document.querySelectorAll('.block').forEach((el,i)=>{
    const b=U.chain[U.chain.length-1-i];
    el.hidden=!(String(b.index)===term.replace(/^#/,'') || b.hash.includes(term) || b.txs.some(t=>t.type.toLowerCase().includes(term)));
    if(!el.hidden) count++;
  });
  $('#matches').textContent=term?count+' matching blocks':'';
});

document.addEventListener('input',e=>{
  if(!e.target.matches('#parcel,#availability')) return;
  const query=val('parcel').trim().toLowerCase(), status=val('availability');
  const results=U.st.lands.filter(l=>(!status||status===l.status) &&
    [l.city,l.state,l.survey,'#'+l.id].some(v=>String(v).toLowerCase().includes(query)));
  $('#total').textContent=results.length===1?'1 parcel':results.length+' parcels';
  $('#parcels').innerHTML=results.map(landCard).join('') || '<p>No matching parcels. Try another location or status.</p>';
});
