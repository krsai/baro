import {materialUnitDimension,requiresMaterialMeasure,validBundle,validWinding,usesLegacyWinding} from '../constants/materialConversion.js';

export const materialDocumentSpecs=line=>line.materialMeasure??{bundle:line.materialItemSnapshot?.bundle??null,winding:line.materialItemSnapshot?.winding??null};
export function validMaterialDocumentMeasure(line){
 if(!line.materialItemId)return true;
 const unit=line.unit||line.materialItemSnapshot?.unit,target=line.materialReportingUnit;
 const specs=materialDocumentSpecs(line);
 if(target)return !requiresMaterialMeasure(unit,target)||(usesLegacyWinding(unit,specs.winding,specs.bundle)?validWinding(specs.winding):validBundle(specs.bundle));
 if(line.unitId!==line.materialItemSnapshot?.unitId&&(!materialUnitDimension(unit)||materialUnitDimension(unit)!==materialUnitDimension(line.materialItemSnapshot?.unit)))return validBundle(specs.bundle);
 return true;
}

const factors={M:'1',METER:'1',METRE:'1',CM:'.01',MM:'.001',KM:'1000',YD:'.9144',YARD:'.9144',IN:'.0254',INCH:'.0254',FT:'.3048',KG:'1',G:'.001',MG:'.000001',T:'1000',TON:'1000',LB:'.45359237',OZ:'.028349523125',M2:'1',SQM:'1',CM2:'.0001',FT2:'.09290304',M3:'1',CBM:'1',L:'.001',LITER:'.001',ML:'.000001',PCS:'1',PC:'1',EA:'1',PIECE:'1'};
const fraction=value=>{const [whole,decimal='']=String(value).split('.');return [BigInt((whole||'0')+decimal),10n**BigInt(decimal.length)];};
export function materialDocumentTotal(quantity,unit,target,specs={}){
 if(!/^\d+(\.\d{1,4})?$/.test(String(quantity))||!target)return '';
 let n,d,inner=unit;
 if(specs.bundle){
  if(!validBundle(specs.bundle))return '';
  inner=specs.bundle.unit;[n,d]=fraction(specs.bundle.quantity);
  if(specs.bundle.direction==='INVERSE')[n,d]=[d,n];
 }else if(specs.winding?.length&&specs.winding.unit){
  if(!validWinding(specs.winding))return '';
  inner=specs.winding.unit;[n,d]=fraction(specs.winding.length);
 }else if(specs.winding?.lengthMeters){inner={code:'m'};[n,d]=fraction(specs.winding.lengthMeters);}
 else [n,d]=[1n,1n];
 if(materialUnitDimension(inner)!==materialUnitDimension(target)||!factors[String(inner?.code).toUpperCase()]||!factors[String(target.code).toUpperCase()])return '';
 const [qn,qd]=fraction(quantity),[an,ad]=fraction(factors[String(inner.code).toUpperCase()]),[bn,bd]=fraction(factors[String(target.code).toUpperCase()]);
 n*=qn*an*bd;d*=qd*ad*bn;
 const scale=16,rounded=(n*10n**BigInt(scale)+d/2n)/d,digits=rounded.toString().padStart(scale+1,'0');
 return (digits.slice(0,-scale)+'.'+digits.slice(-scale)).replace(/\.?0+$/,'');
}
