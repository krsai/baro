import {createHttpError} from '../utils/http';
import {editTransaction} from '../utils/editRevision';

export async function factoryDeletionUsage(tx:any,orgId:number,id:number) {
  const [row]=await tx.$queryRawUnsafe('SELECT baro_factory_usage($1::integer,$2::integer) AS usage',id,orgId);
  return row.usage as Record<string,number>;
}

export async function changeFactoryLifecycle(db:any,orgId:number,actorId:number,id:number,input:any,remove=false) {
  if(!Number.isSafeInteger(id)||id<=0||!input||typeof input.updatedAt!=='string'||!Number.isFinite(Date.parse(input.updatedAt))||!remove&&typeof input.isActive!=='boolean')throw createHttpError(400,'FACTORY_INVALID_INPUT');
  return editTransaction(db,async(tx:any)=>{
    const actor=await tx.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE',orgRole:{in:['ADMIN','OPERATOR','ACCOUNTANT']}}});
    if(!actor)throw createHttpError(403,'ACTIVE_EMPLOYEE_REQUIRED');
    const [factory]=await tx.$queryRawUnsafe('SELECT * FROM "Factory" WHERE id=$1 AND "orgId"=$2 FOR UPDATE',id,orgId);
    if(!factory)throw createHttpError(404,'FACTORY_NOT_FOUND');
    if(new Date(factory.updatedAt).getTime()!==Date.parse(input.updatedAt))throw createHttpError(409,'FACTORY_CHANGED');
    await tx.$queryRawUnsafe("SELECT set_config('baro.factory_actor',$1,true)",String(actorId));
    if(remove){
      // Lock warehouses too: their FK writers must finish before inspecting usage.
      await tx.$queryRawUnsafe('SELECT id FROM "Warehouse" WHERE "factoryId"=$1 AND "orgId"=$2 ORDER BY id FOR UPDATE',id,orgId);
      const usage=await factoryDeletionUsage(tx,orgId,id);
      if(Object.keys(usage).length)return {ok:false,error:'FACTORY_IN_USE',usage};
      await tx.factory.delete({where:{id}});
      return {ok:true,deletedFactoryId:id};
    }
    if(factory.isActive===input.isActive)return {ok:true,id,isActive:factory.isActive,updatedAt:factory.updatedAt};
    const [result]=await tx.$queryRawUnsafe('UPDATE "Factory" SET "isActive"=$1,"updatedAt"=CURRENT_TIMESTAMP,"updatedByEmployeeId"=$2 WHERE id=$3 AND "orgId"=$4 RETURNING id,"isActive","updatedAt"',input.isActive,actorId,id,orgId);
    return {ok:true,...result};
  });
}
