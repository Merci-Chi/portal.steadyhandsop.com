import {reviewAccess} from './integration-review.js?v=1';

import {supabase} from './supabase-client.js';
import {SUPABASE_URL,SUPABASE_KEY} from './config.js';
const endpoint=SUPABASE_URL+'/functions/v1/email-account-connect';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const providers=[
 {id:'google',choice:'gmail',title:'Gmail',logo:'icons/gmail.svg',className:'gmail',description:'Connect a personal Gmail address.',button:'Connect Gmail'},
 {id:'google',choice:'workspace',title:'Google Workspace',logo:'icons/google-workspace.svg',className:'workspace',description:'Connect a business email hosted by Google.',button:'Connect Google Workspace'},
 {id:'microsoft',title:'Outlook / Microsoft 365',logo:'icons/outlook.svg',className:'microsoft',description:'Connect Outlook, Hotmail or Microsoft 365 business email.',button:'Connect Outlook'},
 {id:'custom',title:'Other business email',logo:'icons/mail.svg',className:'custom',description:'Connect Hostinger or another SMTP / IMAP mailbox.',button:'Configure SMTP / IMAP'}
];
let chosen='',dialog,requestVersion=0;
export function emailIntegrationsMarkup(projects){
 const valid=projects.some(p=>p.id===chosen);if(!valid)chosen=projects[0]?.id||'';
 return '<section class="panel integrations-panel email-integrations" data-email-integrations><header class="integrations-heading"><span class="merchant-connect-icon" aria-hidden="true">✉</span><div><h2>Email Integrations</h2><p>Link a mailbox for website emails. Gmail and Google Workspace share one connection per business. Sending requires separate setup.</p></div></header>'+
 (projects.length?'<div class="email-project-select"><label for="email-project">Business profile</label><select id="email-project">'+projects.map(p=>'<option value="'+esc(p.id)+'" '+(p.id===chosen?'selected':'')+'>'+esc(p.display_name)+'</option>').join('')+'</select></div><div class="email-provider-grid">'+providers.map((p,i)=>'<article class="email-provider" data-email-card="'+i+'"><div class="email-provider-head"><span class="email-provider-logo '+p.className+'" aria-hidden="true"><img src="'+p.logo+'" alt=""></span><div><h3>'+p.title+'</h3><p>'+p.description+'</p></div></div><span class="merchant-state" role="status">Checking…</span><p data-email-detail></p><button type="button" class="secondary" data-email-open="'+i+'">'+p.button+'</button></article>').join('')+'</div>':'<div class="notice">Create a business profile in My Websites before connecting an email account. <button type="button" class="secondary" data-page="website">My Websites</button></div>')+'</section>';
}
async function call(action,projectId,provider,extra={}){
 const {data:{session}}=await supabase.auth.getSession();if(!session)throw Error('Please sign in again.');
 const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',apikey:SUPABASE_KEY,Authorization:'Bearer '+session.access_token},body:JSON.stringify({action,projectId,provider,...extra})});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(response.status===404?'Email connection backend is not deployed yet. Contact Steady Hands support.':data.message||'Email connection unavailable. Please try again or contact support.');
 return data;
}
function updateCard(card,data){
 const p=providers[Number(card.dataset.emailCard)];
 const badge=card.querySelector('.merchant-state'),detail=card.querySelector('[data-email-detail]'),btn=card.querySelector('button');
 const connected=!!data.connected;
 badge.textContent=connected?'Authorized':data.configured?'Not connected':'Setup required';
 badge.dataset.status=connected?'Connected':'Unavailable';
 detail.textContent=connected?(data.email||'Authorized mailbox'):(data.configured?'':'Provider setup required by Steady Hands.');
 btn.textContent=connected?'Manage connection':p.button;
}
async function refresh(root){
 const select=root.querySelector('#email-project');if(!select)return;
 const id=select.value,version=++requestVersion;
 const cards=[...root.querySelectorAll('[data-email-card]')];
 cards.forEach(c=>{c.querySelector('.merchant-state').textContent='Checking…';c.querySelector('[data-email-detail]').textContent='';});
 await Promise.all(['google','microsoft','custom'].map(async provider=>{
  let data;try{data=await call('status',id,provider);}catch(e){data={configured:false};}
  if(version!==requestVersion||!root.isConnected||select.value!==id)return;
  cards.filter(c=>providers[Number(c.dataset.emailCard)].id===provider).forEach(c=>updateCard(c,data));
 }));
}
function scan(){document.querySelectorAll('[data-email-integrations]').forEach(root=>{if(!root.dataset.emailStarted){root.dataset.emailStarted='1';refresh(root);}});}
new MutationObserver(records=>{if(records.some(r=>[...r.addedNodes].some(n=>n.nodeType===1&&(n.matches?.('[data-email-integrations]')||n.querySelector?.('[data-email-integrations]')))))scan();}).observe(document.body,{childList:true,subtree:true});
document.addEventListener('change',e=>{if(e.target.id==='email-project'){chosen=e.target.value;refresh(e.target.closest('[data-email-integrations]'));}});
function openDialog(p){
 if(!dialog){dialog=document.createElement('dialog');dialog.className='merchant-dialog email-dialog';dialog.setAttribute('aria-labelledby','email-dialog-title');document.body.append(dialog);dialog.addEventListener('click',e=>{if(e.target===dialog||e.target.closest('[data-email-close]'))dialog.close();});}
 dialog.innerHTML='<div class="merchant-dialog-inner"><header><h2 id="email-dialog-title">'+p.title+'</h2><button type="button" class="secondary" data-email-close aria-label="Close">×</button></header><p data-email-status role="status">Checking connection…</p><div class="email-actions" data-email-actions></div></div>';
 if(!dialog.open)dialog.showModal();return dialog;
}
function action(container,label,handler,primary=false){const b=document.createElement('button');b.type='button';b.className=primary?'primary':'secondary';b.textContent=label;b.onclick=handler;container.append(b);return b;}
async function manage(root,p){
 const id=root.querySelector('#email-project')?.value;if(!id)return;
 const d=openDialog(p),status=d.querySelector('[data-email-status]'),controls=d.querySelector('[data-email-actions]');
 try{
  const data=await call('status',id,p.id);
  if(!status.isConnected||!d.open)return;
  if(data.connected){status.textContent='Authorized mailbox: '+data.email+'. Authorization is saved; message synchronization is not enabled by this connection alone.';
   action(controls,'Disconnect',async()=>{if(!confirm('Disconnect this mailbox from this business profile?'))return;try{await call('disconnect',id,p.id);d.close();refresh(root);}catch(e){status.textContent=e.message;}});return;
  }
  if(!data.configured){status.textContent='Steady Hands has not configured this provider yet. No mailbox credentials are needed now.';return;}
  const profile=root.querySelector('#email-project').selectedOptions[0].textContent;
  const provider=p.choice||p.id;
  const {notice}=await call('review',id,p.id,{choice:provider});
  if(!status.isConnected||!d.open)return;
  status.textContent='';
  const button=action(controls,p.id==='custom'?'Continue to mail settings':p.button,async()=>{
   const consent=review.take();
   if(!consent)return;
   if(p.id==='custom'){
    controls.replaceChildren();
    customForm(consent);
    d.scrollTop=0;
    return;
   }
   try{
    const next=await call('start',id,p.id,{consent});const url=new URL(next.authorizationUrl);
    const valid=p.id==='google'?url.origin==='https://accounts.google.com'&&url.pathname==='/o/oauth2/v2/auth':url.origin==='https://login.microsoftonline.com'&&url.pathname==='/common/oauth2/v2.0/authorize';
    if(!valid)throw Error('Invalid authorization link.');location.assign(url.href);
      }catch(e){status.textContent=e.message;review.retry();d.scrollTop=0;}
  },true);
  const review=reviewAccess(controls,button,notice,id,profile,provider);
  function customForm(consent){
   status.textContent='Use your mail provider’s secure SMTP and IMAP settings. An app-specific password is preferred.';
   const f=document.createElement('form');f.className='email-form';f.innerHTML='<label>Mailbox email<input name="email" type="email" required maxlength="254" autocomplete="email"></label><label>Login username<input name="username" required maxlength="254" autocomplete="username"></label><label>App password<input name="password" type="password" required maxlength="512" autocomplete="new-password"></label><div class="email-fields"><label>SMTP server<input name="smtpHost" required maxlength="253" placeholder="smtp.example.com"></label><label>SMTP port<select name="smtpPort"><option value="465">465 · TLS</option><option value="587">587 · STARTTLS</option></select></label></div><div class="email-fields"><label>IMAP server<input name="imapHost" required maxlength="253" placeholder="imap.example.com"></label><label>IMAP port<select name="imapPort"><option value="993">993 · TLS</option></select></label></div><button class="primary" type="submit">Test &amp; connect</button>';
   f.onsubmit=async e=>{e.preventDefault();const btn=f.querySelector('button');btn.disabled=true;try{
    const payload=Object.fromEntries(new FormData(f));await call('connect-custom',id,'custom',{...payload,consent});f.reset();d.close();refresh(root);
   }catch(e){status.textContent=e.message;d.scrollTop=0;}finally{f.elements.password.value='';btn.disabled=false;}};controls.append(f);d.addEventListener('close',()=>f.reset(),{once:true});
  }
 }catch(e){controls.replaceChildren();status.textContent=e.message;action(controls,'Retry',()=>manage(root,p));}
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-email-open]');if(b)manage(b.closest('[data-email-integrations]'),providers[Number(b.dataset.emailOpen)]);});
const params=new URLSearchParams(location.search);if(params.has('email_connect')){const success=params.get('email_connect')==='success';params.delete('email_connect');history.replaceState(null,'',location.pathname+(params.size?'?'+params:'')+'#integrations');const notice=document.createElement('div');notice.className='merchant-return-notice';notice.setAttribute('role','status');notice.textContent=success?'Email authorization saved. Select your business profile to view it.':'Email connection was not completed. Open Integrations to try again.';document.body.append(notice);setTimeout(()=>notice.remove(),10000);}
scan();
