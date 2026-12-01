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
 const terminals=['origin','destination'].filter(side=>scope[side==='origin'?'start':'end']?.endsWith('TERMINAL'));
 const selected=servicePlanKeys.filter(key=>services[key]?.scope==='OUR_SCOPE');
 const available=servicePlanKeys.filter(key=>key==='pickup'?scope.start==='ORIGIN_DOOR':key==='delivery'?scope.end==='DESTINATION_DOOR':true);
 const extras={ko:'추가 요청 작업',en:'Additional requested services',vi:'Dịch vụ yêu cầu thêm'}[languageCode]||'Additional requested services';
 const costs={ko:'선택한 작업의 비용 조건',en:'Charge terms for selected services',vi:'Điều kiện phí cho dịch vụ đã chọn'}[languageCode]||'Charge terms';
 return <Stack spacing={2} data-shipping-service-plan>
  <Box sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:'repeat(2,minmax(0,1fr))'},gap:1.5}}>{terminals.map(side=><Stack key={side} spacing={1.5} data-handover-side={side}>{select(t[side],handover(side),['UNCONFIRMED',...terminalTypes],type=>setHandover(side,type))}{['CY','CFS','TERMINAL'].includes(handover(side))&&['name','address'].map(field=>readOnly?<ReadOnlyField key={field} label={field==='name'?t.facility:t.facilityAddress} value={plan[side+'Facility']?.[field]||t.UNCONFIRMED}/>:<TextField key={field} fullWidth size="small" label={field==='name'?t.facility:t.facilityAddress} disabled={disabled} value={plan[side+'Facility']?.[field]||''} slotProps={{htmlInput:{maxLength:field==='name'?200:500}}} onChange={event=>patch({[side+'Facility']:{...plan[side+'Facility'],[field]:event.target.value}})}/>)}</Stack>)}</Box>
  <Accordion disableGutters elevation={0}><AccordionSummary expandIcon={<ExpandMore/>}>{extras}{selected.length?' · '+selected.map(key=>t[key]).join(', '):''}</AccordionSummary><AccordionDetails><Stack direction="row" flexWrap="wrap" useFlexGap gap={1}>{servicePlanKeys.filter(key=>available.includes(key)||selected.includes(key)).map(key=><Chip key={key} label={t[key]} color={selected.includes(key)?'primary':'default'} variant={selected.includes(key)?'filled':'outlined'} disabled={disabled} onClick={readOnly?undefined:()=>patch({services:{...services,[key]:{...services[key],scope:selected.includes(key)?'NOT_OUR_SCOPE':'OUR_SCOPE'}}})}/>)}</Stack></AccordionDetails></Accordion>
  {selected.length>0&&<Accordion disableGutters elevation={0}><AccordionSummary expandIcon={<ExpandMore/>}>{costs}</AccordionSummary><AccordionDetails>

  <Stack spacing={1}>{selected.map(key=>{const row=services[key]||{};return <Box key={key} data-service-plan-row={key} sx={{display:'grid',gridTemplateColumns:{xs:'repeat(2,minmax(0,1fr))',md:'minmax(0,1.3fr) repeat(2,minmax(0,1fr))'},gap:1.5,alignItems:'center',p:1.5,border:1,borderColor:'divider',borderRadius:1}}><Typography variant="body2" fontWeight={600} sx={{gridColumn:{xs:'1 / -1',md:'auto'}}}>{t[key]}</Typography>{[['quote',['UNCONFIRMED','INCLUDED','EXTRA','EXCLUDED']],['bearer',['UNCONFIRMED','SELLER','BUYER','CUSTOMER','OTHER']]].map(([field,choices])=><Box key={field} sx={{minWidth:0,...(field==='bearer'?{gridColumn:{xs:'1 / -1',md:'auto'}}:{})}}>{select(t[field],row[field]||'UNCONFIRMED',choices,next=>patch({services:{...services,[key]:{...row,[field]:next}}}))}</Box>)}</Box>;})}</Stack></AccordionDetails></Accordion>}

  <Accordion disableGutters elevation={0} sx={{border:1,borderColor:'divider','&:before':{display:'none'}}}><AccordionSummary expandIcon={<ExpandMore/>}><Typography variant="body2">{t.trade}{data.incoterms?' · '+data.incoterms:''}</Typography></AccordionSummary><AccordionDetails><Stack spacing={1.5}><Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',md:'1fr 2fr 1fr'},gap:1.5}}>{select('Incoterms',data.incoterms||'',['',...incotermsOptions,...(data.incoterms&&!incotermsOptions.includes(data.incoterms)?[data.incoterms]:[])],incoterms=>onChange({incoterms}))}{readOnly?<ReadOnlyField label={t.place} value={data.incotermsPlace||t.UNCONFIRMED}/>:<TextField fullWidth size="small" label={t.place} disabled={disabled} value={data.incotermsPlace||''} onChange={event=>onChange({incotermsPlace:event.target.value})} slotProps={{htmlInput:{maxLength:200}}}/>}{select(t.version,plan.incotermsVersion||'',['','2020','2010'],incotermsVersion=>patch({incotermsVersion}))}</Box><Typography variant="caption" color="text.secondary">{t.tradeNote}</Typography></Stack></AccordionDetails></Accordion>
 </Stack>;
}
