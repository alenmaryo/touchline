const http=require('http'),AdmZip=require('adm-zip'),fs=require('fs'),path=require('path');
const zip=new AdmZip(); const src=path.join(__dirname,'..','app','games','touchline');
for(const f of fs.readdirSync(src)){const p=path.join(src,f); if(fs.statSync(p).isFile()) zip.addFile('touchline-bbbbbbb/'+f,fs.readFileSync(p));}
zip.addFile('touchline-bbbbbbb/tests/run.js',Buffer.from('//t')); zip.addFile('touchline-bbbbbbb/../evil.txt',Buffer.from('x'));
const buf=zip.toBuffer();
http.createServer((q,s)=>{ if(q.url.startsWith('/repos/alenmaryo/touchline/commits')){s.setHeader('content-type','application/json');s.end(JSON.stringify([{sha:'bbbbbbb'+'0'.repeat(33),commit:{message:'Add cup mode\n\nbody',author:{name:'alen',date:'2026-12-10T00:00:00Z'}}},{sha:'ff78305'+'0'.repeat(33),commit:{message:'Fix review findings',author:{name:'alen',date:'2026-12-10T00:00:00Z'}}}]));}
 else if(q.url.includes('/zip/')){s.end(buf);} else {s.statusCode=404;s.end();}}).listen(8799,()=>console.log('mock up'));
