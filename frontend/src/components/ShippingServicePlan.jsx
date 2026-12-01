import React from 'react';
import {Accordion,AccordionDetails,AccordionSummary,Box,Chip,MenuItem,Stack,TextField,Typography} from '@mui/material';
import ExpandMore from '@mui/icons-material/ExpandMore';
import {servicePlanKeys,servicePlanText} from '../constants/shippingServicePlan';
import {incotermsOptions} from '../constants/freightRouteScope';
import {routePatch} from '../utils/shippingRoute.mjs';
import ReadOnlyField from './ReadOnlyField';

export default function ShippingServicePlan({data,mode,service,languageCode,disabled=false,readOnly=false,onChange}){
 const t=servicePlanText[languageCode]||servicePlanText.en,plan=data.servicePlan||{},scope=data.workScope||{},services=plan.services||{};
 const doorOnly=mode==='ROAD'||service==='EXPRESS';
 const terminalTypes=mode==='SEA'?['CY','CFS']:doorOnly?[]:['TERMINAL'];
 const handover=side=>scope[side==='origin'?'start':'end']?.endsWith('DOOR')?'DOOR':terminalTypes.includes(plan[side+'Terminal'])?plan[side+'Terminal']:'UNCONFIRMED';
 const patch=change=>onChange?.({servicePlan:{...plan,version:1,...change}});
 const setHandover=(side,type)=>{
  const origin=side==='origin',nextScope={...scope,[origin?'start':'end']:origin?(type==='DOOR'?'ORIGIN_DOOR':'ORIGIN_TERMINAL'):(type==='DOOR'?'DESTINATION_DOOR':'DESTINATION_TERMINAL')};
  onChange?.({...routePatch(data,mode,nextScope),servicePlan:{...plan,version:1,...(type==='DOOR'?{}:{[side+'Terminal']:type})}});
 };
 const select=(label,value,choices,onSelect,props={})=>readOnly?<ReadOnlyField label={label} value={t[value]||value||t.UNCONFIRMED}/>:<TextField {...props} select fullWidth size="small" label={label} value={value} disabled={disabled} slotProps={{select:{SelectDisplayProps:{'aria-label':label,'aria-labelledby':undefined}}}} onChange={event=>onSelect(event.target.value)}>{choices.map(key=><MenuItem key={key} value={key}>{t[key]||key||t.legacy}</MenuItem>)}</TextField>;
 const unresolved=servicePlanKeys.filter(key=>!services[key]?.scope||services[key].scope==='UNCONFIRMED').length;
 return <Stack spacing={2} data-shipping-service-plan>
  <Box sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:'repeat(2,minmax(0,1fr))'},gap:1.5}}>{['origin','destination'].map(side=><Stack key={side} spacing={1.5} data-handover-side={side}>{select(t[side],handover(side),doorOnly?['DOOR']:['UNCONFIRMED','DOOR',...terminalTypes],type=>setHandover(side,type))}{handover(side)!=='DOOR'&&['name','address'].map(field=>readOnly?<ReadOnlyField key={field} label={field==='name'?t.facility:t.facilityAddress} value={plan[side+'Facility']?.[field]||t.UNCONFIRMED}/>:<TextField key={field} fullWidth size="small" label={field==='name'?t.facility:t.facilityAddress} disabled={disabled} value={plan[side+'Facility']?.[field]||''} slotProps={{htmlInput:{maxLength:field==='name'?200:500}}} onChange={event=>patch({[side+'Facility']:{...plan[side+'Facility'],[field]:event.target.value}})}/>)}</Stack>)}</Box>
  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap"><Typography variant="body2" fontWeight={700}>{t.summary}: {t[handover('origin')]} → {t[handover('destination')]}</Typography>{unresolved>0&&<Chip size="small" label={t.unresolved.replace('{count}',String(unresolved))}/>}</Stack>
  <Box sx={{display:{xs:'none',md:'grid'},gridTemplateColumns:'minmax(0,1.3fr) repeat(3,minmax(0,1fr))',gap:1.5,px:1.5}}>{['work','scope','quote','bearer'].map(key=><Typography key={key} variant="caption" color="text.secondary">{t[key]}</Typography>)}</Box>
  <Stack spacing={1}>{servicePlanKeys.map(key=>{const row=services[key]||{};return <Box key={key} data-service-plan-row={key} sx={{display:'grid',gridTemplateColumns:{xs:'repeat(2,minmax(0,1fr))',md:'minmax(0,1.3fr) repeat(3,minmax(0,1fr))'},gap:1.5,alignItems:'center',p:1.5,border:1,borderColor:'divider',borderRadius:1}}><Typography variant="body2" fontWeight={600} sx={{gridColumn:{xs:'1 / -1',md:'auto'}}}>{t[key]}</Typography>{[['scope',['UNCONFIRMED','OUR_SCOPE','NOT_OUR_SCOPE']],['quote',['UNCONFIRMED','INCLUDED','EXTRA','EXCLUDED']],['bearer',['UNCONFIRMED','SELLER','BUYER','CUSTOMER','OTHER']]].map(([field,choices])=><Box key={field} sx={{minWidth:0,...(field==='bearer'?{gridColumn:{xs:'1 / -1',md:'auto'}}:{})}}>{select(t[field],row[field]||'UNCONFIRMED',choices,next=>patch({services:{...services,[key]:{...row,[field]:next}}}))}</Box>)}</Box>;})}</Stack>
  <Typography variant="caption" color="text.secondary">{t.note}</Typography>
  <Accordion disableGutters elevation={0} sx={{border:1,borderColor:'divider','&:before':{display:'none'}}}><AccordionSummary expandIcon={<ExpandMore/>}><Typography variant="body2">{t.trade}{data.incoterms?' · '+data.incoterms:''}</Typography></AccordionSummary><AccordionDetails><Stack spacing={1.5}><Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',md:'1fr 2fr 1fr'},gap:1.5}}>{select('Incoterms',data.incoterms||'',['',...incotermsOptions,...(data.incoterms&&!incotermsOptions.includes(data.incoterms)?[data.incoterms]:[])],incoterms=>onChange({incoterms}))}{readOnly?<ReadOnlyField label={t.place} value={data.incotermsPlace||t.UNCONFIRMED}/>:<TextField fullWidth size="small" label={t.place} disabled={disabled} value={data.incotermsPlace||''} onChange={event=>onChange({incotermsPlace:event.target.value})} slotProps={{htmlInput:{maxLength:200}}}/>}{select(t.version,plan.incotermsVersion||'',['','2020','2010'],incotermsVersion=>patch({incotermsVersion}))}</Box><Typography variant="caption" color="text.secondary">{t.tradeNote}</Typography></Stack></AccordionDetails></Accordion>
 </Stack>;
}
