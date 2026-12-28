import {createHttpError} from '../utils/http';

// Only pass employee IDs resolved by the server for this submission.
export function approvalReasonRequired(drafterId:number,approverIds:readonly number[]){
 return approverIds.some(id=>id!==drafterId);
}
export function validateApprovalReason(drafterId:number,approverIds:readonly number[],input:unknown){
 const reason=typeof input==='string'?input.trim():'';
 if(reason.length>1000||(!reason&&approvalReasonRequired(drafterId,approverIds)))throw createHttpError(400,'CHANGE_REASON_REQUIRED');
 return reason;
}
