import {createHash} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {retryEditTransaction} from '../utils/editRevision';
import {getDashboardWidgetPolicy} from './dashboardWidgetPolicy';

type Kind='PRODUCTION_EXCESS'|'NEGATIVE_STOCK';
type Scope={orgId:number,actorId:number,kind:Kind};
const key=({orgId,kind}:Scope,signature:string)=>'QUANTITY_REVIEW:'+orgId+':'+kind+':'+signature;
const signatureOf=({orgId,kind}:Scope,row:any)=>createHash('sha256').update(JSON.stringify([orgId,kind,row])).digest('hex');
async function allowed(db:any,scope:Scope){
 const policy=await getDashboardWidgetPolicy(db,scope.orgId,scope.actorId);
 return policy.allowed.includes('suspected-errors');
}

export async function withQuantityReviews(db:any,scope:Scope,result:any){
 if(!result.rows.length||!await allowed(db,scope))return result;
 const signatures=result.rows.map((row:any)=>signatureOf(scope,row));
 const records=await db.systemSetting.findMany({where:{key:{in:signatures.map((s:string)=>key(scope,s))}},select:{key:true,value:true}});
 const reviews=new Map(records.map((r:any)=>[r.key,r.value]));
 return {...result,rows:result.rows.map((row:any,i:number)=>({...row,reviewSignature:signatures[i],review:reviews.get(key(scope,signatures[i]))||null}))};
}

// Re-read the same authorized query inside the transaction. The client never supplies
// the finding, reviewer, timestamp or company used to construct the receipt.
export async function confirmQuantityReview(db:any,scope:Scope,input:any,load:(tx:any)=>Promise<any>){
 const signature=input?.signature;
 if(typeof signature!=='string'||!/^([a-f0-9]{64})$/.test(signature)||input.decision!=='NO_ISSUE'||
    typeof input.reason!=='string'||!input.reason.trim()||input.reason.length>1000)throw createHttpError(400,'INVALID_QUANTITY_REVIEW');
 return retryEditTransaction(db,async tx=>{
  if(!await allowed(tx,scope))throw createHttpError(403,'QUANTITY_REVIEW_DENIED');
  const actor=await tx.employee.findFirst({where:{id:scope.actorId,orgId:scope.orgId,status:'ACTIVE',orgRole:'ADMIN'},select:{name:true}});
  if(!actor)throw createHttpError(403,'QUANTITY_REVIEW_DENIED');
  const where={key:key(scope,signature)};
  const existing=await tx.systemSetting.findUnique({where});
  if(existing)return existing.value;
  const current=await load(tx);
  const row=current.rows.find((item:any)=>signatureOf(scope,item)===signature);
  if(!row)throw createHttpError(409,'QUANTITY_REVIEW_CHANGED');
  const value={...scope,actorName:actor.name,role:'ADMIN',decision:'NO_ISSUE',signature,reason:input.reason.trim(),
   reviewedAt:new Date().toISOString(),finding:JSON.parse(JSON.stringify(row))};
  const record=await tx.systemSetting.upsert({where,create:{...where,value,updatedByEmployeeId:scope.actorId},update:{}});
  return record.value;
 });
}
