import {createHttpError} from '../utils/http';

// Diagnostics mirror the existing DB guard. They never authorize a deletion.
export async function assertShippingDeletable(db:any,row:any,orgId:number){
 const unused=(await db.$queryRawUnsafe('SELECT baro_shipping_unused($1) AS unused',row.id))[0]?.unused;
 if(['PENDING','ACCEPTED','REJECTED'].includes(row.receiptStatus)&&row.status==='DRAFT'&&unused)return;
 const reasons:any[]=[];
 if(row.status!=='DRAFT')reasons.push({kind:'STATUS',status:row.status});
 if(!['PENDING','ACCEPTED','REJECTED'].includes(row.receiptStatus))reasons.push({kind:'RECEIPT_STATUS'});
 if(row.masterId||row.houseNumber||row.houseStatus!=='NONE')reasons.push({kind:'BL_ASSIGNMENT'});
 const references=await db.$queryRawUnsafe(`SELECT c.conrelid::regclass::text AS relation,cl.relname AS name,
  string_agg(format('c.%I=p.%I',a.attname,b.attname),' AND ') AS condition
  FROM pg_constraint c JOIN pg_class cl ON cl.oid=c.conrelid
  CROSS JOIN LATERAL unnest(c.conkey,c.confkey) k(child,parent)
  JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.child
  JOIN pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=k.parent
  WHERE c.contype='f' AND c.confrelid='"FreightJob"'::regclass AND c.conrelid<>'"ShippingRequestEvent"'::regclass
  GROUP BY c.oid,c.conrelid,cl.relname`);
 const publicTypes:Record<string,string>={FreightBill:'BL',FreightJobMaster:'MASTER_LINK',ShippingChargeDraft:'CHARGE',ShippingChargeSettlement:'CHARGE',ShippingSettlementIssue:'CHARGE',FreightDocument:'DOCUMENT',FreightPackage:'PACKAGE',FreightJobPartyReference:'PARTY_REFERENCE',FreightDispatch:'DISPATCH',FreightTransportTarget:'TRANSPORT_TARGET',FreightTransportTask:'TRANSPORT_TASK',TransportExchange:'EXCHANGE'};
 for(const reference of references){
  // Identifiers and join expressions come exclusively from PostgreSQL catalogs.
  const [result]=await db.$queryRawUnsafe(`SELECT count(*)::integer AS count FROM ${reference.relation} c JOIN "FreightJob" p ON ${reference.condition} WHERE p.id=$1`,row.id);
  if(result.count)reasons.push(row.orgId===orgId?{kind:publicTypes[reference.name]||'RELATED_RECORDS',count:result.count}:{kind:'FORWARDER_RECORDS'});
 }
 const [history]=await db.$queryRawUnsafe(`SELECT
  EXISTS(SELECT 1 FROM "FreightAudit" a WHERE a."sourceId"=$1 AND a.entity IN ('jobs','progress') AND
   (coalesce(a."before"->>'status','DRAFT')<>'DRAFT' OR coalesce(a."after"->>'status','DRAFT')<>'DRAFT' OR a."after"->'data'->'operations'->'tasks' IS NOT NULL AND a."after"->'data'->'operations'->'tasks'<>'[]'::jsonb)) AS progress,
  EXISTS(SELECT 1 FROM "ShippingRequestEvent" WHERE "jobId"=$1 AND action='PUBLISHED') AS published`,row.id);
 if(history.progress)reasons.push({kind:'PROGRESS_HISTORY'});
 if(history.published)reasons.push({kind:'PUBLISHED_HISTORY'});
 if(!reasons.length)reasons.push({kind:'USAGE_HISTORY'});
 throw Object.assign(createHttpError(409,'SHIPPING_DELETE_BLOCKED'),{shippingDeletionIssue:{version:1,reasons}});
}
