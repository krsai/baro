import {createHttpError} from '../utils/http';
import {approvalReviewDetail} from './approvalReview';
import {readWorkTimeRequest} from './workTimeRequests';

export const approvalTranslationTargets:any={
 EXPENSE_REQUEST:{column:'expenseRequestId',feature:'OUTSOURCING_RECORD'},
 CHANGE_APPROVAL:{column:'changeRequestId',feature:null},
 EXPENSE_DELETION:{column:'expenseDeletionRequestId',feature:'OUTSOURCING_RECORD'},
 WORK_TIME:{column:'workTimeRequestId',feature:'WORK_TIME'},
 INVENTORY:{column:'inventoryRequestId',feature:'INVENTORY_MOVEMENTS'},
 MATERIAL:{column:'materialRequestId',feature:'INVENTORY_MATERIALS'},
};
export async function authorizeApprovalTranslation(db:any,orgId:number,actorId:number,kind:string,id:string){
 if(kind==='WORK_TIME')await readWorkTimeRequest(db,orgId,actorId,id);
 else if(['EXPENSE_REQUEST','CHANGE_APPROVAL','EXPENSE_DELETION'].includes(kind))await approvalReviewDetail(db,orgId,actorId,kind,id);
 else{
  const table=kind==='INVENTORY'?'InventoryApprovalRequest':'MaterialRegistrationRequest';
  const [row]=await db.$queryRawUnsafe(`SELECT id FROM "${table}" WHERE id=$1 AND "orgId"=$2`,id,orgId);
  if(!row)throw createHttpError(404,'LOCAL_AI_DOCUMENT_NOT_FOUND');
 }
}
export async function readApprovalTranslations(db:any,orgId:number,kind:string,id:string){
 const target=approvalTranslationTargets[kind];
 if(!target||!id||id.length>128||kind==='EXPENSE_REQUEST'&&!/^[1-9]\d{0,8}$/.test(id))throw createHttpError(400,'LOCAL_AI_TARGET_REQUIRED');
 return db.$queryRawUnsafe(`SELECT r.status,r."sourceText",r.translations,r.model,r."errorCode" FROM "LocalAiRemark" r
 JOIN baro_current_approval_texts($1::text,$2::text,$3::integer) source ON source=r."sourceText" AND md5(source)=r."sourceHash"
 WHERE r."orgId"=$3 AND r."${target.column}"=$4 ORDER BY r."createdAt",r.id`,kind,id,orgId,kind==='EXPENSE_REQUEST'?Number(id):id);
}
