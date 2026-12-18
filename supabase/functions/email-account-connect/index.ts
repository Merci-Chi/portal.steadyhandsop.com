
import {createClient} from "npm:@supabase/supabase-js@2.95.0";
const env=(name:string)=>Deno.env.get(name)||"";
const origin="https://portal.steadyhandsop.com";
const callback=env("SUPABASE_URL")+"/functions/v1/email-account-connect";
const cors={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"authorization, apikey, content-type","Cache-Control":"no-store","Vary":"Origin"};
const providers={
 google:{id:"EMAIL_GOOGLE_CLIENT_ID",secret:"EMAIL_GOOGLE_CLIENT_SECRET",authorize:"https://accounts.google.com/o/oauth2/v2/auth",token:"https://oauth2.googleapis.com/token",scope:"openid email https://www.googleapis.com/auth/gmail.send"},
 microsoft:{id:"EMAIL_MICROSOFT_CLIENT_ID",secret:"EMAIL_MICROSOFT_CLIENT_SECRET",authorize:"https://login.microsoftonline.com/common/oauth2/v2.0/authorize",token:"https://login.microsoftonline.com/common/oauth2/v2.0/token",scope:"offline_access User.Read Mail.Send"}
};
type OAuthProvider=keyof typeof providers;
const isOAuth=(p:string):p is OAuthProvider=>p==="google"||p==="microsoft";
const db=createClient(env("SUPABASE_URL"),env("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
const bytes=(s:string)=>new TextEncoder().encode(s);
const b64=(b:Uint8Array)=>btoa(String.fromCharCode(...b));
const b64url=(b:Uint8Array)=>b64(b).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const random=()=>b64url(crypto.getRandomValues(new Uint8Array(32)));
const hash=async(s:string)=>b64url(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes(s))));
function reply(status:number,message:Record<string,unknown>){return new Response(JSON.stringify(message),{status,headers:{...cors,"Content-Type":"application/json"}})}
function redirect(ok:boolean){return new Response(null,{status:303,headers:{Location:origin+"/?email_connect="+(ok?"success":"error")+"#integrations","Cache-Control":"no-store","Referrer-Policy":"no-referrer"}})}
function configured(p:string){
 if(!env("EMAIL_CONNECTION_KEY"))return false;
 if(isOAuth(p))return !!(env(providers[p].id)&&env(providers[p].secret));
 if(p==="custom")return !!(env("EMAIL_RELAY_URL").startsWith("https://")&&env("EMAIL_RELAY_SECRET"));
 return false;
}
async function own(id:string,uid:string){
 const {data,error}=await db.from("portal_website_projects").select("id,details").eq("id",id).eq("user_id",uid).maybeSingle();
 if(error)throw Error("Ownership lookup failed");
 return !!data&&!data.details?.__archived;
}
async function seal(project:string,provider:string,value:unknown){
 const key=Uint8Array.from(atob(env("EMAIL_CONNECTION_KEY")),c=>c.charCodeAt(0));if(key.length!==32)throw Error("Invalid encryption key");
 const k=await crypto.subtle.importKey("raw",key,"AES-GCM",false,["encrypt"]);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:bytes(project+":"+provider)},k,bytes(JSON.stringify(value)));
 return b64(iv)+"."+b64(new Uint8Array(ciphertext));
}
const emailOK=(s:string)=>s.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
async function save(project:string,provider:string,email:string,tokens:unknown,acceptance_id:string){
 const encrypted_credentials=await seal(project,provider,tokens);
 const {error}=await db.from("portal_email_connections").insert({acceptance_id,project_id:project,provider,email,encrypted_credentials,connected_at:new Date().toISOString()});
 if(error)throw Error("Connection save failed");
}
async function callbackRequest(url:URL){
 try{
  const state=url.searchParams.get("state")||"";if(!/^[a-zA-Z0-9_-]{43}$/.test(state))return redirect(false);
  const {data:s,error}=await db.from("portal_email_oauth_states").delete().eq("state_hash",await hash(state)).select("project_id,owner_id,provider,verifier,expires_at,acceptance_id").maybeSingle();
  if(error||!s||Date.parse(s.expires_at)<=Date.now()||url.searchParams.has("error")||!await own(s.project_id,s.owner_id)||!isOAuth(s.provider)||!configured(s.provider))return redirect(false);
  const code=url.searchParams.get("code");if(!code||code.length>8192)return redirect(false);
  if(!await currentConsent(db,s.acceptance_id,s.project_id,s.owner_id,s.provider))return redirect(false);
  const p=providers[s.provider as OAuthProvider];
  const form=new URLSearchParams({client_id:env(p.id),client_secret:env(p.secret),code,redirect_uri:callback,code_verifier:s.verifier,grant_type:"authorization_code"});
  if(s.provider==="microsoft")form.set("scope",p.scope);
  const res=await fetch(p.token,{method:"POST",body:form,signal:AbortSignal.timeout(15000)});
  if(!res.ok)return redirect(false);
  const tokens=await res.json();if(!tokens.access_token||!tokens.refresh_token)return redirect(false);
  const scopes=String(tokens.scope||"").toLowerCase().split(/\s+/);
  if(s.provider==="google"&&!scopes.includes("https://www.googleapis.com/auth/gmail.send"))return redirect(false);
  if(s.provider==="microsoft"&&!scopes.some((scope:string)=>scope==="mail.send"||scope.endsWith("/mail.send")))return redirect(false);
  const profileUrl=s.provider==="google"?"https://openidconnect.googleapis.com/v1/userinfo":"https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName";
  const profileResponse=await fetch(profileUrl,{headers:{Authorization:"Bearer "+tokens.access_token},signal:AbortSignal.timeout(15000)});
  if(!profileResponse.ok)return redirect(false);
  const profile=await profileResponse.json();
  const email=String(s.provider==="google"?profile.email||"":profile.mail||profile.userPrincipalName||"");
  if(!emailOK(email)||(s.provider==="google"&&profile.email_verified!==true))return redirect(false);
  if(!await own(s.project_id,s.owner_id))return redirect(false);
  await save(s.project_id,s.provider,email,{access_token:tokens.access_token,refresh_token:tokens.refresh_token,scope:tokens.scope,expires_at:Date.now()+Number(tokens.expires_in||3600)*1000},s.acceptance_id);
  return redirect(true);
 }catch{return redirect(false);}
}

