export function laborQuotationMiddleware(gates:any){
 return async(req:any,res:any,next:any)=>{
  const pricing=/^\/customers\/\d+\/(?:quantity-buckets|sales-currencies|sales-prices)(?:\/|$)/.test(req.path);
  if(!pricing&&!(req.path==='/customers'&&req.query.quotation==='1'))return next();
  const ctx=await gates.requireOrgRole(req,res,{allowedRoles:['ADMIN','OPERATOR','ACCOUNTANT'],allowSystemAdmin:false});if(!ctx)return;
  if(ctx.organization.type!=='MANUFACTURER'||!await gates.canAccess({orgType:ctx.organization.type,orgRole:ctx.orgMembership.role,feature:'LABOR_QUOTATION'}))return res.status(403).json({error:'LABOR_QUOTATION_ACCESS_DENIED'});
  return next();
 };
}
