import {reviewAccess} from './integration-review.js?v=1';
import {supabase} from './supabase-client.js';
import {SUPABASE_URL,SUPABASE_KEY} from './config.js';
const endpoint=SUPABASE_URL+'/functions/v1/square-merchant-connect';
const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function squareIntegrationMarkup(p){return '<section class="merchant-connect" data-merchant-row="'+escape(p.id)+'"><div class="merchant-connect-copy"><div><h4>'+escape(p.display_name)+'</h4><p class="merchant-row-detail">Checking account…</p><span class="merchant-state" role="status">Checking…</span></div></div><button type="button" class="secondary" data-square-project="'+escape(p.id)+'" data-square-name="'+escape(p.display_name)+'" disabled>Checking…</button></section>'}
async function call(action,projectId,consent){const {data:{session}}=await supabase.auth.getSession();if(!session)throw Error('Please sign in again.');const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',apikey:SUPABASE_KEY,Authorization:'Bearer '+session.access_token},body:JSON.stringify({action,projectId,consent})});const body=await res.json().catch(()=>({}));if(!res.ok)throw Error(body.message||'Square integration is not configured yet. Contact Steady Hands support.');return body;}
let dialog,activeProject;
const stateOf=d=>d.expired?'Expired':d.connected?'Connected':'Not connected';
const callbackMessages={invalid_state:'This authorization link is expired, already used, or was replaced. Start a new connection from Integrations.',declined:'Square authorization was cancelled or declined. Try again and approve the requested permissions.',ownership:'You no longer have permission to manage this business profile. Contact Steady Hands support.',consent:'The authorization review could not be verified. Open Integrations and accept the current terms again.',merchant_mismatch:'Please sign in to the Square merchant account assigned to this business, not a different account.',merchant_configuration:'The Square merchant assigned to this profile needs to be checked by Steady Hands support.',merchant_already_linked:'This Square account may already be linked to another business profile. Contact Steady Hands support.',missing_permissions:'Square did not return all five required permissions. Retry authorization and approve the complete request.',connection_changed:'The connection changed during authorization. Open Integrations and try again.',configuration:'The Square integration is missing a server configuration value. Contact Steady Hands support.',database:'The authorization could not be saved. Contact Steady Hands support.',token_exchange:'Square did not return usable authorization credentials. Try connecting again.',square_unavailable:'Square could not verify the authorization. Try again or contact Steady Hands support.'};
const permissionLabels={MERCHANT_PROFILE_READ:'Read merchant profile and locations',PAYMENTS_READ:'Read payments',PAYMENTS_WRITE:'Create and manage payments',ORDERS_READ:'Read orders',ORDERS_WRITE:'Create and update orders'};
function permissionDetails(d){
  if(!d.connected||!Array.isArray(d.requiredScopes))return '';
  const scopes=Array.isArray(d.grantedScopes)?d.grantedScopes:null;
  const message=d.checkoutAuthorized?'All required Square checkout permissions verified.':scopes?'Additional permissions are required for checkout.':'Permissions could not be verified. Reauthorize or check your connection.';
  return '<p><strong>'+escape(message)+'</strong></p><ul>'+d.requiredScopes.map(scope=>'<li>'+escape(permissionLabels[scope]||scope)+' — '+(scopes===null?'Not verified':scopes.includes(scope)?'Granted':'Required')+'</li>').join('')+'</ul>';
}
function details(d){return d.connected?'<dl class="merchant-facts"><dt>Merchant account</dt><dd>'+escape(d.merchantName||d.merchantId||'Authorized merchant')+'</dd><dt>Merchant ID</dt><dd>'+escape(d.merchantId||'Unavailable')+'</dd><dt>Connected on</dt><dd>'+escape(d.connectedAt?new Date(d.connectedAt).toLocaleDateString():'Unavailable')+'</dd></dl>':''}
function updateSummary(){const rows=[...document.querySelectorAll('[data-merchant-row]')],summary=document.querySelector('.merchant-summary');if(!summary)return;const count=s=>rows.filter(r=>r.dataset.state===s).length;summary.innerHTML='<div><small>Business profiles</small><strong>'+rows.length+'</strong></div><div><small>Connected</small><strong>'+count('Connected')+'</strong></div><div><small>Not connected</small><strong>'+count('Not connected')+'</strong></div><div><small>Needs attention</small><strong>'+(count('Expired')+count('Unavailable'))+'</strong></div>';const pending=rows.length-rows.filter(r=>r.dataset.state).length;summary.setAttribute('aria-label',pending?pending+' websites still checking':'Connection summary');}
async function refreshRow(row){const btn=row.querySelector('[data-square-project]'),badge=row.querySelector('.merchant-state'),detail=row.querySelector('.merchant-row-detail');try{const d=await call('status',row.dataset.merchantRow);if(d.environment!=='production')throw Error('Live connection backend is not deployed yet.');row.dataset.state=stateOf(d);badge.textContent=stateOf(d);detail.textContent=d.connected?(d.merchantName||'Merchant '+d.merchantId):'No merchant account linked';btn.textContent=d.connected?(d.expired?'Reconnect Square':d.checkoutAuthorized?'Manage connection':'Authorize permissions'):'Connect Square';}catch(e){row.dataset.state='Unavailable';badge.textContent='Status unavailable';detail.textContent=e.message;btn.textContent='Retry connection';}finally{btn.disabled=false;updateSummary()}}
function scan(){for(const row of document.querySelectorAll('[data-merchant-row]'))if(!row.dataset.started){row.dataset.started='1';refreshRow(row)}updateSummary();}
function refreshProject(id){for(const row of document.querySelectorAll('[data-merchant-row]'))if(row.dataset.merchantRow===id)refreshRow(row)}
const observer=new MutationObserver(records=>{if(records.some(r=>[...r.addedNodes].some(n=>n.nodeType===1&&(n.matches?.('[data-merchant-row],.integrations-panel')||n.querySelector?.('[data-merchant-row]')))))scan()});observer.observe(document.body,{childList:true,subtree:true});scan();

function renderDialog(name){if(!dialog){dialog=document.createElement('dialog');dialog.className='merchant-dialog';dialog.setAttribute('aria-labelledby','merchant-dialog-title');document.body.append(dialog);dialog.addEventListener('click',e=>{if(e.target===dialog||e.target.closest('[data-merchant-close]'))dialog.close()})}dialog.innerHTML='<div class="merchant-dialog-inner"><header><div><small>BUSINESS INTEGRATIONS</small><h2 id="merchant-dialog-title">Square payments</h2><p id="merchant-project-name"></p></div><button type="button" class="secondary" data-merchant-close aria-label="Close">×</button></header><div id="merchant-status" role="status">Checking connection…</div><div id="merchant-controls"></div></div>';dialog.querySelector('#merchant-project-name').textContent=name;if(!dialog.open)dialog.showModal();}
async function open(projectId,name){activeProject=projectId;renderDialog(name);const status=dialog.querySelector('#merchant-status'),controls=dialog.querySelector('#merchant-controls');try{const data=await call('status',projectId);if(data.environment!=='production')throw Error('Live connection backend is not deployed yet.');if(activeProject!==projectId||!dialog.open)return;status.innerHTML='<span class="merchant-state" data-status="'+stateOf(data)+'">'+stateOf(data)+'</span>'+(data.connected&&!data.expired?'<p class="merchant-success-copy">Your Square account is securely connected to your business profile, <strong>'+escape(name)+'</strong>.</p>':'')+details(data)+permissionDetails(data)+(data.expired?'<p>Authorization expired or is no longer valid. Reconnect to renew access.</p>':'')+(data.authorizationBlocked?'<p role="alert">'+escape(data.authorizationBlocked)+'</p>':'');const btn=document.createElement('button');btn.type='button';btn.className=data.connected?'secondary':'primary';btn.textContent=data.connected?'Disconnect Square':'Connect Square';controls.replaceChildren(btn);if(data.connected){const check=document.createElement('button');check.type='button';check.className='secondary';check.textContent='Check connection';check.onclick=()=>{refreshProject(projectId);open(projectId,name)};controls.prepend(check);}
  if(data.connected){
    btn.onclick=async()=>{
      if(!confirm('Disconnect this Square account from this business profile?'))return;
      btn.disabled=true;
      try{await call('disconnect',projectId);refreshProject(projectId);if(controls.isConnected&&dialog.open)await open(projectId,name);}
      catch(e){status.textContent=e.message;btn.disabled=false;}
    };
    if(!data.canReauthorize)return;
  }
  if(data.authorizationBlocked){if(!data.connected)btn.disabled=true;return;}
  const authorize=data.connected?document.createElement('button'):btn;
  if(data.connected){
    authorize.type='button';
    authorize.className='primary';
    authorize.textContent=data.expired?'Reconnect Square':data.checkoutAuthorized?'Reauthorize Square':'Authorize additional permissions';
    controls.append(authorize);
  }
  authorize.disabled=true;
  try {
    const {notice}=await call('review',projectId);
    if(!controls.isConnected||!dialog.open)return;
    const review=reviewAccess(controls,authorize,notice,projectId,name,'square');
    authorize.onclick=async()=>{
      const consent=review.take();
      if(!consent)return;
      try{
        const next=await call(data.connected?'reauthorize':'start',projectId,consent);
        const url=new URL(next.authorizationUrl);
        if(url.origin!=='https://connect.squareup.com'||url.pathname!=='/oauth2/authorize')throw Error('Invalid Square authorization URL.');
        if(controls.isConnected&&dialog.open)location.assign(url.href);
      }catch(e){status.textContent=e.message;dialog.scrollTop=0;review.retry();}
    };
  } catch(e) {
    authorize.remove();
    const error=document.createElement('p');
    error.setAttribute('role','alert');
    error.textContent='Permission review unavailable: '+e.message;
    controls.append(error);
  }
}catch(e){if(activeProject===projectId){status.textContent=e.message;controls.textContent='Unable to verify the connection. Please retry.';const retry=document.createElement('button');retry.className='secondary';retry.textContent='Retry';retry.onclick=()=>open(projectId,name);controls.append(retry)}}}
document.addEventListener('click',e=>{const b=e.target.closest('[data-square-project]');if(b){e.preventDefault();open(b.dataset.squareProject,b.dataset.squareName)}});
const params=new URLSearchParams(location.search);if(params.has('square_connect')){const result=params.get('square_connect'),reason=params.get('square_reason');params.delete('square_connect');params.delete('square_reason');history.replaceState(null,'',location.pathname+(params.size?'?'+params.toString():'')+ '#integrations');const notice=document.createElement('div');notice.className='merchant-return-notice';notice.setAttribute('role',result==='success'?'status':'alert');notice.textContent=result==='success'?'Square authorization saved. Checking your business profile connections…':(Object.prototype.hasOwnProperty.call(callbackMessages,reason)?callbackMessages[reason]:'Square connection was not completed. Open Integrations to try again.');const dismiss=document.createElement('button');dismiss.type='button';dismiss.className='secondary';dismiss.textContent='Dismiss';dismiss.onclick=()=>notice.remove();notice.append(' ',dismiss);document.body.append(notice);if(result==='success')setTimeout(()=>notice.remove(),12000)}
