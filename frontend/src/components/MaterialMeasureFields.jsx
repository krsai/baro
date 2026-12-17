import React from 'react';
import {Stack,Typography,ToggleButton,ToggleButtonGroup} from '@mui/material';
import Autocomplete from './SearchableSelect';
import DecimalAmountField from './DecimalAmountField';
import ExpenseLookupField from './ExpenseLookupField';
import {materialItemName} from '../constants/materialItems';
import {materialConversionText,isBundleUnit,requiresMaterialMeasure,materialUnitDimension,usesLegacyWinding,materialMeasurePresetValues} from '../constants/materialConversion';

export default function MaterialMeasureFields({unit,winding,bundle,onWindingChange,onBundleChange,units=[],presets=[],disabled=false,languageCode,reportingUnit,expanded=false}){
 const t=materialConversionText[languageCode]||materialConversionText.en,w=usesLegacyWinding(unit,winding,bundle),b=requiresMaterialMeasure(unit,reportingUnit)||Boolean(bundle);
 if(!w&&!b)return null;
 const choices=units.filter(value=>materialUnitDimension(value)&&(!w||materialUnitDimension(value)==='length')&&(!reportingUnit||materialUnitDimension(value)===materialUnitDimension(reportingUnit)));
 const spec=w?winding:bundle,selected=choices.find(value=>value.id===spec?.unitId)||(!spec?.unitId?choices.find(value=>String(value.code).toLowerCase()===(w?'m':reportingUnit?.code?.toLowerCase()||'pcs')):null)||spec?.unit||null;
 const value=w?(winding?.length??winding?.lengthMeters??''):(bundle?.quantity??'');
 const inverse=bundle?.direction==='INVERSE',directionSelectable=!w&&Boolean(reportingUnit);
 const suggestions=materialMeasurePresetValues(presets.filter(preset=>(preset?.direction==='INVERSE')===inverse),selected);
 const change=(quantity,inner=selected,reverse=inverse)=>w?onWindingChange(inner?{length:quantity,unitId:inner.id}:{lengthMeters:quantity}):onBundleChange({quantity,unitId:inner?.id??null,unit:inner,...(reverse?{direction:'INVERSE'}:{})});
 const per=(from,to)=>languageCode==='ko'?`1 ${from}당 ${to}`:languageCode==='vi'?`${to} cho 1 ${from}`:`${to} per 1 ${from}`;
 const from=inverse?selected?.code:unit?.code,to=inverse?unit?.code:selected?.code;
 const question=languageCode==='ko'?`1 ${from}당 몇 ${to}인가요?`:languageCode==='vi'?`1 ${from} tương đương bao nhiêu ${to}?`:`How many ${to} per 1 ${from}?`;
 const amountLabel=languageCode==='ko'?`환산량 (${to})`:languageCode==='vi'?`Lượng quy đổi (${to})`:`Conversion amount (${to})`;
 const unitLabel=languageCode==='ko'?'환산 단위':languageCode==='vi'?'Đơn vị quy đổi':'Conversion unit';
 return <Stack spacing={1} data-material-measure-fields>
  {directionSelectable&&<ToggleButtonGroup exclusive size="small" sx={expanded?{'& > button':{flex:1,whiteSpace:'normal'}}:undefined} value={inverse?'INVERSE':'DIRECT'} disabled={disabled} aria-label={languageCode==='ko'?'환산 방향':languageCode==='vi'?'Chiều quy đổi':'Conversion direction'} onChange={(_,next)=>{if(next)change(value,selected,next==='INVERSE');}}>
   <ToggleButton value="DIRECT">{per(unit?.code,selected?.code||reportingUnit?.code)}</ToggleButton>
   <ToggleButton value="INVERSE">{per(selected?.code||reportingUnit?.code,unit?.code)}</ToggleButton>
  </ToggleButtonGroup>}
  {expanded&&<Typography sx={{fontWeight:600,fontSize:16,pt:1}}>{question}</Typography>}
  <Stack direction={{xs:'column',sm:'row'}} spacing={2} sx={expanded?{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:'minmax(0,1fr) 180px'},gap:2,pt:1,'& > *':{minWidth:0,width:'100%',m:'0 !important'}}:undefined}>
   <Autocomplete freeSolo disabled={disabled} options={suggestions} inputValue={value} onInputChange={(_,next,reason)=>{if(reason!=='input')change(next);}} onChange={(_,next)=>change(next||'')} renderInput={params=>{
    const {value:inputValue,onChange:inputChange,...htmlInput}=params.inputProps;
    return <DecimalAmountField {...params} autoFocus={expanded} inputProps={htmlInput} value={value} onValueChange={(next,event)=>{inputChange?.({...event,target:{value:next}});change(next);}} decimalScale={materialUnitDimension(inverse?unit:selected)==='count'?0:4} maxIntegerDigits={12} label={expanded?amountLabel:w?t.length:isBundleUnit(unit)&&!inverse?t.bundleQuantity:languageCode==='ko'?`${per(inverse?selected?.code:unit?.code,inverse?unit?.code:selected?.code)} (대략값 가능)`:languageCode==='vi'?`${per(inverse?selected?.code:unit?.code,inverse?unit?.code:selected?.code)} (có thể ước tính)`:`${per(inverse?selected?.code:unit?.code,inverse?unit?.code:selected?.code)} (estimate allowed)`} required/>;
   }}/>
   <ExpenseLookupField label={expanded?unitLabel:w?t.lengthUnit:t.bundleUnit} required options={choices} value={selected} onChange={inner=>change(value,inner)} disabled={disabled} languageCode={languageCode} getCode={value=>value.code} getOptionLabel={value=>materialItemName(value,languageCode)} columns={[{key:'unit',label:expanded?unitLabel:w?t.lengthUnit:t.bundleUnit,value:value=>materialItemName(value,languageCode)}]}/>
  </Stack>
  {value&&selected&&<Typography variant="caption">{!w&&(!isBundleUnit(unit)||inverse)?`1 ${inverse?selected.code:unit.code} ≈ ${value} ${inverse?unit.code:selected.code}`:<>{w?unit.code:materialItemName(unit,languageCode)}({value}{w?selected.code:materialItemName(selected,languageCode)})</>}</Typography>}
 </Stack>;
}
