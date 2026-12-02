import {createHttpError} from '../utils/http';
import {storedDocumentEvidence} from './documentEvidence';
import {approvalState} from './bankEvidence';

const fail=():never=>{throw createHttpError(404,'LEDGER_INVALID_EVIDENCE');};
function ids(value:any,limit=50):string[]{
 let values:any;try{values=JSON.parse(value||'[]');}catch{return fail();}
 if(!Array.isArray(values)||values.length>limit||values.some(id=>typeof id!=='string'||!id||id.length>100))return fail();
 return [...new Set(values)];
}

// Read-through references only: no attachment links, snapshots, or source records are written.
export async function linkedLedgerEvidence(db:any,orgId:number,actorId:number,query:any){
 if(!Number.isSafeInteger(actorId)||!await db.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE',orgRole:{in:['ADMIN','ACCOUNTANT']}}}))throw createHttpError(403,'LEDGER_ACCESS_DENIED');
 const expenseItemIds=ids(query.expenseItemIds,2500),invoiceIds=ids(query.invoiceIds);
 let requestIds:any;try{requestIds=JSON.parse(query.expenseRequestIds||'[]');}catch{return fail();}
 if(!Array.isArray(requestIds)||requestIds.length>50||requestIds.some(id=>!Number.isSafeInteger(id)||id<=0))return fail();
 const expenseRequestIds=[...new Set<number>(requestIds)];
 let historical:any[]=[];
 if(query.entryId){
  const entry=await db.bankLedgerEntry.findFirst({where:{id:String(query.entryId),orgId},select:{id:true,documentId:true}});if(!entry)return fail();
  historical=await db.bankLedgerEvidenceAllocation.findMany({where:{orgId,entry:entry.documentId?{orgId,documentId:entry.documentId}:{orgId,id:entry.id}},select:{expenseItemId:true,invoiceId:true}});
 }
 const historicalCosts=historical.length?await db.partnerTransactionCost.findMany({where:{orgId,id:{in:historical.map(row=>row.expenseItemId).filter(Boolean)}},select:{expenseRequestId:true}}):[];
 const costs=expenseItemIds.length?await db.partnerTransactionCost.findMany({where:{orgId,id:{in:expenseItemIds}},include:{expenseRequest:{include:{items:true}}}}):[];
 const invoices=invoiceIds.length?await db.invoice.findMany({where:{sellerOrgId:orgId,id:{in:invoiceIds}}}):[];
 if(costs.length!==expenseItemIds.length||invoices.length!==invoiceIds.length)return fail();
 const explicit=expenseRequestIds.length?await db.expenseRequest.findMany({where:{orgId,id:{in:expenseRequestIds}},include:{items:true}}):[];
 if(explicit.length!==expenseRequestIds.length)return fail();
 const requests=[...new Map([...costs.map((cost:any)=>[cost.expenseRequestId,cost.expenseRequest]),...explicit.map((request:any)=>[request.id,request])]).values()] as any[];
 const documents:any[]=[];
 for(const request of requests){
  if(!request||request.orgId!==orgId)return fail();
  const state=await approvalState(db,orgId,request.id);
  if((!state.approved||request.deletedAt)&&!historicalCosts.some((row:any)=>row.expenseRequestId===request.id))return fail();
  documents.push({kind:'EXPENSE',id:request.id,number:request.managementNumber||`EXP-${request.id}`,status:request.deletedAt?'DELETED':state.approved?'APPROVED':'UNAPPROVED',sourcePath:`/outsourcing-record/edit/request/${request.id}`,files:storedDocumentEvidence(request,request.items)});
 }
 for(const invoice of invoices){
  if((invoice.status!=='ISSUED'||invoice.deletedAt)&&!historical.some(row=>row.invoiceId===invoice.id))return fail();
  // The issued app document is evidence in its own right, even with no files.
  documents.push({kind:'INVOICE',id:invoice.id,number:invoice.invoiceNumber,status:invoice.deletedAt?'DELETED':invoice.status,sourcePath:`/invoices/${encodeURIComponent(invoice.id)}`,files:storedDocumentEvidence(invoice.snapshot),appDocument:true});
 }
 return {documents};
}
