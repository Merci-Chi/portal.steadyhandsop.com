import { createClient } from "npm:@supabase/supabase-js@2.95.0";
const PORTAL="https://portal.steadyhandsop.com";
const SQUARE="https://connect.squareup.com";
const REQUIRED_SCOPES=["MERCHANT_PROFILE_READ","PAYMENTS_READ","PAYMENTS_WRITE","ORDERS_READ","ORDERS_WRITE"] as const;
const states="portal_square_oauth_states", connections="portal_square_merchant_connections";
const VD_PROJECT=Deno.env.get("VACATION_DESTINATIONS_FL_PROJECT_ID")||"";
const VD_MERCHANT=Deno.env.get("VACATION_DESTINATIONS_FL_MERCHANT_ID")||"";
const cors={"Access-Control-Allow-Origin":PORTAL,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin","Cache-Control":"no-store"};
const json=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const redirect=(success:boolean)=>new Response(null,{status:303,headers:{Location:PORTAL+"/?square_connect="+(success?"success":"error"),"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
const enc=new TextEncoder();
const b64=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes));
const unb64=(value:string)=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
async function hash(value:string){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(value))),x=>x.toString(16).padStart(2,"0")).join("");}
function need(name:string){const v=Deno.env.get(name);if(!v)throw Error("configuration");return v;}
async function key(){const bytes=unb64(need("MERCHANT_SQUARE_TOKEN_KEY"));if(bytes.length!==32)throw Error("configuration");return crypto.subtle.importKey("raw",bytes,"AES-GCM",false,["encrypt","decrypt"]);}
async function encrypt(value:unknown,project:string){const iv=crypto.getRandomValues(new Uint8Array(12));const data=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(project)},await key(),enc.encode(JSON.stringify(value)));return b64(iv)+"."+b64(new Uint8Array(data));}
async function decrypt(value:string,project:string){const [iv,body]=value.split(".");return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(iv),additionalData:enc.encode(project)},await key(),unb64(body))));}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function client(){return createClient(need("SUPABASE_URL"),need("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});}
type DB=ReturnType<typeof client>;
async function owns(db:DB,id:string,user:string){const {data,error}=await db.from("portal_website_projects").select("id,details").eq("id",id).eq("user_id",user).maybeSingle();if(error)throw Error("database");return !!data&&data.details?.__archived!==true;}
function config(){const id=need("MERCHANT_SQUARE_PRODUCTION_APP_ID"),secret=need("MERCHANT_SQUARE_PRODUCTION_SECRET"),callback=need("SUPABASE_URL")+"/functions/v1/square-merchant-connect";return {id,secret,callback};}
async function square(path:string,body:unknown,authorization?:string){const res=await fetch(SQUARE+path,{method:"POST",headers:{"Content-Type":"application/json","Square-Version":"2026-11-18",...(authorization?{Authorization:authorization}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});const data=await res.json().catch(()=>null);if(!res.ok||!data){const codes=Array.isArray(data?.errors)?data.errors.map((e:{code?:string})=>String(e.code||"").replace(/[^A-Z0-9_]/g,"").slice(0,80)).slice(0,5):[];console.error("Square API failure",path,res.status,codes);throw Error("square");}return data;}
async function tokenStatus(accessToken:string,merchantId:string,appId:string):Promise<string[]>{
  const res=await fetch(SQUARE+"/oauth2/token/status",{method:"POST",headers:{Authorization:"Bearer "+accessToken,"Square-Version":"2026-11-18","Content-Type":"application/json"},signal:AbortSignal.timeout(5000)});
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data||data.merchant_id!==merchantId||data.client_id!==appId||!Array.isArray(data.scopes))throw Error("square");
  return data.scopes.filter((scope:unknown):scope is string=>typeof scope==="string");
}
const hasCheckoutScopes=(scopes:string[])=>REQUIRED_SCOPES.every(scope=>scopes.includes(scope));
const squareScopes=REQUIRED_SCOPES.join(" ");
// Versioned, server-owned text. Each function is deployable as one file.
const version="1.0";
const agreementTable="portal_integration_acceptances";
const documents={
  "square-privacy-policy.pdf": {
    "url": "https://steadyhandsop.com/legal/v1/square-privacy-policy.pdf",
    "sha256": "c9cceec52bb22bd22cca1654c4969235b0adf4acd445946ae7afa4ea653961a1"
  },
  "square-terms-and-conditions.pdf": {
    "url": "https://steadyhandsop.com/legal/v1/square-terms-and-conditions.pdf",
    "sha256": "ff0ec06b4568ba88f1091ea00e854f1ffde662c8f88dbfbb1c312ca2af452930"
  },
  "website-terms-and-conditions.pdf": {
    "url": "https://steadyhandsop.com/legal/v1/website-terms-and-conditions.pdf",
    "sha256": "373da50be1c5515d64c0ef3f3f6bab79ac157d5758f98b8fb3e174835c53f0a2"
  }
};
function disclosure(projectId:string,provider:string,choice:string) {
  const common={
    version, projectId, provider:choice, documents,
    terms:"I have read and accept the Square Integration Terms & Conditions and the Website & Services Terms.",
    privacy:"I have read the Square Integration Privacy Policy.",
    authority:"I am authorized to connect this merchant account for this business."
  };

  if(provider==="square"&&choice==="square")return {...common,
    scopes:squareScopes,
    permissions:[
      "Identify your live Square merchant account and locations.",
      "View payments and refunds, including transactions outside this website.",
      "Read, create and update orders and checkout links. Order records may include item, pricing, fulfillment and customer details.",
      "Create, complete or cancel payments and issue refunds for approved payment features.",
      "We store encrypted tokens. Specifically authorized administrators can reveal the live token for setup. This access is logged."],
    limit:"Linking alone does not activate checkout, charge a customer or issue a refund. Disconnecting can affect other services using this Square app.",
    payments:"I understand and authorize the order, payment and refund permissions described above."};

  return null;
}
function accepted(project:string,provider:string,c:Record<string,unknown>|undefined) {
  if(!c||c.projectId!==project||c.version!==version||c.terms!==true||c.privacy!==true||
     c.authority!==true||(provider==="square"&&c.payments!==true)||typeof c.provider!=="string")return null;
  return disclosure(project,provider,c.provider);
}
async function recordConsent(clientDb:DB,owner:string,provider:string,notice:NonNullable<ReturnType<typeof disclosure>>) {
  const {data,error}=await clientDb.from(agreementTable).insert({
    user_id:owner,project_id:notice.projectId,provider,choice:notice.provider,
    version,disclosure:notice
  }).select("id").single();
  if(error||!data?.id)throw Error("database");
  return data.id;
}
async function currentConsent(clientDb:DB,id:string,project:string,owner:string,provider:string) {
  if(!id)return false;
  const {data,error}=await clientDb.from(agreementTable).select("id")
    .eq("id",id).eq("project_id",project).eq("user_id",owner).eq("provider",provider)
    .eq("version",version).is("connected_at",null).maybeSingle();
  return !error&&!!data;
}

Deno.serve(async req=>{
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  if(req.method==="GET"){
    try{
      const url=new URL(req.url),state=url.searchParams.get("state"),code=url.searchParams.get("code");
      if(!state||!/^[a-f0-9]{64}$/.test(state)){console.warn("OAuth callback: missing or invalid state");return redirect(false);}
      const db=client(),now=new Date().toISOString(),cfg=config();
      // Atomically claim the short-lived one-time state before exchanging a code.
      const {data:pending,error}=await db.from(states).update({consumed_at:now}).eq("state_hash",await hash(state)).is("consumed_at",null).gt("expires_at",now).select("project_id,user_id,expected_merchant_id,expected_connected_at,acceptance_id").maybeSingle();
      if(error||!pending){console.warn("OAuth callback: state not found, expired or consumed",error?.code);return redirect(false);}
      if(!code||url.searchParams.has("error")||!await owns(db,pending.project_id,pending.user_id)){console.warn("OAuth callback: authorization denied, missing code or ownership check failed");return redirect(false);}
      if(!await currentConsent(db,pending.acceptance_id,pending.project_id,pending.user_id,"square"))return redirect(false);
      const existing=await db.from(connections).select("project_id,user_id,merchant_id,environment,connected_at").eq("project_id",pending.project_id).maybeSingle();
      const upgrading=Boolean(pending.expected_merchant_id);
      if(existing.error)return redirect(false);
      if(upgrading){
        if(!existing.data||existing.data.user_id!==pending.user_id||existing.data.environment!=="production"||
           existing.data.merchant_id!==pending.expected_merchant_id||
           existing.data.connected_at!==pending.expected_connected_at)return redirect(false);
      }else if(existing.data)return redirect(false);
      const token=await square("/oauth2/token",{client_id:cfg.id,client_secret:cfg.secret,code,grant_type:"authorization_code",redirect_uri:cfg.callback});
      if(typeof token.access_token!=="string"||typeof token.refresh_token!=="string"||typeof token.merchant_id!=="string"||!Number.isFinite(Date.parse(token.expires_at)))return redirect(false);
      if(!await owns(db,pending.project_id,pending.user_id))return redirect(false);
      if(upgrading&&token.merchant_id!==pending.expected_merchant_id)return redirect(false);
      if(pending.project_id===VD_PROJECT&&(!VD_MERCHANT||token.merchant_id!==VD_MERCHANT))return redirect(false);
      // Verify actual permissions before replacing an existing connection.
      if(!hasCheckoutScopes(await tokenStatus(token.access_token,token.merchant_id,cfg.id)))return redirect(false);
      const encrypted=await encrypt({access_token:token.access_token,refresh_token:token.refresh_token},pending.project_id);
      const saved=upgrading
        ? await db.from(connections).update({acceptance_id:pending.acceptance_id,encrypted_tokens:encrypted,expires_at:token.expires_at,connected_at:new Date().toISOString(),vd_refresh_lock_id:null,vd_refresh_lock_until:null})
          .eq("project_id",pending.project_id).eq("user_id",pending.user_id).eq("merchant_id",pending.expected_merchant_id)
          .eq("connected_at",pending.expected_connected_at).eq("environment","production")
          .or("vd_refresh_lock_until.is.null,vd_refresh_lock_until.lte."+new Date().toISOString()).select("project_id").maybeSingle()
        : await db.from(connections).insert({acceptance_id:pending.acceptance_id,project_id:pending.project_id,user_id:pending.user_id,merchant_id:token.merchant_id,encrypted_tokens:encrypted,expires_at:token.expires_at,environment:"production"}).select("project_id").single();
      if(saved.error||!saved.data){console.error("OAuth callback: connection save failed",saved.error?.code);return redirect(false);}
      await db.from(states).delete().eq("project_id",pending.project_id).eq("state_hash",await hash(state));
      return redirect(true);
    }catch(e){console.error("OAuth callback: failed",e instanceof Error&&["square","configuration","database"].includes(e.message)?e.message:"unexpected error");return redirect(false);}
  }
  if(req.method!=="POST")return json(405,{message:"Method not allowed."});
  if(req.headers.get("origin")!==PORTAL)return json(403,{message:"Origin not allowed."});
  try{
    const bearer=req.headers.get("authorization")||"";
    if(!bearer.startsWith("Bearer "))return json(401,{message:"Sign in required."});
    const db=client();const {data:{user},error:authError}=await db.auth.getUser(bearer.slice(7));
    if(authError||!user)return json(401,{message:"Sign in required."});
    const body=await req.json().catch(()=>null);
    if(!body||typeof body.projectId!=="string"||!uuid.test(body.projectId))return json(400,{message:"Invalid website project."});
    const project=body.projectId;
    if(!await owns(db,project,user.id))return json(404,{message:"Website project not found."});
    const {data:connection,error}=await db.from(connections).select("merchant_id,expires_at,user_id,connected_at,environment").eq("project_id",project).maybeSingle();
    if(error)throw Error("database");
    if(connection&&connection.user_id!==user.id)return json(403,{message:"Contact support about ownership of this connection."});
    if(connection&&connection.environment!=="production")return json(409,{message:"A sandbox connection still exists. Ask support to remove the test connection before connecting a live account."});
    if(body.action==="status"){
      let merchantName=null,scopes:string[]|null=null;
      const expired=connection?Date.parse(connection.expires_at)<=Date.now():false;
      if(connection&&!expired){
        try{
          const stored=await db.from(connections).select("encrypted_tokens").eq("project_id",project).eq("user_id",user.id).single();
          if(!stored.error){
            const token=await decrypt(stored.data.encrypted_tokens,project);
            const results=await Promise.allSettled([
              fetch(SQUARE+"/v2/merchants/"+encodeURIComponent(connection.merchant_id),{headers:{Authorization:"Bearer "+token.access_token},signal:AbortSignal.timeout(5000)}).then(async res=>res.ok?(await res.json()).merchant?.business_name||null:null),
              tokenStatus(token.access_token,connection.merchant_id,need("MERCHANT_SQUARE_PRODUCTION_APP_ID"))
            ]);
            if(results[0].status==="fulfilled")merchantName=results[0].value;
            if(results[1].status==="fulfilled")scopes=results[1].value;
          }
        }catch{/* Status unavailable: never report unverified permissions as granted. */}
      }
      return json(200,{connected:!!connection,merchantId:connection?.merchant_id||null,merchantName,connectedAt:connection?.connected_at||null,expiresAt:connection?.expires_at||null,expired,environment:"production",paymentsEnabled:false,requiredScopes:REQUIRED_SCOPES,grantedScopes:scopes,checkoutAuthorized:scopes!==null&&hasCheckoutScopes(scopes),canReauthorize:!!connection&&(project!==VD_PROJECT||!!VD_MERCHANT&&connection.merchant_id===VD_MERCHANT)});
    }
    if(body.action==="review")return json(200,{notice:disclosure(project,"square","square")});
    const cfg=config();
    if(body.action==="start"||body.action==="reauthorize"){
      const notice=accepted(project,"square",body.consent);
      if(!notice)return json(428,{message:"Review and accept the Square terms and permissions before continuing."});
      const upgrading=body.action==="reauthorize";
      if(upgrading){
        if(!connection||(project===VD_PROJECT&&(!VD_MERCHANT||connection.merchant_id!==VD_MERCHANT)))return json(403,{message:"This checkout authorization is not available for this project."});
      }else if(connection)return json(409,{message:"Disconnect the current Square account first."});
      await key();
      const now=new Date().toISOString();
      const deleted=await db.from(states).delete().eq("project_id",project).or("expires_at.lte."+now+",consumed_at.not.is.null");
      if(deleted.error)throw Error("database");
      const raw=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
      const acceptance_id=await recordConsent(db,user.id,"square",notice);
      const pending=await db.from(states).insert({acceptance_id,state_hash:await hash(raw),project_id:project,user_id:user.id,expires_at:new Date(Date.now()+10*60*1000).toISOString(),expected_merchant_id:upgrading?connection!.merchant_id:null,expected_connected_at:upgrading?connection!.connected_at:null});
      if(pending.error?.code==="23505")return json(409,{message:"An authorization is already pending. Complete it or retry in ten minutes."});
      if(pending.error)throw Error("database");
      const url=new URL(SQUARE+"/oauth2/authorize");
      url.searchParams.set("client_id",cfg.id);url.searchParams.set("session","false");url.searchParams.set("scope",squareScopes);url.searchParams.set("state",raw);url.searchParams.set("redirect_uri",cfg.callback);
      return json(200,{authorizationUrl:url.href});
    }
    if(body.action==="disconnect"){
      if(!connection)return json(200,{connected:false});
      // Square revokes all grants for this app/merchant; merchant_id is unique per environment.
      const revoked=await square("/oauth2/revoke",{client_id:cfg.id,merchant_id:connection.merchant_id},"Client "+cfg.secret);
      if(revoked.success!==true)return json(502,{message:"Square did not confirm revocation. Your connection was retained."});
      const removed=await db.from(connections).delete().eq("project_id",project).eq("user_id",user.id).eq("merchant_id",connection.merchant_id);
      if(removed.error)throw Error("database");
      return json(200,{connected:false});
    }
    return json(400,{message:"Unknown integration action."});
  }catch{return json(503,{message:"Square production is not configured or is temporarily unavailable. Contact Steady Hands support."});}
});
