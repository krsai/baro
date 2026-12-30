// Call after the scoped read/write has authorized this specific record.
// Trigger allocations are visible to a subsequent statement, not INSERT RETURNING.
export async function namedDocument(db:any,orgId:number,source:'FreightDocument'|'ShippingSettlementIssue',row:any){
 const id=source==='FreightDocument'?row.id:row.chargeId;
 const [file]=await db.$queryRawUnsafe('SELECT baro_document_name($1::integer,$2::text,$3::text) AS name',orgId,source,id);
 return file?.name?{...row,fileName:file.name}:row;
}
