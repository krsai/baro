import React,{useEffect,useState} from 'react';
import {Stack,TextField,MenuItem,Typography,Button,DialogTitle,DialogContent,DialogActions} from '@mui/material';
import Dialog from './AppDialog';
import MaterialMeasureFields from './MaterialMeasureFields';
import {materialItemName} from '../constants/materialItems';
import {requiresMaterialMeasure,validBundle,validWinding,usesLegacyWinding} from '../constants/materialConversion';
import {materialDocumentSpecs} from '../utils/materialDocumentMeasure.mjs';
import {formatNumericValue} from '../utils/numericPresentation.mjs';
import {keyboardAction} from '../utils/keyboardPolicy.mjs';

const text={
 ko:{title:'단위 환산',input:'입력 단위',stock:'재고 집계 단위',enter:'환산 입력',edit:'환산 수정',apply:'적용',cancel:'취소',help:'입력 단위와 재고 집계 단위를 연결하는 환산량을 입력하세요. 대략값도 입력할 수 있습니다.'},
 en:{title:'Unit conversion',input:'Input unit',stock:'Stock reporting unit',enter:'Enter conversion',edit:'Edit conversion',apply:'Apply',cancel:'Cancel',help:'Enter the conversion between the input unit and the stock reporting unit. An estimate is allowed.'},
 vi:{title:'Quy đổi đơn vị',input:'Đơn vị nhập',stock:'Đơn vị tổng hợp tồn kho',enter:'Nhập quy đổi',edit:'Sửa quy đổi',apply:'Áp dụng',cancel:'Hủy',help:'Nhập lượng quy đổi giữa đơn vị nhập và đơn vị tổng hợp tồn kho. Có thể nhập giá trị ước tính.'},
};
const valid=(unit,specs)=>usesLegacyWinding(unit,specs.winding,specs.bundle)?validWinding(specs.winding):validBundle(specs.bundle);

