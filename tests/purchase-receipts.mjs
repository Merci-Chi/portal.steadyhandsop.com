import {stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const src=readFileSync(new URL('../supabase/functions/purchase-receipts/index.ts',import.meta.url),'utf8');
const vars={RECEIPT_START_UTC:'2026-12-01T00:00:00Z',SUPABASE_URL:'https://test.example',SUPABASE_SERVICE_ROLE_KEY:'mock',RECEIPT_SIGNATURE_KEY:'mock',RECEIPT_WORKER_KEY:'worker',RECEIPT_MERCHANT_ID:'me',RECEIPT_LOCATION_ID:'loc',RECEIPT_SQUARE_TOKEN:'mock',RESEND_API_KEY:'mock'};
let serve,queue=new Set(),sent=[],seen=new Set(),review=[],retry=[],payments={},match={};
const mock=async(url,opt)=>{
 if(url.includes('/rpc/')){
 const {op,pid}=JSON.parse(opt.body);
 if(op==='queue'&&!seen.has(pid)){queue.add(pid);seen.add(pid)}
 if(op==='claim'){let id=[...queue][0];queue.delete(id);return Response.json(id?{payment_id:id}:null)}
 if(op==='lookup')return Response.json(match);
 if(op==='review')review.push(pid);
 if(op==='retry')retry.push(pid);
 return Response.json({});
 }
 if(url.includes('/v2/payments/'))return Response.json({payment:payments[url.split('/').pop()]});
 if(url.includes('resend.com/')){sent.push(JSON.parse(opt.body));return Response.json({id:'mock_id'})}
 throw Error('unexpected request')
};
const {guidance,compose}=new Function('Deno','fetch',stripTypeScriptTypes(src)+';return {guidance,compose}')({serve:f=>serve=f,env:{get:k=>vars[k]}},mock);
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
console.log('Receipt checks passed. All HTTP calls mocked.');
