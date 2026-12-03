import React from 'react';
import {Button,MenuItem,TextField,Typography} from '@mui/material';
import {incotermsForMode} from '../utils/shippingIncoterms.mjs';

export default function ShippingIncotermsField({mode,value='',onChange,disabled=false,required=false}){
 const options=incotermsForMode(mode);
 return <TextField name="incoterms" select size="small" label="Incoterms" value={value||''} onChange={onChange} disabled={disabled} required={required} sx={{minWidth:145}}
  slotProps={{inputLabel:{shrink:true},select:{displayEmpty:true,SelectDisplayProps:{'aria-label':'Incoterms','aria-labelledby':undefined}},htmlInput:{'data-text-case':'preserve'}}}>
  {['',...new Set([...options,...(value?[value]:[])])].map(code=><MenuItem key={code} value={code} disabled={!!code&&!options.includes(code)}>{code||'—'}</MenuItem>)}
 </TextField>;
}
export function ShippingIncotermsSummary({value,namedPlace,onEdit,disabled=false,languageCode}){
 const label={ko:'Incoterms 선택',en:'Select Incoterms',vi:'Chọn Incoterms'}[languageCode]||'Select Incoterms';
 const text=['Incoterms',value||'—',namedPlace].filter(Boolean).join(' · ');
 return onEdit?<Button data-incoterms-edit size="small" variant="outlined" disabled={disabled} aria-label={label} onClick={onEdit}>{value?text:label}</Button>:<Typography data-incoterms-summary variant="body2">{text}</Typography>;
}
