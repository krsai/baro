export function withDocumentNumbers(db,state){
 state.documentNumberCounters ||= {};
 const raw=db.$queryRawUnsafe;
 db.$queryRawUnsafe=async(sql,...args)=>{
  if(!sql.includes('SELECT baro_allocate_document_number('))return raw?.(sql,...args);
  // Stable labels for editor/service doubles. Number format and the actual
  // database allocator are verified by the document-number SQL suites.
  const [orgId,kind,manual]=args;if(manual)return [{number:manual}];
  const key=`fixture:${orgId}:${kind}`,sequence=(state.documentNumberCounters[key]||0)+1;
  state.documentNumberCounters[key]=sequence;
  return [{number:`${kind}-2026-${String(sequence).padStart(6,'0')}`}];
 };
 const original=db.systemSetting.findUnique;
 db.systemSetting.findUnique=async args=>args.where.key.startsWith('DOCUMENT_NUMBER:')?(state.documentNumberCounters[args.where.key]||null):original(args);
 db.systemSetting.upsert=async({where,create,update})=>state.documentNumberCounters[where.key]={key:where.key,value:(state.documentNumberCounters[where.key]?update:create).value};
 const first=db.expenseRequest.findFirst;
 db.expenseRequest.findFirst=async args=>{
  const w=args.where;
  if(w.managementNumber!==undefined)return (state.documents||[]).find(row=>row.orgId===w.orgId&&(w.managementNumber===null?row.id===w.id&&row.managementNumber==null:String(row.managementNumber||'').toLowerCase()===w.managementNumber.equals.toLowerCase()))||null;
  return first(args);
 };
 return db;
}
