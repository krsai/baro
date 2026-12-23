import {createHash} from 'node:crypto';
import {billPartyBasis} from './shippingBillPartyBasis';
import {canonicalBillNumber} from './shippingBillComparison';

const shared=['shipper','consignee','notify','vessel','voyage','origin','destination','etd','eta','deliveryDate','cargo','quantity','unit','weightKg','cbm','marks'];
const parties=['shipper','consignee','notify'];
const totals=['quantity','unit','weightKg','cbm'];
const clean=(v:any)=>String(v??'').trim();
const party=(p:any)=>[p?.name,p?.address,p?.phone].filter(Boolean).join('\n');
function sum(values:any[]){
 if(!values.length)return '';
 let total=0n;
 for(const value of values){
  const n=canonicalBillNumber(clean(value));
  if(!n||!/^\d+(\.\d{1,6})?$/.test(n))return '';
  const [w,f='']=n.split('.');
  total+=BigInt(w!)*1000000n+BigInt(f.padEnd(6,'0'));
 }
 return (String(total/1000000n)+'.'+String(total%1000000n).padStart(6,'0')).replace(/\.?0+$/,'');
}
export function project(data:any){
 const out:any={...data,shipper:data.shipper||party(data.seller||data.shipperParty),consignee:data.consignee||party(data.buyer||data.consigneeParty)};
 if(data.lines?.length){
  const lines=data.lines,unit=clean(lines[0].unit);
  if(unit&&lines.every((l:any)=>clean(l.unit).toUpperCase()===unit.toUpperCase())){
   out.unit=unit;out.quantity=sum(lines.map((l:any)=>l.quantity));
  }
  out.weightKg=sum(lines.map((l:any)=>l.weightKg||l.grossWeightKg));
  out.cbm=sum(lines.map((l:any)=>l.cbm));
  for(const key of ['description','marks'])out[key==='description'?'cargo':key]=[...new Set(lines.map((l:any)=>clean(l[key])).filter(Boolean))].join('\n');
 }
 return out;
}

export function extractionValues(result:any){
 const d=result?.document||result?.data||{};
 const values:Record<string,string>={number:clean(result?.number||d.number),issuer:clean(result?.issuer||d.issuer)};
 for(const key of Object.keys(d).sort()){
  if(key==='lines')continue;
  if(typeof d[key]==='string')values[key]=d[key];
 }
 for(const [i,line] of (d.lines||[]).entries())for(const k of Object.keys(line).sort()){
  if(typeof line[k]==='string')values[(i+1)+'.'+k]=line[k];
 }
 return values;
}

