const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cash=v=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(v)||0);
const today=()=>new Date().toLocaleDateString('en-CA');
const num=v=>Math.max(0,Number(v)||0);
const imageOK=v=>/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(v||'');
const urlOK=v=>{try{let u=new URL(v);return ['http:','https:'].includes(u.protocol)?u.href:''}catch{return ''}};
const dateField=['date','Date','date'];
const finance=[['customer','Customer name'],['customerEmail','Customer email','email'],['number','Document number'],dateField,['due','Due / expiration date','date'],['tax','Tax (%)','number'],['discount','Discount ($)','number'],['notes','Notes / terms','textarea']];
const trackers={
 expense:{cols:['Date','Category','Vendor','Amount','Payment method','Notes'],calc:r=>num(r[3]),label:'Total expenses'},
 timesheet:{cols:['Employee','Date','Start','End','Break (minutes)','Notes'],calc:r=>{const m=v=>{let a=String(v||'').split(':');return Number(a[0])*60+Number(a[1])};let a=m(r[2]),b=m(r[3]);return Number.isFinite(a+b)?Math.max(0,((b-a+1440)%1440-num(r[4]))/60):0},label:'Total hours',format:v=>v.toFixed(2)+' hrs'},
 mileage:{cols:['Date','Purpose','Destination','Start odometer','End odometer'],calc:r=>Math.max(0,num(r[4])-num(r[3])),label:'Total miles',format:v=>v.toFixed(1)+' mi'},
 inventory:{cols:['Product','SKU','Quantity','Unit cost','Selling price'],calc:r=>num(r[2])*num(r[3]),label:'Stock cost'},
 'job-cost':{cols:['Project','Materials','Labor','Other expenses','Revenue'],calc:r=>num(r[4])-num(r[1])-num(r[2])-num(r[3]),label:'Total profit'}
};
const fields={
 intake:[['customer','Client name'],['customerEmail','Email','email'],['customerPhone','Phone'],['address','Address'],['service','Requested service'],['notes','Needs and notes','textarea']],
 signature:[['person','Name'],['role','Job title'],['tagline','Tagline']],
 'html-signature':[['person','Name'],['role','Job title'],['tagline','Tagline'],['social','Social link']],
 letterhead:[['headline','Letter title'],['body','Message','textarea']],
 'business-card':[['person','Name'],['role','Title'],['tagline','Tagline']],
 'digital-card':[['person','Name'],['role','Title'],['tagline','Tagline'],['social','Social link']],
 'email-responses':[['subject','Subject'],['body','Email message','textarea'],['notes','Alternate response','textarea']],
 'thank-you':[['headline','Headline'],['body','Thank-you message','textarea']],
 flyer:[['headline','Headline'],['body','Details','textarea'],['tagline','Call to action']],
 'price-list':[['headline','Title'],['body','Services and prices (one per line)','textarea']],
 'review-card':[['headline','Headline'],['body','Message','textarea'],['link','Review link']],
 coupon:[['headline','Offer'],['body','Offer details','textarea'],['code','Coupon code'],['due','Valid until','date']],
 hours:[['headline','Title'],['body','Opening hours (one per line)','textarea']],
 closure:[['headline','Title'],['body','Closure notice','textarea'],['due','Reopening date','date']],
 loyalty:[['headline','Reward'],['body','Terms','textarea'],['stamps','Number of stamps','number']],
 appointment:[['headline','Title'],['customer','Customer'],dateField,['time','Time'],['body','Appointment details','textarea']],
 invitation:[['headline','Event name'],dateField,['time','Time'],['address','Location'],['body','Invitation details','textarea']]
};
const defaults={invoice:'INVOICE',estimate:'ESTIMATE',receipt:'RECEIPT','thank-you':'Thank you!',flyer:'Your next great offer','review-card':'Love our service? Leave a review.','price-list':'Our Services',hours:'Business Hours',closure:'Temporary Closure',coupon:'Special Offer',loyalty:'Customer Rewards',appointment:'Appointment Reminder',invitation:'You’re Invited!'};
const messages={'email-responses':'Hello,\n\nThank you for reaching out. We appreciate your interest and will be happy to help.\n\nBest regards,', 'thank-you':'Thank you for supporting our business!',hours:'Monday – Friday: 9 am – 5 pm\nSaturday – Sunday: Closed',closure:'We will be closed temporarily. Thank you for your understanding.', 'review-card':'We appreciate your feedback. Thank you for choosing us.'};
const financial=k=>['invoice','estimate','receipt'].includes(k);
function initial(kind,business,product){return {title:product.name,business:business.name||'',email:business.email||'',phone:business.phone||'',website:business.website||'',color:'#194b91',style:'Modern',logo:'',headline:defaults[kind]||product.name,body:messages[kind]||'',date:today(),number:kind.slice(0,3).toUpperCase()+'-001',tax:0,discount:0,lines:[['Service',1,0]],rows:[Array(trackers[kind]?.cols.length||1).fill('')],person:business.person||'',stamps:8}}
function input(f,data){let [key,label,type='text']=f;return '<label class="br-field">'+esc(label)+(type==='textarea'?'<textarea data-f="'+key+'" rows="4">'+esc(data[key])+'</textarea>':'<input type="'+type+'" data-f="'+key+'" '+(type==='number'?'step="any" min="0" ':'')+'value="'+esc(data[key])+'">')+'</label>'}
function tableHTML(cols,rows){return '<table><thead><tr>'+cols.map(c=>'<th>'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'}
function content(kind,d,prod){
 const accent=/^#[a-f0-9]{6}$/i.test(d.color)?d.color:'#194b91',logo=imageOK(d.logo)?'<img src="'+esc(d.logo)+'" style="max-width:100px;max-height:65px;object-fit:contain" alt="Business logo">':'';
 let head='<div style="border-bottom:3px solid '+accent+';padding-bottom:18px;margin-bottom:22px;display:flex;gap:16px;align-items:center">'+logo+'<div><strong style="font-size:18px;color:'+accent+'">'+esc(d.business||'Your Business')+'</strong><div style="font-size:12px;color:#59677a">'+esc([d.email,d.phone,d.website].filter(Boolean).join('  •  '))+'</div></div></div>';
 const h='<h1 style="font-size:27px;color:'+accent+';margin:0 0 18px">'+esc(d.headline||prod.name)+'</h1>';
 const para=v=>'<p style="white-space:pre-wrap;line-height:1.6">'+esc(v||'')+'</p>';
 const pair=(label,value)=>value?'<p><b>'+esc(label)+':</b> '+esc(value)+'</p>':'';
 let inner='';
 if(financial(kind)){
  const sum=(d.lines||[]).reduce((a,r)=>a+num(r[1])*num(r[2]),0),discount=Math.min(sum,num(d.discount)),tax=(sum-discount)*num(d.tax)/100;
  inner=h+'<div style="display:flex;justify-content:space-between;gap:20px"><div>'+pair('Bill to',d.customer)+para(d.customerEmail)+'</div><div>'+pair('Number',d.number)+pair('Date',d.date)+pair(kind==='estimate'?'Expires':'Due',d.due)+'</div></div>'+tableHTML(['Description','Qty','Rate','Amount'],(d.lines||[]).map(r=>[r[0],num(r[1]),cash(r[2]),cash(num(r[1])*num(r[2]))]))+'<div style="text-align:right;margin-top:18px">'+pair('Subtotal',cash(sum))+pair('Discount',cash(discount))+pair('Tax',cash(tax))+'<h2 style="color:'+accent+'">Total: '+cash(sum-discount+tax)+'</h2></div>'+pair('Payment method',d.payment)+para(d.notes);
 }else if(trackers[kind]){
  const t=trackers[kind],fmt=t.format||cash,rows=d.rows||[];inner=h+tableHTML([...t.cols,'Calculated'],rows.map(r=>[...r,fmt(t.calc(r))]))+'<h2 style="text-align:right;color:'+accent+'">'+t.label+': '+fmt(rows.reduce((a,r)=>a+t.calc(r),0))+'</h2>';
 }else if(['signature','html-signature','digital-card','business-card'].includes(kind)){
  head='';const link=(label,value,href)=>value&&href?'<div><a href="'+esc(href)+'" style="color:'+accent+';text-decoration:none">'+esc(label||value)+'</a></div>':'';
  inner='<div style="border-left:5px solid '+accent+';padding:18px 22px;display:flex;gap:18px;align-items:center">'+logo+'<div><h1 style="margin:0;color:'+accent+';font-size:24px">'+esc(d.person||d.business||'Your Name')+'</h1>'+para([d.role,d.business].filter(Boolean).join(' • '))+link(d.email,d.email,'mailto:'+d.email)+link(d.phone,d.phone,'tel:'+String(d.phone).replace(/[^0-9+]/g,''))+link(d.website,d.website,urlOK(d.website))+link('Social profile',d.social,urlOK(d.social))+para(d.tagline)+'</div></div>';
 }else if(kind==='intake'){
  inner=h+['customer','customerEmail','customerPhone','address','service','notes'].map((x,i)=>pair(fields.intake[i][1],d[x])).join('');
 }else if(kind==='email-responses'){
  inner=pair('Subject',d.subject)+para(d.body)+para(d.business)+ (d.notes?'<hr>'+para(d.notes):'');
 }else{
  inner=h+para(d.body)+pair('Date',d.date&&['appointment','invitation'].includes(kind)?d.date:'')+pair('Time',d.time)+pair('Location',d.address)+pair('Client',d.customer)+pair('Code',d.code)+pair('Valid until / reopening',d.due)+para(d.tagline);
  if(kind==='review-card'&&urlOK(d.link))inner+='<p><a href="'+esc(urlOK(d.link))+'">'+esc(d.link)+'</a></p>';
  if(kind==='loyalty')inner+='<div style="display:flex;gap:10px;flex-wrap:wrap">'+Array.from({length:Math.min(30,Math.max(1,Math.floor(num(d.stamps)||8)))},()=>'<span style="border:2px solid '+accent+';border-radius:50%;height:32px;width:32px"></span>').join('')+'</div>';
 }
 return '<div class="br-paper" style="background:#fff;color:#20324b;font-family:'+(d.style==='Classic'?'Georgia,serif':'Arial,sans-serif')+';padding:'+(d.style==='Minimalist'?'25px':'36px')+';border-top:'+(d.style==='Minimalist'?'0':'8px solid '+accent)+'">'+head+inner+'</div>';
}
function download(data,name,type){const url=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}));let a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function csvCell(v){let s=String(v??'');if(/^[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
const fileName=d=>String(d.title||'template').replace(/[^a-z0-9_-]+/gi,'-').slice(0,90)||'template';
export function openResourceEditor({container,product,ownership,user,business,documentRecord,supabase,onClose,onSaved}){
 const kind=product.kind,localKey='sh.resource.draft.'+user.id+'.'+ownership.id+'.'+(documentRecord?.id||'new');
 let local;try{local=JSON.parse(localStorage.getItem(localKey)||'null')}catch{}
 let id=documentRecord?.id||local?.id||crypto.randomUUID(),d={...initial(kind,business,product),...(documentRecord?.data||{}),...((local&&(!documentRecord||local.updated_at>documentRecord.updated_at))?local.data:{})};
 let closed=false,timer,queue=Promise.resolve(),saveStatus='Editing',dirty=false;
 const root=document.createElement('section');root.className='br-editor';container.replaceChildren(root);
 const status=()=>root.querySelector('[data-save-status]');
 const update=()=>{let el=root.querySelector('[data-editor-preview]');if(el)el.innerHTML=content(kind,d,product)};
 const persist=()=>{try{localStorage.setItem(localKey,JSON.stringify({id,data:d,updated_at:new Date().toISOString()}));return true}catch{return false}};
 const save=(state='draft')=>{const localOK=persist();const snapshot=JSON.parse(JSON.stringify(d));const stamp=new Date().toISOString();queue=queue.catch(()=>{}).then(async()=>{if(status())status().textContent='Saving…';const {error}=await supabase.from('resource_documents').upsert({id,user_id:user.id,ownership_id:ownership.id,title:String(snapshot.title||product.name).slice(0,160),data:snapshot,status:state,updated_at:stamp},{onConflict:'id'});if(error){if(status())status().textContent=localOK?'Saved locally — cloud sync failed':'Save failed';return false}if(status())status().textContent=state==='saved'?'Document saved':'Draft saved';dirty=false;if(state==='saved'){try{localStorage.removeItem(localKey)}catch{}onSaved?.()}return true});return queue};
 const schedule=()=>{dirty=true;persist();if(status())status().textContent='Saving draft…';clearTimeout(timer);timer=setTimeout(()=>save(),700)};
 function render(){
  let cols=financial(kind)?['Description','Quantity','Unit price']:trackers[kind]?.cols;
  let rows=financial(kind)?d.lines:d.rows;
  root.innerHTML='<header class="br-editor-head"><button class="br-secondary" data-e="back">← Back</button><div><h2>'+esc(product.name)+'</h2><span data-save-status>'+esc(saveStatus)+'</span></div><button class="br-primary" data-e="save">Save Document</button></header><div class="br-editor-grid"><div class="br-fields"><h3>Document settings</h3>'+input(['title','Document name'],d)+'<div class="br-form-grid">'+[['business','Business name'],['email','Business email','email'],['phone','Phone'],['website','Website'],['color','Brand color','color']].map(f=>input(f,d)).join('')+'<label class="br-field">Design<select data-f="style">'+['Modern','Minimalist','Classic'].map(x=>'<option '+(d.style===x?'selected':'')+'>'+x+'</option>').join('')+'</select></label></div><label class="br-field">Business logo (optional)<input type="file" accept="image/png,image/jpeg,image/webp" data-logo></label><button class="br-secondary" data-e="remove-logo">Remove logo</button><h3>Content</h3>'+(financial(kind)?finance.filter(f=>kind!=='receipt'||f[0]!=='due').concat(kind==='receipt'?[['payment','Payment method']]:[]):trackers[kind]?[['headline','Title']]:fields[kind]||[['headline','Title'],['body','Content','textarea']]).map(f=>input(f,d)).join('')+(cols?'<div class="br-table-scroll"><table><thead><tr>'+cols.map(c=>'<th>'+esc(c)+'</th>').join('')+'<th></th></tr></thead><tbody>'+rows.map((r,i)=>'<tr>'+cols.map((c,j)=>'<td><input aria-label="'+esc(c)+'" data-row="'+i+'" data-col="'+j+'" value="'+esc(r[j])+'"></td>').join('')+'<td><button class="br-secondary" data-remove="'+i+'" aria-label="Remove row">×</button></td></tr>').join('')+'</tbody></table></div><button class="br-secondary" data-e="add">+ Add row</button>':'')+'</div><div class="br-preview-pane"><div class="br-preview-title">Live preview</div><div data-editor-preview></div><div class="br-export"><button class="br-primary" data-e="print">Print / Save PDF</button><button class="br-secondary" data-e="pdf">Download PDF</button><button class="br-secondary" data-e="png">PNG</button><button class="br-secondary" data-e="jpg">JPG</button>'+(trackers[kind]?'<button class="br-secondary" data-e="csv">CSV</button><button class="br-secondary" data-e="xlsx">Excel</button>':'')+(['html-signature','digital-card'].includes(kind)?'<button class="br-secondary" data-e="html">HTML</button><button class="br-secondary" data-e="copy-html">Copy signature / card</button>':'')+(kind==='email-responses'?'<button class="br-secondary" data-e="copy-text">Copy text</button>':'')+'</div><p data-export-status role="status"></p></div></div>';
  update();
 }
 const report=s=>{let el=root.querySelector('[data-export-status]');if(el)el.textContent=s};
 const html=()=>'<html><head><meta charset="utf-8"><title>'+esc(d.title)+'</title><style>body{margin:0}table{width:100%;border-collapse:collapse;font-size:12px}td,th{padding:9px;border-bottom:1px solid #dbe4f0;text-align:left}h1,h2{break-after:avoid}tr{break-inside:avoid}@page{margin:12mm}</style></head><body>'+content(kind,d,product)+'</body></html>';
 root.addEventListener('input',e=>{const t=e.target;if(t.dataset.f){d[t.dataset.f]=t.value;update();schedule()}else if(t.dataset.row!=null){let rows=financial(kind)?d.lines:d.rows;rows[Number(t.dataset.row)][Number(t.dataset.col)]=t.value;update();schedule()}});
 root.addEventListener('change',e=>{if(!e.target.matches('[data-logo]'))return;let f=e.target.files[0];if(!f)return;if(f.size>750000||!['image/png','image/jpeg','image/webp'].includes(f.type)){report('Choose a PNG, JPEG or WebP under 750 KB.');return}let r=new FileReader();r.onload=()=>{d.logo=r.result;update();schedule()};r.readAsDataURL(f)});
 root.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;let a=b.dataset.e;let rows=financial(kind)?d.lines:d.rows;
  if(b.dataset.remove!=null){if(rows.length>1){rows.splice(Number(b.dataset.remove),1);render();schedule()}return}
  if(a==='add'){rows.push(financial(kind)?['',1,0]:Array(trackers[kind].cols.length).fill(''));render();schedule();return}
  if(a==='remove-logo'){d.logo='';update();schedule();return}
  if(a==='back'){clearTimeout(timer);if(dirty)await save();closed=true;onClose();return}
  if(a==='save'){clearTimeout(timer);b.disabled=true;await save('saved');b.disabled=false;return}
  if(a==='print'){let w=window.open('','_blank');if(!w){report('Allow popups to print this document.');return}w.document.open();w.document.write(html());w.document.close();w.focus();setTimeout(()=>w.print(),300);return}
  if(a==='html'){download(html(),fileName(d)+'.html','text/html');return}
  if(a==='copy-text'){try{await navigator.clipboard.writeText('Subject: '+(d.subject||'')+'\n\n'+(d.body||'')+'\n\n'+d.business);report('Copied.')}catch(err){report('Could not copy: '+err.message)}return}
  if(a==='copy-html'){try{await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([content(kind,d,product)],{type:'text/html'}),'text/plain':new Blob([[d.person,d.role,d.business,d.email,d.phone,d.website].filter(Boolean).join('\n')],{type:'text/plain'})})]);report('Copied. Paste into your email signature settings.')}catch{report('Clipboard formatting is unavailable. Download the HTML instead.')}return}
  if(a==='csv'||a==='xlsx'){const t=trackers[kind],data=[[...t.cols,'Calculated'],...d.rows.map(r=>[...r,t.calc(r)])];if(a==='csv'){download(data.map(r=>r.map(csvCell).join(',')).join('\r\n'),fileName(d)+'.csv','text/csv');return}try{b.disabled=true;const XLSX=await import('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm');const w=XLSX.utils.book_new();XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet(data),'Records');XLSX.writeFile(w,fileName(d)+'.xlsx')}catch(err){report('Excel export unavailable. Download CSV instead.')}finally{b.disabled=false}return}
  if(['png','jpg','pdf'].includes(a)){try{b.disabled=true;report('Preparing download…');const {default:html2canvas}=await import('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/+esm');const canvas=await html2canvas(root.querySelector('.br-paper'),{scale:2,backgroundColor:'#ffffff'});if(a==='pdf'){const {jsPDF}=await import('https://cdn.jsdelivr.net/npm/jspdf@2.5.2/+esm');const pdf=new jsPDF({unit:'px',format:[canvas.width/2,canvas.height/2],orientation:canvas.width>canvas.height?'landscape':'portrait',hotfixes:['px_scaling']});pdf.addImage(canvas.toDataURL('image/png'),'PNG',0,0,canvas.width/2,canvas.height/2);pdf.save(fileName(d)+'.pdf')}else{canvas.toBlob(blob=>{if(blob)download(blob,fileName(d)+'.'+a,blob.type)},a==='jpg'?'image/jpeg':'image/png',0.95)}report('Download prepared.')}catch(err){report('Export failed. Use Print / Save PDF or try again.')}finally{b.disabled=false}}
 });
 render();
 return ()=>{if(!closed&&dirty){clearTimeout(timer);save()}closed=true};
}
export const resourceEditorKinds=Object.keys(fields).concat(Object.keys(trackers),['invoice','estimate','receipt']);
