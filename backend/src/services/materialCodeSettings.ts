import {createHttpError} from '../utils/http';
import {UNIT_CATEGORIES} from './materialUnits';
export const MATERIAL_STOCK_FIELDS=['customer','type','color','unit','dimensions'];
export function materialItemRequirements(base:any){
 const settings=base.materialSettings??{},inputs=settings.masterInputs,mode=(value:any)=>['REQUIRED','OPTIONAL'].includes(value)?value:'HIDDEN';
 return {type:mode(inputs===undefined?base.attributeInputs?.type:inputs.type),color:mode(inputs===undefined?settings.colorInput:inputs.color)};
}
export function materialCodeSettings(value:any,inputs?:any){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!['enabled','stockFields','colorInput','unitInput','masterInputs','unitIds','unitCategories','representativeUnitId'].includes(key))||typeof value.enabled!=='boolean')throw createHttpError(400,'INVALID_INPUT_OPTION');
 if(value.representativeUnitId!==undefined&&(!Number.isSafeInteger(value.representativeUnitId)||value.representativeUnitId<=0))throw createHttpError(400,'MATERIAL_REPRESENTATIVE_UNIT_REQUIRED');
 const unitCategories=value.unitCategories;
 if(unitCategories!==undefined&&(!Array.isArray(unitCategories)||!unitCategories.length||unitCategories.some((category:any)=>!UNIT_CATEGORIES.includes(category))||new Set(unitCategories).size!==unitCategories.length||value.unitIds!==undefined))throw createHttpError(400,'MATERIAL_CODE_UNIT_REQUIRED');
 const unitIds=value.unitIds;
 if(unitIds!==undefined&&(!Array.isArray(unitIds)||!unitIds.length||unitIds.some((id:any)=>!Number.isSafeInteger(id)||id<=0)||new Set(unitIds).size!==unitIds.length))throw createHttpError(400,'MATERIAL_CODE_UNIT_REQUIRED');
 const masterInputs=value.masterInputs;
 if(masterInputs!==undefined&&(!masterInputs||typeof masterInputs!=='object'||Array.isArray(masterInputs)||Object.keys(masterInputs).some(key=>!['owner','customer','type','color','dimensions'].includes(key))||Object.values(masterInputs).some(mode=>!['REQUIRED','HIDDEN'].includes(mode as string))))throw createHttpError(400,'INVALID_INPUT_OPTION');
 const stockFields=value.stockFields??[],colorInput=value.colorInput??'HIDDEN',unitInput=value.unitInput??'REQUIRED';
 if(!Array.isArray(stockFields)||stockFields.some((key:any)=>!MATERIAL_STOCK_FIELDS.includes(key))||new Set(stockFields).size!==stockFields.length||!['HIDDEN','OPTIONAL','REQUIRED'].includes(colorInput)||unitInput!=='REQUIRED')throw createHttpError(400,'INVALID_INPUT_OPTION');
 if(value.enabled){
  if(!stockFields.includes('unit'))throw createHttpError(400,'INVALID_INPUT_OPTION');
  if(masterInputs===undefined&&inputs&&stockFields.some((key:string)=>key==='unit'?false:key==='color'?colorInput==='HIDDEN':key==='dimensions'?!inputs.requiredFields?.includes('length'):(inputs.attributeInputs?.[key]??'HIDDEN')==='HIDDEN'))throw createHttpError(400,'INVALID_INPUT_OPTION');
 }
 return {...(value.representativeUnitId===undefined?{}:{representativeUnitId:value.representativeUnitId}),...(unitCategories===undefined?{}:{unitCategories:UNIT_CATEGORIES.filter(category=>unitCategories.includes(category))}),...(unitIds===undefined?{}:{unitIds}),enabled:value.enabled,colorInput,unitInput,stockFields:MATERIAL_STOCK_FIELDS.filter(key=>stockFields.includes(key)),...(masterInputs===undefined?{}:{masterInputs})};
}

// An absent masterInputs retains the meaning of already saved catalogue settings.
export function materialMasterCode(code:any){
 const base=code.base??code,m=base.materialSettings??{},inputs=m.masterInputs;
 if(inputs===undefined)return {...code,base:{...base,attributeInputs:{...base.attributeInputs,owner:'HIDDEN',customer:'HIDDEN',type:'HIDDEN'},materialSettings:{...m,colorInput:'HIDDEN'}}};
 return {...code,base:{...base,attributeInputs:{owner:'HIDDEN',customer:'HIDDEN',type:'HIDDEN'},requiredFields:inputs.dimensions==='REQUIRED'?['length','width']:[],materialSettings:{...m,colorInput:'HIDDEN'}}};
}
