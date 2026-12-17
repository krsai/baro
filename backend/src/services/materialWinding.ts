import {createHash} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {createHttpError} from '../utils/http';

export const isWindingUnit=(unit:any)=>unit?.categories?.includes('WINDING')||String(unit?.code||'').toLowerCase()==='cone';
export function windingSpec(value:any,required=false){
 if(value==null){if(required)throw createHttpError(400,'WINDING_SPEC_REQUIRED');return null;}
 if(typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!['lengthMeters','length','unitId','unit'].includes(key))||typeof value.lengthMeters!=='string'||!(value.unitId===undefined?/^\d{1,12}(\.\d{1,4})?$/:/^\d{1,16}(\.\d{1,12})?$/).test(value.lengthMeters)||new Prisma.Decimal(value.lengthMeters).lte(0))throw createHttpError(400,'INVALID_WINDING_SPEC');
 return {...value,lengthMeters:new Prisma.Decimal(value.lengthMeters).toFixed()};
}
export function inventoryVariantIdentity(ownerId:number,colorId:any,typeId:any,dimensions:any,winding?:any,bundle?:any){
 const values:any[]=[ownerId,colorId??null,typeId??null,dimensions||{}];
 if(winding)values.push({lengthMeters:winding.lengthMeters});
 if(bundle)values.push({bundle:{quantity:bundle.quantity,unitId:bundle.unitId,...(bundle.direction?{direction:bundle.direction}:{})}});
 return createHash('sha256').update(JSON.stringify(values)).digest('hex');
}

export const windingUnitLabel=(unit:any,attributes:any,fallback='')=>attributes?.bundle?(attributes.bundle.direction==='INVERSE'?`${unit.code}(1 ${attributes.bundle.unit?.code||''} ≈ ${attributes.bundle.quantity} ${unit.code})`:`${unit.code}(${attributes.bundle.quantity}${attributes.bundle.unit?.code||''})`):isWindingUnit(unit)&&attributes?.winding?.lengthMeters?`${unit.code}(${new Prisma.Decimal(attributes.winding.length??attributes.winding.lengthMeters).toString()}${attributes.winding.unit?.code||'m'})`:fallback;
