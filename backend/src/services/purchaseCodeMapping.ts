import {ACCOUNTING_CODE_INCLUDE,resolveAccountingCode} from './accountingCode';

const norm=(value:string)=>value.normalize('NFKC').trim().replace(/\s+/g,' ').toUpperCase();
type Variant={id:number,code:string,vat:boolean};
type Base={id:number,code:string,names:string[],variants:Variant[]};
type Example={partyId:number,description:string,stage:string,baseId:number,transactionCodeId:number,vatRate:string};
type Catalog={bases:Base[],partners:{id:number,names:string[]}[],selected:number|null,examples:Example[]};
const names=(row:any):string[]=>[...new Set<string>([row.name,row.nameKo,row.nameEn,row.nameVi].filter(Boolean))];

// A correction is an explicit code change on the same confirmed invoice line.
// Never treat an unchanged machine suggestion or a payment edit as training data.
export async function purchaseCatalog(db:any,orgId:number,ids:number[],selected:number|null){
 const rows=await db.transactionCode.findMany({where:{ownerOrgId:orgId,isActive:true},include:ACCOUNTING_CODE_INCLUDE,orderBy:{id:'asc'}});
 const bases:Base[]=[];
 for(const row of rows){
  const c=resolveAccountingCode(row);
  if(!c||c.cashDirection==='IN')continue;
  let base=bases.find(b=>b.id===c.base.id);
  if(!base){base={id:c.base.id,code:c.base.code,names:names(c),variants:[]};bases.push(base);}
  base.variants.push({id:c.id,code:c.code,vat:c.vatEnabled});
 }
 const partners=(await db.organization.findMany({where:{id:{in:ids}},select:{id:true,name:true,nameKo:true,nameVi:true}})).map((p:any)=>({id:p.id,names:names(p)}));
 const events=await db.$queryRawUnsafe(`
 WITH sources AS (
  SELECT p."chargeId",p."attachmentId",p."confirmedAt",p.decision->>'partyId' party,m
  FROM "PurchaseReview" p CROSS JOIN LATERAL jsonb_array_elements(p.decision->'codeMappings') m
  WHERE p."orgId"=$1 AND p.decision IS NOT NULL AND p.decision->>'partyId' IN (SELECT jsonb_array_elements_text($2::jsonb))
 ), feedback AS (
  SELECT party,m,"confirmedAt" stamp,m->>'transactionCodeId' code,m->>'vatRate' rate
  FROM sources WHERE m->>'verified'='true'
  UNION ALL
  SELECT s.party,s.m,a."createdAt",n->>'transactionCodeId',n->>'vatRate'
  FROM sources s JOIN "FreightAudit" a ON a."orgId"=$1 AND a.entity='charge-drafts' AND a."sourceId"=s."chargeId"
  CROSS JOIN LATERAL jsonb_array_elements(NULLIF(a.before->'entryLines','null'::jsonb)) o
  CROSS JOIN LATERAL jsonb_array_elements(NULLIF(a.after->'entryLines','null'::jsonb)) n
  WHERE a.before->>'partyId'=s.party AND a.after->>'partyId'=s.party AND a.after->>'direction'='PURCHASE'
   AND o->>'id'=s.m->>'lineId' AND n->>'id'=o->>'id' AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(NULLIF(a.after->'evidenceFiles','null'::jsonb)) f
    WHERE split_part(f->>'path','/',3)=s."attachmentId")
   AND o->>'transactionCodeId' IS DISTINCT FROM n->>'transactionCodeId' AND a."createdAt">=s."confirmedAt"
 )
 SELECT party,m,code,rate,stamp FROM feedback ORDER BY stamp DESC LIMIT 2000`,orgId,JSON.stringify(selected?[selected]:ids));
 const examples:Example[]=[],seen=new Map<string,number>();
 for(const {party,m,code,rate,stamp} of events){
  const key=JSON.stringify([party,norm(m.description),m.stage]);
  if(seen.has(key)&&seen.get(key)!==+stamp)continue;
  seen.set(key,+stamp);
  const base=bases.find(b=>b.variants.some(v=>v.id===Number(code)));
  if(base)examples.push({partyId:Number(party),description:m.description,stage:m.stage,baseId:base.id,transactionCodeId:Number(code),vatRate:rate});
 }
 return {bases,partners,selected,examples};
}

export function mapPurchaseCodes(catalog:Catalog,result:any){
 const {bases,partners,selected,examples}=catalog;
 const issuers=partners.filter(p=>p.names.some(n=>norm(n)===norm(result.supplier)));
 const partyId=selected??(issuers.length===1?issuers[0]!.id:null);
 const mismatch=issuers.length>1||issuers.length===1&&issuers[0]!.id!==partyId;
 return result.lines.map((line:any)=>{
  const title=norm(line.description),ai=line.mapping;
  const exact=bases.filter(b=>[b.code,...b.names,...b.variants.map(v=>v.code)].some(n=>norm(n)===title));
  const prior=examples.filter(e=>e.partyId===partyId&&norm(e.description)===title&&e.stage===line.stage);
  const candidate=bases.find(b=>b.code===ai?.base);
  const options=bases.filter(b=>b===candidate||exact.includes(b)||prior.some(e=>e.baseId===b.id));
  // A semantic guess must not break a tie between identical catalog labels.
  if(candidate&&!prior.length&&title!==candidate.code){
   for(const other of bases){
    if(!options.includes(other)&&other.names.some(n=>candidate.names.some(label=>norm(n)===norm(label))))options.push(other);
   }
  }
  const base=options.length===1?options[0]:undefined;
  const history=prior.length>0;
  const strong=ai?.status==='HIGH'&&candidate&&ai.reason.trim();
  const ambiguous=!title||mismatch||(!partyId&&examples.some(e=>norm(e.description)===title))||!base||ai?.status==='REVIEW'||ai?.status==='MISSING'||
   (ai?.base&&!candidate)||(!strong&&!history&&!exact.length);
  const variants=base?.variants.filter(v=>Number(line.vatRate)<=0||v.vat)??[];
  const known=variants.filter(v=>prior.some(e=>e.transactionCodeId===v.id&&e.vatRate===line.vatRate));
  const explicit=variants.find(v=>v.code===title);
  const variant=explicit??(known.length===1?known[0]:variants.length===1?variants[0]:undefined);
  const auto=!ambiguous&&variant&&Number(line.vatRate)<=100&&/^\d+(\.\d+)?$/.test(line.vatRate);
  return {partyId,base:base?.code??'',options:options.map(b=>b.code),transactionCodeId:auto?variant.id:null,
   status:auto?'AUTO':!options.length&&ai?.status==='MISSING'&&!ai.base?'MISSING':'REVIEW',
   source:history?'VERIFIED':exact.length?'EXACT':'AI',reason:ai?.reason??''};
 });
}
