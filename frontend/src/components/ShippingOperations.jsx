import DeliveryFields from './DeliveryFields';
import {voyageText} from '../constants/shippingVoyage.mjs';
import {mergeDocumentOperationFill} from '../utils/shippingDocumentOperations.mjs';
import {billPortLabel} from '../utils/billPortLabel.mjs';
import RequestViewIcon from '@mui/icons-material/VisibilityOutlined';
import ShippingTradeDirection from './ShippingTradeDirection';
import {explainUserNotice} from '../utils/userNotice';
import {shippingPartnerText} from '../constants/shippingPartners';
import ShippingStagePartnerField from './ShippingStagePartnerField';
import {incotermsForMode,usesIncoterms} from '../utils/shippingIncoterms.mjs';
import {freightText} from '../constants/freight';
import useUnitCodes from '../hooks/useUnitCodes';
import ShippingIncotermsField from './ShippingIncotermsField';
import ShippingLocationField from './ShippingLocationField';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import {servicePlanText} from '../constants/shippingServicePlan';
import FreightRouteScope from './FreightRouteScope';
import {mainCarriageScope,routePatch,terminalWorkIncluded} from '../utils/shippingRoute.mjs';
import ShippingTruckRows,{truckText} from './ShippingTruckRows';
import DecimalAmountField from './DecimalAmountField';
import LocalizedDateField from './LocalizedDateField';
import VolumeInput from './VolumeInput';
import {parseVolumeInput} from '../utils/volumeFormula.mjs';
import React,{useEffect,useRef,useState} from 'react';
import {Box,Button,IconButton,MenuItem,Stack,TextField,Tooltip,Typography} from '@mui/material';
import EntityDetailSection from './EntityDetailSection';
import SearchableSelect from './SearchableSelect';
import AppNotice from './AppNotice';
import useUnsavedChanges from '../hooks/useUnsavedChanges';
import {shippingOperationText} from '../constants/shippingOperations';
import {workRouteEntrySteps,routeStopName,routeStopText,routeDateComplete} from '../utils/shippingWorkPresentation.mjs';
import {displayShippingParty} from '../utils/shippingPartyContacts.mjs';
import {shippingWorkValues as values,shippingWorkData,reviewedSailings} from '../utils/shippingWorkData.mjs';
import ShippingCargoRows from './ShippingCargoRows';
import {freightJobEditorText} from '../constants/freightJobEditor';
import {shippingWorkbenchText} from '../constants/shippingWorkbench';
import {shippingRequestDate} from '../utils/shippingPresentation';
import {shippingEditorText} from '../constants/shippingEditor';

function RouteAddress({routeName,routeNode,portCode,value,...props}){
 const name=routeStopName(routeName,value,routeNode),display=routeNode?.endsWith('TERMINAL')?billPortLabel(name,portCode):name;
 return <TextField {...props} value={display} title={routeStopText(routeName,value,routeNode)} slotProps={{...props.slotProps,input:{...props.slotProps?.input,readOnly:true},htmlInput:{...props.slotProps?.htmlInput,style:{textOverflow:'ellipsis'}}}}/>;
}

