import {windingUnitLabel} from './materialWinding.mjs';
export function materialLineSelection(line,row){
 const data=row?.data||{},details={...line.details};
 for(const key of ['length','width','height']){delete details[key];if(data.details?.[key])details[key]=data.details[key];}
 if(!line.itemId&&(data.unit||line.materialItemSnapshot?.winding)){
  delete details.quantityUnit;
  if(data.bundle)details.quantityUnit=`${data.unit.code}(${data.bundle.quantity}${data.bundle.unit?.code||''})`;
  else if(data.winding)details.quantityUnit=windingUnitLabel(data.unit,data,data.unit?.code||'');
 }
 return {materialSelectionRequired:false,materialItemId:row?.id||null,materialItemSnapshot:row?{id:row.id,baseId:row.baseId,industryId:row.industryId,unitId:row.unitId,...data}:null,itemOwnerOrgId:data.itemOwnerOrgId||null,itemOwnerSnapshot:data.itemOwnerSnapshot||null,itemCustomerId:data.itemCustomerId||null,itemTypeId:data.itemTypeId||null,itemAttributeSnapshot:data.itemAttributeSnapshot||null,unitId:row?.unitId||'',unit:data.unit||null,details};
}
