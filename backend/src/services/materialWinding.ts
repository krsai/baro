import {createHash} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {createHttpError} from '../utils/http';

export const isWindingUnit=(unit:any)=>unit?.categories?.includes('WINDING')||String(unit?.code||'').toLowerCase()==='cone';
export function windingSpec(value:any,required=false){
 if(value==null){if(required)throw createHttpError(400,'WINDING_SPEC_REQUIRED');return null;}
 if(typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>key!=='lengthMeters')||typeof value.lengthMeters!=='string'||!/^\d{1,12}(\.\d{1,4})?$/.test(value.lengthMeters)||new Prisma.Decimal(value.lengthMeters).lte(0))throw createHttpError(400,'INVALID_WINDING_SPEC');
 return {lengthMeters:new Prisma.Decimal(value.lengthMeters).toString()};
}
export function inventoryVariantIdentity(ownerId:number,colorId:any,typeId:any,dimensions:any,winding?:any){
 const values:any[]=[ownerId,colorId??null,typeId??null,dimensions||{}];
 if(winding)values.push(winding);
 return createHash('sha256').update(JSON.stringify(values)).digest('hex');
}

export const windingUnitLabel=(unit:any,attributes:any,fallback='')=>isWindingUnit(unit)&&attributes?.winding?.lengthMeters?`${unit.code}(${new Prisma.Decimal(attributes.winding.lengthMeters).toString()}m)`:fallback;
