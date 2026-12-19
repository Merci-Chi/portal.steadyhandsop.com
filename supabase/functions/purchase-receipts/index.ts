// Supabase Edge Function purchase-receipts. Verify JWT OFF. Authorize both routes below.
const env=(key:string)=>Deno.env.get(key)||"";
const required=(key:string)=>{const v=env(key);if(!v)throw Error("configuration");return v};
const enc=new TextEncoder();
const sender="kiara@steadyhandsop.com";
const url=required("SUPABASE_URL");
const square=env("RECEIPT_ENV")==="sandbox"?"https://connect.squareupsandbox.com":"https://connect.squareup.com";
const auth=JSON.parse(env("SUPABASE_SECRET_KEYS")||"{}").default||required("SUPABASE_SERVICE_ROLE_KEY");
const token=env("RECEIPT_SQUARE_TOKEN")||env("SQUARE_ACCESS_TOKEN")||env("SETUP_SQUARE_ACCESS_TOKEN");
const locationId=env("RECEIPT_LOCATION_ID")||env("SQUARE_LOCATION_ID")||env("SETUP_SQUARE_LOCATION_ID");
async function job(op:string,pid?:string,detail?:string){
 const res=await fetch(url+"/rest/v1/rpc/sh_receipt_job",{method:"POST",
 headers:{apikey:auth,...(auth.startsWith("sb_secret_")?{}:{Authorization:"Bearer "+auth}),"Content-Type":"application/json"},
 body:JSON.stringify({op,pid,detail}),signal:AbortSignal.timeout(5000)});
 if(!res.ok)throw Error("database");
 return res.json();
}
async function verified(raw:string,sig:string){
 const k=await crypto.subtle.importKey("raw",enc.encode(required("RECEIPT_SIGNATURE_KEY")),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 try{return await crypto.subtle.verify("HMAC",k,Uint8Array.from(atob(sig),c=>c.charCodeAt(0)),enc.encode(url+"/functions/v1/purchase-receipts"+raw))}catch{return false}
}
async function readSquare(path:string){
 if(!token||!locationId)throw Error("configuration");
 const res=await fetch(square+"/v2/"+path,{headers:{Authorization:"Bearer "+token,"Square-Version":"2025-10-16"},signal:AbortSignal.timeout(6000)});
 if(!res.ok)throw Error("square_"+res.status);
 return res.json();
}
const esc=(v:string)=>v.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
function guidance(names:string[],kind:string){
 const notes:string[]=[];
 const items=names.join(" ").toLowerCase();
 const digital=kind==="digital"||/template|resource|starter kit|digital bundle|spreadsheet|tracker/.test(items);
 if(digital)notes.push("Digital purchases are usually ready within a few minutes. Sign in at https://portal.steadyhandsop.com/#resources and open My Templates. If a purchase is missing, check Purchase History or reply with your payment reference. Please avoid paying again.");
 if(kind==="setup"||kind==="ein"||/registration assistance|business filing|business licens|\bein\b|registered agent/.test(items))
 notes.push("Allow 1–2 business days for our initial review. We’ll contact you about documents, signatures and any separate government fees. Payment confirms your service request. Filing and approval are separate steps, and agency processing times vary. Please keep tax IDs and identity documents out of email.");
 if(/website development|redesign|website build|web design|development fee/.test(items))
 notes.push("Please gather your logo, page text, photos and preferred website address. We aim to contact you within 1–2 business days to confirm the scope and first preview date. You’ll review the site before launch.");
 if(/hosting|standard.monthly|backend.monthly|business.monthly/.test(items))
 notes.push("You can review your plan and payment history at https://portal.steadyhandsop.com/#billing. For new hosting, allow 1–2 business days for a setup update. For renewals, no action is needed unless we contact you.");
 if(names.some(n=>!/template|digital/i.test(n)&&/print|business cards|brochures?|flyers?|stickers?|postcards?|banner|signage|decal/i.test(n)))
 notes.push("Please have your artwork, wording and quantities ready. Allow 2–3 business days for a proof or design update after we receive your materials. We’ll confirm production and delivery timing after proof approval.");
 if(/domain|email setup|migration/.test(items))
 notes.push("Please confirm your preferred domain or mailbox by replying. Allow 1–2 business days for a setup update. We’ll arrange secure access separately. Never email passwords or verification codes.");
 if(!notes.length)notes.push("For a new request, please reply with your goals and any important deadline. Allow 1–2 business days for an initial update. For ongoing services, keep this receipt for your records.");
 return notes;
}
function compose(p:any,names:string[],kind:string){
 const money=new Intl.NumberFormat("en-US",{style:"currency",currency:p.total_money.currency}).format(p.total_money.amount/100);
 const date=new Date(p.created_at).toLocaleDateString("en-US",{timeZone:"America/Los_Angeles",month:"long",day:"numeric",year:"numeric"});
 const reference=p.id;
 const notes=guidance(names,kind);
 const link=typeof p.receipt_url==="string"&&/^https:\/\/([a-z0-9-]+\.)*(squareup\.com|square\.site|square\.link)\//i.test(p.receipt_url)?p.receipt_url:"";
 const subject="Steady Hands receipt • "+money+" paid • "+reference.slice(-8);
 const intro="Thanks for choosing Steady Hands! We received your payment.";
 const footer="Questions? Reply to this email or call +1 (702) 372-6399.";
 const text=["Steady Hands LLC",intro,"Amount paid: "+money+" via Square",date,"Payment reference: "+reference,...names,link,"What happens next",...notes,footer,"Kiara Williams | Owner and Founder",sender].filter(Boolean).join("\n\n");
 const html='<div style="font:15px/1.6 Arial,sans-serif;color:#142d55;background:#eff5fc;padding:18px"><div style="max-width:560px;margin:auto;background:#fff;border-radius:15px;overflow:hidden"><div style="padding:22px;background:#102b56;color:white;font-size:21px;font-weight:bold">Steady Hands LLC</div><div style="padding:22px"><h2 style="margin:0">Payment received</h2><p>'+intro+'</p><div style="background:#eaf3ff;padding:16px;border-radius:10px">Amount paid via Square<br><strong style="font-size:28px">'+esc(money)+'</strong><br>'+esc(date)+'<br><small style="overflow-wrap:anywhere">Payment reference: '+esc(reference)+'</small></div><ul>'+names.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>'+(link?'<a style="color:#174986" href="'+esc(link)+'">View your Square receipt</a>':'')+'<h3>What happens next</h3>'+notes.map(x=>'<p>'+esc(x).replace(/https:\/\/portal\.steadyhandsop\.com\/#(resources|billing)/g,'<a href="$&">Client Portal</a>')+'</p>').join('')+'<hr style="border:0;border-top:1px solid #dbe5f0"><p>'+footer+'</p><b>Kiara Williams</b><br>Owner and Founder<br>'+sender+'</div></div></div>';
 return {subject,text,html};
}
async function processPayment(id:string){
 const {payment:p}=await readSquare("payments/"+encodeURIComponent(id));
 if(!p||p.id!==id||p.location_id!==locationId||p.status!=="COMPLETED"||p.refunded_money?.amount>0)
  return job("ignored",id,"not_eligible");
 if(!p.total_money?.amount||p.total_money.currency!=="USD"||!p.created_at)return job("review",id,"check_amount");
 const match=p.order_id?await job("lookup",p.order_id):{};
 if(match.amount!=null&&Number(match.amount)!==p.total_money.amount)return job("review",id,"amount_mismatch");
 let names:string[]=[];
 if(match.kind==="ein")names=["Federal EIN assistance"];
 else if(match.kind==="setup"){
  if(match.reg)names.push("Business registration and filing assistance");
  if(match.local)names.push("City and county licensing assistance");
  if(match.agent)names.push("Registered agent service");
 }else if(match.names?.length)names=match.names.filter((n:unknown)=>typeof n==="string");
 let email=p.buyer_email_address||match.email;
 if(p.order_id&&!names.length){
  const {order}=await readSquare("orders/"+encodeURIComponent(p.order_id));
  if(order?.id!==p.order_id||order.location_id!==locationId)return job("review",id,"order_mismatch");
  names=(order.line_items||[]).filter((i:any)=>i.name).map((i:any)=>String(i.name).slice(0,150)+(Number(i.quantity)>1?" × "+i.quantity:""));
 }
 if(!email&&p.customer_id&&env("RECEIPT_USE_CUSTOMER_EMAIL")==="yes"){
  const {customer}=await readSquare("customers/"+encodeURIComponent(p.customer_id));
  if(customer?.id===p.customer_id)email=customer.email_address;
 }
 if(typeof email!=="string"||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email))return job("review",id,"missing_email");
 if(!names.length)names=["Steady Hands purchase"];
 const test=env("RECEIPT_MODE")!=="live"||env("RECEIPT_ENV")==="sandbox";
 const payload={from:"Kiara Williams | Steady Hands <"+sender+">",reply_to:sender,to:[test?sender:email],...compose(p,names,match.kind)};
 if(test)payload.subject="[TEST] "+payload.subject;
 await mailbox(id,payload);
}
const encode=(v:Uint8Array)=>{let raw="";for(let i=0;i<v.length;i+=8192)raw+=String.fromCharCode(...v.subarray(i,i+8192));return btoa(raw)};
async function mailbox(id:string,payload:{to:string[],subject:string,html:string,text:string}){
 const password=env("RECEIPT_SMTP_PASSWORD")||env("SMTP_PASSWORD")||env("SMTP_PASS")||env("HOSTINGER_SMTP_PASSWORD")||env("HOSTINGER_EMAIL_PASSWORD")||env("HOSTINGER_PASSWORD");
 if(!password)return job("review",id,"mail_credentials_missing");
 const configuredUser=env("RECEIPT_SMTP_USERNAME")||env("SMTP_USERNAME")||env("SMTP_USER")||sender;
 if(configuredUser.toLowerCase()!==sender)return job("review",id,"sender_mismatch");
 const address=payload.to[0];
 if(!/^[A-Za-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(address))return job("review",id,"check_address");
 const boundary="sh_"+crypto.randomUUID(), lines=(v:string)=>encode(enc.encode(v)).match(/.{1,76}/g)?.join("\r\n");
 const messageId="<"+crypto.randomUUID()+"@steadyhandsop.com>";
 const mime=["From: Kiara Williams | Steady Hands <"+sender+">","To: "+address,"Reply-To: "+sender,
 "Subject: =?UTF-8?B?"+encode(enc.encode(payload.subject))+"?=","Date: "+new Date().toUTCString(),"Message-ID: "+messageId,"MIME-Version: 1.0",
 'Content-Type: multipart/alternative; boundary="'+boundary+'"',"",
 ...(["text","html"] as const).flatMap(k=>["--"+boundary,"Content-Type: text/"+(k==="text"?"plain":"html")+"; charset=UTF-8","Content-Transfer-Encoding: base64","",lines(payload[k])]),"--"+boundary+"--",""].join("\r\n");
 let conn:Deno.TlsConn|undefined,dispatch=false,expired=false;
 const close=()=>{try{conn?.close()}catch{}};
 let timer:ReturnType<typeof setTimeout>|undefined;
 const send=async()=>{
  conn=await Deno.connectTls({hostname:"smtp.hostinger.com",port:465});
  if(expired){close();throw Error("smtp_timeout")}
  let buffer="";
  const decoder=new TextDecoder();
  async function readReply(expected:number[]){
   const response:string[]=[];
   while(true){
    const i=buffer.indexOf("\r\n");
    if(i<0){
     const chunk=new Uint8Array(4096),n=await conn!.read(chunk);
     if(n===null)throw Error("smtp_closed");
     buffer+=decoder.decode(chunk.subarray(0,n),{stream:true});
     if(buffer.length>65536)throw Error("smtp_reply");
     continue;
    }
    const line=buffer.slice(0,i);buffer=buffer.slice(i+2);
    if(!/^\d{3}[ -]/.test(line)||response.length>=100)throw Error("smtp_reply");
    response.push(line);
    if(line[3]===" "){
     const code=Number(line.slice(0,3));
     if(!expected.includes(code))throw Error("smtp_"+code);
     return response;
    }
   }
  }
  async function write(value:string){
   let data=enc.encode(value);
   while(data.length){const n=await conn!.write(data);if(!n)throw Error("smtp_closed");data=data.subarray(n)}
  }
  async function cmd(value:string,expected:number[]){await write(value+"\r\n");return readReply(expected)}
  await readReply([220]);
  const capabilities=await cmd("EHLO steadyhandsop.com",[250]);
  if(capabilities.some(line=>/^250[ -]AUTH\b.*\bPLAIN\b/i.test(line))){
   await cmd("AUTH PLAIN "+encode(enc.encode("\0"+sender+"\0"+password)),[235]);
  }else{
   await cmd("AUTH LOGIN",[334]);
   await cmd(encode(enc.encode(sender)),[334]);
   await cmd(encode(enc.encode(password)),[235]);
  }
  await cmd("MAIL FROM:<"+sender+">",[250]);
  await cmd("RCPT TO:<"+address+">",[250,251]);
  // Only reserve the send after server authentication and recipient acceptance.
  if(!(await job("dispatch",id))?.ok)return;
  dispatch=true;
  await cmd("DATA",[354]);
  await write(mime.replace(/^\./gm,"..")+"\r\n.\r\n");
  await readReply([250]);
  await job("accepted",id,messageId);
 };
 try{
  await Promise.race([send(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>{expired=true;close();reject(Error("smtp_timeout"))},20000)})]);
 }catch(e){
  if(dispatch)await job("review",id,"check_smtp_delivery");
  else if(e instanceof Error&&/^smtp_(535|534|530)$/.test(e.message))await job("review",id,"mail_authentication");
  else throw Error("temporary_error");
 }finally{clearTimeout(timer);close()}
}
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return new Response(null,{status:405});
 try{
  if(req.headers.has("x-receipt-worker")){
   if(req.headers.get("x-receipt-worker")!==required("RECEIPT_WORKER_KEY"))return new Response(null,{status:403});
   const start=Date.now();
   for(let n=0;n<8&&Date.now()-start<20000;n++){
    const row=await job("claim");if(!row?.payment_id)break;
    try{await processPayment(row.payment_id)}catch(e){
     const reason=e instanceof Error&&/^(mail_\d+|square_\d+|database|configuration|mail_response)$/.test(e.message)?e.message:"temporary_error";
     await job("retry",row.payment_id,reason);
    }
   }
  }else{
   const raw=await req.text();
   if(!await verified(raw,req.headers.get("x-square-hmacsha256-signature")||""))return new Response(null,{status:403});
   const event=JSON.parse(raw),p=event.data?.object?.payment;
   if(!locationId)throw Error("configuration");
   const first=Date.parse(required("RECEIPT_START_UTC"));
   if(!Number.isFinite(first))throw Error("configuration");
   if(!p?.created_at||Date.parse(p.created_at)<first)return new Response(null,{status:204});
   if(["payment.created","payment.updated"].includes(event.type)&&event.merchant_id===required("RECEIPT_MERCHANT_ID")&&p?.location_id===locationId&&p.status==="COMPLETED"&&p.id)
    await job("queue",p.id);
  }
  return new Response(null,{status:204});
 }catch{return new Response(null,{status:503})}
});
