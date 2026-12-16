import React from 'react';
import {Stack,Typography} from '@mui/material';
import Autocomplete from './SearchableSelect';
import DecimalAmountField from './DecimalAmountField';
import ExpenseLookupField from './ExpenseLookupField';
import {materialItemName} from '../constants/materialItems';
import {materialConversionText,isBundleUnit,materialUnitDimension,usesLegacyWinding} from '../constants/materialConversion';

export default function MaterialMeasureFields({unit,winding,bundle,onWindingChange,onBundleChange,units=[],presets=[],disabled=false,languageCode,reportingUnit}){
 const t=materialConversionText[languageCode]||materialConversionText.en,w=usesLegacyWinding(unit,winding,bundle),b=isBundleUnit(unit);
 if(!w&&!b)return null;
 const choices=units.filter(value=>materialUnitDimension(value)&&(!w||materialUnitDimension(value)==='length')&&(!reportingUnit||materialUnitDimension(value)===materialUnitDimension(reportingUnit)));
 const spec=w?winding:bundle,selected=choices.find(value=>value.id===spec?.unitId)||(!spec?.unitId?choices.find(value=>String(value.code).toLowerCase()===(w?'m':reportingUnit?.code?.toLowerCase()||'pcs')):null)||spec?.unit||null;
 const value=w?(winding?.length??winding?.lengthMeters??''):(bundle?.quantity??'');
 const suggestions=[...new Set(presets.flatMap(preset=>{
  if(typeof preset==='string')return !w||String(selected?.code).toLowerCase()==='m'?[preset]:[];
  if(w)return preset.unitId===selected?.id?[preset.length]:!preset.unitId&&String(selected?.code).toLowerCase()==='m'?[preset.lengthMeters]:[];
  return preset.unitId===selected?.id?[preset.quantity]:[];
 }).filter(Boolean))];
 const change=(quantity,inner=selected)=>w?onWindingChange(inner?{length:quantity,unitId:inner.id}:{lengthMeters:quantity}):onBundleChange({quantity,unitId:inner?.id??null,unit:inner});
 return <Stack spacing={1} data-material-measure-fields>
  <Stack direction={{xs:'column',sm:'row'}} spacing={2}>
   <Autocomplete freeSolo disabled={disabled} options={suggestions} inputValue={value} onInputChange={(_,next,reason)=>{if(reason!=='input')change(next);}} onChange={(_,next)=>change(next||'')} renderInput={params=>{
    const {value:inputValue,onChange:inputChange,...htmlInput}=params.inputProps;
    return <DecimalAmountField {...params} inputProps={htmlInput} value={value} onValueChange={(next,event)=>{inputChange?.({...event,target:{value:next}});change(next);}} decimalScale={materialUnitDimension(selected)==='count'?0:4} maxIntegerDigits={12} label={w?t.length:t.bundleQuantity} required/>;
   }}/>
   <ExpenseLookupField label={w?t.lengthUnit:t.bundleUnit} required options={choices} value={selected} onChange={inner=>change(value,inner)} disabled={disabled} languageCode={languageCode} getCode={value=>value.code} getOptionLabel={value=>materialItemName(value,languageCode)} columns={[{key:'unit',label:w?t.lengthUnit:t.bundleUnit,value:value=>materialItemName(value,languageCode)}]}/>
  </Stack>
  {value&&selected&&<Typography variant="caption">{w?unit.code:materialItemName(unit,languageCode)}({value}{w?selected.code:materialItemName(selected,languageCode)})</Typography>}
 </Stack>;
}
