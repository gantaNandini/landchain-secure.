'use strict';
function identity(input) {
  const aadhaar = String(input?.aadhaar ?? '').replace(/ /g, '');
  const pan = String(input?.pan ?? '').trim().toUpperCase();
  const perm = ['0123456789','1576283094','5803796142','8916043527','9453126870','4286573901','2793806415','7046913258'];
  let c = 0;
  if (!/^[2-9]\d{11}$/.test(aadhaar)) throw Error('Enter 12 Aadhaar digits starting with 2–9');
  [...aadhaar].reverse().forEach((digit,i) => {
    const d = Number(perm[i%8][digit]);
    c = (c<5 === d<5 ? 0 : 5) + (c + (c<5 ? d : -d) + 10)%5;
  });
  if (c) throw Error('Aadhaar checksum failed');
  if (!/^[A-Z]{3}P[A-Z](?!0000)\d{4}[A-Z]$/.test(pan)) throw Error('Enter an individual PAN such as ABCPK1234F');
  return {aadhaar,pan};
}
if (typeof module !== 'undefined') module.exports = identity;