// Versioned, server-owned text. Each function is deployable as one file.
const version="1.0";
const agreementTable="portal_integration_acceptances";
const documents={
  "email-privacy-policy.pdf": {
    "url": "https://steadyhandsop.com/legal/v1/email-privacy-policy.pdf",
    "sha256": "5eb7ea778ec4b83114e07787ae4c005dfa36a001750e2feb6773cd9493a268ea"
  },
  "email-terms-and-conditions.pdf": {
    "url": "https://steadyhandsop.com/legal/v1/email-terms-and-conditions.pdf",
    "sha256": "4799abfec4497d1f0f72a7cff638e8bc05ccf6db478e8e6131242fd8c29fdd24"
  },
  "website-terms-and-conditions.pdf": {
    "url": "https://steadyhandsop.com/legal/v1/website-terms-and-conditions.pdf",
    "sha256": "373da50be1c5515d64c0ef3f3f6bab79ac157d5758f98b8fb3e174835c53f0a2"
  }
};
function disclosure(projectId:string,provider:string,choice:string) {
  const common={
    version, projectId, provider:choice, documents,
    terms:"I have read and accept the Email Integration Terms & Conditions and the Website & Services Terms.",
    privacy:"I have read the Email Integration Privacy Policy.",
    authority:"I am authorized to connect this mailbox for this business."
  };

  const limit="Connecting does not start automatic replies or sync an inbox. Disconnect in the portal and revoke access with your provider to stop future use.";
  if(provider==="google"&&(choice==="gmail"||choice==="workspace"))return {...common,limit,
    scopes:providers.google.scope,permissions:[
      choice==="gmail"?"Identify your Google account and verify your Gmail address.":"Identify your work account and verify your Google Workspace email address.",
      "Send email as you, including while you are signed out. We store encrypted access and refresh tokens.",
      "These permissions do not let us browse your inbox, delete messages or read your contacts."]};
  if(provider==="microsoft"&&choice==="microsoft")return {...common,limit,
    scopes:providers.microsoft.scope,permissions:[
      "Read your basic Microsoft profile to identify your Outlook or Microsoft 365 address.",
      "Send mail as you and renew access while you are signed out. We store encrypted tokens.",
      "These permissions do not let us read or delete inbox messages or access your calendar."]};
  if(provider==="custom"&&choice==="custom")return {...common,limit,
    scopes:"SMTP / IMAP",permissions:[
      "Send as your mailbox using SMTP. IMAP credentials may allow reading, changing or deleting messages and folders.",
      "Our relay tests both server logins. We store your server settings, username and app password encrypted after verification.",
      "Use a dedicated app password and revoke it with your mail provider when you disconnect."]};

  return null;
}
function accepted(project:string,provider:string,c:Record<string,unknown>|undefined) {
  if(!c||c.projectId!==project||c.version!==version||c.terms!==true||c.privacy!==true||
     c.authority!==true||(provider==="square"&&c.payments!==true)||typeof c.provider!=="string")return null;
  return disclosure(project,provider,c.provider);
}
async function recordConsent(clientDb:typeof db,owner:string,provider:string,notice:NonNullable<ReturnType<typeof disclosure>>) {
  const {data,error}=await clientDb.from(agreementTable).insert({
    user_id:owner,project_id:notice.projectId,provider,choice:notice.provider,
    version,disclosure:notice
  }).select("id").single();
  if(error||!data?.id)throw Error("database");
  return data.id;
}
async function currentConsent(clientDb:typeof db,id:string,project:string,owner:string,provider:string) {
  if(!id)return false;
  const {data,error}=await clientDb.from(agreementTable).select("id")
    .eq("id",id).eq("project_id",project).eq("user_id",owner).eq("provider",provider)
    .eq("version",version).is("connected_at",null).maybeSingle();
  return !error&&!!data;
}

