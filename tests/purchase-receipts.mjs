import {stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const src=readFileSync(new URL('../supabase/functions/purchase-receipts/index.ts',import.meta.url),'utf8');
const vars={RECEIPT_START_UTC:'2026-12-01T00:00:00Z',SUPABASE_URL:'https://test.example',SUPABASE_SERVICE_ROLE_KEY:'mock',RECEIPT_SIGNATURE_KEY:'mock',RECEIPT_WORKER_KEY:'worker',RECEIPT_MERCHANT_ID:'me',RECEIPT_LOCATION_ID:'loc',RECEIPT_SQUARE_TOKEN:'mock',RECEIPT_MAIL_PROJECT_ID:'sh',EMAIL_CONNECTION_KEY:Buffer.alloc(32).toString('base64'),EMAIL_GOOGLE_CLIENT_ID:'mock',EMAIL_GOOGLE_CLIENT_SECRET:'mock',EMAIL_MICROSOFT_CLIENT_ID:'mock',EMAIL_MICROSOFT_CLIENT_SECRET:'mock'};
let serve,queue=new Set(),sent=[],seen=new Set(),review=[],retry=[],payments={},match={};
let authFail=false,sendFail=false,connectionCount=0;
vars.SMTP_PASSWORD='mock';
const connectTls=async opt=>{
 assert.deepEqual(opt,{hostname:'smtp.hostinger.com',port:465});connectionCount++;
 let replies=['220 smtp ready\r\n'],data=false;
 return {close(){},async read(buf){const v=Buffer.from(replies.shift()||''); if(!v.length)return null;const n=Math.min(17,v.length);buf.set(v.subarray(0,n));if(n<v.length)replies.unshift(v.subarray(n).toString());return n},async write(buf){
 const v=Buffer.from(buf).toString();
 if(data){if(sendFail)throw Error('socket');sent.push({to:[v.match(/To: (.*)\r/)[1]],text:Buffer.from(v.split('base64\r\n\r\n')[1].split('--sh_')[0],'base64').toString()});replies.push('250 accepted\r\n');}
 else if(v.startsWith('EHLO'))replies.push('250-localhost\r\n250 AUTH PLAIN LOGIN\r\n');
 else if(v.startsWith('AUTH PLAIN')){assert.equal(Buffer.from(v.trim().split(' ')[2],'base64').toString(),'\0kiara@steadyhandsop.com\0mock');replies.push(authFail?'535 invalid\r\n':'235 ok\r\n')}
 else if(v.startsWith('MAIL FROM')||v.startsWith('RCPT TO'))replies.push('250 ok\r\n');
 else if(v.startsWith('DATA')){data=true;replies.push('354 go ahead\r\n');}
 else throw Error('unexpected smtp command');
 return buf.length
 }};
};
const mock=async(url,opt)=>{
 if(url.includes('/rpc/')){
 const {op,pid}=JSON.parse(opt.body);
 if(op==='queue'&&!seen.has(pid)){queue.add(pid);seen.add(pid)}
 if(op==='claim'){let id=[...queue][0];queue.delete(id);return Response.json(id?{payment_id:id}:null)}
 if(op==='dispatch'||op==='rotate')return Response.json({ok:true});
 if(op==='lookup')return Response.json(match);
 if(op==='review')review.push(pid);
 if(op==='retry')retry.push(pid);
 return Response.json({});
 }
 if(url.includes('/v2/payments/'))return Response.json({payment:payments[url.split('/').pop()]});
 throw Error('unexpected request')
};
const {guidance,compose}=new Function('Deno','fetch',stripTypeScriptTypes(src)+';return {guidance,compose}')({serve:f=>serve=f,env:{get:k=>vars[k]},connectTls},mock);
const req=(headers,body='{}')=>serve(new Request('https://test.example/functions/v1/purchase-receipts',{method:'POST',headers,body}));
assert.equal((await req({})).status,403);
assert.equal((await req({'x-receipt-worker':'wrong'})).status,403);
async function event(id,status='COMPLETED',location='loc'){
 const payment={id,status,location_id:location,created_at:'2026-12-18T18:00:00Z',total_money:{amount:2500,currency:'USD'},buyer_email_address:'buyer@example.com'};
 payments[id]=payment;
 const raw=JSON.stringify({merchant_id:'me',type:'payment.updated',data:{object:{payment}}});
 const enc=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',enc.encode('mock'),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=Buffer.from(await crypto.subtle.sign('HMAC',key,enc.encode(vars.SUPABASE_URL+'/functions/v1/purchase-receipts'+raw))).toString('base64');
 assert.equal((await req({'x-square-hmacsha256-signature':sig},raw)).status,204);
}
const work=()=>req({'x-receipt-worker':'worker'});
await event('one');await event('one');await event('two','FAILED');await event('three','COMPLETED','elsewhere');
await event('four');delete payments.four.buyer_email_address;
await event('five');payments.five.refunded_money={amount:2500};
await work();assert.equal(sent.length,1);assert.equal(sent[0].to[0],'kiara@steadyhandsop.com');assert.deepEqual(review,['four']);assert.deepEqual(retry,[]);
await event('one');await work();assert.equal(sent.length,1);
vars.RECEIPT_MODE='live';await event('six');payments.six.order_id='setup';delete payments.six.buyer_email_address;match={kind:'ein',amount:2500,email:'purchaser@example.com'};await work();
assert.equal(sent[1].to[0],'purchaser@example.com');assert.match(sent[1].text,/Federal EIN/);assert.match(sent[1].text,/\$25.00/);
assert.match(guidance(['Website Development','Hosting','Print flyers'],'').join(' '),/proof/);
assert.match(guidance(['Documents Bundle'],'digital')[0],/My Templates/);
assert.ok(!compose(payments.one,['<img src=x>'],'').html.includes('<img src=x>'));
authFail=true;await event('seven');await work();assert.ok(review.includes('seven'));assert.equal(sent.length,2);
authFail=false;sendFail=true;await event('eight');await work();assert.ok(review.includes('eight'));assert.deepEqual(retry,[]);
sendFail=false;vars.SMTP_USERNAME='other@example.com';await event('nine');await work();assert.ok(review.includes('nine'));
delete vars.SMTP_USERNAME;delete vars.SMTP_PASSWORD;await event('ten');await work();assert.ok(review.includes('ten'));assert.equal(sent.length,2);
console.log('Receipt checks passed. All HTTP and SMTP calls mocked.');
