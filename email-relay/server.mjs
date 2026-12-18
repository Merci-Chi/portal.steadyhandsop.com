
import http from 'node:http';
import {timingSafeEqual} from 'node:crypto';
import nodemailer from 'nodemailer';
import {ImapFlow} from 'imapflow';
const secret=process.env.EMAIL_RELAY_SECRET||'';
const allowed=new Set((process.env.EMAIL_ALLOWED_MAIL_HOSTS||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean));
if(secret.length<32||!allowed.size)throw Error('Configure the relay secret and approved mail hosts.');
const auth=value=>{const a=Buffer.from(value||''),b=Buffer.from('Bearer '+secret);return a.length===b.length&&timingSafeEqual(a,b);};
const respond=(res,code,body)=>{res.writeHead(code,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(body));};
let active=0;
http.createServer(async(req,res)=>{
 if(req.method!=='POST'||req.url!=='/verify')return respond(res,404,{ok:false});
 if(!auth(req.headers.authorization))return respond(res,401,{ok:false});
 if(active>=4)return respond(res,429,{ok:false});
 active++;let smtp,imap;
 try{
  const chunks=[];let total=0;
  for await(const c of req){total+=c.length;if(total>8192)return respond(res,413,{ok:false});chunks.push(c);}
  const a=JSON.parse(Buffer.concat(chunks).toString());
  const smtpPort=Number(a.smtpPort),imapPort=Number(a.imapPort);
  if(a.action!=='verify'||!allowed.has(a.smtpHost)||!allowed.has(a.imapHost)||![465,587].includes(smtpPort)||imapPort!==993||typeof a.username!=='string'||a.username.length>254||typeof a.password!=='string'||a.password.length>512)return respond(res,400,{ok:false});
  smtp=nodemailer.createTransport({host:a.smtpHost,port:smtpPort,secure:smtpPort===465,requireTLS:smtpPort===587,auth:{user:a.username,pass:a.password},connectionTimeout:8000,greetingTimeout:8000,socketTimeout:9000,tls:{rejectUnauthorized:true}});
  imap=new ImapFlow({host:a.imapHost,port:993,secure:true,auth:{user:a.username,pass:a.password},logger:false,connectionTimeout:8000,greetingTimeout:8000,socketTimeout:9000,tls:{rejectUnauthorized:true}});
  imap.on('error',()=>{});
  await Promise.all([smtp.verify(),imap.connect()]);
  respond(res,200,{smtpVerified:true,imapVerified:true});
 }catch{respond(res,422,{ok:false});}
 finally{active--;try{smtp?.close();}catch{}try{imap?.close();}catch{}}
}).listen(Number(process.env.PORT||8080),'0.0.0.0');
