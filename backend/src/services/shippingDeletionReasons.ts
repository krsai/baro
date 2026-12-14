import {createHttpError} from '../utils/http';

// Retain operational records; only saved DN/CN or real financial links block deletion.
export async function assertShippingDeletable(db:any,row:any,orgId:number){
 const [state]=await db.$queryRawUnsafe('SELECT EXISTS(SELECT 1 FROM "ShippingJobDeletion" WHERE "jobId"=$1) AS deleted,baro_shipping_financial_blockers($1) AS reasons',row.id);
 if(state.deleted)throw createHttpError(409,'SHIPPING_DELETED');
 if(!state.reasons.length)return;
 const reasons=row.orgId===orgId?state.reasons:[{kind:'FINANCIAL_DOCUMENTS'}];
 throw Object.assign(createHttpError(409,'SHIPPING_DELETE_BLOCKED'),{shippingDeletionIssue:{version:1,reasons}});
}
