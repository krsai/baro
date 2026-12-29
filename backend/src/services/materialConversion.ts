import {Prisma} from '@prisma/client';
import {createHttpError} from '../utils/http';
import {isWindingUnit} from './materialWinding';
const ExactDecimal=Prisma.Decimal.clone({precision:80});

const factors:Record<string,[string,string]>={
 M:['length','1'],METER:['length','1'],METRE:['length','1'],CM:['length','.01'],MM:['length','.001'],KM:['length','1000'],
 YD:['length','.9144'],YARD:['length','.9144'],IN:['length','.0254'],INCH:['length','.0254'],FT:['length','.3048'],
 KG:['weight','1'],G:['weight','.001'],MG:['weight','.000001'],T:['weight','1000'],TON:['weight','1000'],LB:['weight','.45359237'],OZ:['weight','.028349523125'],
 M2:['area','1'],SQM:['area','1'],CM2:['area','.0001'],FT2:['area','.09290304'],
 M3:['volume','1'],CBM:['volume','1'],L:['volume','.001'],LITER:['volume','.001'],ML:['volume','.000001'],
 PCS:['count','1'],PC:['count','1'],EA:['count','1'],PIECE:['count','1'],
};
// Count units retain their physical meaning even in legacy PACKAGING snapshots.
export const isBundleUnit=(unit:any)=>!factors[String(unit?.code||'').toUpperCase()]&&(unit?.categories?.some((c:string)=>['PACKAGING','BUNDLE','WINDING'].includes(c))||['CONE','BUNDLE'].includes(String(unit?.code||'').toUpperCase()));
export function physicalUnitMeasure(unit:any):{dimension:string;factor:Prisma.Decimal}|null{
 if(!unit||isBundleUnit(unit))return null;
 const known=factors[String(unit.code).toUpperCase()];
 return {dimension:known?.[0]||'unit:'+unit.id,factor:new ExactDecimal(known?.[1]||'1')};
}
export function unitMeasure(unit:any,attributes:any){
 if(attributes?.bundle){
  const b=attributes.bundle,inner=physicalUnitMeasure(b.unit);
  return inner&&positive(b.quantity)?{dimension:inner.dimension,factor:b.direction==='INVERSE'?inner.factor.div(b.quantity):inner.factor.mul(b.quantity)}:null;
 }
 if(isWindingUnit(unit))return typeof attributes?.winding?.lengthMeters==='string'&&/^\d{1,16}(\.\d{1,12})?$/.test(attributes.winding.lengthMeters)&&new ExactDecimal(attributes.winding.lengthMeters).gt(0)?{dimension:'length',factor:new ExactDecimal(attributes.winding.lengthMeters)}:null;
 if(isBundleUnit(unit)){
  const b=attributes?.bundle,inner=physicalUnitMeasure(b?.unit);
  return b&&inner&&positive(b.quantity)?{dimension:inner.dimension,factor:b.direction==='INVERSE'?inner.factor.div(b.quantity):inner.factor.mul(b.quantity)}:null;
 }
 return physicalUnitMeasure(unit);
}
const positive=(value:any)=>typeof value==='string'&&/^\d{1,12}(\.\d{1,4})?$/.test(value)&&new ExactDecimal(value).gt(0);
export async function prepareCompositeSpecs(db:any,input:any){
 let winding=input.winding??null,bundle=input.bundle??null;
 if(winding&&bundle)throw createHttpError(400,'INVALID_BUNDLE_SPEC');
 if(winding?.unitId!==undefined){
  if(!Number.isSafeInteger(winding.unitId)||winding.unitId<=0)throw createHttpError(400,'INVALID_WINDING_SPEC');
  const unit=await db.expenseUnit.findFirst({where:{id:winding.unitId,isActive:true}}),measure=physicalUnitMeasure(unit);
  if(!unit?.categories.includes('LENGTH')||measure?.dimension!=='length'||!positive(winding.length))throw createHttpError(400,'INVALID_WINDING_SPEC');
  winding={lengthMeters:new ExactDecimal(winding.length).mul(measure.factor).toFixed(),length:new ExactDecimal(winding.length).toFixed(),unitId:unit.id,unit};
 }
 if(bundle){
  if(!Number.isSafeInteger(bundle.unitId)||!positive(bundle.quantity)||bundle.direction!==undefined&&bundle.direction!=='INVERSE')throw createHttpError(400,'INVALID_BUNDLE_SPEC');
  const unit=await db.expenseUnit.findFirst({where:{id:bundle.unitId,isActive:true}});
  const measure=physicalUnitMeasure(unit);
  if(!measure||!['length','area','weight','volume','count'].includes(measure.dimension)||measure.dimension==='count'&&bundle.direction!=='INVERSE'&&!new ExactDecimal(bundle.quantity).isInteger())throw createHttpError(400,'INVALID_BUNDLE_SPEC');
  bundle={quantity:new ExactDecimal(bundle.quantity).toFixed(),unitId:unit.id,unit,...(bundle.direction?{direction:bundle.direction}:{})};
 }
 return {winding,bundle};
}