export default function MaterialDocumentUnit({line,units,reportingUnit,languageCode,label,disabled,onChange,onEditingChange,renderUnit,renderFields,measureUnits=units,presets=[]}){
 const t=text[languageCode]||text.en,[editor,setEditor]=useState(null);
 const unit=units.find(value=>value.id===line.unitId)||line.unit||line.materialItemSnapshot?.unit;
 const specs=materialDocumentSpecs(line),needsMeasure=requiresMaterialMeasure(unit,reportingUnit);
 useEffect(()=>{onEditingChange?.(Boolean(editor));},[Boolean(editor),onEditingChange]);
 useEffect(()=>()=>onEditingChange?.(false),[onEditingChange]);
 useEffect(()=>{setEditor(null);},[line.key,line.materialItemId,line.materialItemSnapshot?.variantId,line.unitId,reportingUnit?.id,disabled]);
 const open=(next,nextSpecs)=>setEditor({unit:next,specs:structuredClone(nextSpecs)});
 const update=(next,materialMeasure)=>onChange({unitId:next.id,unit:next,materialReportingUnit:reportingUnit,materialMeasure,details:{...line.details,quantityUnit:materialItemName(next,'en')||next.code}});
 const bundle=specs.bundle,inverse=bundle?.direction==='INVERSE';
 const rate=bundle?`1 ${inverse?bundle.unit?.code:unit.code} ≈ ${formatNumericValue(bundle.quantity)} ${inverse?unit.code:bundle.unit?.code}`:(specs.winding?.lengthMeters||specs.winding?.length)?`1 ${unit.code} ≈ ${specs.winding.length??specs.winding.lengthMeters} ${specs.winding.unit?.code||'m'}`:'';
 const choose=next=>{if(!next||next.id===line.unitId)return;
   const original=next.id===line.materialItemSnapshot?.unitId;
   const nextSpecs={bundle:original?line.materialItemSnapshot?.bundle??null:null,winding:original?line.materialItemSnapshot?.winding??null:null};
   if(requiresMaterialMeasure(next,reportingUnit))open(next,nextSpecs);else update(next,nextSpecs);
 };
 const unitField=renderUnit?renderUnit(choose):<TextField size="small" sx={{minWidth:72}} fullWidth select label={label} value={line.unitId||''} disabled={disabled} onChange={event=>choose(units.find(value=>value.id===Number(event.target.value)))}>
   {[...units,...(unit&&!units.some(value=>value.id===unit.id)?[unit]:[])].filter(value=>value.isActive!==false||value.id===line.unitId).map(value=><MenuItem key={value.id} value={value.id}>{materialItemName(value,languageCode)||value.code}</MenuItem>)}
  </TextField>;
 const conversion=needsMeasure&&<Button data-material-conversion-edit size="small" disabled={disabled}
   title={rate||t.enter} aria-label={rate?t.edit+' '+rate:t.enter}
   sx={{minWidth:0,whiteSpace:'nowrap',flexShrink:0,textTransform:'none',...(renderFields?
    {flex:1,px:1,height:'var(--ui-control-height, 36px)',bgcolor:'action.hover',fontVariantNumeric:'tabular-nums',
     '&:hover':{bgcolor:'action.selected'},'& span':{fontWeight:600,fontSize:'inherit'}}:
    {maxWidth:renderUnit?150:98,p:0})}}
   onClick={()=>open(unit,specs)}><Typography component="span" noWrap variant="caption" data-material-conversion-rate={rate||undefined}>{rate||t.enter}</Typography></Button>;
 return <>
  {renderFields?renderFields(unitField,conversion):<Stack direction="row" alignItems="center" spacing={.5} data-material-document-unit>{unitField}{conversion}</Stack>}
  <Dialog open={Boolean(editor)} onClose={()=>setEditor(null)} onKeyDown={event=>{if(keyboardAction(event,'lookup')==='confirm')event.stopPropagation();}} fullWidth maxWidth="sm" data-material-conversion-dialog>
   <DialogTitle>{t.title}</DialogTitle>
   <DialogContent sx={{px:{xs:2,sm:3}}}>{editor&&<Stack spacing={2.5} sx={{pt:1,minWidth:0}}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{px:1.5,py:1,bgcolor:'action.hover',borderRadius:1}}>
     <Typography noWrap title={t.input+' · '+materialItemName(editor.unit,languageCode)} variant="body2">{t.input} <strong>{editor.unit.code}</strong></Typography>
     {reportingUnit&&<Typography noWrap title={t.stock+' · '+materialItemName(reportingUnit,languageCode)} variant="body2">{t.stock} <strong>{reportingUnit.code}</strong></Typography>}
    </Stack>
    <MaterialMeasureFields expanded unit={editor.unit} reportingUnit={reportingUnit} units={measureUnits} presets={presets.map(value=>usesLegacyWinding(editor.unit,editor.specs.winding,editor.specs.bundle)?value.winding:value.bundle||value.winding).filter(Boolean)} bundle={editor.specs.bundle} winding={editor.specs.winding} onBundleChange={bundle=>setEditor(current=>({...current,specs:{bundle,winding:null}}))} onWindingChange={winding=>setEditor(current=>({...current,specs:{winding:winding?.unitId?{...winding,unit:measureUnits.find(value=>value.id===winding.unitId)}:winding,bundle:null}}))} disabled={disabled} languageCode={languageCode}/>
    <Typography variant="body2" color="text.secondary">{t.help}</Typography>
   </Stack>}</DialogContent>
   <DialogActions><Button onClick={()=>setEditor(null)}>{t.cancel}</Button><Button variant="contained" disabled={disabled||!editor||!valid(editor.unit,editor.specs)} onClick={()=>{update(editor.unit,editor.specs);setEditor(null);}}>{t.apply}</Button></DialogActions>
  </Dialog>
 </>;
}
