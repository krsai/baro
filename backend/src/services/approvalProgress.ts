// Dashboard projections only: never mutate saved slots, decisions or snapshots.
export async function approvalProgressRows(db:any,orgId:number,actorId:number,rows:any[]){
 const pending=rows.filter(row=>['REQUESTED','IN_REVIEW'].includes(row.status));
 const changes=pending.filter(row=>row.kind==='CHANGE_APPROVAL').map(row=>String(row.id));
 const expenses=pending.filter(row=>row.kind==='EXPENSE_REQUEST').map(row=>Number(row.id));
 const progress:any[]=[];
 if(changes.length)progress.push(...await db.$queryRawUnsafe(`SELECT c.id,'CHANGE_APPROVAL' AS kind,
  jsonb_array_length(c.policy->'resolvedStages') AS total,
  (SELECT count(*)::integer FROM "ChangeApprovalDecision" d WHERE d."orgId"=c."orgId" AND d."requestId"=c.id AND d.decision='APPROVED') AS approved,
  e.name AS "pendingName",e.id AS "pendingEmployeeId",c."requestedByEmployeeId" AS "drafterId",
  (e."approvalExcluded" OR baro_approval_payroll_excluded(c."orgId",e.id)) AS "pendingExcluded"
  FROM "ChangeApprovalRequest" c CROSS JOIN LATERAL (SELECT s.value FROM jsonb_array_elements(c.policy->'resolvedStages') WITH ORDINALITY s(value,n) WHERE NOT EXISTS(SELECT 1 FROM "ChangeApprovalDecision" d WHERE d."orgId"=c."orgId" AND d."requestId"=c.id AND d.position=s.n) ORDER BY s.n LIMIT 1) stage
  JOIN "Employee" e ON e.id=(stage.value->>'employeeId')::integer AND e."orgId"=c."orgId" WHERE c."orgId"=$1 AND c.id=ANY($2::text[]) AND c.status='PENDING'`,orgId,changes));
 if(expenses.length)progress.push(...await db.$queryRawUnsafe(`SELECT r.id,'EXPENSE_REQUEST' AS kind,
  (SELECT count(*)::integer FROM "ExpenseRequestApprovalStep" s WHERE s."orgId"=r."orgId" AND s."requestId"=r.id) AS total,
  (SELECT count(*)::integer FROM "ExpenseApprovalDecision" d WHERE d."orgId"=r."orgId" AND d."requestId"=r.id AND d.version=r.version AND d.decision='APPROVED') AS approved,
  e.name AS "pendingName",e.id AS "pendingEmployeeId",r."createdByEmployeeId" AS "drafterId",
  (e."approvalExcluded" OR baro_approval_payroll_excluded(r."orgId",e.id)) AS "pendingExcluded"
  FROM "ExpenseRequest" r CROSS JOIN LATERAL (SELECT s."employeeId" FROM "ExpenseRequestApprovalStep" s WHERE s."orgId"=r."orgId" AND s."requestId"=r.id AND NOT EXISTS(SELECT 1 FROM "ExpenseApprovalDecision" d WHERE d."orgId"=r."orgId" AND d."requestId"=r.id AND d.version=r.version AND d.position=s.position) ORDER BY s.position LIMIT 1) stage
  JOIN "Employee" e ON e.id=stage."employeeId" AND e."orgId"=r."orgId" WHERE r."orgId"=$1 AND r.id=ANY($2::integer[])`,orgId,expenses));
 return rows.map(row=>{
  const current=progress.find(item=>item.kind===row.kind&&String(item.id)===String(row.id));
  return current?{...row,approvalProgress:{approved:current.approved,total:current.total,pendingName:current.pendingName,pendingExcluded:current.pendingExcluded}}:row;
 });
}
