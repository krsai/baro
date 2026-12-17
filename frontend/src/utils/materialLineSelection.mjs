import {windingUnitLabel} from './materialWinding.mjs';
export function materialLineSelection(line,row){
 const data=row?.data||{},details={...line.details};
 for(const key of ['length','width','height']){delete details[key];if(data.details?.[key])details[key]=data.details[key];}
 if(!line.itemId&&(data.unit||line.materialItemSnapshot?.winding)){
  delete details.quantityUnit;
  if(data.bundle)details.quantityUnit=data.bundle.direction==='INVERSE'?`${data.unit.code}(1 ${data.bundle.unit?.code||''} \u2248 ${data.bundle.quantity} ${data.unit.code})`:`${data.unit.code}(${data.bundle.quantity}${data.bundle.unit?.code||''})`;
  else if(data.winding)details.quantityUnit=windingUnitLabel(data.unit,data,data.unit?.code||'');
 }
 return {materialMeasure:undefined,materialReportingUnit:undefined,materialSelectionRequired:false,materialItemId:row?.id||null,materialItemSnapshot:row?{id:row.id,baseId:row.baseId,industryId:row.industryId,unitId:row.unitId,...data}:null,itemOwnerOrgId:data.itemOwnerOrgId||null,itemOwnerSnapshot:data.itemOwnerSnapshot||null,itemCustomerId:data.itemCustomerId||null,itemTypeId:data.itemTypeId||null,itemAttributeSnapshot:data.itemAttributeSnapshot||null,unitId:row?.unitId||'',unit:data.unit||null,details};
}

// Default only on explicit selection, never while rendering a saved/restored line.
export function materialExpenseLineSelection(line,row,reportingUnit){
 const selection=materialLineSelection(line,row);
 if(!row||!reportingUnit||line.itemId)return selection;
 if(line.materialItemId===row.id&&line.materialItemSnapshot?.variantId===row.data?.variantId){
  return {...selection,unitId:line.unitId,unit:line.unit,materialMeasure:line.materialMeasure,materialReportingUnit:line.materialReportingUnit,details:{...selection.details,...(line.details?.quantityUnit?{quantityUnit:line.details.quantityUnit}:{})}};
 }
 const details={...selection.details,quantityUnit:reportingUnit.nameEn||reportingUnit.code};
 return {...selection,unitId:reportingUnit.id,unit:reportingUnit,materialReportingUnit:reportingUnit,materialMeasure:{bundle:null,winding:null},details};
}
