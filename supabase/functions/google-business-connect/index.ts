import {createClient} from "npm:@supabase/supabase-js@2.95.0";
const PORTAL="https://portal.steadyhandsop.com", ADMIN="https://admin.steadyhandsop.com";
const scope="https://www.googleapis.com/auth/business.manage";
const requests="portal_gbp_requests", connections="portal_gbp_connections", states="portal_gbp_oauth_states";
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const acct=/^accounts\/[A-Za-z0-9_-]+$/, loc=/^locations\/[A-Za-z0-9_-]+$/;
const enc=new TextEncoder(), dec=new TextDecoder();
const need=k=>{const s=Deno.env.get(k);if(!s)throw Error("configuration");return s};
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const url64=b=>b64(b).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const random=()=>url64(crypto.getRandomValues(new Uint8Array(32)));
const hash=async s=>url64(await crypto.subtle.digest("SHA-256",enc.encode(s)));
const now=()=>new Date().toISOString();
const enabled=()=>Deno.env.get("GBP_API_ENABLED")==="true"&&["GBP_GOOGLE_CLIENT_ID","GBP_GOOGLE_CLIENT_SECRET","GBP_TOKEN_KEY"].every(k=>!!Deno.env.get(k));
const callback=()=>need("SUPABASE_URL")+"/functions/v1/google-business-connect";
const check=r=>{if(r.error)throw Error("database");return r.data};
const meta="user_id,selected_profiles,authorized_at,updated_at";
async function key(){const b=unb64(need("GBP_TOKEN_KEY"));if(b.length!==32)throw Error("configuration");return crypto.subtle.importKey("raw",b,"AES-GCM",false,["encrypt","decrypt"])}
async function seal(token,user){const iv=crypto.getRandomValues(new Uint8Array(12));const out=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(user)},await key(),enc.encode(token));return b64(iv)+"."+b64(out)}
async function unseal(value,user){const [iv,body]=value.split(".");return dec.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(iv),additionalData:enc.encode(user)},await key(),unb64(body)))}
async function googleToken(fields){
 const res=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({...fields,client_id:need("GBP_GOOGLE_CLIENT_ID"),client_secret:need("GBP_GOOGLE_CLIENT_SECRET")}),signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw Error(res.status===400?"reauthorize":"google");
 return res.json()
}
async function google(url,token){const r=await fetch(url,{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error(r.status===401?"reauthorize":r.status===403||r.status===429?"api_access":"google");return r.json()}
async function profiles(token){
 const accounts=[];let next="";
 for(let i=0;i<10;i++){const u=new URL("https://mybusinessaccountmanagement.googleapis.com/v1/accounts");u.searchParams.set("pageSize","20");if(next)u.searchParams.set("pageToken",next);const d=await google(u,token);accounts.push(...(d.accounts||[]));next=d.nextPageToken||"";if(!next)break;if(i===9)throw Error("too_many")}
 const list=new Map();
 for(const a of accounts){if(!acct.test(a.name))continue;next="";for(let i=0;i<10;i++){const u=new URL("https://mybusinessbusinessinformation.googleapis.com/v1/"+a.name+"/locations");u.searchParams.set("readMask","name,title,storeCode");u.searchParams.set("pageSize","100");if(next)u.searchParams.set("pageToken",next);const d=await google(u,token);for(const l of d.locations||[]){if(loc.test(l.name)&&!list.has(l.name))list.set(l.name,{id:l.name,account:a.name,title:String(l.title||"Business location").slice(0,180),storeCode:String(l.storeCode||"").slice(0,100)});}next=d.nextPageToken||"";if(!next)break;if(i===9)throw Error("too_many")}if(list.size>500)throw Error("too_many")}
 return [...list.values()]
}
const redirect=result=>new Response(null,{status:303,headers:{Location:PORTAL+"/?gbp="+result+"#integrations","Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
Deno.serve(async req=>{
 const origin=req.headers.get("origin")||"";
 const headers={"Access-Control-Allow-Origin":origin===ADMIN||origin===PORTAL?origin:"null","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Cache-Control":"no-store, private","Vary":"Origin","Content-Type":"application/json"};
 const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
 if(req.method==="OPTIONS")return new Response(null,{status:origin===ADMIN||origin===PORTAL?204:403,headers});
 const db=createClient(need("SUPABASE_URL"),need("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
 if(req.method==="GET"){
  try{
   const q=new URL(req.url).searchParams,state=q.get("state");
   if(!state||!(/^[A-Za-z0-9_-]{43}$/.test(state)))return redirect("invalid");
   const row=check(await db.from(states).delete().eq("state_hash",await hash(state)).gt("expires_at",now()).select("user_id,nonce,verifier").maybeSingle());
   if(!row)return redirect("invalid");
   if(q.has("error")||!q.get("code"))return redirect("declined");
   if(!enabled())return redirect("configuration");
   const current=check(await db.from(connections).select("nonce,encrypted_refresh_token").eq("user_id",row.user_id).maybeSingle());
   if(current?.nonce!==row.nonce||current.encrypted_refresh_token)return redirect("invalid");
   const t=await googleToken({grant_type:"authorization_code",code:q.get("code"),redirect_uri:callback(),code_verifier:row.verifier});
   if(typeof t.refresh_token!=="string"||typeof t.access_token!=="string"||!String(t.scope||"").split(" ").includes(scope))return redirect("declined");
   // Check API access before marking authorization as recorded.
   await google("https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=1",t.access_token);
   const updated=check(await db.from(connections).update({encrypted_refresh_token:await seal(t.refresh_token,row.user_id),authorized_at:now(),selected_profiles:[],nonce:null,updated_at:now()}).eq("user_id",row.user_id).eq("nonce",row.nonce).is("encrypted_refresh_token",null).select("user_id").maybeSingle());
   return redirect(updated?"authorized":"invalid");
  }catch(e){return redirect(e.message==="api_access"?"api_access":"failed")}
 }
 if(req.method!=="POST"||![PORTAL,ADMIN].includes(origin))return json({error:"Not allowed."},403);
 try{
  const auth=req.headers.get("authorization")||"";
  if(!/^Bearer \S+$/i.test(auth))return json({error:"Sign in required."},401);
  const {data:{user},error}=await db.auth.getUser(auth.slice(7));
  if(error||!user)return json({error:"Sign in required."},401);
  const b=await req.json().catch(()=>null);
  if(!b||typeof b.action!=="string")return json({error:"Invalid request."},400);
  const id=user.id;
  if(origin===ADMIN){
   const permission=check(await db.from("team_permissions").select("role,active").eq("user_id",id).maybeSingle());
   if(permission?.role!=="ADMIN"||permission.active!==true)return json({error:"Active administrator required."},403);
   if(b.action==="admin_list"){
    const [r,c]=await Promise.all([db.from(requests).select("*").order("updated_at",{ascending:false}).limit(500),db.from(connections).select(meta).not("authorized_at","is",null).order("updated_at",{ascending:false}).limit(500)]);
    const reqs=check(r),conns=check(c);const ids=[...new Set([...reqs,...conns].map(x=>x.user_id))];let names=new Map();
    if(ids.length){for(let i=0;i<ids.length;i+=100){const people=check(await db.from("portal_profiles").select("user_id,full_name").in("user_id",ids.slice(i,i+100)));for(const p of people)names.set(p.user_id,p.full_name)}}
    return json({apiConfigured:enabled(),rows:ids.map(id=>({userId:id,clientName:names.get(id)||"Portal account",request:reqs.find(x=>x.user_id===id)||null,connection:conns.find(x=>x.user_id===id)||null})),limited:reqs.length===500||conns.length===500});
   }
   if(b.action==="admin_clients"){
    const q=typeof b.query==="string"?b.query.trim().replace(/[%_\\]/g,""):"";
    if(q.length<2||q.length>100)return json({error:"Enter at least two characters."},400);
    const people=check(await db.from("portal_profiles").select("user_id,full_name").ilike("full_name","%"+q+"%").limit(30));
    return json({clients:people});
   }
   if(b.action==="admin_create"&&uuid.test(b.userId||"")){
    const name=typeof b.businessName==="string"?b.businessName.trim():"";
    if(!name||name.length>160)return json({error:"Enter a valid business name."},400);
    const person=check(await db.from("portal_profiles").select("user_id").eq("user_id",b.userId).maybeSingle());
    if(!person)return json({error:"Portal client not found."},404);
    const old=check(await db.from(requests).select("status").eq("user_id",b.userId).maybeSingle());
    if(old&&old.status!=="closed")return json({error:"This client already has an open request."},409);
    check(await db.from(requests).upsert({user_id:b.userId,business_name:name,status:"requested",updated_at:now()}));return json({ok:true});
   }
   if(b.action==="admin_update"&&uuid.test(b.userId||"")&&["requested","manager_confirmed","closed"].includes(b.status)){
    const row=check(await db.from(requests).update({status:b.status,updated_at:now()}).eq("user_id",b.userId).select("user_id").maybeSingle());
    return row?json({ok:true}):json({error:"Request not found."},404);
   }
   return json({error:"Invalid admin action."},400)
  }
  const request=()=>db.from(requests).select("business_name,status,updated_at").eq("user_id",id).maybeSingle();
  const connection=()=>db.from(connections).select("nonce,encrypted_refresh_token,selected_profiles,authorized_at").eq("user_id",id).maybeSingle();
  if(b.action==="status"){
   const [r,c]=await Promise.all([request(),connection()]);
   const row=check(c);return json({apiConfigured:enabled(),request:check(r),authorized:!!row?.encrypted_refresh_token,selected:row?.selected_profiles||[],authorizedAt:row?.authorized_at||null});
  }
  if(b.action==="request"){
   const name=typeof b.businessName==="string"?b.businessName.trim():"";
   if(!name||name.length>160)return json({error:"Enter a valid business name."},400);
   const old=check(await request());if(old&&old.status!=="closed")return json({error:"A setup request already exists. Contact Steady Hands to change it."},409);
   check(await db.from(requests).upsert({user_id:id,business_name:name,status:"requested",updated_at:now()}));return json({ok:true});
  }
  if(b.action==="invited"){
   const row=check(await db.from(requests).update({status:"invited",updated_at:now()}).eq("user_id",id).eq("status","requested").select("user_id").maybeSingle());
   return row?json({ok:true}):json({error:"No open setup request."},409)
  }
  if(b.action==="start"){
   if(!enabled())return json({error:"Google API setup is not enabled. You can request manual setup instead."},503);
   if(b.consent!==true)return json({error:"Review and approve access first."},400);
   await key();
   const state=random(),verifier=random(),nonce=crypto.randomUUID();
   check(await db.from(connections).upsert({user_id:id},{onConflict:"user_id",ignoreDuplicates:true}));
   const row=check(await db.from(connections).update({nonce,updated_at:now()}).eq("user_id",id).is("encrypted_refresh_token",null).select("user_id").maybeSingle());
   if(!row)return json({error:"An account is already authorized. Disconnect it before linking a different one."},409);
   check(await db.from(states).delete().eq("user_id",id));
   check(await db.from(states).delete().lt("expires_at",now()));
   check(await db.from(states).insert({state_hash:await hash(state),user_id:id,nonce,verifier,expires_at:new Date(Date.now()+600000).toISOString()}));
   const u=new URL("https://accounts.google.com/o/oauth2/v2/auth");for(const [k,v] of Object.entries({client_id:need("GBP_GOOGLE_CLIENT_ID"),redirect_uri:callback(),response_type:"code",scope,access_type:"offline",prompt:"consent select_account",state,code_challenge:await hash(verifier),code_challenge_method:"S256"}))u.searchParams.set(k,v);
   return json({authorizationUrl:u.href})
  }
  if(b.action==="disconnect"){
   const c=check(await connection());
   if(c?.encrypted_refresh_token){
    const token=await unseal(c.encrypted_refresh_token,id);
    const r=await fetch("https://oauth2.googleapis.com/revoke",{method:"POST",body:new URLSearchParams({token}),signal:AbortSignal.timeout(10000)});
    if(!r.ok&&r.status!==400)return json({error:"Google could not revoke access. Retry or revoke Steady Hands in your Google account."},503)
   }
   check(await db.from(connections).update({nonce:null,encrypted_refresh_token:null,authorized_at:null,selected_profiles:[],updated_at:now()}).eq("user_id",id));
   check(await db.from(states).delete().eq("user_id",id));return json({ok:true})
  }
  if(["profiles","select_profiles"].includes(b.action)){
   if(!enabled())return json({error:"Google API setup is not enabled."},503);
   const c=check(await connection());if(!c?.encrypted_refresh_token)return json({error:"Authorize Google first."},409);
   const t=await googleToken({grant_type:"refresh_token",refresh_token:await unseal(c.encrypted_refresh_token,id)});
   if(typeof t.access_token!=="string")throw Error("google");
   const list=await profiles(t.access_token);
   if(b.action==="profiles")return json({profiles:list});
   if(!Array.isArray(b.ids)||b.ids.length>20||!b.ids.every(x=>typeof x==="string"&&loc.test(x)))return json({error:"Choose up to 20 business profiles."},400);
   const ids=[...new Set(b.ids)];const selected=list.filter(x=>ids.includes(x.id));if(selected.length!==ids.length)return json({error:"One or more profiles are no longer accessible."},409);
   const changed=check(await db.from(connections).update({selected_profiles:selected,updated_at:now()}).eq("user_id",id).eq("encrypted_refresh_token",c.encrypted_refresh_token).select("user_id").maybeSingle());
   return changed?json({selected}):json({error:"Connection changed. Refresh and try again."},409)
  }
  return json({error:"Unknown action."},400)
 }catch(e){
  const messages={configuration:"Google integration configuration is incomplete.",database:"Integration storage is unavailable.",reauthorize:"Google authorization expired or was revoked. Disconnect and reconnect.",api_access:"Google API access is unavailable. Check project approval and API quota.",too_many:"Too many accessible locations. Contact support to configure this account.",google:"Google is temporarily unavailable."};
  return json({error:messages[e.message]||"Unable to complete the request. Please retry."},503)
 }
});