Deno.serve(async req=>{
 if(req.method==="GET")return callbackRequest(new URL(req.url));
 if(req.headers.get("origin")!==origin)return reply(403,{message:"Origin not allowed."});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply(405,{message:"Method not allowed."});
 try{
  const bearer=req.headers.get("Authorization")||"";
  if(!bearer.startsWith("Bearer "))return reply(401,{message:"Sign in required."});
  const {data:{user},error:authError}=await db.auth.getUser(bearer.slice(7));
  if(authError||!user)return reply(401,{message:"Sign in required."});
  const raw=await req.text();if(raw.length>8192)return reply(413,{message:"Request too large."});
  const a=JSON.parse(raw);
  const project=String(a.projectId||""),provider=String(a.provider||"");
  if(!/^[a-f0-9-]{36}$/i.test(project)||!["google","microsoft","custom"].includes(provider))return reply(400,{message:"Invalid business profile or provider."});
  if(!await own(project,user.id))return reply(403,{message:"Business profile not found."});
  if(a.action==="status"){
   const {data,error}=await db.from("portal_email_connections").select("email,connected_at").eq("project_id",project).eq("provider",provider).maybeSingle();
   if(error)throw Error("Status lookup failed");
   return reply(200,{configured:configured(provider),connected:!!data,email:data?.email,connectedAt:data?.connected_at});
  }
  if(a.action==="disconnect"){
   const {error}=await db.from("portal_email_connections").delete().eq("project_id",project).eq("provider",provider);
   if(error)throw Error("Disconnect failed");return reply(200,{ok:true});
  }
  if(!configured(provider))return reply(503,{message:"Provider setup required by Steady Hands."});
  if(a.action==="review"){
   const notice=disclosure(project,provider,String(a.choice||""));
   return notice?reply(200,{notice}):reply(400,{message:"Invalid mailbox choice."});
  }
  const notice=accepted(project,provider,a.consent);
  if(!notice)return reply(428,{message:"Review and accept the current email terms and permissions first."});
  const existing=await db.from("portal_email_connections").select("project_id").eq("project_id",project).eq("provider",provider).maybeSingle();
  if(existing.error)throw Error("database");
  if(existing.data)return reply(409,{message:"Disconnect the current mailbox before replacing it."});
  if(a.action==="start"&&isOAuth(provider)){
   const p=providers[provider],state=random(),verifier=random();
   await db.from("portal_email_oauth_states").delete().lt("expires_at",new Date().toISOString());
   const {count,error:countError}=await db.from("portal_email_oauth_states").select("state_hash",{count:"exact",head:true}).eq("owner_id",user.id);
   if(countError)throw Error("State lookup failed");if((count||0)>=12)return reply(429,{message:"Too many connection attempts. Try again in ten minutes."});
   const acceptance_id=await recordConsent(db,user.id,provider,notice);
   const {error}=await db.from("portal_email_oauth_states").insert({acceptance_id,state_hash:await hash(state),project_id:project,owner_id:user.id,provider,verifier,expires_at:new Date(Date.now()+600000).toISOString()});
   if(error)throw Error("State creation failed");
   const url=new URL(p.authorize);
   const q={client_id:env(p.id),redirect_uri:callback,response_type:"code",scope:p.scope,state,code_challenge:await hash(verifier),code_challenge_method:"S256",prompt:provider==="google"?"consent select_account":"select_account"};
   for(const [key,value] of Object.entries(q))url.searchParams.set(key,value);
   if(provider==="google")url.searchParams.set("access_type","offline");
   return reply(200,{authorizationUrl:url.href});
  }
  if(a.action==="connect-custom"&&provider==="custom"){
   const email=String(a.email||"").trim(),username=String(a.username||"").trim(),password=String(a.password||"");
   const smtpHost=String(a.smtpHost||"").trim().toLowerCase(),imapHost=String(a.imapHost||"").trim().toLowerCase();
   const smtpPort=Number(a.smtpPort),imapPort=Number(a.imapPort);
   const hostOK=(h:string)=>h.length<=253&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(h);
   if(!emailOK(email)||!username||username.length>254||!password||password.length>512||!hostOK(smtpHost)||!hostOK(imapHost)||![465,587].includes(smtpPort)||imapPort!==993)return reply(400,{message:"Check your secure mail settings."});
   // Only pre-approved exact server hostnames are allowed; relay independently enforces its allowlist.
   const allowed=env("EMAIL_ALLOWED_MAIL_HOSTS").split(",").map(h=>h.trim().toLowerCase());
   if(!allowed.includes(smtpHost)||!allowed.includes(imapHost))return reply(422,{message:"Contact Steady Hands to approve your mail provider's server addresses."});
   const acceptance_id=await recordConsent(db,user.id,provider,notice);
   const settings={email,username,password,smtpHost,smtpPort,imapHost,imapPort};
   const res=await fetch(env("EMAIL_RELAY_URL"),{method:"POST",redirect:"error",headers:{"Content-Type":"application/json",Authorization:"Bearer "+env("EMAIL_RELAY_SECRET")},body:JSON.stringify({action:"verify",...settings}),signal:AbortSignal.timeout(25000)});
   if(!res.ok)return reply(422,{message:"SMTP or IMAP authentication failed. Check your settings."});
   const result=await res.json();if(result.smtpVerified!==true||result.imapVerified!==true)return reply(422,{message:"Could not verify both mail servers."});
   if(!await own(project,user.id))return reply(403,{message:"Business profile unavailable."});
   await save(project,provider,email,settings,acceptance_id);return reply(200,{ok:true});
  }
  return reply(400,{message:"Unknown action."});
 }catch{return reply(500,{message:"Could not complete the email connection. Contact Steady Hands support."});}
});