const localToday=()=>{const now=new Date();return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);};
const grid={display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:'repeat(2,minmax(0,1fr))'},gap:2};
export default function ShippingOperations({job,reviewState,employees,forwarder,onViewRequest,customers=[],languageCode,busy,formId,onSave,onReload,onDirtyChange,onStateChange,documents,billConnections}){
 const sailing=job.seaVoyage,vt=voyageText(languageCode);
 const reviews=reviewState?.jobId===job.id&&reviewState.orgId===job.orgId&&reviewState.version===job.version?reviewState.reviews:undefined;
 const packagingUnits=useUnitCodes('PACKAGING');
 const t=shippingOperationText[languageCode]||shippingOperationText.en,e=freightJobEditorText[languageCode]||freightJobEditorText.en,w=shippingWorkbenchText[languageCode]||shippingWorkbenchText.en,x=shippingEditorText[languageCode]||shippingEditorText.en;
 const [value,setValue]=useState(()=>values(job)),baseline=useRef(values(job)),[saving,setSaving]=useState(false),[uncertain,setUncertain]=useState(false),[error,setError]=useState(''),pending=useRef(null),lock=useRef(false),live=useRef(true);
 const [locationNode,setLocationNode]=useState(null),formRef=useRef(null);
 const [today,setToday]=useState(localToday);
 useEffect(()=>{const refresh=()=>setToday(localToday()),timer=setInterval(refresh,30000);document.addEventListener('visibilitychange',refresh);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};},[]);
 const version=useRef(job.version),[conflict,setConflict]=useState(false),[reloading,setReloading]=useState(false);
 const dirty=JSON.stringify(value)!==JSON.stringify(baseline.current),readOnly=job.receiptStatus!=='ACCEPTED'||job.status==='CANCELLED',blocked=busy||saving||reloading||uncertain||readOnly;
 useUnsavedChanges(dirty||uncertain);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{onDirtyChange?.(dirty||saving||reloading||uncertain);onStateChange?.({dirty,saving:saving||reloading,uncertain});return()=>onDirtyChange?.(false);},[dirty,saving,reloading,uncertain,onDirtyChange,onStateChange]);
 useEffect(()=>{if(saving||reloading||uncertain)return;const next=values(job);if(!dirty){baseline.current=next;version.current=job.version;setValue(next);}else {const merged=mergeDocumentOperationFill(baseline.current,value,next,job.data?.documentAutoFill);if(merged){baseline.current=next;version.current=job.version;setValue(merged);}else if(JSON.stringify(next)===JSON.stringify(baseline.current))version.current=job.version;}},[job.version,sailing?.vessel,sailing?.voyage]);
 const sailings=reviewedSailings(job,reviews).filter(({fields})=>Object.entries(fields).some(([key,text])=>text!==value[key]));
 const patch=(key,next)=>setValue(old=>({...old,[key]:next}));
 const save=async event=>{
  event.preventDefault();if(!pending.current&&usesIncoterms(job.mode,job.service)&&!incotermsForMode(job.mode).includes(value.incoterms)){setError(t.incotermsRequired);return;}if(parseVolumeInput(value.cbmFormula||value.cbm||'')===null){setError(x.volumeInvalid);return;}if(lock.current||readOnly||busy||reloading||!dirty&&!uncertain)return;lock.current=true;setSaving(true);setError('');setConflict(false);
  pending.current=pending.current||{version:version.current,requestId:crypto.randomUUID(),fields:Object.fromEntries(Object.entries(value).filter(([key,next])=>JSON.stringify(next)!==JSON.stringify(baseline.current[key])).map(([key,next])=>[key,(['etd','eta','plannedDate'].includes(key)||key.startsWith('routeDate'))?next||null:next]))};
  try{const saved=await onSave(pending.current);if(live.current){const next=values({...job,...saved});baseline.current=next;version.current=saved.version;setValue(next);pending.current=null;setUncertain(false);}}
  catch(e){if(live.current){const unknown=!isDefinitiveRequestError(e);setUncertain(unknown);if(!unknown)pending.current=null;setConflict(e.status===409&&!['FREIGHT_PARTNER_HAS_CHARGES','FREIGHT_VOYAGE_MISMATCH'].includes(e.message));setError(explainUserNotice(e, e.message==='FREIGHT_PARTNER_HAS_CHARGES'?(shippingPartnerText[languageCode]||shippingPartnerText.en).inUse:e.status===409?t.conflict:t.failed, languageCode));}}
  finally{lock.current=false;if(live.current)setSaving(false);}
 };
 const reload=async()=>{
  if(saving||reloading||uncertain||!onReload)return;setReloading(true);
  const changes=Object.fromEntries(Object.entries(value).filter(([key,next])=>JSON.stringify(next)!==JSON.stringify(baseline.current[key])));
  try{const latest=await onReload();if(live.current){const next=values(latest);baseline.current=next;version.current=latest.version;setValue({...next,...changes});pending.current=null;setConflict(false);setError(t.review);}}
  catch (noticeFailure){if(live.current)setError(explainUserNotice(noticeFailure, t.failed, languageCode));}finally{if(live.current)setReloading(false);}
 };
 const forwarderName=forwarder?.[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'name']||forwarder?.name||'';
 const f=freightText[languageCode]||freightText.en;
 const source=shippingWorkData(job.data),routeSteps=workRouteEntrySteps({...job,data:{...job.data,workScope:value.workScope,routeLocations:value.routeLocations,routeLocationDetails:value.routeLocationDetails,origin:value.origin,destination:value.destination}});
 const detail=(label,text)=><Box sx={{minWidth:0}}><Typography variant="caption" color="text.secondary">{label}</Typography><Typography variant="body2" sx={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{text||'—'}</Typography></Box>;
 const field=(key,label,multiline=false,minRows=3)=><TextField fullWidth size="small" key={key} name={key==='voyage'?'voyageNumber':key} label={label} value={['shipper','consignee','notify'].includes(key)?displayShippingParty(job.data,key,value[key]):value[key]??''} disabled={blocked} multiline={multiline} minRows={multiline?minRows:undefined} required={['shipper','consignee','origin','destination'].includes(key)} slotProps={{htmlInput:{'aria-label':label,'data-text-case':['incoterms','vessel'].includes(key)?'preserve':undefined,maxLength:['cargo','remark'].includes(key)?4000:['shipper','consignee','notify','marks'].includes(key)?2000:['origin','destination','placeOfReceipt','placeOfDelivery'].includes(key)?1000:200}}} onChange={ev=>patch(key,ev.target.value)}/>;
 const date=(key,label,scheduleKey)=><LocalizedDateField fullWidth size="small" key={key} name={key} type="date" label={label||(key==='plannedDate'?e.plannedDate:t[key])} value={value[key]||value[scheduleKey]||''} disabled={blocked} slotProps={{inputLabel:{shrink:true}}} onChange={ev=>setValue(old=>({...old,[key]:ev.target.value,...(scheduleKey?{[scheduleKey]:ev.target.value}:{})}))}/>;
 const choice=(key,label,options)=><TextField fullWidth select name={key} label={label} value={value[key]||''} disabled={blocked} onChange={ev=>patch(key,ev.target.value)}><MenuItem value="">—</MenuItem>{[...new Set([...(value[key]?[value[key]]:[]),...options])].map(option=><MenuItem key={option} value={option}>{option}</MenuItem>)}</TextField>;
 const numeric=(key,label)=>key==='cbm'?<VolumeInput label={label} value={value.cbm} formula={value.cbmFormula} quantity={value.quantity} languageCode={languageCode} disabled={blocked} onChange={patch=>setValue(old=>({...old,...patch}))}/>:<DecimalAmountField fullWidth name={key} label={label} value={value[key]??''} disabled={blocked} decimalScale={4} maxIntegerDigits={16} onValueChange={next=>patch(key,next)}/>;
 const stageText=servicePlanText[languageCode]||servicePlanText.en;
 const scope=value.workScope||{};
 const ownCompany=forwarderName?{...forwarder,id:job.orgId??forwarder?.id}:null;
 const partnerOptions=[...(ownCompany?.isLogisticsPartner?[ownCompany]:[]),...customers.filter(row=>row.isLogisticsPartner===true&&!row.isShippingGeneralCustomer&&row.id!==ownCompany?.id)];
 const assignPartner=(stage,row)=>{
  const updated={...value.stagePartnerIds};
  if(row?.length)updated[stage]=row.map(item=>item.id);
  else delete updated[stage];
  patch('stagePartnerIds',updated);
 };
 const stageIncluded=stage=>stage==='mainCarriage'?mainCarriageScope(job.mode,job.service,value.workScope)!=='EXCLUDED':terminalWorkIncluded(value.workScope,stage==='originHandling'?'ORIGIN_TERMINAL':stage==='destinationHandling'?'DESTINATION_TERMINAL':'');
 const partnerField=(stage,label)=><Box key={stage} data-stage-partner={stage} data-work-included={stageIncluded(stage)}>
  <ShippingStagePartnerField orgId={job.orgId} stage={stage} mode={job.mode} service={job.service} label={label} languageCode={languageCode} disabled={blocked||!stageIncluded(stage)} placeholder={stageIncluded(stage)?t.selectPartner:t.scopeExcluded}
   options={partnerOptions}
   value={(value.stagePartnerIds[stage]||[]).map(id=>partnerOptions.find(row=>row.id===id)||(ownCompany?.id===id?ownCompany:null)||customers.find(row=>row.id===id)||{id,name:'#'+id})}
   onChange={row=>assignPartner(stage,row)}/>

 </Box>;
 const routePartnerStages=node=>({ORIGIN_DOOR:['pickup',...((job.mode==='ROAD'||job.service==='EXPRESS')?['mainCarriage']:[]),...(scope.packing?['packing']:[])],ORIGIN_TERMINAL:['exportCustoms','originHandling'],MAIN_CARRIAGE:['mainCarriage'],DESTINATION_TERMINAL:['destinationHandling','importCustoms'],DESTINATION_DOOR:['delivery']})[node]?.filter(stage=>!['exportCustoms','importCustoms'].includes(stage))||[];
 const routePartnerWidth=Math.max(1,...routeSteps.map(step=>routePartnerStages(step.node).length))*168-8;
 const fcl=job.mode==='SEA'&&source.shipmentType==='FCL';

 return <Box ref={formRef} component="form" id={formId} onSubmit={save} data-testid="shipping-operations-form">
  {error&&<AppNotice severity={error===t.review?'info':'error'} action={conflict&&onReload?<Button disabled={reloading} onClick={reload}>{t.refresh}</Button>:undefined}>{error}</AppNotice>}
  <Box data-shipping-work-columns sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',lg:'minmax(0,2fr) minmax(300px,1fr)'},gap:2,alignItems:'start'}}>
   <Stack spacing={2} data-shipping-work-main sx={{minWidth:0}}>
    <EntityDetailSection title={t.parties}><Stack spacing={2} data-shipping-work-parties>{field('shipper',t.shipper,true)}{field('consignee',t.consignee,true)}{job.mode!=='ROAD'&&job.service!=='EXPRESS'&&field('notify',t.notify,true)}</Stack></EntityDetailSection>
    <EntityDetailSection title={t.route} actions={usesIncoterms(job.mode,job.service)&&<ShippingIncotermsField required mode={job.mode} value={value.incoterms} disabled={blocked} onChange={event=>patch('incoterms',event.target.value)}/>}><Stack spacing={2} data-shipping-work-route>
     {(job.mode!=='ROAD'&&job.service!=='EXPRESS'||scope.stops?.length>0||value.routeStops?.length>0)&&<FreightRouteScope incoterms={value.incoterms} namedPlace={source.incotermsPlace} mode={job.mode} service={job.service} languageCode={languageCode} value={scope} locations={{...value.routeLocations,...Object.fromEntries([['ORIGIN_TERMINAL','originPortCode'],['DESTINATION_TERMINAL','destinationPortCode']].map(([node,key])=>[node,billPortLabel(value.routeLocations[node],value[key])]))}} details={value.routeLocationDetails} disabled={blocked} onMainCarriageClick={()=>{const input=formRef.current?.querySelector('[data-carriage-step] input[name=vessel]');input?.scrollIntoView({block:'nearest',inline:'nearest'});input?.focus({preventScroll:true});}} onNodeClick={setLocationNode} onChange={next=>setValue(old=>({...old,...routePatch(old,job.mode,next,old.routeLocations)}))}/>}
     {locationNode&&<ShippingLocationField locationParty={['ORIGIN_DOOR','DESTINATION_DOOR'].includes(locationNode)?{...job.data[locationNode==='ORIGIN_DOOR'?'shipperParty':'consigneeParty'],id:job.data[locationNode==='ORIGIN_DOOR'?'shipperId':'consigneeId']??null}:undefined} key={locationNode} label={t[({ORIGIN_DOOR:'pickup',ORIGIN_TERMINAL:job.mode==='AIR'?'originAirport':'loadingPort',DESTINATION_TERMINAL:job.mode==='AIR'?'destinationAirport':'dischargePort',DESTINATION_DOOR:'delivery'})[locationNode]]} value={value.routeLocations[locationNode]} portCode={value[locationNode==='ORIGIN_TERMINAL'?'originPortCode':'destinationPortCode']} details={value.routeLocationDetails[locationNode]} disabled={blocked} orgId={job.orgId} customerId={value.customerId} languageCode={languageCode} allowTerminals={job.mode==='ROAD'} allowPorts={job.mode==='SEA'&&locationNode.endsWith('TERMINAL')} onClose={()=>setLocationNode(null)} onChange={(address,portCode,contact)=>setValue(old=>({...old,...routePatch(old,job.mode,old.workScope,{...old.routeLocations,[locationNode]:address}),...(contact?{routeLocationDetails:{...old.routeLocationDetails,[locationNode]:contact}}:{}),...(locationNode.endsWith('TERMINAL')?{[locationNode==='ORIGIN_TERMINAL'?'originPortCode':'destinationPortCode']:portCode}:{})}))}/>}
     {sailings.length>0&&<Stack data-sailing-choices direction="row" flexWrap="wrap" alignItems="center" gap={1}>
      <Typography variant="body2" color="text.secondary">{vt.select}</Typography>
      {sailings.map(({id,number,fields})=><Button key={id} type="button" size="small" variant="outlined"
       disabled={blocked||reviewState?.busy||reviewState?.uncertain}
       onClick={()=>setValue(old=>({...old,...fields}))}>
       {number} · {[fields.vessel,fields.voyage].filter(Boolean).join(' / ')}
      </Button>)}
     </Stack>}
     <Box data-shipping-route-steps sx={{minWidth:0,overflowX:'auto',pt:1.5,pb:.5}}><Box data-shipping-route-step-grid sx={{display:'grid',width:'100%',minWidth:routeSteps.length?438+routePartnerWidth:0,gridTemplateColumns:'minmax(0,1fr)',gap:1.5,alignItems:'start'}}>
     {routeSteps.map((step,index)=>{const complete=step.node!=='MAIN_CARRIAGE'&&routeDateComplete(value[step.node==='ORIGIN_DOOR'?'plannedDate':'routeDate'+step.node]||value[step.node==='ORIGIN_TERMINAL'?'etd':step.node==='DESTINATION_TERMINAL'?'eta':''],today);return <Box key={step.node} data-shipping-route-step={step.node==='MAIN_CARRIAGE'?undefined:step.node} data-carriage-step={step.node==='MAIN_CARRIAGE'||undefined} sx={{display:'grid',width:'100%',gridTemplateColumns:'24px minmax(240px,1fr) 150px '+routePartnerWidth+'px',gap:1,alignItems:'center',minWidth:0}}>
      <Box data-route-complete={step.node==='MAIN_CARRIAGE'?undefined:complete}><Box sx={{width:24,height:24,border:1,borderColor:complete?'primary.main':'divider',bgcolor:complete?'primary.main':'background.paper',color:complete?'primary.contrastText':'text.secondary',borderRadius:'50%',display:'flex',alignItems:'center',justifyContent:'center',fontSize: 'var(--ui-body-font-size)'}}>{index+1}</Box></Box>
      <Box sx={{display:'contents'}}>
       {step.node==='MAIN_CARRIAGE'?<><Box sx={{display:'contents'}}>{field('vessel',job.mode==='AIR'?t.flight:t.vessel)}{field('voyage',job.mode==='AIR'?t.flightNumber:t.voyage)}</Box></>:<>
        <RouteAddress fullWidth size="small" routeNode={step.node} portCode={value[step.node==='ORIGIN_TERMINAL'?'originPortCode':'destinationPortCode']} routeName={value.routeLocationDetails[step.node]?.label||step.name} name={step.field||undefined} label={t[step.label]} value={step.field?value[step.field]||'':step.value||''} disabled={blocked} onClick={()=>{if(!blocked)setLocationNode(step.node);}} onKeyDown={event=>{if(!blocked&&['Enter',' '].includes(event.key)){event.preventDefault();setLocationNode(step.node);}}} slotProps={{htmlInput:{'aria-label':t[step.label],'data-text-case':'preserve'}}}/>

        {date(step.node==='ORIGIN_DOOR'?'plannedDate':'routeDate'+step.node,({ORIGIN_DOOR:'CARGO READY',ORIGIN_TERMINAL:'ETD/ATD',DESTINATION_TERMINAL:'ETA/ATA',DESTINATION_DOOR:'DELIVERY'})[step.node],step.node==='ORIGIN_TERMINAL'?'etd':step.node==='DESTINATION_TERMINAL'?'eta':null)}
       </>}
       <Box sx={{display:'grid',gridAutoFlow:'column',gridAutoColumns:'160px',gap:1,minWidth:0}}>{routePartnerStages(step.node).map(stage=>partnerField(stage,stageText[stage]||stage))}</Box>
      </Box>
     </Box>})}
     </Box></Box>
     </Stack></EntityDetailSection>
    <EntityDetailSection title={t.cargo}><Stack spacing={2}>
     <Box data-shipping-cargo-summary sx={{display:'grid',gridTemplateColumns:{xs:'repeat(2,minmax(0,1fr))',sm:'minmax(0,2fr) repeat(4,minmax(0,1fr))'},gap:1,alignItems:'start'}}><Box sx={{gridColumn:{xs:'1 / -1',sm:'auto'},minWidth:0}}>{field('cargo',e.cargo,/[\r\n]/.test(value.cargo||''),1)}</Box>{numeric('quantity',t.packageCount)}{choice('unit',e.unit,packagingUnits)}{numeric('weightKg',e.weightKg)}{numeric('cbm',e.cbm)}</Box>

     {sailing&&(sailing.conflict?<Typography color="warning.main" role="alert">{sailing.conflicts?.length>0&&<strong>{sailing.conflicts.map(key=>vt.fields[key]).join(" · ")} — </strong>}{vt.mismatch}</Typography>:
      <Box data-voyage-totals sx={{borderTop:1,borderColor:'divider',pt:1.25}}>
       <Stack direction="row" flexWrap="wrap" alignItems="center" gap={2}>
        <Typography variant="subtitle2" color="primary.main">{sailing.incomplete?vt.partial:vt.title}</Typography>
        {detail(t.packageCount,sailing.packages.map(p=>(p.quantity??'—')+' '+p.unit).join(' · '))}
        {detail(e.weightKg,sailing.weightKg)}{detail(e.cbm,sailing.cbm)}
       </Stack>
       <Typography variant="caption" color="text.secondary" sx={{overflowWrap:'anywhere'}}>{[sailing.numbers.join(', '),vt.basis].filter(Boolean).join(' · ')}</Typography>
       {sailing.incomplete&&<Typography display="block" variant="caption" color="warning.main">{vt.missing}</Typography>}
      </Box>)}
     {job.mode==='AIR'&&numeric('chargeableWeightKg',x.chargeableWeightKg)}
     {source.hsCode&&detail(x.hsCode,source.hsCode)}{source.dangerousGoods&&detail(e.dangerousGoods,[source.dgClass,source.unNumber,source.dangerousGoodsDetails].filter(Boolean).join(' · '))}
     {source.outOfGauge&&<Stack spacing={1}>{detail(x.oog,source.oogDetails)}{source.oogPackages?.map((row,index)=><Box key={index}>{detail(x.oogDimensions,`${row.quantity} × ${row.lengthM} × ${row.widthM} × ${row.heightM} m`)}</Box>)}</Stack>}
    </Stack></EntityDetailSection>
    {fcl&&<EntityDetailSection title={x.containerSpec}><Stack spacing={2}>
     {fcl&&<Box data-shipping-work-containers>{value.containers.length?<ShippingCargoRows rows={value.containers} containers disabled={blocked} onChange={rows=>patch('containers',rows)} t={x} e={e}/>:<Button type="button" variant="outlined" disabled={blocked} onClick={()=>patch('containers',[{size:'',type:'',count:''}])}>{x.add}</Button>}</Box>}
    </Stack></EntityDetailSection>}
   </Stack>
   <Stack spacing={2} data-shipping-work-side>
    <EntityDetailSection title={t.overview} actions={onViewRequest&&<Tooltip title={t.viewSr}><span><IconButton size="small" aria-label={t.viewSr} disabled={busy||saving||uncertain} onClick={onViewRequest}><RequestViewIcon fontSize="small"/></IconButton></span></Tooltip>}><Box data-shipping-request-summary sx={grid}>
     {detail(e.shipmentType,source.shipmentType?(e[source.shipmentType]||source.shipmentType):e[job.mode])}
     {detail(f.direction,<ShippingTradeDirection job={{...job,data:{...job.data,workDetails:value}}} companyCountry={forwarder?.country} languageCode={languageCode}/>)}
     {job.service==='EXPRESS'&&detail(f.service,f.EXPRESS)}
     {source.dangerousGoods&&detail(e.dangerousGoods,source.dangerousGoodsDetails||source.unNumber||'DG')}
     {source.outOfGauge&&detail(x.oog,source.oogDetails||'OOG')}
    </Box></EntityDetailSection>
    {job.service==='EXPRESS'&&<DeliveryFields disabled={blocked} languageCode={languageCode} rows={value.courierRefs} onChange={rows=>patch('courierRefs',rows)}/>}
    {job.mode==='ROAD'&&<DeliveryFields dispatch disabled={blocked} languageCode={languageCode} rows={value.dispatchRows} onChange={rows=>patch('dispatchRows',rows)}/>}
    {job.mode==='ROAD'&&<EntityDetailSection title={(truckText[languageCode]||truckText.en).title}><ShippingTruckRows rows={value.trucks} onChange={rows=>patch('trucks',rows)} disabled={blocked} languageCode={languageCode}/></EntityDetailSection>}
    <EntityDetailSection title={t.assignment}><Stack spacing={2}><Box data-shipping-work-summary sx={{display:'grid',gridTemplateColumns:'minmax(0,1fr) 112px',gap:2,alignItems:'start'}}><Box data-shipping-work-forwarder sx={{minWidth:0}}>{detail(e.forwarderCompany,forwarderName)}</Box>{<TextField fullWidth size="small" label={w.summaryDate} value={shippingRequestDate(job)} slotProps={{input:{readOnly:true},htmlInput:{readOnly:true,tabIndex:-1,'data-text-case':'preserve'},inputLabel:{shrink:true}}}/>}</Box><Box data-shipping-work-assignee><SearchableSelect textFieldProps={{variant:'outlined',size:'small',fullWidth:true,slotProps:{inputLabel:{shrink:true}}}} hideCode label={e.forwarderAssignee} languageCode={languageCode} options={employees} value={employees.find(row=>row.id===value.assigneeId)||(job.assignee?.id===value.assigneeId?job.assignee:null)} getOptionLabel={row=>row.name} getLookupCode={row=>row.employeeNo||''} isOptionEqualToValue={(a,b)=>a.id===b.id} disabled={blocked} onChange={(_,row)=>patch('assigneeId',row?.id??null)}/></Box></Stack></EntityDetailSection>
    {billConnections}
    {documents}

   </Stack>
  </Box>
 </Box>;
}
