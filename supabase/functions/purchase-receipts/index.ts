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
const decode=(v:string)=>Uint8Array.from(atob(v),c=>c.charCodeAt(0));
const encode=(v:Uint8Array)=>btoa(String.fromCharCode(...v));
async function mailbox(id:string,payload:{to:string[],subject:string,html:string,text:string}){
 const project=env("RECEIPT_MAIL_PROJECT_ID");
 let google=true,tokens:any;
 let persist:((t:any)=>Promise<void>)|undefined;
 if(project){
 if(!/^[a-zA-Z0-9_-]+$/.test(project))throw Error("configuration");
 const headers:Record<string,string>={apikey:auth};
 if(!auth.startsWith("sb_secret_"))headers.Authorization="Bearer "+auth;
 const endpoint=url+"/rest/v1/portal_email_connections?project_id=eq."+project+"&email=ilike."+encodeURIComponent(sender);
 const rows=await fetch(endpoint+"&select=project_id,email,provider,encrypted_credentials&limit=2",{headers,signal:AbortSignal.timeout(5000)});
 if(!rows.ok)throw Error("database");
 const list=await rows.json(), c=list[0];
 if(list.length!==1||c.project_id!==project||c.email.toLowerCase()!==sender)return job("review",id,"check_mailbox");
 google=c.provider==="google";
 if(!google&&c.provider!=="microsoft")return job("review",id,"custom_relay_required");
 const key=await crypto.subtle.importKey("raw",decode(required("EMAIL_CONNECTION_KEY")),"AES-GCM",false,["decrypt","encrypt"]);
 const additionalData=enc.encode(project+":"+c.provider);
 const [nonce,cipher]=c.encrypted_credentials.split(".");
 tokens=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:decode(nonce),additionalData},key,decode(cipher))));
 persist=async(t:any)=>{
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const updated={...tokens,access_token:t.access_token,refresh_token:t.refresh_token,expires_at:Date.now()+Number(t.expires_in||3600)*1000};
  const data=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData},key,enc.encode(JSON.stringify(updated)));
  const saved=await job("rotate",project,JSON.stringify({provider:c.provider,previous:c.encrypted_credentials,current:encode(iv)+"."+encode(new Uint8Array(data))}));
  if(!saved?.ok)throw Error("database");
 };
 }else{
  const refresh_token=env("RECEIPT_GOOGLE_REFRESH_TOKEN")||env("EMAIL_GOOGLE_REFRESH_TOKEN")||env("GMAIL_REFRESH_TOKEN")||env("GOOGLE_REFRESH_TOKEN");
  if(!refresh_token)return job("review",id,"mail_credentials_missing");
  tokens={refresh_token};
 }
 if(!tokens.refresh_token)return job("review",id,"mail_reconnect");
 const prefix=google?"EMAIL_GOOGLE_":"EMAIL_MICROSOFT_";
 const refresh=await fetch(google?"https://oauth2.googleapis.com/token":"https://login.microsoftonline.com/common/oauth2/v2.0/token",{
  method:"POST",redirect:"error",signal:AbortSignal.timeout(8000),body:new URLSearchParams({grant_type:"refresh_token",refresh_token:tokens.refresh_token,client_id:google?(env(prefix+"CLIENT_ID")||env("GMAIL_CLIENT_ID")||required("GOOGLE_CLIENT_ID")):required(prefix+"CLIENT_ID"),client_secret:google?(env(prefix+"CLIENT_SECRET")||env("GMAIL_CLIENT_SECRET")||required("GOOGLE_CLIENT_SECRET")):required(prefix+"CLIENT_SECRET")})});
 if(refresh.status===400||refresh.status===401)return job("review",id,"mail_reconnect");
 if(!refresh.ok)throw Error("mail_"+refresh.status);
 const t=await refresh.json();
 if(!t.access_token)throw Error("mail_response");
 const bearer={Authorization:"Bearer "+t.access_token};
 const profile=await fetch(google?"https://openidconnect.googleapis.com/v1/userinfo":"https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName",{headers:bearer,signal:AbortSignal.timeout(6000)});
 if(!profile.ok)throw Error("mail_"+profile.status);
 const who=await profile.json();
 if(String(google?who.email:who.mail||who.userPrincipalName).toLowerCase()!==sender||(google&&who.email_verified!==true))return job("review",id,"sender_mismatch");
 if(t.refresh_token&&t.refresh_token!==tokens.refresh_token){
  if(persist)await persist(t);
  else return job("review",id,"mail_refresh_token_rotated");
 }
 const address=payload.to[0];
 if(!/^[A-Za-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(address))return job("review",id,"check_address");
 const boundary="sh_"+crypto.randomUUID(), lines=(v:string)=>encode(enc.encode(v)).match(/.{1,76}/g)?.join("\r\n");
 const mime=["From: Kiara Williams | Steady Hands <"+sender+">","To: "+address,"Reply-To: "+sender,
 "Subject: =?UTF-8?B?"+encode(enc.encode(payload.subject))+"?=","Date: "+new Date().toUTCString(),"MIME-Version: 1.0",
 'Content-Type: multipart/alternative; boundary="'+boundary+'"',"",
 ...(["text","html"] as const).flatMap(k=>["--"+boundary,"Content-Type: text/"+(k==="text"?"plain":"html")+"; charset=UTF-8","Content-Transfer-Encoding: base64","",lines(payload[k])]),"--"+boundary+"--",""].join("\r\n");
 const raw=encode(enc.encode(mime));
 // Persist the send boundary before contacting a provider without idempotency keys.
 if(!(await job("dispatch",id))?.ok)return;
 try{
  const res=await fetch(google?"https://gmail.googleapis.com/gmail/v1/users/me/messages/send":"https://graph.microsoft.com/v1.0/me/sendMail",{
   method:"POST",redirect:"error",signal:AbortSignal.timeout(10000),headers:{...bearer,"Content-Type":google?"application/json":"text/plain"},
   body:google?JSON.stringify({raw:raw.replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"")}):raw});
  if(!res.ok)return await job("review",id,"mail_"+res.status);
  await job("accepted",id,google?(await res.json()).id:res.headers.get("request-id")||"microsoft");
 }catch{await job("review",id,"check_sent_folder")}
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
