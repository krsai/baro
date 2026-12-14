import {createHttpError} from '../utils/http';
import {ledgerMoney} from './bankLedger';

type EvidenceSource={documentType:'EXPENSE'|'INVOICE',documentId:string|number,documentNumber:string,itemId?:string,itemLine?:number|null,description?:string,rowClientKey?:string,code?:string,paymentScheduleId?:string};
// A transaction-local read explanation only. Keep the original rejection and
// rollback; never change allocations or infer a duplicate from a code/name.
export function ledgerEvidenceExceeded(currencyCode:string,source:EvidenceSource,total:bigint,allocated:bigint,requested:bigint,opening=0n){
 const remaining=total-allocated-opening;
 return Object.assign(createHttpError(400,'LEDGER_EXCEEDS_DOCUMENT'),{ledgerEvidenceIssue:{version:1,...source,currencyCode,
  documentAmount:ledgerMoney(total,currencyCode),allocatedAmount:ledgerMoney(allocated,currencyCode),openingAmount:ledgerMoney(opening,currencyCode),requestedAmount:ledgerMoney(requested,currencyCode),remainingAmount:ledgerMoney(remaining,currencyCode),excessAmount:ledgerMoney(requested-remaining,currencyCode),
 }});
}