export async function shippingReviewTargets(db:any,job:any,bills:any[],billSnapshot:any){
 const documents=await db.$queryRawUnsafe(
  `SELECT d.id,d.number,d.kind,coalesce(d.snapshot->'tradeDocument'->'fields',d.snapshot->'source'->'data') AS fields,
    d.snapshot->'tradeDocument'->>'sourceMode' AS mode,q.result,q.status,q."sourceHash" AS digest
   FROM "FreightDocument" d LEFT JOIN "LocalAiBillImport" q ON q.id=d.id AND q."orgId"=d."orgId" AND q."jobId"=d."jobId" AND q.kind='REFERENCE'
   WHERE d."orgId"=$1 AND d."jobId"=$2 AND d.kind IN ('COMMERCIAL_INVOICE','PACKING_LIST','AN','DO','POD','MANIFEST')
   AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"=d."orgId" AND r."sourceId"=d.id AND r."sourceKind"='DOCUMENT')
   ORDER BY d."createdAt",d.id`,job.orgId,job.id);
 const imports=await db.$queryRawUnsafe(
  `SELECT q.id,q.kind,q."fileName" AS number,q.result,q.status,q."sourceHash" AS digest FROM "LocalAiBillImport" q
   WHERE q."orgId"=$1 AND q."jobId"=$2 AND q.status IN ('READY','FAILED') AND q.kind IN ('MASTER','HOUSE') AND q."registeredBillId" IS NULL
    AND NOT EXISTS(SELECT 1 FROM "ShippingDocumentRemoval" r WHERE r."orgId"=q."orgId" AND r."sourceId"=q.id AND r."sourceKind"='IMPORT')
    AND NOT EXISTS(SELECT 1 FROM "FreightBill" b WHERE b."orgId"=q."orgId" AND (b.id=q.id OR b.data->>'sourceImportId'=q.id)) ORDER BY q.id`,job.orgId,job.id);
 const work=project({...job.data,...job.data?.workDetails});
 Object.assign(work,job.billPorts);
 work.etd=work.routeDateORIGIN_TERMINAL||work.etd;
 work.eta=work.routeDateDESTINATION_TERMINAL||work.eta;
 work.deliveryDate=work.routeDateDESTINATION_DOOR||work.deliveryDate;
 const targets=bills.map(b=>({...b,...billSnapshot(job,b,b.extraction),fileId:b.extraction&&b.importJobId===job.id?b.data.sourceImportId:null}));
 const docs=[...documents.filter((d:any)=>!['PENDING','PROCESSING'].includes(d.status)).map((d:any)=>({...d,targetType:'DOCUMENT'})),
  ...imports.map((d:any)=>({...d,targetType:'IMPORT'}))].map(d=>({...d,values:project(d.result?.document||d.result?.data||d.fields||{})}));
 const houses=bills.filter(b=>b.kind==='HOUSE');
 for(const d of docs){
  const actual=d.values,checks:any[]=[];
  const refs=clean(actual.bill).split(/[,;\n]/).map(clean).filter(Boolean);
  const matched=bills.filter(b=>refs.includes(b.number));
  const related=refs.length?matched:houses.length?houses:bills;
  const single=related.length===1?related[0]:null;
  const whole=!(single?.kind==='HOUSE'&&houses.length>1)&&!(d.kind==='HOUSE'&&houses.length);
  const add=(reference:any,source:string,label:string,keys:string[],target=actual)=>{
   for(const field of keys){
    const expected=clean(reference[field]),value=clean(target[field]);
    if(!expected||!value||totals.includes(field)&&field!=='unit'&&Number(expected)===0)continue;
    checks.push({field,source,expected,actual:value,...(label?{documents:[label]}:{}),
     ...(field==='unit'?{expectedQuantity:reference.quantity,actualQuantity:target.quantity}:{})});
   }
  };
  const carrier=d.kind==='MASTER'&&billPartyBasis(job,{...d,data:actual,hasHouses:houses.length>0})!=='TRANSPORT';
  add(work,'TRANSPORT','',shared.filter(k=>(whole||!totals.includes(k))&&(!carrier||!parties.includes(k))));
  if(single&&single.linkedJobCount<=1){
   const direct=billPartyBasis(job,single)==='TRANSPORT';
   add(single.data,'RELATED',single.number,shared.filter(k=>direct||!parties.includes(k)));
  }
  for(const ref of refs)if(bills.length&&!matched.some(b=>b.number===ref))checks.push({field:'bill',source:'RELATED',expected:bills.map(b=>b.number).join(', '),actual:ref});
  if(d.kind==='MANIFEST')for(const line of actual.lines||[]){
   const bill=houses.find(b=>b.number===clean(line.bill));
   if(bill)add(bill.data,'RELATED',bill.number,['shipper','consignee','cargo','marks'],{...line,cargo:line.description});
  }
  // Use a single counterpart only when the job has an unambiguous CI/PL pair.
  if(['COMMERCIAL_INVOICE','PACKING_LIST'].includes(d.kind)){
   const peers=docs.filter(p=>p.kind===(d.kind==='PACKING_LIST'?'COMMERCIAL_INVOICE':'PACKING_LIST'));
   if(peers.length===1&&docs.filter(p=>p.kind===d.kind).length===1)add(peers[0].values,'RELATED',peers[0].number,['shipper','consignee','cargo','quantity','unit']);
  }
  const unread=!d.result&&(d.mode==='FILE'||d.targetType==='IMPORT');
  const fallback=unread?Object.fromEntries(shared.filter(k=>clean(work[k])&&(whole||!totals.includes(k))&&
   (d.kind!=='MASTER'||!parties.includes(k))).map(k=>[k,clean(work[k])])):undefined;
  const snapshot={targetType:d.targetType,number:d.number,checks,digest:d.digest,comparisonVersion:1,...(unread?{fallback}:{})};
  targets.push({id:d.id,kind:d.kind,number:d.number,snapshot,sourceHash:createHash('sha256').update(JSON.stringify(snapshot)).digest('hex'),fileId:d.result||unread?d.id:null});
 }
 return targets;
}
