// Private LAN demo. Browsers use a loopback secure context for WebCrypto.
// A fresh, high-entropy TLS pre-shared key is distributed privately for each run.
'use strict';
const tls = require('node:tls');
const http = require('node:http');
const os = require('node:os');
const crypto = require('node:crypto');
const net = require('node:net');
const port = Number(process.env.LOCAL_PORT || 3000);
const options = {minVersion:'TLSv1.2', maxVersion:'TLSv1.2', ciphers:'PSK-AES256-GCM-SHA384'};
const url = 'http://localhost:' + port;
function local(handler) {
  const web = http.createServer((req,res)=>{
    if (!['localhost:'+port,'127.0.0.1:'+port].includes(req.headers.host) ||
        (req.headers.origin && req.headers.origin !== 'http://'+req.headers.host)) {
      res.writeHead(403); return res.end();
    }
    handler(req,res);
  });
  web.on('error',err=>{console.error(err.message, 'Stop any other local server first.');process.exit(1)});
  web.listen(port,'127.0.0.1',()=>console.log('Open '+url));
}
function host(){
  const {server,db} = require('./server');
  const key = crypto.randomBytes(32);
  const lan = tls.createServer({...options,pskCallback:(_,id)=>id==='landchain'?key:null},
    socket=>server.emit('connection',socket));
  lan.listen(3443,'0.0.0.0',()=>{
    local((req,res)=>server.emit('request',req,res));
    if(!Object.values(db().accounts).some(a=>a.role==='inspector'))
      console.log('Private inspector setup code (keep on this computer):',db().setupCode);
    console.log('Share only the matching Wi-Fi invite with trusted participants:');
    for(const addr of Object.values(os.networkInterfaces()).flat())
      if(addr.family==='IPv4'&&!addr.internal)
        console.log(addr.address+'/'+key.toString('base64url'));
  });
}
function join(invite){
  const [host,token,...extra] = invite.trim().split('/');
  if(!net.isIPv4(host)||!/^[-_A-Za-z0-9]{43}$/.test(token||'')||extra.length)
    throw Error('Paste the full IP/key invite from the host.');
  const psk = Buffer.from(token,'base64url');
  // PSK-only cipher authenticates the connection without an X.509 certificate.
  function connect(done){
    const socket=tls.connect({...options,host,port:3443,rejectUnauthorized:false,
      pskCallback:()=>({identity:'landchain',psk})});
    const timer=setTimeout(()=>socket.destroy(Error('Host timeout')),8000);
    function failed(err){clearTimeout(timer);done(err)}
    socket.once('error',failed);
    socket.once('secureConnect',()=>{
      clearTimeout(timer);
      socket.off('error',failed);
      done(null,socket);
    });
  }
  connect((err,test)=>{
    if(err) throw Error('Cannot join. Check Wi-Fi, invite and host firewall (TCP 3443). '+err.message);
    test.end();
    local((req,res)=>{
      const upstream=http.request({method:req.method,path:req.url,headers:{...req.headers,connection:'close'},
        createConnection:(_,done)=>connect(done)},reply=>{
          res.writeHead(reply.statusCode,reply.headers);
          reply.pipe(res);
        });
      upstream.on('error',()=>{
        if(res.headersSent) return res.destroy();
        res.writeHead(502,{'Content-Type':'application/json'});
        res.end(JSON.stringify({error:'Host unavailable. Check the host and rejoin with its current invite.'}));
      });
      req.pipe(upstream);
    });
  });
}
if(process.env.NODE_ENV==='production') throw Error('For production use the HTTPS deployment in DEPLOY.md');
if(process.argv[2]==='host') host();
else {
  const rl=require('node:readline').createInterface({input:process.stdin,output:process.stdout});
  rl.question('Paste private host invite: ',answer=>{rl.close();join(answer)});
}