export async function assertMaterialReportingUnit(db:any,base:any,unit:any,attributes:any){
 if(!base?.materialSettings?.representativeUnitId)return;
 const target=await db.expenseUnit.findUnique({where:{id:base.materialSettings.representativeUnitId}});
 const from=unitMeasure(unit,attributes),to=physicalUnitMeasure(target);
 if(!from||!to||from.dimension!==to.dimension)throw createHttpError(400,'MATERIAL_UNIT_INCOMPATIBLE');
}

// The current representative changes the read projection only. Original unit,
// quantity, specification and all financial/approval snapshots remain untouched.
export async function representativeStock(db:any,orgId:number,rows:any[],byItem=false){
 const bases=await db.transactionCodeBase.findMany({where:{id:{in:[...new Set(rows.map(row=>row.baseId??row.master.baseSnapshot.id))]}},select:{id:true,materialSettings:true}});
 const units=await db.expenseUnit.findMany();
 const groups=new Map<string,any>();
 for(const source of rows){
  const row={...source,id:source.id??source.variantId};
  const baseId=row.baseId??row.master.baseSnapshot.id;
  const base=bases.find((b:any)=>b.id===baseId),target=units.find((u:any)=>u.id===base?.materialSettings?.representativeUnitId);
  const from=unitMeasure(row.master.unit,row.attributes),to=physicalUnitMeasure(target);
  if(!target||!from||!to||from.dimension!==to.dimension){
   groups.set('raw:'+row.id,{...row,...(target?{conversionUnavailable:true}:{representativeMissing:true}),sources:[row]});continue;
  }
  const {winding,bundle,...attributes}=row.attributes;
  const key=byItem?'item:'+row.itemId:JSON.stringify([baseId,attributes.owner?.id,attributes.type?.id,attributes.color?.id,attributes.dimensions||{},target.id]);
  const convert=(value:any)=>new ExactDecimal(value).mul(from.factor).div(to.factor);
  const quantity=convert(row.quantity??row.balance),previous=groups.get(key);
  if(previous){
   previous.exact=previous.exact.add(quantity);previous.sources.push(row);previous.colorMissing||=row.colorMissing;
   for(const field of ['received','issued'])if(row[field]!==undefined)previous[field]=new ExactDecimal(previous[field]||0).add(convert(row[field])).toFixed();
   if(row.lastDate>previous.lastDate)previous.lastDate=row.lastDate;
  }else{
   const totals=Object.fromEntries(['received','issued'].filter(field=>row[field]!==undefined).map(field=>[field,convert(row[field]).toFixed()]));
   groups.set(key,{...row,attributes,master:{...row.master,unit:target},exact:quantity,sources:[row],representative:true,...totals});
  }
 }
 return [...groups.values()].map(({exact,...row})=>exact===undefined?row:{...row,quantity:exact.toDecimalPlaces(16).toFixed(),...(row.balance!==undefined?{balance:exact.toDecimalPlaces(16).toFixed()}:{} )});
}
