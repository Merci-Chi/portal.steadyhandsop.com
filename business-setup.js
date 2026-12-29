import {supabase} from './supabase-client.js';
const root=document.getElementById("setup"),view=root.querySelector("#sh-window");
const names=["Business registration & filing assistance","Local city and county business licensing"];
const sections=["Agreements","Business","Location","Checks","Options","Contact","Review","Checkout"];
const yes=["Yes","No","Not sure"], status=["Not started","In progress","Done","Not sure"];

const params=new URL(location.href).searchParams;
const route=params.get('setup')||'registration';
const primary=Number(route.startsWith('licensing'));
const consult=route.endsWith('-consult');
const receiptId=params.get('receipt');
const AGENT_PRICE=90;
let canBuyAgent=false,started=false,pendingAttempt=null;
const states="Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|District of Columbia|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|American Samoa|Guam|Northern Mariana Islands|Puerto Rico|U.S. Virgin Islands".split("|");
let governmentPayment="Steady Hands handles approved fees";
let identityIntake="Arrange confidential intake if required";
const delegatedPayment="Authorize Steady Hands to use my card for government fees";
const AGREEMENT_VERSION="2026-12-18.1";
const WEBSITE_POLICY_VERSION="1.0 · Dec 18, 2026";
let agreementBackend=false, acceptance={privacy:false,terms:false,service:false,electronic:false,signature:"",signedAt:""};
const signatureValid=()=>acceptance.signature.trim().length>=2&&acceptance.signature.trim().length<=120&&!/[\r\n\x00-\x1f]/.test(acceptance.signature);
const agreementComplete=()=>acceptance.privacy&&acceptance.terms&&acceptance.service&&acceptance.electronic&&signatureValid();
const agreementCurrent=()=>agreementComplete()&&acceptance.signedAt&&Date.now()-Date.parse(acceptance.signedAt)<24*3600000;
const agreementCheckbox=(key,label)=>'<label class="opt interactive"><input type="checkbox" data-policy-key="'+key+'" '+(acceptance[key]?"checked":"")+' required><span>'+label+'&nbsp;<span aria-label="required" class="required-mark">*</span></span></label>';
const policyLink=(label,url)=>'<a href="'+url+'" target="_blank" rel="noopener noreferrer">'+label+' ↗</a>';
const completionPacket="<b>Your completed filing package</b>After the requested filings are completed, we’ll provide copies of filings and agency-issued documents we receive, payment receipts, and instructions for next steps and access to business or agency accounts we set up for you, where permitted. We’ll transfer account access through a secure process, not send passwords through ordinary email. Agency approval and document delivery times vary.";
let discountEnabled=false, discountDraft="", appliedDiscountCode="";
const livePayment="Use my card during a live filing appointment";
let userId, busy=false, step=0, nonce=crypto.randomUUID(), quoted=0;
let s={reg:!primary,local:!!primary,biz:"",entity:"Not sure",activity:"",owners:"Not sure",manager:"Not sure",start:"",state:"Nevada",address:"",city:"",zip:"",area:"Needs review",place:"Home",rights:"Other or unsure",mail:true,improve:"Not sure",visitors:"Not sure",industry:"Not sure — help me identify my category",health:"Not sure",board:"Not sure",goods:"Not sure",employees:"Not sure",dba:"Not sure",ein:"Not sure",tax:"Not sure",formed:"Not sure",license:"Not sure",permit:"Not sure",agent:false,reserve:false,method:"Email",contact:"",email:"",phone:"",best:"Any time",scope:"",agree:false,level:"Not sure",hasAgent:"Not sure",locDoc:"Not sure",ffn:"Not sure"};
const esc=x=>String(x??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const icon=name=>name==='arrow-right'?'→':name==='arrow-left'?'←':name==='check'?'✓':'';
const btn=(title,action,style="")=>'<button type="button" class="interactive '+style+'" data-go="'+action+'">'+title+'</button>';
const requiredField=k=>["contact","email","method","agree"].includes(k)||(k==="phone"&&s.method!=="Email")||(!consult&&(["biz","activity","entity","state","place"].includes(k)||(k==="trade"&&s.dba==="Yes")||(["address","city","zip"].includes(k)&&s.place!=="Still looking")||(k==="mailTo"&&s.place!=="Still looking"&&!s.mail)));
const fieldTitle=(k,title)=>'<span class="field-title">'+title+(requiredField(k)?'&nbsp;<span aria-label="required" class="required-mark">*</span>':'')+'</span>';
const fieldAttributes={
 address:'autocomplete="address-line1" maxlength="180" aria-describedby="address-help"',
 city:'autocomplete="address-level2" maxlength="100"',
 zip:'autocomplete="postal-code" inputmode="numeric"',
 phone:'autocomplete="tel" inputmode="numeric"',
 email:'autocomplete="email" maxlength="254" autocapitalize="none"',
 contact:'autocomplete="name" maxlength="120"'
};
const input=(k,title,placeholder="",type="text")=>'<label class="field">'+fieldTitle(k,title)+'<input '+(fieldAttributes[k]||'autocomplete="off" maxlength="600"')+' spellcheck="false" data-key="'+k+'" type="'+type+'" value="'+esc(s[k])+'" placeholder="'+esc(placeholder)+'"></label>';
const area=(k,title,placeholder="")=>'<label class="field">'+fieldTitle(k,title)+'<textarea rows="2" maxlength="1200" spellcheck="false" autocomplete="off" data-key="'+k+'" placeholder="'+esc(placeholder)+'">'+esc(s[k])+'</textarea></label>';
const select=(k,title,choices)=>'<label class="field">'+fieldTitle(k,title)+'<select class="interactive" '+(k==="state"?'autocomplete="address-level1"':"")+' data-key="'+k+'">'+choices.map(v=>'<option '+(s[k]===v?"selected":"")+'>'+esc(v)+'</option>').join("")+'</select></label>';
const check=(k,title,hint="")=>'<label class="opt interactive"><input class="interactive" type="checkbox" data-key="'+k+'" '+(s[k]?"checked":"")+'><span>'+fieldTitle(k,title)+(hint?'<small>'+hint+'</small>':"")+'</span></label>';
const note=body=>'<div class="note stack tight">'+body+'</div>',grid=(a,b)=>'<div class="grid">'+a+b+'</div>',details=(title,body)=>'<details><summary class="interactive">'+title+'</summary><div class="stack">'+body+'</div></details>';
const row=(a,b,c="")=>'<div class="row '+c+'"><span>'+a+'</span><span>'+b+'</span></div>', line='<div class="line"></div>',money=n=>"$"+n;
const sub=t=>'<p class="small">'+t+'</p>',title=t=>'<h2>'+t+'</h2>',head=(a,b)=>'<div class="stack tight">'+title(a)+sub(b)+'</div>';
const pair=(a,b)=>'<div class="spread">'+a+b+'</div>';
const done=t=>'<div class="stack center tight"><div class="circle">'+icon("check")+'</div>'+title(t)+'</div>';
const price=t=>'<div class="price">'+t+'</div>';
function contact(){return input("contact","Your full name")+select("method","Best way to reach you",["Email","Text message","Phone call"])+grid(input("email","Email for updates","name@example.com","email"),input("phone","Phone number","+1(702)555-0123","tel"))+select("best","Best time to reach you",["Mornings","Afternoons","Evenings","Any time"])}
function formatZip(raw){
 const d=String(raw).replace(/\D/g,"").slice(0,9);
 return d.length>5?d.slice(0,5)+"-"+d.slice(5):d;
}
function formatPhone(raw){
 const str=String(raw),typed=str.replace(/\D/g,"");
 if(!typed)return "";
 let d=typed;
 if(!str.trim().startsWith("+")&&(d.length===10||d.length<11&&!d.startsWith("1")))d="1"+d;
 d=d.slice(0,13);
 if(d.length===1)return "+"+d;
 const split=Math.max(1,d.length-10),cc=d.slice(0,split),n=d.slice(split);
 return "+"+cc+"("+n.slice(0,3)+(n.length>3?")"+n.slice(3,6):"")+(n.length>6?"-"+n.slice(6):"");
}
const validZip=v=>/^\d{5}(?:-\d{4})?$/.test(v||"");
const validPhone=v=>/^\+[1-9]\d{0,2}\(\d{3}\)\d{3}-\d{4}$/.test(v||"");
function validEmail(v){
 if(typeof v!=="string"||v.length>254)return false;
 const [local,...parts]=v.split("@");
 if(parts.length!==1||!local||local.length>64||local.startsWith(".")||local.endsWith(".")||local.includes("..")||!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local))return false;
 const labels=parts[0].split(".");
 return labels.length>=2&&labels.every(x=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(x))&&/^[a-z]{2,63}$/i.test(labels.at(-1));
}
const poBox=v=>/\b(?:p\s*\.?\s*o\s*\.?\s*box|post\s+office\s+box|pmb|private\s+mailbox)\b/i.test(v||"");
const agentEligible=()=>s.state==="Nevada"&&["LLC","Corporation","Nonprofit corporation"].includes(s.entity);
function agentOffer(){
 if(!agentEligible())return "";
 return '<div class="block stack tight"><h3>Want a registered agent? · $90/year</h3>'+sub("A registered agent receives legal documents and official state notices for your business. Using an agent’s address for the registered-agent listing can help keep unexpected legal notices away from your home; other filing records may still be public.")+select("hasAgent","Do you already have a registered agent?",yes)+(s.hasAgent==="Yes"?sub("You can keep your existing registered agent."):canBuyAgent?check("agent","Yes, add the registered agent · $90/year","Optional. First year is included at checkout; renewal is billed separately. We’ll confirm eligibility before filing."):note("Registered agent checkout is temporarily unavailable. We can discuss this optional service during review."))+sub("A registered agent does not replace your physical business address or provide general business mail forwarding. You can act as your own agent if eligible.")+'</div>';
}
function addressFields(){
 return '<div class="stack tight">'+input("address","Physical street address","Street number, name and unit")+'<p id="address-help" class="small">Enter your physical address, including your apartment or suite number if applicable. Your browser’s saved-address autofill may also help.</p></div>'+grid(input("city","City",""),input("zip","ZIP code","00000-0000"));
}
function localEligible(){
 const city=s.city.trim().toLowerCase().replace(/\s+/g," ");
 return s.state==="Nevada"&&s.place!=="Still looking"&&/^89[01]\d{2}(?:-\d{4})?$/.test(s.zip.trim())&&["las vegas","north las vegas","henderson","summerlin","summerlin south","enterprise","spring valley","paradise","winchester","sunrise manor","whitney","southern highlands","mountains edge","mountain's edge","anthem","green valley"].includes(city);
}
function render(){
 if(!agentEligible()||!canBuyAgent||s.hasAgent!=="No")s.agent=false;
const nv=s.state==="Nevada",llc=s.entity==="LLC",newLLC=nv&&llc&&s.formed==="Not started",county=nv&&s.area==="Unincorporated Clark County"&&s.place!=="Still looking"&&s.address.trim()!=="";
const agent=canBuyAgent&&agentEligible()&&s.hasAgent==="No";
if(!s.local){discountDraft="";appliedDiscountCode="";}
const discount=s.local&&appliedDiscountCode?10:0;
const extra=agent&&s.agent?AGENT_PRICE:0,base=(s.reg?50:0)+(s.local?35:0),due=base+extra-discount;
const filing=newLLC&&s.reg,countyMin=false,loc=countyMin&&s.local;
const dba=county&&s.dba==="Yes"&&s.ffn==="Not started",sales=nv&&s.goods==="Yes"&&s.permit==="Not started",reserve=filing&&s.reserve;
const gov=(filing?225:0)+(nv&&llc&&s.reg&&s.license==="Not started"?200:0)+(s.local&&county?45:0)+(loc?25:0)+(dba?25:0)+(sales?15:0)+(reserve?25:0);
const renew=(nv&&llc&&s.reg?350:0)+(loc?50:0)+extra;
const regulated=/^(23|53|62|81) —/.test(s.industry);
const service=(s.reg&&s.local?"Registration & local licensing":names[s.local?1:0]);
const priceRows=(s.reg?row("Registration assistance","$50"):"")+(s.local?row("One local application","$35"):"")+(extra?row("Registered agent · first year","$90"):"")+(discount?row("Local licensing discount","−$10","ok"):"");
const countyCardFee=Math.round(((s.local&&county?45:0)+(loc?25:0))*2.65)/100;
function fees(){
let fees="";
if(filing)fees+=row("Articles of Organization","$75")+row("Initial list of managers or members","$150");
if(nv&&llc&&s.reg&&s.license==="Not started")fees+=row("State business license","$200");
if(s.reg&&(!nv||!llc||[s.formed,s.license].some(x=>["In progress","Not sure"].includes(x))))fees+=row("State filing fees","To confirm");
if(s.local&&county) fees+=row("County application · nonrefundable","$45");
if(s.local)fees+=row(loc?"Local license · first 6 months":"Local license",loc?"$25 minimum":"To confirm");
if(dba)fees+=row("Clark County DBA","$25");
if(sales)fees+=row("Sales tax permit · one location","$15");
if(reserve)fees+=row("Name reservation","$25");
const unknown=(s.local&&!loc)||(s.reg&&(!nv||!llc||[s.formed,s.license].some(x=>["In progress","Not sure"].includes(x))))||(s.dba==="Yes"&&!county);
if(s.local&&county)fees+=row("Estimated county card convenience fee","$"+countyCardFee.toFixed(2)+(loc?"":" + TBD"));
const renewDetails=(nv&&llc&&s.reg?row("Annual list","$150")+row("State license","$200"):"")+(loc?row("Local minimum · $25 twice a year","$50"):"")+(extra?row("Agent service","$90"):"");
return '<div class="block stack tight">'+pair('<h3>Government fees · separate</h3>','<b>'+(gov?"$"+(gov+countyCardFee).toFixed(2)+(unknown?" + TBD":""):unknown?"To confirm":"Review")+'</b>')+sub(county?"Unincorporated Clark County · estimate":"We’ll confirm fees for your location and business type.")+fees+(loc?sub("Assumes the minimum gross-revenue tier. Another local payment may fall in the first year."):"")+sub("Clark County charges a 2.65% convenience fee for online credit and debit card payments. We’ll verify your category, fees and permits before collecting government funds. Insurance and other permits are excluded.")+'</div>'+(renewDetails?details("Renewal budget · "+money(renew)+(unknown?" + other fees":"")+" per year",renewDetails+row("Monthly set-aside for these items","$"+(renew/12).toFixed(2))+sub("For the services and fees shown, assuming no rate changes. Additional permits and later DBA renewals are separate.")):"");
}
quoted=due*100;
let h="",body="",footer="",rail="";
if(!consult&&started&&typeof step==="number"){
 rail='<nav class="navrail" aria-label="Questionnaire steps">'+sections.map((name,i)=>'<button type="button" class="interactive '+(step===i?"active":"")+'" data-go="'+i+'" '+(step===i?'aria-current="step"':'')+'><span class="step-number">'+(i+1)+'</span><span>'+name+'</span></button>').join("")+'</nav>';
}
if(step===0){
 h="Privacy, security & agreements";
 body=head(names[primary],consult?"Consultation request · No payment required":"Private business setup · Government fees separate")+
 note("<b>How we protect your information</b>We use HTTPS, a signed-in client portal and restricted account access. Only authorized personnel and service providers with a business need may use your information for your requested service. Answers remain in this tab until submitted. Your address is entered manually; we do not send it to an address lookup provider. We do not publish your questionnaire answers; approved government filings may become public records. No electronic system is completely secure.")+
 note("<b>PCI DSS and payment security</b>Payments for Steady Hands services are processed separately by Square, which maintains PCI certification for its payment platform. This questionnaire does not collect or store full card numbers or card security codes. We receive payment references and status for reconciliation. Do not enter Social Security numbers, passwords, or payment credentials here or send them by ordinary email or text. If sensitive identification is required, we will arrange the appropriate secure process.")+
 '<div class="block stack tight"><h3>Review and acknowledge</h3>'+
 sub(policyLink("Privacy Policy", "https://steadyhandsop.com/privacy-policy.html#website")+" · "+WEBSITE_POLICY_VERSION)+
 sub(policyLink("Terms & Conditions","https://steadyhandsop.com/terms-and-conditions.html#website")+" · "+WEBSITE_POLICY_VERSION)+
 sub(policyLink("Square Privacy Notice","https://squareup.com/us/en/legal/general/privacy-no-account"))+
 agreementCheckbox("privacy","I have read and acknowledge the Privacy Policy and understand how my information is used.")+
 agreementCheckbox("terms","I have read and agree to the Terms &amp; Conditions.")+
 agreementCheckbox("service",consult?"I understand this consultation does not authorize any purchase, agency filing or payment.":"I understand filing assistance is separate from government fees, agency approval is not guaranteed, and each filing or additional charge requires my approval.")+
 agreementCheckbox("electronic","I consent to electronic records and intend my typed name to be my electronic signature.")+
 '<label class="field"><span class="field-title">Electronic signature · full legal name&nbsp;<span aria-label="required" class="required-mark">*</span></span><input data-policy-signature type="text" maxlength="120" autocomplete="name" value="'+esc(acceptance.signature)+'" placeholder="First and last name"></label>'+
 sub("Your acknowledgments and signature are included with your submitted request. You may close this page without submitting.")+'</div>'+
 '<button type="button" class="interactive solid" data-go="begin" '+(agreementComplete()?"":"disabled")+'>'+ (consult?"Sign and start consultation":"Sign and start questionnaire")+'</button>';
}else if(step==="consult"){
 h="Request a consultation";
 body=sub(names[primary])+area("scope","What would you like help with? (optional)","Leave out sensitive numbers.")+contact()+sub("We’ll contact you to arrange a time. No checkout required.");
 footer=[0,"Send private request","send"];
}else if(step==="sent"){
 h="Request received";body=done("We’ll be in touch")+sub("Your private consultation request has been received. No payment is required.")+btn("Return to portal","exit","solid");

}else if(step>=1&&step<=6){

 footer=[step-1,step===5?"Review pricing":step===6?"Continue to checkout":"Continue",step+1];
 if(step===1){
 h="Tell us about your business";
 body=grid(input("biz","Business name or first choice"),select("entity","Business type",["LLC","Sole proprietorship","Partnership","Corporation","Nonprofit corporation","Not sure"]))+grid(select("industry","Business industry (NAICS)",["11 — Agriculture, Forestry, Fishing and Hunting","21 — Mining, Quarrying, and Oil and Gas Extraction","22 — Utilities","23 — Construction","31–33 — Manufacturing","42 — Wholesale Trade","44–45 — Retail Trade","48–49 — Transportation and Warehousing","51 — Information","52 — Finance and Insurance","53 — Real Estate and Rental and Leasing","54 — Professional, Scientific, and Technical Services","55 — Management of Companies and Enterprises","56 — Administrative and Support and Waste Management and Remediation Services","61 — Educational Services","62 — Health Care and Social Assistance","71 — Arts, Entertainment, and Recreation","72 — Accommodation and Food Services","81 — Other Services (except Public Administration)","92 — Public Administration","Not sure — help me identify my category"]),input("start","Opening date (if known)","","date"))+area("activity",s.industry.startsWith("Not sure")?"Describe the services or products you offer so we can identify your category":"What do you sell or do for customers?","Example — lawn mowing, irrigation repairs and landscape maintenance.")+sub("We’ll confirm your specific six-digit NAICS code and licensing category before filing.")+(llc?grid(select("owners","How many owners?",["One","Two or more","Not sure"]),select("manager","Who will manage the LLC?",["Owner-managed","A separate manager","Not sure"])):"")+select("dba","Will you use a different name with customers?",yes)+(s.dba==="Yes"?grid(input("trade","Public name (DBA)","Example — Silver Sage"),select("ffn","DBA filing",status)):"")+sub("DBA means “doing business as.” You can add one later if you decide to use a different name. Check filing requirements before using it.");
 }
 if(step===2){
 h="Where will you work?";
 body=note("<b>Why we ask</b>We use your street address to check which city or county issues your license and whether zoning allows your work. A Las Vegas mailing address can fall outside city limits.")+grid(select("state","State",states),select("place","Business location",["Home","Commercial space","Mobile or online","Still looking"]))+(s.place!=="Still looking"?addressFields()+sub("Use your actual work base, even for mobile or online work. Clark County doesn’t accept a P.O. box or mailbox as a business location.")+check("mail","My mailing address is the same")+(s.mail?"":input("mailTo","Where should we send business mail?"))+(nv?select("area","Which jurisdiction covers the address?",["Unincorporated Clark County","City of Las Vegas","North Las Vegas","Henderson","Elsewhere in Nevada","Needs review"])+sub("Choose Needs review if unsure. We’ll verify the address and zoning before filing."):"")+grid(select("rights","Do you own or rent?",["I own it","I rent it","Other or unsure"]),select("visitors","Will customers visit?",yes))+(s.rights==="I rent it"?input("landlord","Landlord or property manager","Name, if known"):"")+details("Location documents & renovations",select("locDoc","Can you show permission to use this location?",["I have proof","I need help","Not sure"])+select("improve","Is any construction unfinished?",yes)+sub("We’ll request any lease or supporting documents securely before filing.")):note("You can continue planning. We’ll need an eligible physical location before submitting a local application."))+agentOffer();
 }
 if(step===3){
 h="What have you already done?";
 body=sub("Choose “Done” for steps you’ve handled. We’ll review anything you’re unsure about.")+(s.entity!=="Sole proprietorship"?grid(select("formed","Business registration",status),select("license",nv?"Nevada State Business License":"State license",status)):select("license","State license",status))+grid(select("tax",nv?"Nevada tax registration":"State tax registration",status),select("ein","Do you have an EIN?",yes))+sub("A filing may require an EIN or an individual tax ID. Don’t enter any tax ID numbers here. We’ll explain secure next steps if needed.")+grid(select("goods","Will you sell physical goods?",yes),select("employees","Will you have employees?",yes))+(s.goods==="Yes"?select("permit","Sales tax permit",status):"")+grid(select("health","Do you need a health permit?",yes),select("board","Do you need a professional license?",yes))+sub("Food, pools and spas may need health review. Medical, cosmetology, construction and real estate work can require board approval.")+((s.health==="Yes"||/^(72|71|81) —/.test(s.industry))?select("healthStatus","Health permit or application",["Not sure",...status.slice(0,3)]):"")+((regulated||s.board==="Yes")?select("boardStatus","Professional board approval",["Not sure",...status.slice(0,3)]):"")+(county?select("level","Estimated sales in six months",["$0–$12,000","Over $12,000","Not sure"])+sub("Some county license fees depend on gross sales. We’ll confirm the correct fee schedule."):"");
 }
 if(step===4){
 h="Choose what you’d like us to handle";
 body=check("reg","Business registration · $50","One business. We’ll review your state filing details and help prepare your paperwork.")+check("local","Local licensing · $35","One city or county application in the greater Las Vegas Valley. Includes checking jurisdiction, zoning and license category.")+(!localEligible()&&s.local?note("<b>Confirm your eligible physical location</b>Local assistance is limited to the greater Las Vegas Valley. Complete or correct your address before payment, or uncheck local licensing."):"")+(extra?note(row("Registered agent · first year","$90")+btn("Edit registered agent",2,"link")):"")+(filing?check("reserve","Reserve my name before filing · $25","Optional Nevada fee, paid separately. Skip this if you’re ready to file right away."):"")+note(row("Steady Hands total today",money(due),"total")+sub("Government fees are estimated separately on the review screen."))+(s.local&&s.license!=="Done"&&!s.reg?sub("You can handle the state steps yourself. We’ll check that prerequisites are in place before submitting the local application."):"");
 }
 if(step===5){
 h="How can we reach you?";
 body=head("Your contact details","We’ll use these to request anything missing and share filing updates.")+contact()+area("notes","Anything else we should know? (optional)","No tax IDs, passwords or payment information.")+note("<b>What happens next?</b>We’ll review your answers, confirm fees and request any documents or signatures securely. Once you approve, we’ll submit where authorized or guide you through any steps you must complete yourself.");
 }
 if(step===6){
 h="Review your order";
 body=pair('<div class="wrap"><h3>'+esc(s.biz||"Business name pending")+'</h3>'+sub(esc(s.entity)+" · "+esc(s.state)+(nv&&s.place!=="Still looking"?" · "+esc(s.area):""))+'</div>',btn("Edit",1,"link"))+
 details("Review your answers",'<div class="wrap">'+esc(s.activity)+'</div>'+row("Operating location",s.place==="Still looking"?"Pending":esc(s.address)+", "+esc(s.city)+" "+esc(s.zip))+row("DBA",s.dba==="Yes"?esc(s.trade||"Pending"):s.dba)+row("State license",s.license)+row("Tax registration",s.tax)+row("EIN on hand",s.ein)+row("Health permit needed",s.health)+row("Professional license needed",s.board)+row("Contact",esc(s.contact))+row(esc(s.method),esc(s.method==="Email"?s.email:s.phone))+pair(btn("Edit location",2,"link"),btn("Edit contact",5,"link")))+note(pair("<h3>Steady Hands</h3>",btn("Edit services",4,"link"))+priceRows+line+row("Due today",money(due),"total"))+fees()+details("What happens after checkout?",sub("We’ll confirm the details and ask you to approve the final documents and agency charges. We’ll let you know whether to expect an email, portal update or mailed copy. Your agent forwards legal notices served on the business.")+(s.local&&county?sub("Clark County asks for submission within 30 days of opening, with construction and tenant improvements complete. If you’re already open, tell us right away."):""));
 }

}else if(step===7){
 h="Checkout";
 const discountBlock=discountEnabled&&s.local? (appliedDiscountCode?pair(sub("Discount applied · Save $10"),btn("Remove discount","remove-discount","link")): '<label class="field"><span class="field-title">Discount code (optional)</span><input data-discount-code autocomplete="off" spellcheck="false" maxlength="128" placeholder="Enter code" value="'+esc(discountDraft)+'"></label>'+btn("Apply code","apply-discount","link")):"";
 body=head("Order summary",service)+priceRows+discountBlock+line+row("Service fees due today",money(due)+".00","total")+
 '<label class="field"><span class="field-title">Government filing payments&nbsp;<span aria-label="required" class="required-mark">*</span></span><select data-government-payment><option '+(governmentPayment==="Steady Hands handles approved fees"?"selected":"")+'>Steady Hands handles approved fees</option><option '+(governmentPayment==="I pay agencies directly"?"selected":"")+'>I pay agencies directly</option><option '+(governmentPayment===livePayment?"selected":"")+'>'+livePayment+'</option><option '+(governmentPayment===delegatedPayment?"selected":"")+'>'+delegatedPayment+'</option></select></label>'+fees()+
 note(governmentPayment==="Steady Hands handles approved fees"?"We will confirm the exact government fees and request a separate secure Square payment for your approval before filing. We pay agencies using our business card. Unused funds will be reconciled and refunded.":governmentPayment===livePayment?"We will confirm the exact government fees and arrange a live filing appointment. You enter your own card details on the agency’s payment page; we do not retain your card number, expiry or security code.":governmentPayment===delegatedPayment?"You are requesting that Steady Hands use your own card for government fees. We will confirm the agency, exact charge and your separate authorization first. Secure card collection is not enabled in this questionnaire; we will arrange a permitted, secure payment process before any agency charge.":"You will pay government agencies directly using your own account where required. We will guide you through payment.")+
 sub("Government fees are separate."+(extra?" The first year of agent service is included. Renewal is $90 per year, billed separately. No automatic renewal.":""))+
 '<div class="block stack tight"><h3>Private &amp; sensitive information</h3>'+note("<b>Please read before sharing any private information</b>Government filings may require your Social Security number (SSN) or identity documents. These details are sensitive and will be requested only if required for your filing. Do not enter SSNs, full card numbers, expiration dates or security codes in this questionnaire, email or text. Secure collection is not yet enabled here.")+'<label class="field"><span class="field-title">Social Security number / identity intake</span><select data-identity-intake>'+["Arrange confidential intake if required","I will provide required identity information directly to the agency","Not sure — discuss with Steady Hands"].map(v=>'<option '+(identityIntake===v?"selected":"")+'>'+esc(v)+'</option>').join("")+'</select></label>'+sub("Your preference is saved with your request, not your actual SSN.")+'</div>'+
 note("<b>Pay securely with Square</b>We save your private request when you continue. Enter payment information for Steady Hands services only on Square.")+
 note(completionPacket)+details("Service terms",sub("You are purchasing filing assistance. We’ll confirm fees and obtain any agreements, signatures and approval before filing. Only the agency can approve an application. This payment does not authorize submission to an agency."))+
 check("agree",governmentPayment==="Steady Hands handles approved fees"?"I understand the sensitive information notice and request Steady Hands to handle government payments after I approve the final fees. Today’s payment covers services only.":governmentPayment===livePayment?"I understand the sensitive information notice and request assistance while I pay government fees using my own card on the agency’s payment page. Today’s payment covers services only.":governmentPayment===delegatedPayment?"I understand the sensitive information notice and request that Steady Hands arrange to use my card for approved government fees. I will separately authorize the specific charge before payment. Today’s payment covers services only.":"I understand the sensitive information notice and am responsible for paying government fees separately.");
 footer=[6,"Continue to Square · "+money(due),"pay"];
}
if(step===6||step===7){
 const issue=validate();
 if(issue)body=note("<b>Before payment</b>"+esc(issue[1])+btn("Complete required information",issue[0],"link"))+body;
}
shell(h,rail+body,footer);
}
function shell(h,body,footer){
 view.innerHTML='<div class="panel"><div class="top"><h1 tabindex="-1">'+h+'</h1>'+btn("Close","exit","link")+'</div><div class="pad stack">'+body+'</div><div class="alert" role="alert" hidden></div>'+(footer?'<div class="bottom">'+btn("← Back",footer[0])+btn(footer[1],footer[2],"solid")+'</div>':"")+'</div>';
}
function error(message){const out=view.querySelector(".alert");if(out){out.textContent=message;out.hidden=false;out.scrollIntoView({block:"nearest"})}}
function unavailable(){
 shell("Private setup is unavailable",sub("We couldn’t connect to private intake. No answers are being collected here. Please try again later.")+btn("Try again","reload","solid"));
}
function login(){
 const target=new URL('./login.html',location.href);
 target.searchParams.set('setup',route);
 if(route==='receipt'&&receiptId)target.searchParams.set('receipt',receiptId);
 location.replace(target.href);
}
function clearPrivate(){
 pendingAttempt=null;discountDraft="";appliedDiscountCode="";identityIntake="Arrange confidential intake if required";governmentPayment="Steady Hands handles approved fees";acceptance={privacy:false,terms:false,service:false,electronic:false,signature:"",signedAt:""};
 s={};view.replaceChildren();
}
window.addEventListener('pagehide',clearPrivate);
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
function checkAccount(session){
 if(userId&&session?.user?.id!==userId){clearPrivate();location.reload();return false}
 return true;
}
supabase.auth.onAuthStateChange((event,session)=>{
 if(event==='SIGNED_OUT'||event==='SIGNED_IN')checkAccount(session);
});
function requestError(code){
 const err=new Error("request");err.requestCode=code;return err;
}
const requestMessages={
 SESSION_REQUIRED:"Your private session has expired. Sign in again before submitting.",
 INPUT_INVALID:"Some questionnaire details did not pass validation. Check the required information.",
 AGREEMENT_REQUIRED:"Please review and sign the current policy acknowledgments again.",
 DISCOUNT_INVALID:"The discount code is invalid or no longer available. Remove it or apply a valid code.",
 PRICE_MISMATCH:"The total no longer matches the server’s pricing. Review the services and discount.",
 STORAGE_CONSTRAINT:"The database rejected the order total or another order requirement. Please contact Steady Hands before paying.",
 STORAGE_UNAVAILABLE:"The private request could not be saved. Please try the same request again.",
 SQUARE_NOT_CONFIGURED:"Secure checkout is not configured. Contact Steady Hands for help.",
 SQUARE_AUTH:"Square rejected the service’s payment credentials. Contact Steady Hands before paying.",
 SQUARE_REJECTED:"Square could not create the checkout. Please retry the same request or contact Steady Hands.",
 SQUARE_UNAVAILABLE:"Square is temporarily unavailable. Please retry the same request.",
 ORDER_CONFLICT:"An order already exists for this request. Check the existing payment before continuing.",
 ORDER_NOT_FOUND:"No saved order was found for this reference. You can retry the same request.",
 REQUEST_RATE_LIMIT:"Too many requests. Please wait before trying again.",
 HTTP_400:"The server rejected the submitted details. Please check the required information.",
 HTTP_401:"Your private session has expired. Sign in again.",
 HTTP_403:"The server denied this request.",
 HTTP_404:"No matching request was found.",
 HTTP_409:"The request conflicts with an existing order or pricing.",
 HTTP_429:"Too many requests. Please wait and try again.",
 HTTP_503:"Private intake or checkout is temporarily unavailable.",
 CONNECTION:"The server could not confirm the request. Check your connection."
};
function requestMessage(err){
 const code=err?.requestCode||"CONNECTION";
 return (requestMessages[code]||"The request could not be confirmed.")+" ("+code+")";
}
async function request(action,params={}){
 const {data:{session}}=await supabase.auth.getSession();
 if(!session||!checkAccount(session))throw requestError("SESSION_REQUIRED");
 const {data,error}=await supabase.functions.invoke('business-setup',{
  headers:{Authorization:'Bearer '+session.access_token},
  body:{action,...params}
 });
 if(error||!data?.ok){
  if(error?.name==='FunctionsFetchError'||Number(error?.context?.status)>=500)void window.SHSupport?.reportFailure(action==='pay'||action==='verify'?'payment':'form');
  let code=data?.requestCode,status=error?.context?.status;
  if(!code&&typeof error?.context?.json==="function"){try{code=(await error.context.json())?.requestCode}catch{}}
  throw requestError(typeof code==="string"&&/^[A-Z0-9_]{1,80}$/.test(code)?code:Number.isInteger(status)?"HTTP_"+status:"CONNECTION");
 }
 return data;
}
function square(url){
 const target=new URL(url);
 if(target.protocol!=='https:'||!/(^|\.)(square\.link|squareup\.com|squareupsandbox\.com)$/.test(target.hostname))throw Error('checkout');
 location.assign(target.href);
}
function receipt(data){
 if(!data.paid){
  shell("Waiting for payment confirmation",note("Please don’t pay twice. If you’ve already paid, check again in a moment. Save this page to return to your order.")+
  btn("Check payment","verify","solid")+(data.url?btn("Return to existing Square checkout","resume"):""));return;
 }
 const addon=data.kind==='ein';
 shell("Order complete",done("Payment confirmed")+row(addon?"EIN assistance":"Business setup services",money(data.amount/100),"total")+
 (addon?sub("Your $10 customer discount was applied."):"")+
 note("<b>What happens next?</b>We’ll review your details and contact you about any documents, signatures and government fees. Your order is paid. Applications still need review and approval.")+note(completionPacket)+
 (!addon&&data.offer?'<div class="block stack"><div class="eyebrow">Customer discount · Save $10</div>'+title("Need help with your EIN?")+
 sub("We can help you prepare your federal tax ID application. Applying directly with the IRS is free.")+
 row("EIN assistance","<s>$35</s> &nbsp;$25 one time")+btn("Review EIN assistance","offer","solid")+btn("No thanks, I’m ready","next","link")+'</div>':btn("View next steps","next","solid"))+
 details("Payment receipt",row("Order reference",esc(data.id))+row("Paid through Square",money(data.amount/100))+sub("This receipt excludes government charges.")));
}
function validate(){
 if(!agreementCurrent())return [0,"Please review the policies and sign the acknowledgments before submitting."];
 if(!s.reg&&!s.local)return [4,"Choose at least one service."];
 if(!consult){
  if(!s.biz.trim()||!s.activity.trim())return [1,"Add a business name and a short description."];
  if(s.dba==="Yes"&&!s.trade?.trim())return [1,"Enter the name you’ll use with customers."];
  if(!states.includes(s.state))return [2,"Select the state where you work."];
  if(s.place!=="Still looking"&&(!s.address.trim()||poBox(s.address)||!s.city.trim()||!validZip(s.zip)||(!s.mail&&!s.mailTo?.trim())))return [2,"Enter a physical street address, city and a valid 5- or 9-digit ZIP code. Complete your separate mailing address if applicable."];
  if(s.local&&!localEligible())return [2,"Local licensing is limited to eligible Las Vegas Valley addresses. Check the location or deselect local licensing in Options."];
 }
 if(!s.contact.trim()||!validEmail(s.email.trim())||(s.method!=="Email"&&!s.phone)||s.phone&&!validPhone(s.phone))return [consult?"consult":5,"Enter your name, a valid email and a complete phone number if provided or required."];
}
function fields(){
 const result=consult?Object.fromEntries(['reg','local','contact','email','method','phone','scope','best'].map(k=>[k,s[k]])):{...s};
 const agreementLog="Electronic signature: "+acceptance.signature.trim()+"; accepted "+acceptance.signedAt+"; privacy v1.0 acknowledged; terms v1.0 accepted; service disclosure and electronic records accepted; agreement "+AGREEMENT_VERSION+".\n";
 if(!agreementBackend&&consult)result.scope=(agreementLog+(result.scope||"")).slice(0,1200);
 if(!consult){
  delete result.scope;
  result.notes=(!agreementBackend?agreementLog:"")+"Government payment preference: "+governmentPayment+".\n"+"Confidential identity intake preference: "+identityIntake+".\n"+(governmentPayment===delegatedPayment?"Separate agency charge approval and secure card-handling arrangement required before payment.\n":"")+(result.notes||"");
  result.notes=result.notes.slice(0,1200);
  if(s.dba!=="Yes"){delete result.trade;delete result.ffn}
  if(s.mail)delete result.mailTo;
  if(s.rights!=="I rent it")delete result.landlord;
  if(s.place==="Still looking")for(const k of ['address','city','zip','area','rights','mailTo','landlord','locDoc','visitors','improve','mail'])delete result[k];
  if(s.state==="Nevada")delete result.other;else{delete result.area;result.other=s.state;result.state="Another state"}
  if(s.entity!=="LLC"){delete result.owners;delete result.manager}
  if(s.goods!=="Yes")delete result.permit;
 }
 return result;
}
function updateAgreementGate(){const b=view.querySelector('[data-go="begin"]');if(b)b.disabled=!agreementComplete()}
view.addEventListener("input",e=>{
 if(!busy&&e.target.matches("[data-policy-signature]")){acceptance.signature=e.target.value;acceptance.signedAt="";updateAgreementGate();return;}
 if(!busy&&e.target.matches("[data-policy-key]")){const key=e.target.dataset.policyKey;if(["privacy","terms","service","electronic"].includes(key)){acceptance[key]=e.target.checked;acceptance.signedAt="";updateAgreementGate();}return;}
 if(e.target.matches("[data-discount-code]")&&!busy){discountDraft=e.target.value;return}
 const el=e.target,k=el.dataset.key;if(!k||busy)return;
 if(k==="phone"||k==="zip"){
  const raw=el.value,formatted=k==="phone"?formatPhone(raw):formatZip(raw);
  if(raw!==formatted){
   const position=el.selectionStart,atEnd=position===null||position===raw.length;
   const left=raw.slice(0,position??raw.length).replace(/\D/g,"").length;
   el.value=formatted;
   if(!atEnd){let j=0,count=0;while(j<formatted.length&&count<left){if(/\d/.test(formatted[j]))count++;j++}try{el.setSelectionRange(j,j)}catch{}}
  }
 }
 s[k]=el.type==="checkbox"?el.checked:el.value;
 if(k==="agent"&&s.agent)s.hasAgent="No";
 if(["address","city","zip","state","place"].includes(k))s.area="Needs review";
 if(k==="industry"){s.healthStatus="Not sure";s.boardStatus="Not sure"}
 if(k!=="agree"){s.agree=false;nonce=crypto.randomUUID()}
});
view.addEventListener("change",e=>{
 if(e.target.matches("[data-government-payment]")&&!busy){governmentPayment=e.target.value;s.agree=false;nonce=crypto.randomUUID();render();return;}
 if(e.target.matches("[data-identity-intake]")&&!busy){identityIntake=e.target.value;s.agree=false;nonce=crypto.randomUUID();render();return;}
 const el=e.target,k=el.dataset.key;if(!k||busy)return;
 if(["hasAgent","state","entity"].includes(k))s.agent=false;
 if(k==="state"||k==="entity")s.hasAgent="Not sure";
 if(["formed","reg","state","entity"].includes(k))s.reserve=false;
 if(["address","city","zip"].includes(k)){const a=view.querySelector('[data-key="area"]');if(a)a.value=s.area;return}
 if((el.tagName==="SELECT"||el.type==="checkbox")&&k!=="agree"){
  const open=Array.from(view.querySelectorAll("details")).map(d=>d.open);
  render();view.querySelectorAll("details").forEach((d,i)=>{if(open[i])d.open=true});
  view.querySelector('[data-key="'+k+'"]')?.focus({preventScroll:true});
 }
});
function recovery(err){
 const ref=pendingAttempt?.payload?.id;
 shell("Request not confirmed",note(requestMessage(err))+sub(pendingAttempt?.action==="pay"?"You can retry this exact request or check the existing payment. Do not start a new order if you may already have paid.":"Retry the same private request; we won’t create a new request ID.")+(ref?row("Request reference",esc(ref)):"")+btn("Retry same request","retry-request","solid")+(pendingAttempt?.action==="pay"?btn("Check existing payment","check-request"):""));
}
async function submitAttempt(){
 if(!pendingAttempt)return;
 const attempt=pendingAttempt;
 try{
  const data=await request(attempt.action,attempt.payload);
  if(attempt.action==="send"){pendingAttempt=null;s={state:"",entity:""};step="sent";render();return}
  if(data.paid){location.replace('./business-setup.html?setup=receipt&receipt='+attempt.payload.id);return}
  if(!data.url)throw requestError("SQUARE_UNAVAILABLE");
  history.replaceState(null,"","./business-setup.html?setup=receipt&receipt="+attempt.payload.id);
  square(data.url);
 }catch(err){
  if(["INPUT_INVALID","AGREEMENT_REQUIRED","DISCOUNT_INVALID","PRICE_MISMATCH","REQUEST_RATE_LIMIT","STORAGE_CONSTRAINT"].includes(err?.requestCode)&&!attempt.uncertain){
   pendingAttempt=null;
   if(err.requestCode==="AGREEMENT_REQUIRED")step=0;
   if(err.requestCode==="DISCOUNT_INVALID"){step=7;appliedDiscountCode="";s.agree=false;}
   render();error(requestMessage(err));return;
  }
  attempt.uncertain=true;
  recovery(err);
 }
}
async function handle(n){
 if(n==="retry-request"){await submitAttempt();return}
 if(n==="check-request"&&pendingAttempt?.action==="pay"){
  try{
   const id=pendingAttempt.payload.id,data=await request("status",{id});
   if(data.paid||data.url){location.replace('./business-setup.html?setup=receipt&receipt='+id);return}
   recovery(requestError("SQUARE_UNAVAILABLE"));
  }catch(err){recovery(err)}
  return;
 }
 if(n==="begin"){
  if(!agreementComplete())return error("Review each agreement and enter your full legal name.");
  acceptance.signedAt=new Date().toISOString();nonce=crypto.randomUUID();started=true;step=consult?"consult":1;render();return;
 }
 if(n==="exit"){clearPrivate();location.replace("./index.html");return}
 if(n==="reload"){location.reload();return}
 if(n==="apply-discount"){
  if(!discountEnabled||!s.local||!discountDraft.trim())return error("Enter your discount code.");
  const d=await request("discount",{code:discountDraft.trim()});
  if(!d.valid||d.discountCents!==1000)return error("This discount code is invalid or unavailable.");
  appliedDiscountCode=discountDraft.trim();discountDraft="";s.agree=false;nonce=crypto.randomUUID();render();return;
 }
 if(n==="remove-discount"){discountDraft="";appliedDiscountCode="";s.agree=false;nonce=crypto.randomUUID();render();return;}
 if(n==="verify"||n==="resume"){
  const data=await request("status",{id:receiptId});
  if(n==="resume"&&!data.paid&&data.url)square(data.url);else receipt(data);
  return;
 }
 if(n==="offer"){
  shell("Add EIN assistance?",head("Your $10 discount is applied","Only the additional service is being purchased. We’ll obtain any required authorization before applying.")+row("EIN assistance","$35")+row("Customer discount","−$10","ok")+row("IRS fee","$0")+line+row("Additional payment","$25","total")+btn("Continue to Square · $25","ein","solid")+btn("Back to order","verify"));return;
 }
 if(n==="ein"){
  const data=await request("ein",{id:receiptId});
  if(data.paid)receipt(data);else square(data.url);return;
 }
 if(n==="next"){
  shell("Your next steps",row("Order paid","✓ Done","ok")+row("Review and document check","Pending")+row("Your approval","Pending")+row("Filing","Not submitted")+note("We’ll confirm any permits, tax registrations or other requirements and explain how the agency delivers your documents. Your registered agent receives legal notices served on the business.")+note(completionPacket)+btn("Back to receipt","verify")+btn("Return to portal","exit","solid"));return;
 }
 if(typeof n==="number"&&n>0&&!consult&&!agreementCurrent()){step=0;render();error("Sign the agreements before continuing.");return}
 if(n==="send"||n==="pay"){
  const issue=validate();
  if(issue){step=issue[0];render();error(issue[1]);return}
 }
 if(n==="pay"||n==="send"){
 if(n==="pay"&&s.local&&!localEligible())return error("Local licensing is unavailable for this address.");
  if(n==="pay"&&!s.agree)return error("Please review the order and check the box before continuing.");
  if(n==="pay"&&discountDraft.trim()&&!appliedDiscountCode)return error("Apply or clear the discount code before continuing.");
  pendingAttempt={action:n,payload:{id:nonce,answers:fields(),amount:consult?0:quoted,...(agreementBackend?{agreement:{...acceptance,version:AGREEMENT_VERSION}}:{}),...(n==="pay"&&appliedDiscountCode?{discountCode:appliedDiscountCode}:{})},uncertain:false};
  await submitAttempt();return;
 }
 step=n;render();
}
view.addEventListener("click",async e=>{
 const b=e.target.closest("[data-go]");if(!b||busy)return;
 let n=b.dataset.go;if(/^\d+$/.test(n))n=Number(n);
 busy=true;view.inert=true;view.setAttribute("aria-busy","true");
 const old=b.innerText;
 if(["pay","send","ein","verify","resume"].includes(n))b.innerText="Please wait…";
 try{await handle(n)}
 catch(err){error(requestMessage(err)+(n==="ein"||n==="resume"||n==="verify"?" If you may have paid, check the existing receipt before creating another order.":""))}
 finally{
  busy=false;view.inert=false;view.removeAttribute("aria-busy");
  if(b.isConnected)b.innerText=old;
  else if(view.querySelector('.alert')?.hidden){view.querySelector('h1')?.focus();window.scrollTo(0,0)}
 }
});
async function start(){
 if(window.top!==window.self||location.protocol!=="https:")return unavailable();
 const {data,error}=await supabase.auth.getUser();
 if(error||!data.user||data.user.is_anonymous)return login();
 userId=data.user.id;
 if(route==="receipt"){
  try{receipt(await request("status",{id:receiptId}))}
  catch{shell("Payment status unavailable",sub("Make sure you’re signed in to the account that placed this order. Please don’t pay again.")+btn("Check again","reload","solid"))}
  return;
 }
 const ready=await request("ready",{consult});
 canBuyAgent=ready.agentPriceCents===AGENT_PRICE*100;discountEnabled=ready.localLicenseDiscountEnabled===true;agreementBackend=ready.agreementVersion===AGREEMENT_VERSION;
 render();
}
start().catch(unavailable);


