import {supabase} from './supabase-client.js';
import {PORTAL_URL} from './config.js';
const $=s=>document.querySelector(s);
const msg=(m,error=false)=>{const el=$('#message');el.textContent=m;el.className=error?'error':'success'};
const query=new URLSearchParams(location.search);
// Never accept a redirect URL supplied by a visitor.
const setup=query.get('setup')||'';
const isSetup=/^(registration|licensing)(-consult)?$/.test(setup)||setup==='receipt';
const target=new URL(isSetup?'/business-setup.html':'/index.html',PORTAL_URL);
if(isSetup){
 target.searchParams.set('setup',setup);
 if(setup==='receipt'&&/^[0-9a-f-]{36}$/.test(query.get('receipt')||''))target.searchParams.set('receipt',query.get('receipt'));
}
for(const key of ['invite','preview','preview_code','sitekey','project','sale','square_checkout','square_connect','approve','resource_order','resource_cart','resource_view'])if(query.has(key))target.searchParams.set(key,query.get(key));
const pageHash=/^#(?:overview|website|emails|admin|requests|billing|integrations|referrals|resources|support|settings)$/.test(location.hash)?location.hash:'';
const enter=()=>location.replace(target.href+pageHash);
const previewEntry=['sitekey','preview','preview_code','invite'].some(k=>query.has(k));if(previewEntry)target.searchParams.set('approve','1');
let mode='signin',pendingSignup=null,otpEmail=null,passwordlessEmail='',passwordlessUntil=0;
const email=$('#email');
try{const remembered=localStorage.getItem('steadyhands.savedEmail');if(remembered){email.value=remembered;$('#remember').checked=true}if(query.get('reset')==='success'){const hint=JSON.parse(localStorage.getItem('steadyhands.portal.reset-login')||'null');localStorage.removeItem('steadyhands.portal.reset-login');if(hint&&typeof hint.email==='string'&&Date.now()-hint.savedAt>=0&&Date.now()-hint.savedAt<900000)email.value=hint.email;msg('Password updated. Please sign in.')}}catch{}
function saveEmail(){try{if($('#remember').checked)localStorage.setItem('steadyhands.savedEmail',email.value.trim());else localStorage.removeItem('steadyhands.savedEmail')}catch{}}
function setMode(m){mode=m;const signup=m==='signup';$('#signup-fields').hidden=!signup;const confirm=$('#confirm-password');confirm.disabled=!signup;confirm.required=signup;confirm.value='';$('#heading').textContent=signup?(previewEntry?'Let’s make it yours.':'Create your account'):(previewEntry?'Log in to approve your preview':'Welcome back');$('#submit-label').textContent=signup?(previewEntry?'Create my account':'Sign up'):'Log in';$('#password').autocomplete=signup?'new-password':'current-password';$('#password').minLength=signup?8:0;confirm.minLength=signup?8:0;$('#login-help-row').hidden=signup;$('#forgot').hidden=signup;closeCode();for(const [id,selected] of [['tab-signin',!signup],['tab-signup',signup]]){const b=$('#'+id);b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected))}$('#resend').hidden=true;for(const [f,b,l] of [['password','show-password','password'],['confirm-password','show-confirm-password','confirmation password']])setVisibility($('#'+f),$('#'+b),false,l);refreshCooldown();msg('')}
$('#tab-signin').onclick=()=>setMode('signin');$('#tab-signup').onclick=()=>setMode('signup');
function setVisibility(field,button,visible,label){field.type=visible?'text':'password';button.setAttribute('aria-pressed',String(visible));button.setAttribute('aria-label',(visible?'Hide ':'Show ')+label)}
for(const [fieldId,buttonId,label] of [['password','show-password','password'],['confirm-password','show-confirm-password','confirmation password']]){const field=$('#'+fieldId),button=$('#'+buttonId);button.onclick=()=>setVisibility(field,button,field.type==='password',label);}
let inFlight=false,cooldownUntil=0,cooldownEmail='',cooldownTimer;
function refreshCooldown(){const remaining=Math.max(0,Math.ceil((cooldownUntil-Date.now())/1000));const active=remaining>0&&email.value.trim().toLowerCase()===cooldownEmail;$('#submit').disabled=inFlight||(mode==='signup'&&active);$('#resend').disabled=inFlight||active;$('#submit-label').textContent=mode==='signup'?(active?'Try again in '+remaining+'s':(previewEntry?'Create my account':'Sign up')):'Log in';$('#resend').textContent=active?'Resend in '+remaining+'s':'Resend confirmation email';if(!remaining)clearInterval(cooldownTimer)}
function startCooldown(seconds,address){cooldownEmail=address.trim().toLowerCase();cooldownUntil=Date.now()+seconds*1000;clearInterval(cooldownTimer);refreshCooldown();cooldownTimer=setInterval(refreshCooldown,250)}
function signupError(error,address){const seconds=String(error.message||'').match(/after\s+(\d+)\s+seconds?/i);if(seconds){startCooldown(Number(seconds[1]),address);msg('A confirmation email was requested recently. Check your inbox and spam folder, or wait for the timer before trying again.',true)}else if(error.code==='over_email_send_rate_limit'){msg('Email sending is temporarily limited. Please try later or contact Steady Hands support.',true)}else if(error.code==='email_address_not_authorized'){msg('Confirmation email could not be delivered. Please contact Steady Hands support.',true)}else msg(error.message,true)}
email.addEventListener('input',()=>{if(pendingSignup&&email.value.trim()!==pendingSignup){pendingSignup=null;$('#resend').hidden=true}refreshCooldown()});
$('#remember').onchange=saveEmail;email.addEventListener('input',()=>{if($('#remember').checked)saveEmail()});
$('#agree-terms').onchange=()=>{if($('#agree-terms').checked){$('#portal-terms-error').hidden=true;$('#portal-terms-label').classList.remove('is-invalid')}};
function consent(){if($('#agree-terms').checked)return true;$('#portal-terms-error').hidden=false;$('#portal-terms-label').classList.add('is-invalid');$('#agree-terms').focus();return false}
function busy(b){inFlight=b;for(const id of ['submit','google','forgot','send-link','magic','verify-code','cancel-code','resend','tab-signin','tab-signup']){const el=$('#'+id);if(el)el.disabled=b;}refreshCooldown()}
$('#auth-form').addEventListener('submit',async e=>{e.preventDefault();if(inFlight||$('#submit').disabled)return;if(!consent())return;if(mode==='signup'&&$('#password').value!==$('#confirm-password').value){msg('Passwords do not match.',true);$('#confirm-password').focus();return}saveEmail();const attemptedEmail=email.value.trim();busy(true);msg('');try{const credentials={email:email.value.trim(),password:$('#password').value};const signup=mode==='signup';const {data,error}=signup?await supabase.auth.signUp({...credentials,options:{emailRedirectTo:target.href,data:{portal_terms_accepted_at:new Date().toISOString()}}}):await supabase.auth.signInWithPassword(credentials);if(error)throw error;if(data.session){enter();return}if(signup&&data.user?.identities?.length===0){setMode('signin');msg('If you already have an account, sign in or reset your password. Otherwise check your inbox.',true);return}$('#password').value='';$('#confirm-password').value='';pendingSignup=credentials.email;$('#resend').hidden=email.value.trim()!==pendingSignup;startCooldown(60,pendingSignup);msg('Check your inbox for your verification email. Follow its link to continue.')}catch(e){if(mode==='signup')signupError(e,attemptedEmail);else if(e.code==='email_not_confirmed'){pendingSignup=attemptedEmail;$('#resend').hidden=email.value.trim()!==pendingSignup;msg('Please confirm your email before logging in. Check your inbox or request another confirmation email.',true)}else msg(e.message,true)}finally{busy(false)}});
$('#google').onclick=async()=>{if(!consent())return;saveEmail();busy(true);try{const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:target.href,queryParams:{prompt:'select_account'}}});if(error)throw error}catch(e){msg(e.message,true);busy(false)}};
$('#forgot').onclick=async()=>{if(!email.reportValidity())return;saveEmail();busy(true);try{const {error}=await supabase.auth.resetPasswordForEmail(email.value.trim(),{redirectTo:PORTAL_URL+'/reset-password.html'});if(error)throw error;msg('If your account exists, check your inbox for reset instructions.')}catch(e){msg(e.message,true)}finally{busy(false)}};
function closeCode(){otpEmail=null;$('#otp-panel').hidden=true;$('#login-code').value='';}
$('#cancel-code').onclick=()=>{closeCode();msg('')};
email.addEventListener('input',()=>{if(otpEmail&&email.value.trim()!==otpEmail){closeCode();msg('')}});
function showPasswordlessMethod(method,address,reused=false){
 if(email.value.trim()!==address||mode!=='signin')return;
 if(method==='code'){
  otpEmail=address;
  $('#otp-panel').hidden=false;
  msg(reused?'Enter the one-time code from your most recent sign-in email.':'Check your email for your one-time login code.');
  $('#login-code').focus();
 }else{
  closeCode();
  msg(reused?'Use the sign-in link in your most recent email.':'Check your email and click the sign-in link to log in.');
 }
}
async function requestPasswordless(method){
 if(inFlight||mode!=='signin'||!email.reportValidity()||!consent())return;
 saveEmail();
 const address=email.value.trim();
 closeCode();msg('');
 // Supabase uses one email template for both methods. One request sends
 // both credentials; switching methods within the cooldown reuses it.
 if(passwordlessEmail.toLowerCase()===address.toLowerCase()&&Date.now()<passwordlessUntil){
  showPasswordlessMethod(method,address,true);return;
 }
 busy(true);
 try{
  const {error}=await supabase.auth.signInWithOtp({
   email:address,
   options:{emailRedirectTo:target.href,shouldCreateUser:false}
  });
  if(error)throw error;
  passwordlessEmail=address;
  passwordlessUntil=Date.now()+60000;
  showPasswordlessMethod(method,address);
 }catch(e){
  const wait=String(e.message||'').match(/after\s+(\d+)\s+seconds?/i);
  if(wait)msg('Please wait '+wait[1]+' seconds before requesting another sign-in email.',true);
  else if(e.code==='over_email_send_rate_limit'||e.code==='over_request_rate_limit')msg('Too many email requests. Please wait before trying again.',true);
  else msg(e.message||'The sign-in email could not be sent. Please try again.',true);
 }finally{busy(false)}
}
$('#magic').onclick=()=>requestPasswordless('code');
if($('#send-link'))$('#send-link').onclick=()=>requestPasswordless('link');
$('#verify-code').onclick=async()=>{if(mode!=='signin'||!otpEmail||email.value.trim()!==otpEmail||!consent())return;const token=$('#login-code').value.replace(/\s+/g,'');if(!/^\d{6,12}$/.test(token)){msg('Enter the numeric code from your email.',true);$('#login-code').focus();return}busy(true);try{const {data,error}=await supabase.auth.verifyOtp({email:otpEmail,token,type:'email'});if(error)throw error;if(!data.session)throw Error('No session was returned. Request a new code.');enter()}catch(e){if(e.code==='otp_expired'||e.code==='invalid_otp')msg('The code is invalid or has expired. Use the most recent code or request a new one.',true);else msg(e.message,true)}finally{busy(false)}};
$('#login-code').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();if(!$('#verify-code').disabled)$('#verify-code').click()}});
$('#resend').onclick=async()=>{if(!pendingSignup||inFlight||$('#resend').disabled||email.value.trim()!==pendingSignup)return;const address=pendingSignup;busy(true);try{const {error}=await supabase.auth.resend({type:'signup',email:pendingSignup,options:{emailRedirectTo:target.href}});if(error)throw error;startCooldown(60,address);msg('Confirmation email requested. Check your inbox.')}catch(e){signupError(e,address)}finally{busy(false)}};
if(previewEntry){$('#preview-entry-note').hidden=false;setMode('signup');if(query.has('sitekey'))supabase.rpc('get_site_by_key',{p_site_key:query.get('sitekey')}).then(({data,error})=>{const row=Array.isArray(data)?data[0]:data;if(!error&&row&&row.active!==false&&row.company_name)$('#preview-entry-name').textContent=row.company_name;}).catch(()=>{});}
(async()=>{try{const {data,error}=await supabase.auth.getSession();if(error)throw error;if(data.session)enter()}catch(e){msg(e.message,true)}})();


