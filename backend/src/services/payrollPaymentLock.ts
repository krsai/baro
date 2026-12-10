import {createHttpError} from '../utils/http';
import {getCurrentRequestActor} from '../requestActor';
export const PAYROLL_UNLOCK_OWNER='krsailer82@gmail.com';
export const canUnlockPayroll=(email:unknown)=>String(email||'').trim().toLowerCase()===PAYROLL_UNLOCK_OWNER;
export async function requirePayrollUnlockOwner(tx:any,orgId:number,actor:any){
 if(!canUnlockPayroll(getCurrentRequestActor())||!canUnlockPayroll(actor?.email))throw createHttpError(403,'PAYROLL_UNLOCK_OWNER_ONLY');
 const owner=await tx.systemUser.findUnique({where:{email:PAYROLL_UNLOCK_OWNER}});
 if(owner?.systemRole!=='SYSTEM_ADMIN'||actor.orgId!==orgId)throw createHttpError(403,'PAYROLL_UNLOCK_OWNER_ONLY');
 await tx.$queryRaw`SELECT set_config('baro.payroll_unlock_actor',${String(actor.id)},true)`;
}
export async function payrollHasPayments(tx:any,orgId:number,snapshotId:number){
 return Boolean(await tx.payrollPayableAllocation.findFirst({where:{orgId,item:{document:{snapshotId}},entry:{voidedAt:null}},select:{id:true}}));
}
export async function payrollPaymentBasis(tx:any,orgId:number,snapshotId:number){
 const [basis]=await tx.$queryRaw`SELECT b."documentId",b.revision,b."legacyPartial",d."managementNumber",EXISTS(SELECT 1 FROM "PayrollPayableAllocation" a JOIN "BankLedgerEntry" e ON e.id=a."entryId" AND e."orgId"=a."orgId" JOIN "PayrollPayableItem" p ON p.id=a."payrollItemId" AND p."orgId"=a."orgId" WHERE a."orgId"=b."orgId" AND p."documentId"=b."documentId" AND e."voidedAt" IS NULL) AS paid
 FROM "PayrollPaymentBasis" b JOIN "PayrollPayableDocument" d ON d.id=b."documentId" AND d."orgId"=b."orgId" JOIN "PayrollPayableItem" i ON i."documentId"=b."documentId" AND i."orgId"=b."orgId" AND i."snapshotRevision"=b.revision AND i."voidedAt" IS NULL
 WHERE d."orgId"=${orgId} AND d."snapshotId"=${snapshotId} ORDER BY b.revision DESC,i.id LIMIT 1`;
 return basis||null;
}

// Run on startup and before requests at each Vietnam date boundary.
export function scheduledPayrollRelocks(db:any) {
 let completedDay='', running:Promise<void>|undefined;
 const refresh=async():Promise<void>=>{
  const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date());
  if(completedDay===day)return;
  if(running){await running;return refresh();}
  running=(async()=>{
   await db.$queryRaw`SELECT baro_payroll_relock_due_snapshots()`;
   completedDay=day;
  })().finally(()=>{running=undefined;});
  await running;
 };
 return refresh;
}
