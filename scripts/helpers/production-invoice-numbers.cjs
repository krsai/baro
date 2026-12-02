const triggerSql=`SELECT tgname,tgenabled FROM pg_trigger WHERE tgrelid='"Invoice"'::regclass AND NOT tgisinternal ORDER BY tgname`;
exports.inspect=async db=>db.$transaction(async tx=>{
 await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
 const invoices=await tx.invoice.findMany({orderBy:[{issuedAt:'asc'},{id:'asc'}],select:{id:true,sellerOrgId:true,invoiceNumber:true,status:true,issuedAt:true,snapshot:true,revisionOfInvoiceId:true}});
 return {action:'inspect-invoice-numbers',invoices:invoices.map(({snapshot,...row})=>({...row,date:snapshot?.fields?.date,snapshotNumber:snapshot?.fields?.number})),triggers:await tx.$queryRawUnsafe(triggerSql)};
},{isolationLevel:'RepeatableRead',timeout:30000});

// Current management numbers must preserve issued snapshots. Use the scoped
// backend/scripts/renumber-existing-documents.js workflow for authorized changes.
exports.renumber=async()=>{throw Object.assign(Error('LEGACY_INVOICE_RENUMBER_RETIRED'),{code:'LEGACY_INVOICE_RENUMBER_RETIRED'});};
