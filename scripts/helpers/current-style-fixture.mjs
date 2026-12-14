// Seed both sides of the current product/production-style relationship. Native
// PostgreSQL fixtures must satisfy the same required FKs as application writes.
export async function currentStyle(db, data) {
 const ownerOrgId=data.customerOrgId||data.orgId;
 const product=await db.styleProduct.create({data:{ownerOrgId,fields:data}});
 await db.styleProductRevision.create({data:{productId:product.id,revision:1,ownerOrgId,actorOrgId:data.orgId,fields:data}});
 return db.style.create({data:{...data,productStyleId:product.id,productOwnerOrgId:ownerOrgId,appliedProductRevision:1}});
}
