import React from 'react';
import {Stack,TextField,MenuItem,Typography} from '@mui/material';
import MaterialMeasureFields from './MaterialMeasureFields';
import {materialItemName} from '../constants/materialItems';
import {requiresMaterialMeasure} from '../constants/materialConversion';
import {materialDocumentSpecs,materialDocumentTotal} from '../utils/materialDocumentMeasure.mjs';
import {formatNumericValue} from '../utils/numericPresentation.mjs';

export default function MaterialDocumentUnit({line,units,reportingUnit,languageCode,label,disabled,onChange,mode='all'}){
 const unit=units.find(value=>value.id===line.unitId)||line.unit||line.materialItemSnapshot?.unit;
 const specs=materialDocumentSpecs(line),needsMeasure=requiresMaterialMeasure(unit,reportingUnit);
 const total=materialDocumentTotal(line.quantity,unit,reportingUnit,specs);
 const apply=materialMeasure=>onChange({materialMeasure,materialReportingUnit:reportingUnit});
 return <Stack spacing={1} data-material-document-unit>
  {mode!=='measure'&&<TextField size="small" fullWidth select label={label} value={line.unitId||''} disabled={disabled} onChange={event=>{
   const next=units.find(value=>value.id===Number(event.target.value));
   const original=next?.id===line.materialItemSnapshot?.unitId;
   onChange({unitId:next.id,unit:next,materialReportingUnit:reportingUnit,materialMeasure:{bundle:original?line.materialItemSnapshot?.bundle??null:null,winding:original?line.materialItemSnapshot?.winding??null:null},details:{...line.details,quantityUnit:materialItemName(next,'en')||next.code}});
  }}>
   {[...units,...(unit&&!units.some(value=>value.id===unit.id)?[unit]:[])].filter(value=>value.isActive!==false||value.id===line.unitId).map(value=><MenuItem key={value.id} value={value.id}>{materialItemName(value,languageCode)||value.code}</MenuItem>)}
  </TextField>}
  {mode!=='unit'&&needsMeasure&&<MaterialMeasureFields unit={unit} reportingUnit={reportingUnit} units={units} bundle={specs.bundle} winding={specs.winding} onBundleChange={bundle=>apply({bundle,winding:null})} onWindingChange={winding=>apply({winding,bundle:null})} disabled={disabled} languageCode={languageCode}/>}
  {mode!=='measure'&&total&&<Typography variant="caption" data-material-reporting-total>{languageCode==='ko'?'재고 집계':languageCode==='vi'?'Tổng tồn kho':'Stock total'}: {formatNumericValue(total)} {reportingUnit.code}</Typography>}
 </Stack>;
}
