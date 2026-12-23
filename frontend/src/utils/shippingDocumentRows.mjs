export const shippingDocumentKinds=['MASTER','HOUSE','COMMERCIAL_INVOICE','PACKING_LIST','AN','DO','POD','MANIFEST'];
const completeBill=row=>Boolean(row.number?.trim()&&['shipper','consignee','origin','destination','cargo','unit'].every(key=>String(row.data?.[key]||'').trim())&&Number(row.data?.quantity)>0&&Number(row.data?.weightKg)>0);
export function shippingDocumentRows(job,imports=[]){
 return shippingDocumentKinds.map(kind=>{
  const bills=['MASTER','HOUSE'].includes(kind)?(job.bills||[]).filter(row=>row.kind===kind):[];
  const documents=(job.documents||[]).filter(row=>row.kind===kind);
  const analyses=imports.filter(row=>(row.kind==='REFERENCE'?row.documentKind:row.kind)===kind);
  const fileIds=new Set([...bills.map(row=>row.data?.sourceImportId),...analyses.map(row=>row.id)].filter(id=>id&&!(job.removedImportIds||[]).includes(id)));
  const files=bills.length||analyses.length?fileIds.size:documents.filter(row=>(row.sourceMode||row.snapshot?.tradeDocument?.sourceMode)==='FILE').length;
  return {kind,bills,documents,analyses,files,complete:bills.filter(completeBill).length+documents.filter(row=>(row.sourceMode||row.snapshot?.tradeDocument?.sourceMode)==='FORM').length,drafts:bills.filter(row=>!completeBill(row)).length,pending:analyses.filter(row=>row.status==='PENDING').length,processing:analyses.filter(row=>row.status==='PROCESSING').length,failed:analyses.filter(row=>row.status==='FAILED').length,registrationFailed:analyses.filter(row=>row.registrationError&&!row.registeredBillId).length,generated:documents.filter(row=>!['COMMERCIAL_INVOICE','PACKING_LIST'].includes(row.kind)).length};
 });
}
