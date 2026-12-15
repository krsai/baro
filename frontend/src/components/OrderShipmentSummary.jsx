import {orderFinalSettlementText} from '../constants/orderFinalSettlement';
import React,{useState} from 'react';
import {Box,Chip,Paper,Stack,ToggleButton,ToggleButtonGroup,Typography} from '@mui/material';
import OrderShipmentGrid,{shipmentNumber} from './OrderShipmentGrid';
import {initialChoice} from '../utils/initialChoice.mjs';
const filters=['all','remaining'];
export default function OrderShipmentSummary({data,text:t,languageCode}){
 const [filter,setFilter]=useState(()=>initialChoice(filters));
 const pendingItems=new Set(data.cells.filter(c=>c.remaining>0).map(c=>JSON.stringify([c.style?.id??c.itemId,c.color?.id??c.itemId]))).size;
 const metrics=[['remaining',data.totals.remaining],['ordered',data.totals.ordered],...(data.totals.excess>0?[['excess',data.totals.excess]]:[])];
 return <Stack spacing={1.5} data-testid="order-shipment-summary">
  <Paper variant="outlined" sx={{p:{xs:1.5,sm:2},borderRadius:2}}><Stack direction={{xs:'column',sm:'row'}} spacing={2} alignItems={{sm:'center'}} justifyContent="space-between">
   <Stack direction="row" alignItems="center" spacing={2}><Box sx={{width:4,height:48,bgcolor:data.totals.remaining>0?'primary.main':'success.main',borderRadius:1}}/><Stack><Typography variant="caption" color="text.secondary">{t.shipped}</Typography><Typography align="right" variant="h4" fontWeight={700} sx={{fontVariantNumeric:'tabular-nums',lineHeight:1.2}} data-testid="shipment-shipped-total">{shipmentNumber(data.totals.shipped)}</Typography></Stack><Chip size="small" color={data.totals.remaining>0?'warning':'success'} label={data.finalShipment?(orderFinalSettlementText[languageCode]||orderFinalSettlementText.en).finalClosed:data.totals.remaining>0?t.hasRemaining:t.complete}/></Stack>
   <Stack direction="row" spacing={{xs:2,sm:3}} sx={{flexWrap:'wrap',rowGap:1}}>{metrics.map(([key,value])=><Stack key={key} sx={{minWidth:76}}><Typography variant="caption" color="text.secondary">{t[key]}</Typography><Typography align="right" data-testid={key==='remaining'?'shipment-balance-total':undefined} variant="h6" fontWeight={600} color={key==='excess'?'warning.main':'text.primary'} sx={{fontVariantNumeric:'tabular-nums'}}>{shipmentNumber(value)}</Typography></Stack>)}</Stack>
  </Stack></Paper>
  <Stack direction={{xs:'column',sm:'row'}} alignItems={{xs:'flex-start',sm:'center'}} justifyContent="space-between" spacing={1}><Stack direction="row" spacing={1} alignItems="baseline"><Typography variant="subtitle2">{t.balanceDetail}</Typography><Typography variant="caption" color="text.secondary">{t.pendingItems} {shipmentNumber(pendingItems)}</Typography></Stack><ToggleButtonGroup data-focus-next="group" exclusive size="small" value={filter} onChange={(_,value)=>{if(value)setFilter(value);}}>{filters.map(value=><ToggleButton key={value} value={value}>{value==='all'?t.all:t.remainingOnly}</ToggleButton>)}</ToggleButtonGroup></Stack>
  {filter==='remaining'&&data.totals.remaining===0?<Paper variant="outlined" sx={{p:3,borderRadius:2,borderColor:'success.light',bgcolor:'background.paper'}}><Typography color="success.main" fontWeight={600}>{t.complete}</Typography></Paper>:<OrderShipmentGrid data={data} text={t} languageCode={languageCode} remainingOnly={filter==='remaining'}/>}
  <Typography variant="caption" color="text.secondary">{t.balanceHint}</Typography>
 </Stack>;
}
