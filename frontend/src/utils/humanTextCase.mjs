// Keep this implementation identical to backend/src/utils/humanTextCase.js.
import {defaultTextAcronyms} from './textAcronyms.js';
let acronyms=new Map(defaultTextAcronyms.map(row=>[row.acronym.toUpperCase(),row.acronym]));
const acronymListeners=new Set();
let acronymVersion=0;
let protectedTextCodes=new Set();
let unitPattern=null;
export function setTextUnits(units){
 const values=[...new Set(units.filter(value=>typeof value==='string'&&value.trim()).map(value=>value.trim()))].sort((a,b)=>b.length-a.length);
 const escaped=values.map(value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
 unitPattern=escaped.length?new RegExp('(?<![\\p{L}\\p{M}\\d_])(?:'+escaped.join('|')+')(?![\\p{L}\\p{M}\\d_])','giu'):null;
}
export const subscribeTextAcronyms=listener=>{acronymListeners.add(listener);return()=>acronymListeners.delete(listener);};
export const textAcronymVersion=()=>acronymVersion;
export function setProtectedTextCodes(codes){
 const next=new Set(codes);
 if(JSON.stringify([...next].sort())===JSON.stringify([...protectedTextCodes].sort()))return;
 protectedTextCodes=next;acronymVersion++;for(const listener of acronymListeners)listener();
}
export function setTextAcronyms(entries){
 const next=new Map(entries.map(row=>[row.acronym.toUpperCase(),row.acronym]));
 if(JSON.stringify([...next])===JSON.stringify([...acronyms]))return;
 acronyms=next;acronymVersion++;for(const listener of acronymListeners)listener();
}
const humanKeys=new Set(['name','nameen','nameko','namevi','title','label','description','remark','remarks','memo','note','notes','address','addressen','companyaddress','pickupaddress','deliveryaddress','origin','destination','placeofreceipt','placeofdelivery','issueplace','contactname','manager','representative','representativename','driver','designer','season','vessel','bankname','employeename','recipient','recipientname','actualrequestername','actualrequesteraddress','purpose','rejectreason','reason','delayreason','warehousename','departmentname','positionname','stylename','processname','productname','itemname','currencyname']);
const companyKeys=new Set(['companyname','companynameen','companynameko','companynamevi','organizationname','organizationnameen','organizationnameko','organizationnamevi']);
const protectedTrees=new Set(['snapshot','snapshots','requestsnapshot','sharedsnapshot','original','before','after','file','files','base64','html','template','signature','hash','auth','user','metadata','approvalSelection'.toLowerCase(),'policy','sourceSnapshot'.toLowerCase(),'routelocations','routelocationdetails']);
const referenceContainers=new Set(['worker','employee','buyer','seller','customer','supplier','issuer','forwarder','linkedcompany','officialcompany','companyconnection','counterparty','flowfrom','flowto','document','shipperparty','consigneeparty','notifyparty']);
const hasSourceId=value=>typeof value==='number'?Number.isSafeInteger(value)&&value>0:typeof value==='string'&&Boolean(value.trim());
const companyContainers=new Set(['company','organization','entity','customer','supplier','seller','buyer','issuer','forwarder','shipperparty','consigneeparty','notifyparty','shipper','consignee','notify','linkedcompany','officialcompany','companyconnection']);
const fieldKey=value=>String(value||'').replace(/[_-]/g,'').toLowerCase();
const bankUpperKeys=new Set(['bankname','accountname','accountholder','swift','swiftcode']);
const personKeys=new Set(['contactname','representative','representativename','employeename','manager','managername','driver','drivername','recipient','recipientname','actualrequestername','requestedname','applicantname']);

export function titleCaseWords(value){
 if(typeof value!=='string'||!value)return value;
 const unitRanges=unitPattern?[...value.matchAll(unitPattern)].map(match=>[match.index,match.index+match[0].length]):[];
 // Match complete protected tokens first; never rewrite references embedded in prose.
 return value.replace(/https?:\/\/[^\s<>]+|[\w.!#$%&'*+/=?^`{|}~-]+@[\w.-]+\.[A-Za-z]{2,}|\{[^{}]+\}|[\p{L}\p{M}\d]+(?:[/'’][\p{L}\p{M}\d]+)*/giu,(token,offset)=>{
  // Standard symbols remain available even when SYSTEM has only counting units.
  if(/^(?:cm|m|mm|kg|g)$/i.test(token))return token;
  if(unitRanges.some(([start,end])=>offset>=start&&offset+token.length<=end))return token;
  if(token.includes('@')||/^https?:\/\//i.test(token)||token.startsWith('{'))return token;
  // Only exact, registered uppercase codes are identifiers here. Do not turn
  // ordinary lowercase words (or historical mixed-case prose) into guessed codes.
  if(protectedTextCodes.has(token))return token;
  if(/^x$/i.test(token))return 'x';

  if(acronyms.has(token.toUpperCase()))return acronyms.get(token.toUpperCase());
  if(/\d/.test(token)||!/^[\p{Script=Latin}\p{M}/'’]+$/u.test(token))return token;
  if(token.includes('/'))return token.split('/').map(part=>titleCaseWords(part)).join('/');
  const lower=token.toLocaleLowerCase('en-US');
  return lower.replace(/(^|[/'’])([\p{Script=Latin}])/gu,(match,separator,letter,offset)=>
   separator&&offset>0&&/['’](s|t|re|ve|ll|d|m)$/.test(lower.slice(offset))?match:separator+letter.toLocaleUpperCase('en-US'));
 });
}

export function textFieldCase(meta={}){
 const explicit=meta['data-text-case']||meta.inputProps?.['data-text-case']||meta.slotProps?.htmlInput?.['data-text-case'];
 if(explicit)return explicit;
 if(meta.select||meta.disabled||meta.InputProps?.readOnly||meta.readOnly||meta.inputProps?.readOnly||meta.inputProps?.role==='combobox')return 'preserve';
 if(meta.type&&!['text',''].includes(meta.type))return 'preserve';
 const key=fieldKey(meta.name||meta.inputProps?.name||meta.slotProps?.htmlInput?.name),label=typeof meta.label==='string'?meta.label:meta.inputProps?.['aria-label']||meta.slotProps?.htmlInput?.['aria-label']||meta['aria-label']||'';
 if(key==='bankaddress')return 'preserve';
 if(personKeys.has(key))return 'person';
 if(key==='employeename'||/employee name|직원명|tên nhân viên/i.test(label))return 'person';
 if(bankUpperKeys.has(key)||/bank\s*name|account\s*name|account\s*holder|swift(?:\s*code)?|은행|계좌명|예금주|ngân hàng|tên tài khoản|chủ tài khoản/i.test(label))return 'upper';
 if(companyKeys.has(key)||/company\s*name|organization\s*name|업체명|회사명|사업체명|tên công ty|tên doanh nghiệp/i.test(label))return 'preserve';
 if(/^(country|currency|incoterm|size|gender|locale|language|timezone|swift|iban|sku)$/.test(key)||/\b(country|currency|incoterm|size|gender|language|time.?zone|swift|iban|sku)\b|통화|국가|사이즈|성별|언어|인코텀즈/i.test(label))return 'preserve';
 if(/code|number|email|phone|url|password|search|keyword|account.?holder|filename|token|\bno\.?\b|\bunit\b|\bmarks\b|코드|번호|이메일|전화|연락처|검색|비밀번호|예금주|단위|mã|số điện|tìm kiếm|điện thoại/i.test(key+' '+label)||/^(?:(?:master|house|m\.?|h\.?)\s*)?(?:b\/?l|awb)$/i.test(label.trim()))return 'preserve';
 if(/^(shipper|consignee|notify|deliveryagent)$/.test(key)||/shipper|consignee|notify|SHPR|CNEE|송하인|수하인|통지처/i.test(label)&&!/address|contact|주소|담당자|địa chỉ/i.test(label))return 'preserve';
 if(humanKeys.has(key)||/\b(name|address|description|remark|memo|notes?|purpose|title|representative|driver|designer|vessel)\b|이름|성명|담당자|대표자|주소|설명|내용|비고|메모|제목|직원명|품목명|공정명|스타일명|선박명|tên|địa chỉ|ghi chú|mô tả/i.test(label))return 'title';
 return label?'title':'preserve';
}

export function normalizeHumanPayload(value,{path='',key='',ancestors=[],depth=0,service='',person=false}={}){
 // Dictionary spelling/expansions are authored verbatim, including mixed case.
 if(isSourceTextPayload(path))return value;
 if(depth>40||value===null||value===undefined)return value;
 // Shipping approval wraps the same selected party and route snapshots.
 if(depth===0&&value.menu==='SHIPPING'&&/^\/change-approval-(?:preview|requests)\/?$/.test(path.split('?')[0])){
  path=value.payload?.entry==='CUSTOMER'?'/shipping-requests':'/freight/transport-jobs';
 }
 const normalizedKey=fieldKey(key);
 if(protectedTrees.has(normalizedKey)||/snapshots?$/.test(normalizedKey)||['contactdefaults','contactlocal','contactbase','contactoverrides','rawrow','originalrow','rawcells','sourcerow'].includes(normalizedKey))return value;
 // Existing selected source records carry their saved spelling into new work.
 // Shipping party/address-book values have already been authored at their source.
 // A private PARTY has no Organization ID; that is not permission to re-case it.
 if(['shipperparty','consigneeparty','notifyparty'].includes(normalizedKey)&&/^\/(?:shipping-requests|freight\/(?:jobs|transport-jobs))(?:\/|$)/.test(path.split('?')[0])&&value&&typeof value==='object'&&!Array.isArray(value))return value;
 if(referenceContainers.has(normalizedKey)&&value&&typeof value==='object'&&!Array.isArray(value)&&hasSourceId(value.id))return value;
 if(typeof value==='string'){
  // Invoice parties are copied from their actual company/person masters.
  // Their document fields have no legal-form metadata: never guess CORPORATE.
  if(normalizedKey==='name'&&['seller','buyer'].includes(fieldKey(ancestors.at(-1)))&&ancestors.includes('fields')&&/^(?:\/invoices\/(?:drafts|issued)(?:\/|$)|\/freight\/transport-jobs\/[^/]+\/trade-documents(?:\/|$))/.test(path.split('?')[0]))return value;
  if(normalizedKey==='vessel'&&/^\/freight\/transport-jobs\/[^/]+\/operation-details\/?$/.test(path.split('?')[0]))return value;
  // REQUESTER is authored in its address book; selecting it must preserve the
  // exact same name/address as the copied shipping party and role checks.
  if(['actualrequestername','actualrequesteraddress','origin','destination'].includes(normalizedKey)&&/^\/(?:shipping-requests|freight\/(?:jobs|transport-jobs))(?:\/|$)/.test(path.split('?')[0]))return value;
  if(/^\/freight\/transport-jobs\/[^/]+\/bills(?:\/|$)/.test(path.split('?')[0])&&['origin','destination','placeofreceipt','placeofdelivery','finaldestination','issueplace'].includes(normalizedKey))return value;
  if(normalizedKey==='label'&&!ancestors.length&&/^\/freight\/jobs\/[^/]+\/packages\/?$/.test(path.split('?')[0]))return value;
  if(normalizedKey==='note'&&/^\/attendance-entries(?:\/|$)/.test(path.split('?')[0]))return value;
  if(personKeys.has(normalizedKey))return personMasterName(value);
  if(bankUpperKeys.has(normalizedKey)||normalizedKey==='displayname'&&/\/(?:bank-accounts|expense-bank-accounts)(?:\/|$)/i.test(path))return value.toUpperCase();
  if(companyKeys.has(normalizedKey))return normalizeTextValue(value,person?'person':'upper');
  const companyPath=/\/(organizations?|business-partners|customers|partner-editor|company-profile|company-identity|system-entities|entities|onboarding|auth\/workspaces)(\/|$)/i.test(path)&&!/(employees?|users?)(\/|$)/i.test(path);
  const companyRecord=(path.includes('/system/entities/')&&ancestors.at(-1)==='profile')||companyContainers.has(fieldKey(ancestors.at(-1)))||companyPath&&ancestors.length===0||companyPath&&ancestors.some(part=>['patch','contacts'].includes(part));
  if(/^name(en|ko|vi)?$/.test(normalizedKey)&&companyRecord)return person?personMasterName(value):value.toUpperCase();
  if(['shipper','consignee','notify','deliveryagent'].includes(normalizedKey)){
   // Composite document text has no reliable company/person type.
   // Preserve it; names are normalized only at their owning master.
   return value;
  }
  if(normalizedKey==='name'&&(/^(?:\/employees(?:\/[^/]+)?|\/org-memberships(?:\/[^/]+)?)$/.test(path.split('?')[0]))&&ancestors.length===0)return normalizeTextValue(value,'person');
  return humanKeys.has(normalizedKey)?normalizeTextValue(value,'title'):value;
 }
 if(Array.isArray(value))return value.map(item=>normalizeHumanPayload(item,{path,key,ancestors,depth:depth+1,service,person}));
 if(typeof value!=='object')return value;
 return Object.fromEntries(Object.entries(value).map(([child,item])=>[child,
  referenceContainers.has(fieldKey(child))&&hasSourceId(value[child+'Id']??value[child+'OrgId'])?item:
  normalizeHumanPayload(item,{path,key:child,ancestors:key?[...ancestors,key]:ancestors,depth:depth+1,service:value.transportService||service,person:Object.hasOwn(value,'partyKind')||Object.hasOwn(value,'businessLegalForm')?value.partyKind==='INDIVIDUAL'||value.businessLegalForm==='SOLE_PROPRIETOR':person})]));
}

// Canonical person names: the same word boundaries as PostgreSQL initcap.
// Names do not use the business acronym dictionary.
export function personMasterName(value){
 if(typeof value!=='string')return value;
 return value.replace(/[\p{L}\p{M}\p{N}]+/gu,word=>{const lower=word.toLocaleLowerCase('en-US');return lower.charAt(0).toLocaleUpperCase('en-US')+lower.slice(1);});
}

// One input/storage policy dispatcher. Readers never invoke this formatter.
export const companyNameCase=({partyKind,businessLegalForm}={})=>partyKind==='INDIVIDUAL'||businessLegalForm==='SOLE_PROPRIETOR'?'person':'upper';
export function normalizeTextValue(value,policy){
 if(typeof value!=='string')return value;
 return policy==='upper'?value.toUpperCase():policy==='person'?personMasterName(value):policy==='title'?titleCaseWords(value):value;
}

// Storage services use the same named-field policy as JSON input.
export function normalizeTextField(value,key,context={}){
 return normalizeHumanPayload(value,{...context,key});
}

// Referenced files, address-book copies and dictionary spelling are source-owned.
export function isSourceTextPayload(path=''){
 const route=path.split('?')[0];
 if(/^\/personal-document-drafts(?:\/|$)/.test(route))return true;
 return /^\/shipping-financial-documents(?:\/|$)/.test(route)||/^\/system\/text-acronyms(?:\/|$)/.test(route)||/^\/shipping-requests\/presets(?:\/|$)/.test(route)||/^\/(?:work-logs|attendance-entries)\/import(?:-file)?(?:\/|$)/.test(route);
}
