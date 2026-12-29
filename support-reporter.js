/* Shared Steady Hands support reporter. Never transmits URLs, stack traces,
   messages, forms, credentials, payment data or browser storage. */
(function(root){
'use strict';
if(root.SHSupport)return;
const allowed=new Set(['steadyhandsop.com','www.steadyhandsop.com','admin.steadyhandsop.com','email.steadyhandsop.com','portal.steadyhandsop.com','outreach.steadyhandsop.com','team.steadyhandsop.com','onboard.steadyhandsop.com','training.steadyhandsop.com','demo.steadyhandsop.com','checkout.steadyhandsop.com']);
if(!allowed.has(root.location.hostname)||root.location.protocol!=='https:')return;
const endpoint='https://glonbvrcudwuzjundrii.supabase.co/functions/v1/sh-support-report';
const key='sb_publishable_VZbed_uuOXSE744UrAfHXw_z2xDdYtr';
const operations=new Set(['page','sign_in','form','payment','email','other']);
let provider=null,automaticLast=0,automaticCount=0,automaticPending=false;
const getClient=()=>{try{return provider?.()||root.SHSupportGetClient?.()||root.steadyHandsCRMClient||null}catch{return null}};
async function token(){
 if(root.location.hostname==='demo.steadyhandsop.com')return '';
 try{const client=getClient();if(!client?.auth?.getSession)return '';const {data,error}=await client.auth.getSession();if(error||data?.session?.user?.is_anonymous)return '';return data?.session?.access_token||''}catch{return ''}
}
async function send(operation,error,manual){
 if(!operations.has(operation))operation='other';
 const jwt=await token();if(!manual&&!jwt)return null;
 const headers={'content-type':'application/json',apikey:key};if(jwt)headers.authorization='Bearer '+jwt;
 const response=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify({operation,error,manual}),signal:AbortSignal.timeout(10000),credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
 const data=await response.json().catch(()=>null);
 if(!response.ok||!/^[0-9A-F]{8}$/.test(data?.support_code||''))throw new Error(response.status===429?'Too many reports. Try again later.':'Unable to send a support report.');
 return data.support_code;
}
async function automatic(operation='page',error='app_runtime'){
 // Only signed-in clients report automatically; no synchronous error interception.
 const now=Date.now();if(automaticPending||automaticCount>=3||now-automaticLast<120000)return null;
 automaticPending=true;
 try{const code=await send(operation,error,false);if(code){automaticLast=now;automaticCount++;return code}}catch{automaticLast=now}
 finally{automaticPending=false}return null;
}
root.SHSupport={
 connect(clientOrProvider){provider=typeof clientOrProvider==='function'?clientOrProvider:()=>clientOrProvider},
 reportFailure(operation){return automatic(operation,'app_request')},
 reportIssue(operation){return send(operation,'app_reported',true)},
 open(){openDialog()}
};
root.addEventListener('error',e=>{if(e instanceof ErrorEvent&&e.error)void automatic()});
root.addEventListener('unhandledrejection',()=>{void automatic()});
const doc=root.document;let dialog,button,output,submit,select;
function make(tag,text){const n=doc.createElement(tag);if(text)n.textContent=text;return n}
function css(n,s){Object.assign(n.style,s);return n}
function openDialog(){
 if(!dialog){if(!doc.body)return;build()}
 output.textContent='';submit.disabled=false;select.disabled=false;
 if(!dialog.open)dialog.showModal();
}
function build(){
 if(dialog||!doc.body)return;
 // Root frames show one manual reporting control; embedded apps still report
 // signed-in unhandled failures with no duplicate floating widget.
 dialog=css(make('dialog'),{border:'1px solid #cbd9e8',borderRadius:'12px',padding:'20px',maxWidth:'min(400px,calc(100vw - 32px))',width:'calc(100vw - 64px)',background:'#fff',color:'#142c49',fontFamily:'system-ui,sans-serif',fontSize:'14px',boxSizing:'border-box',zIndex:'2147483000'});
 dialog.setAttribute('aria-label','Report a problem');
 const heading=css(make('h2','Report a problem'),{fontSize:'20px',margin:'0 0 10px',color:'#142c49'});
 const desc=css(make('p','Choose the affected area. Only the site, issue category and your signed-in account ID (if available) will be recorded. No page contents, payment details, or email contents are included.'),{lineHeight:'1.5',margin:'0 0 12px',color:'#334760'});
 const label=css(make('label','Affected area'),{display:'grid',gap:'6px',fontWeight:'600'});
 select=css(make('select'),{width:'100%',padding:'9px',border:'1px solid #bacbdd',borderRadius:'6px',background:'#fff',color:'#142c49',font:'inherit'});
 for(const [v,l] of [['page','Page or display'],['sign_in','Sign-in'],['form','Form or request'],['payment','Payment or checkout'],['email','Email'],['other','Other']]){const o=make('option',l);o.value=v;select.append(o)}
 label.append(select);
 output=css(make('p'),{fontSize:'13px',minHeight:'22px',lineHeight:'1.5',overflowWrap:'anywhere',margin:'12px 0'});output.setAttribute('role','status');
 const controls=css(make('div'),{display:'flex',gap:'8px',justifyContent:'flex-end',flexWrap:'wrap'});
 const cancel=css(make('button','Close'),{padding:'9px 12px',background:'#fff',color:'#142c49',border:'1px solid #bacbdd',borderRadius:'7px',cursor:'pointer',font:'inherit'});cancel.type='button';cancel.onclick=()=>dialog.close();
 submit=css(make('button','Send report'),{padding:'9px 12px',background:'#155bb0',color:'#fff',border:'1px solid #155bb0',borderRadius:'7px',cursor:'pointer',font:'inherit',fontWeight:'600'});submit.type='button';
 submit.onclick=async()=>{submit.disabled=true;select.disabled=true;output.textContent='Sending report…';try{const code=await root.SHSupport.reportIssue(select.value);output.replaceChildren(make('strong','Support code: '+code));const copy=css(make('button','Copy'),{marginLeft:'8px',padding:'4px 7px',border:'1px solid #bacbdd',background:'#fff',color:'#142c49',borderRadius:'5px',font:'inherit'});copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(code);copy.textContent='Copied'}catch{copy.textContent='Select the code to copy'}};output.append(copy,make('p','Keep this code for your records. The support team can look it up.'));}catch(e){output.textContent=e.message;submit.disabled=false;select.disabled=false}};
 controls.append(cancel,submit);
 const policies=css(make('a','Terms & Policies'),{display:'inline-block',marginTop:'12px',color:'#155bb0',fontSize:'12px',fontWeight:'600'});
 policies.href='/legal-current.html';policies.target='_blank';policies.rel='noopener';
 dialog.append(heading,desc,label,output,controls,policies);doc.body.append(dialog);
}
function mount(){
 if(root.top!==root||!doc.body||button)return;
 const existing=doc.querySelector('[data-sh-report-problem]');if(existing)return;
 button=css(make('button','Report a problem'),{position:'fixed',bottom:'max(12px, env(safe-area-inset-bottom))',right:'12px',zIndex:'1001',background:'#142e4b',color:'#fff',border:'1px solid #8da9c8',borderRadius:'20px',font:'600 11px/1.4 system-ui,sans-serif',padding:'7px 11px',boxShadow:'0 2px 8px #0002',cursor:'pointer'});
 button.type='button';button.setAttribute('aria-label','Report a problem to Steady Hands');button.onclick=openDialog;doc.body.append(button);
}
doc.addEventListener('click',e=>{if(e.target.closest?.('[data-sh-report-problem]')){e.preventDefault();openDialog()}});
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})(window);
