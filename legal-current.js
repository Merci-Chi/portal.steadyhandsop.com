(()=>{'use strict';
const labels={main:'Main website',admin:'Administration',email:'Email',portal:'Client Portal',outreach:'Outreach',team:'Team',onboard:'Onboarding',training:'Training',demo:'Demo',checkout:'Checkout'};
const host=location.hostname==='steadyhandsop.com'||location.hostname==='www.steadyhandsop.com'?'main':location.hostname.split('.')[0],params=new URLSearchParams(location.search),scope=Object.hasOwn(labels,host)?host:'main';
const site=scope==='admin'&&Object.hasOwn(labels,params.get('site'))?params.get('site'):scope;
const $=id=>document.getElementById(id),make=(tag,text,cls)=>{const el=document.createElement(tag);if(text)el.textContent=text;if(cls)el.className=cls;return el};
const date=v=>new Date(v).toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric'});
const sourceCatalog=[{"title": "Website & Services — Terms & Conditions", "sites": ["main"], "url": "https://steadyhandsop.com/terms-and-conditions.html#website", "version": "1.0 · December 18, 2026"}, {"title": "Email Integration — Terms & Conditions", "sites": ["main", "portal", "email"], "url": "https://steadyhandsop.com/terms-and-conditions.html#email", "version": "1.0 · December 18, 2026"}, {"title": "Square Integration — Terms & Conditions", "sites": ["main", "portal", "checkout"], "url": "https://steadyhandsop.com/terms-and-conditions.html#square", "version": "1.0 · December 18, 2026"}, {"title": "Website & Cookies — Privacy Policy", "sites": ["main"], "url": "https://steadyhandsop.com/privacy-policy.html#website", "version": "1.0 · December 18, 2026"}, {"title": "Email Integration — Privacy Policy", "sites": ["main", "portal", "email"], "url": "https://steadyhandsop.com/privacy-policy.html#email", "version": "1.0 · December 18, 2026"}, {"title": "Square Integration — Privacy Policy", "sites": ["main", "portal", "checkout"], "url": "https://steadyhandsop.com/privacy-policy.html#square", "version": "1.0 · December 18, 2026"}, {"title": "Admin Terms & Conditions", "sites": ["admin"], "url": "https://admin.steadyhandsop.com/terms.html?embedded=1", "version": "October 3, 2026"}, {"title": "Outreach Terms & Conditions", "sites": ["outreach"], "url": "https://outreach.steadyhandsop.com/terms.html", "version": "October 3, 2026"}, {"title": "Demo Terms & Conditions", "sites": ["demo"], "url": "https://demo.steadyhandsop.com/terms.html", "version": "October 3, 2026"}];
function sourceLinks(){const section=$('publicPolicySources');section.replaceChildren();const title=make('h2','Original document sources');section.append(title);let sources=sourceCatalog.filter(x=>x.sites.includes(site));if(!sources.length){sources=sourceCatalog.filter(x=>x.sites.includes('main')&&x.title.startsWith('Website'));section.append(make('p','No site-specific original is listed here. The main website policies are available below for reference.'))}for(const s of sources){const a=make('a',s.title);a.href=s.url;a.target='_blank';a.rel='noopener';const row=make('div',null,'sh-public-source');row.append(a,make('small',s.version));section.append(row)}}
function notice(s){$('publicPolicyNotice').textContent=s}
async function main(){
 $('publicPolicyScope').textContent=labels[site]+' · Steady Hands LLC';sourceLinks();
 if(!window.supabase){notice('Published versions could not be loaded. Original documents remain available below.');return}
 // Public read access uses the project's publishable key. The local, existing
 // session is used only for deliberate authenticated acknowledgment.
 const db=window.supabase.createClient('https://glonbvrcudwuzjundrii.supabase.co','sb_publishable_VZbed_uuOXSE744UrAfHXw_z2xDdYtr',{auth:{persistSession:true,autoRefreshToken:false,detectSessionInUrl:false}});
 try{
  const {data:links,error:le}=await db.from('sh_policy_current').select('version_id');if(le)throw le;
  const ids=links.map(r=>r.version_id);let data=[];
  if(ids.length){let r=await db.from('sh_policy_versions').select('id,document_id,version_no,title,sites,content,request_ack,published_at').in('id',ids).contains('sites',[site]).order('title');if(r.error)throw r.error;data=r.data}
  const match=params.get('document');if(match)data=data.filter(x=>x.document_id===match);
  notice(data.length?'Current published versions for this website. Earlier signed agreements are unchanged.':match?'This policy is not currently published for this website.':'No new centrally published policies for this website. Original documents are available below.');
  let session=null;try{session=(await db.auth.getSession()).data.session}catch{}
  // Demo remains isolated: never use its session for an acknowledgment.
  const user=site==='demo'?null:session?.user;
  for(const v of data){
   const article=make('article',null,'sh-public-document');article.append(make('h2',v.title),make('p','Version '+v.version_no+' · Published '+date(v.published_at),'sh-public-meta'),make('div',v.content,'sh-public-text'));
   if(v.request_ack){const status=make('p','','sh-public-meta');article.append(status);
    if(user&&!user.is_anonymous){const existing=await db.from('sh_policy_acknowledgments').select('version_id,acknowledged_at').eq('version_id',v.id).eq('user_id',user.id).maybeSingle();
     if(existing.error){status.textContent='Acknowledgment status could not be verified.'}
     else if(existing.data)status.textContent='Acknowledged on '+date(existing.data.acknowledged_at);
     else{status.textContent='Please acknowledge this version after reading it.';const b=make('button','I acknowledge this version');b.type='button';b.onclick=async()=>{if(!confirm('Record your acknowledgment of this exact policy version?'))return;b.disabled=true;const r=await db.from('sh_policy_acknowledgments').insert({version_id:v.id});if(r.error){status.textContent=r.error.code==='23505'?'Already acknowledged.':'Unable to record acknowledgment. Refresh and try again.';b.disabled=r.error.code==='23505'}else{status.textContent='Acknowledgment recorded.';b.remove()}};article.append(b)}
    }else status.textContent=site==='demo'?'Acknowledgments are disabled on the demo.':'Sign in to this website to record acknowledgment of this version.';
   }
   $('publicPolicyList').append(article)
  }
 }catch{notice('Published versions could not be loaded. Original documents remain available below.')}
}
main();
})();
