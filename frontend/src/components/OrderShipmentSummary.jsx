import React,{useState} from 'react';
import {Chip,Paper,Stack,ToggleButton,ToggleButtonGroup,Typography} from '@mui/material';
import OrderShipmentGrid,{shipmentNumber} from './OrderShipmentGrid';
export default function OrderShipmentSummary({data,text:t,languageCode}){
 const [filter,setFilter]=useState('remaining');
 return <Stack spacing={2} data-testid="order-shipment-summary">
  <Paper variant="outlined" sx={{p:2}}><Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}><Stack><Typography variant="body2" color="text.secondary">{t.remaining}</Typography><Typography variant="h4">{shipmentNumber(data.totals.remaining)}</Typography></Stack><Chip color={data.totals.remaining>0?'warning':'success'} label={data.totals.remaining>0?t.hasRemaining:t.complete}/></Stack><Typography variant="body2" color="text.secondary">{t.ordered}: {shipmentNumber(data.totals.ordered)} · {t.shipped}: {shipmentNumber(data.totals.shipped)}{data.totals.excess>0?' · '+t.excess+': '+shipmentNumber(data.totals.excess):''}</Typography></Paper>
  <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}><Typography variant="body2">{t.balanceHint}</Typography><ToggleButtonGroup exclusive size="small" value={filter} onChange={(_,value)=>{if(value)setFilter(value);}}><ToggleButton value="remaining">{t.remainingOnly}</ToggleButton><ToggleButton value="all">{t.all}</ToggleButton></ToggleButtonGroup></Stack>
  {filter==='remaining'&&data.totals.remaining===0?<Paper variant="outlined" sx={{p:3}}><Typography>{t.complete}</Typography></Paper>:<OrderShipmentGrid data={data} text={t} languageCode={languageCode} remainingOnly={filter==='remaining'}/>}
 </Stack>;
}
