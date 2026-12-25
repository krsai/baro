import React from 'react';
import {Box,IconButton,InputAdornment,MenuItem,Select,Stack,Tooltip,Typography} from '@mui/material';
import SwapHoriz from '@mui/icons-material/SwapHoriz';
import Autocomplete from './SearchableSelect';
import DecimalAmountField from './DecimalAmountField';
import {materialItemName} from '../constants/materialItems';
import {materialConversionText,isBundleUnit,requiresMaterialMeasure,materialUnitDimension,usesLegacyWinding,materialMeasurePresetValues} from '../constants/materialConversion';

export default function MaterialMeasureFields({unit,winding,bundle,onWindingChange,onBundleChange,units=[],presets=[],disabled=false,languageCode,reportingUnit,expanded=false}){
 const t=materialConversionText[languageCode]||materialConversionText.en,w=usesLegacyWinding(unit,winding,bundle),b=requiresMaterialMeasure(unit,reportingUnit)||Boolean(bundle);
 if(!w&&!b)return null;
 const choices=units.filter(value=>materialUnitDimension(value)&&(!w||materialUnitDimension(value)==='length')&&(!reportingUnit||materialUnitDimension(value)===materialUnitDimension(reportingUnit)));
 const spec=w?winding:bundle,selected=choices.find(value=>value.id===spec?.unitId)||(!spec?.unitId?choices.find(value=>String(value.code).toLowerCase()===(w?'m':reportingUnit?.code?.toLowerCase()||'pcs')):null)||(!spec?.unitId?choices[0]:null)||spec?.unit||null;
 const value=w?(winding?.length??winding?.lengthMeters??''):(bundle?.quantity??'');
 const inverse=bundle?.direction==='INVERSE',directionSelectable=!w&&Boolean(reportingUnit);
 const suggestions=materialMeasurePresetValues(presets.filter(preset=>(preset?.direction==='INVERSE')===inverse),selected);
 const change=(quantity,inner=selected,reverse=inverse)=>w?onWindingChange(inner?{length:quantity,unitId:inner.id}:{lengthMeters:quantity}):onBundleChange({quantity,unitId:inner?.id??null,unit:inner,...(reverse?{direction:'INVERSE'}:{})});
 const to=inverse?unit?.code:selected?.code;
 const amountLabel=expanded?(languageCode==='ko'?'환산량':languageCode==='vi'?'Lượng quy đổi':'Conversion amount'):w?t.length:isBundleUnit(unit)&&!inverse?t.bundleQuantity:(languageCode==='ko'?'환산량':languageCode==='vi'?'Lượng quy đổi':'Conversion amount');
 const unitLabel=expanded?(languageCode==='ko'?'환산 단위':languageCode==='vi'?'Đơn vị quy đổi':'Conversion unit'):w?t.lengthUnit:t.bundleUnit;
 const swapLabel=languageCode==='ko'?'환산 방향 바꾸기':languageCode==='vi'?'Đổi chiều quy đổi':'Swap conversion direction';
 const options=selected&&!choices.some(value=>value.id===selected.id)?[...choices,selected]:choices;
 const unitSelect=<Select data-material-conversion-unit variant="standard" disableUnderline disabled={disabled} value={selected?.id||''} onChange={event=>change(value,options.find(option=>option.id===event.target.value))} inputProps={{'aria-label':unitLabel}} renderValue={()=>selected?.code||'—'} sx={{minWidth:48,fontSize: 'var(--ui-body-font-size)',fontWeight:600,'& .MuiSelect-select':{py:.5,pl:.5},'& .MuiSelect-icon':{fontSize:18}}}>
  {options.map(option=><MenuItem key={option.id} value={option.id}>{materialItemName(option,languageCode)} ({option.code})</MenuItem>)}
 </Select>;
 return <Box data-material-measure-fields data-conversion-direction={inverse?'INVERSE':'DIRECT'} sx={{width:'100%',minWidth:0,pt:1}}>
  <Stack data-material-conversion-equation direction="row" alignItems="center" spacing={.5} sx={{width:'100%',maxWidth:760,minWidth:0}}>
   <Stack direction="row" alignItems="center" spacing={.5} sx={{flexShrink:0,minHeight:40,px:.5,bgcolor:'action.hover',borderRadius:1}}>
    <Typography sx={{fontWeight:600,fontVariantNumeric:'tabular-nums'}}>1</Typography>
    {inverse?unitSelect:<Typography title={materialItemName(unit,languageCode)} sx={{fontWeight:600,fontSize: 'var(--ui-body-font-size)'}}>{unit?.code}</Typography>}
    {directionSelectable&&<Tooltip title={swapLabel}><span><IconButton data-material-conversion-swap size="small" aria-label={swapLabel} aria-pressed={inverse} disabled={disabled} onClick={()=>change(value,selected,!inverse)} sx={{color:'primary.main',p:.5}}><SwapHoriz sx={{fontSize:18}}/></IconButton></span></Tooltip>}
   </Stack>
   <Typography aria-hidden sx={{color:'text.secondary',fontSize:18,flexShrink:0}}>=</Typography>
   <Autocomplete freeSolo disableClearable forcePopupIcon={suggestions.length>0} disabled={disabled} sx={{flex:1,minWidth:0}} options={suggestions} inputValue={value} onInputChange={(_,next,reason)=>{if(reason!=='input')change(next);}} onChange={(_,next)=>change(next||'')} renderInput={params=>{
    const {value:inputValue,onChange:inputChange,...htmlInput}=params.inputProps;
    return <DecimalAmountField {...params} data-material-conversion-amount fullWidth size="small" inputProps={htmlInput} InputProps={{...params.InputProps,endAdornment:<><InputAdornment position="end" sx={{ml:1,pl:.75,borderLeft:1,borderColor:'divider'}}>{inverse?<Typography title={materialItemName(unit,languageCode)} sx={{fontWeight:600,fontSize: 'var(--ui-body-font-size)'}}>{to}</Typography>:unitSelect}</InputAdornment>{params.InputProps.endAdornment}</>}} value={value} onValueChange={(next,event)=>{inputChange?.({...event,target:{value:next}});change(next);}} decimalScale={!inverse&&materialUnitDimension(selected)==='count'?0:4} maxIntegerDigits={12} label={amountLabel} required sx={{'& input':{minWidth:0,fontSize: 'var(--ui-body-font-size)'},'& .MuiAutocomplete-inputRoot':{pr:'8px !important'}}}/>;
   }}/>
  </Stack>
 </Box>;
}
