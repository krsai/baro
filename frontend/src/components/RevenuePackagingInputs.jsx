import VolumeInput from './VolumeInput';
import {useAuth} from '../context/AuthContext';
import {canManagePageSettings} from '../utils/settingsAccess.mjs';
import {packagingText} from '../constants/packaging';
import React from 'react';
import {Box,Button,Checkbox,FormControlLabel,MenuItem,Paper,Stack,TextField,Typography} from '@mui/material';
import Alert from "./AppNotice";
import {packagingGeometry} from '../utils/profitScenario.mjs';
import {revenueCostsText} from '../constants/revenueCosts';
export default function RevenuePackagingInputs({rows,languageCode,defaults,change,changeStyle,field,money,number,onSettings}){
 const canManageSettings=canManagePageSettings(useAuth());
 const t=revenueCostsText[languageCode]||revenueCostsText.en;
 return <Stack spacing={2}><FormControlLabel label={t.packaging+' · '+t.include} control={<Checkbox checked={defaults.packaging} onChange={event=>change('packaging',event.target.checked)}/>}/>{rows.map(row=>{
  const input=row.result.input,geometry=packagingGeometry(input),boxes=geometry.capacity>0?Math.ceil(row.quantity/geometry.capacity):null,bags=Math.ceil(row.quantity*Number(input.polyUsage??1));
  return <Paper variant="outlined" key={row.styleId} sx={{p:2}}><Stack spacing={2}><Stack direction="row" justifyContent="space-between" alignItems="center"><Typography fontWeight={600}>{row.styleCode}</Typography><Typography variant="body2">{t.quantity}: {number(row.quantity)}</Typography></Stack>{!Number(input.packedCbmPerPiece)&&<Alert severity="warning" action={canManageSettings?<Button onClick={onSettings}>{t.settings}</Button>:undefined}>{t.missingVolume}</Alert>}
   <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'repeat(2,minmax(0,1fr))'},gap:2}}><VolumeInput name="boxCbm" label={(packagingText[languageCode]||packagingText.en).boxVolume+' (CBM)'} value={input.boxCbm??geometry.boxCbm??''} formula={input.boxCbmFormula||''} languageCode={languageCode} onChange={({cbm,cbmFormula})=>{changeStyle(row,'boxCbm',cbm);changeStyle(row,'boxCbmFormula',cbmFormula);}}/><VolumeInput name="packedCbmPerPiece" label={(packagingText[languageCode]||packagingText.en).packedCbmPerPiece} value={input.packedCbmPerPiece??''} formula={input.packedCbmPerPieceFormula||''} languageCode={languageCode} onChange={({cbm,cbmFormula})=>{changeStyle(row,'packedCbmPerPiece',cbm);changeStyle(row,'packedCbmPerPieceFormula',cbmFormula);}}/></Box>
   <Typography variant="caption" color="text.secondary" align="right">{t.source}: {geometry.boxCbm===null?'—':geometry.boxCbm.toLocaleString(languageCode,{maximumFractionDigits:6})} CBM ÷ {Number(input.packedCbmPerPiece)>0?Number(input.packedCbmPerPiece).toLocaleString(languageCode,{maximumFractionDigits:6}):'—'} CBM</Typography>
   <Box sx={{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:1,bgcolor:'action.hover',p:1.5,borderRadius:1}}>{[[t.capacity,geometry.capacity],[t.boxes,boxes],[t.bags,bags]].map(([title,value])=><Box key={title}><Typography variant="caption" color="text.secondary">{title}</Typography><Typography fontWeight={600} align="right">{number(value)}</Typography></Box>)}</Box>
   <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'repeat(2,minmax(0,1fr))'},gap:2}}>{[['polyPayer','polyPrice',t.polyPrice],['boxPayer','boxPrice',t.boxPrice]].map(([payer,price,title])=><Stack key={payer} spacing={1}><TextField select label={title+' · '+t.payer} value={input[payer]||'COMPANY'} onChange={event=>changeStyle(row,payer,event.target.value)}><MenuItem value="COMPANY">{t.company}</MenuItem><MenuItem value="CUSTOMER">{t.customer}</MenuItem></TextField>{input[payer]==='CUSTOMER'?<Typography align="right" color="text.secondary">{t.customer} · {money(0)}</Typography>:field(price,input[price],value=>changeStyle(row,price,value))}</Stack>)}</Box><Typography align="right" fontWeight={600}>{t.totalCost}: {money(row.result.costs.polyCost===null||row.result.costs.boxCost===null?null:row.result.costs.polyCost+row.result.costs.boxCost)}</Typography></Stack></Paper>;
 })}</Stack>;
}
