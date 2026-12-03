import {attachLinkedCompanies} from './companyConnections';

// Current business views resolve registered contacts by FK. Text saved in
// requests, issued documents, shared copies and audit is never rewritten here.
export async function shippingPartyContacts(db:any,orgId:number,jobId:string){
 const rows=await db.$queryRawUnsafe(`SELECT p.*,r.role FROM "FreightJobPartyReference" r
 JOIN "FreightJob" j ON j.id=r."jobId" AND j."orgId"=r."orgId"
 JOIN "Organization" p ON p.id=r."entityId"
 WHERE r."jobId"=$1 AND r."orgId"=$2 AND p.id::text=j.data->>(r.role||'Id')`,jobId,orgId);
 const current=await attachLinkedCompanies(db,orgId,rows.map((row:any)=>({...row,entityId:row.id})));
 return Object.fromEntries(current.map((row:any)=>[row.role,Object.fromEntries(
  ['name','contactName','contactPhone','email'].map(key=>[key,row[key]??''])
 )]));
}
