import React from 'react';
import {Box,Button,ButtonBase,Tooltip,MenuItem,Slider,Stack,TextField,Typography} from '@mui/material';
import Warehouse from '@mui/icons-material/WarehouseOutlined';
import Anchor from '@mui/icons-material/AnchorOutlined';
import Ship from '@mui/icons-material/DirectionsBoatOutlined';
import ExpandMore from '@mui/icons-material/ExpandMore';
import FreightRouteStops,{routeStopLabel} from './FreightRouteStops';
import FreightMainCarriage from './FreightMainCarriage';
import Flight from '@mui/icons-material/FlightTakeoffOutlined';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';

import {routeNodes,routeScopeText} from '../constants/freightRouteScope';
import {servicePlanText} from '../constants/shippingServicePlan';
import {effectivePickup,hasNamedOriginPickup,mainCarriageScope} from '../utils/shippingRoute.mjs';

const copy={
 ko:{later:'접수 후 지정 가능',options:'터미널 옵션',pickup:'인수 지점',departure:'출발 지점',delivery:'인도 지점',fees:'터미널 비용 정산 의뢰',yes:'의뢰에 포함',no:'의뢰에서 제외',facility:'터미널 유형',packing:'포장 요청'},
 en:{later:'Can be set after booking',options:'Terminal options',pickup:'Receive at',departure:'Route origin',delivery:'Deliver to',fees:'Request terminal charge settlement',yes:'Requested',no:'Excluded',facility:'Terminal type',packing:'Request packing'},
 vi:{later:'Có thể bổ sung sau',options:'Tùy chọn cảng',pickup:'Điểm nhận',departure:'Điểm xuất phát',delivery:'Điểm giao',fees:'Quyết toán phí cảng',yes:'Có yêu cầu',no:'Không yêu cầu',facility:'Loại kho bãi',packing:'Yêu cầu đóng gói'}
};

const compactNames={
 ko:{ORIGIN_DOOR:'출발지',DESTINATION_DOOR:'도착지',ORIGIN_TERMINAL:'출발항',DESTINATION_TERMINAL:'도착항',originAirport:'출발 공항',destinationAirport:'도착 공항',enter:'장소 입력',later:'추후 입력',optional:'선택 입력',options:'옵션'},
 en:{ORIGIN_DOOR:'Origin',DESTINATION_DOOR:'Delivery',ORIGIN_TERMINAL:'Origin port',DESTINATION_TERMINAL:'Arrival port',originAirport:'Origin airport',destinationAirport:'Arrival airport',enter:'Set place',later:'Set later',optional:'Optional',options:'Options'},
 vi:{ORIGIN_DOOR:'Nơi đi',DESTINATION_DOOR:'Nơi đến',ORIGIN_TERMINAL:'Cảng đi',DESTINATION_TERMINAL:'Cảng đến',originAirport:'Sân bay đi',destinationAirport:'Sân bay đến',enter:'Nhập nơi',later:'Nhập sau',optional:'Tùy chọn',options:'Tùy chọn'}
};

const handoffText={
 ko:{customer:'고객 반입',forwarder:'당사 정산 구간',optionalOrigin:'주소 입력 (선택)'},
 en:{customer:'Customer drop-off',forwarder:'Forwarder settlement scope',optionalOrigin:'Address (optional)'},
 vi:{customer:'Khách tự giao',forwarder:'Chặng chúng tôi quyết toán',optionalOrigin:'Địa chỉ (tùy chọn)'}
};

export default function FreightRouteScope({mode,service,incoterms,namedPlace,value:scope,onChange,languageCode,disabled,readOnly,locations={},completed={},onNodeClick,details={},confirmedCoverage}){
 const [openNode,setOpenNode]=React.useState(null);
 const hiddenStops=React.useRef([]);
 const value=scope||{};
 const t=copy[languageCode]||copy.en,r=routeScopeText[languageCode]||routeScopeText.en,s=servicePlanText[languageCode]||servicePlanText.en;
 const nodes=routeNodes(mode,service),start=nodes.indexOf(value.start),end=nodes.indexOf(value.end);
 const terminal=node=>node.endsWith('TERMINAL');
 const compact=compactNames[languageCode]||compactNames.en;
 const handoff=handoffText[languageCode]||handoffText.en;
 const nodeLabelKey=node=>mode==='AIR'&&terminal(node)?(node==='ORIGIN_TERMINAL'?'originAirport':'destinationAirport'):node;
 const label=node=>mode==='ROAD'?r[node==='ORIGIN_DOOR'?'truckOrigin':'truckDestination']:r[nodeLabelKey(node)];
 const change=(patch)=>{
  const updated={...value,...patch};
  if(patch.stops?.some(stop=>stop.pickup==='CUSTOMER_DELIVERS')){
   hiddenStops.current=hiddenStops.current.map(stop=>{
    if(!stop.pickup)return stop;
    const {pickup,...other}=stop;
    return other;
   });
  }
  if((patch.start || patch.end) && (value.stops || hiddenStops.current.length)){
   const legs=nodes.slice(nodes.indexOf(updated.start),nodes.indexOf(updated.end));
   const all=[...(value.stops||[]),...hiddenStops.current];
   hiddenStops.current=all.filter(stop=>!legs.includes(stop.after));
   updated.stops=legs.flatMap(node=>all.filter(stop=>stop.after===node));
  }
  for(const [side,node] of [['origin','ORIGIN_TERMINAL'],['destination','DESTINATION_TERMINAL']]){
   const index=nodes.indexOf(node);
   if(index<nodes.indexOf(updated.start)||index>nodes.indexOf(updated.end)){
    for(const suffix of ['Facility','Fees','Customs','Payer'])delete updated[side+suffix];
   }
  }
  onChange(updated);
 };
 const select=(key,title,choices,display)=>{
  if(readOnly)return <Typography variant="body2">{title} · {display(value[key]||'')}</Typography>;
  return <TextField select fullWidth size="small" label={title} value={value[key]||''} disabled={disabled} slotProps={{inputLabel:{shrink:true},select:{displayEmpty:true,SelectDisplayProps:{'aria-label':title,'aria-labelledby':undefined}}}} onChange={event=>change({[key]:event.target.value||undefined})}>{choices.map(option=><MenuItem key={option} value={option}>{display(option)}</MenuItem>)}</TextField>;
 };
 const last=nodes.length-1,valid=start>=0&&end>start;
 const active=index=>valid&&index>=start&&index<=end;
 const edits=!(readOnly||disabled);
 const requestState=key=>key==='INCLUDED'?t.yes:key==='EXCLUDED'?t.no:s.UNCONFIRMED;
 const extras=node=>{
  const side=node==='ORIGIN_TERMINAL'?'origin':'destination';
  return [value[side+'Facility'],value[side+'Fees']&&t.fees+' · '+requestState(value[side+'Fees']),value[side+'Customs']&&(side==='origin'?s.exportCustoms:s.importCustoms)+' · '+requestState(value[side+'Customs'])].filter(Boolean);
 };
 const stops=value.stops||[];
 const routePoints=(stops.length?nodes.slice(start,end+1):[nodes[start],nodes[end]]).filter(Boolean).flatMap(node=>[
  {name:locations[node]||label(node)},
  ...stops.filter(stop=>stop.after===node).map(stop=>({
   stopId:stop.id,
   name:stop.place||routeStopLabel({kind:stop.kind},languageCode)
  }))
 ]);
 const pickupStop=effectivePickup(stops);
 const mainScope=mainCarriageScope(mode,service,value,pickupStop);
 const mainIndex=nodes.indexOf(service==='EXPRESS'?'ORIGIN_DOOR':'ORIGIN_TERMINAL');
 const MainIcon=mode==='SEA'?Ship:Flight;
 const pickupIndex=pickupStop?.id?routePoints.findIndex(point=>point.stopId===pickupStop.id):-1;
 const splitAtPickup=valid&&pickupIndex>0;
 const routeLine=points=>points.map(point=>point.name).join(' → ');
 const firstCaption=splitAtPickup?t.departure:t.pickup;
 const legacyPacking=value.packing&&[t.packing,value.packingPlace].filter(Boolean).join(' · ');
 const terminalOptions=nodes.filter((node,i)=>terminal(node)&&active(i)).flatMap(node=>extras(node).map(item=>label(node)+' '+item));
 const summaryNotes=[...terminalOptions,legacyPacking].filter(Boolean);
 const summary=valid?[routeLine(routePoints),...summaryNotes].join(' · '):legacyPacking;
 return <Stack spacing={1.5} data-testid="freight-route-scope">
  {readOnly&&incoterms&&<Typography variant="body2">Incoterms · {[incoterms,namedPlace].filter(Boolean).join(' ')}</Typography>}
  <Box sx={{px:{xs:0,sm:2}}}>
   <FreightRouteStops mode={mode} service={service} scope={value} stops={value.stops||[]} maxStops={50-hiddenStops.current.length} languageCode={languageCode}
    disabled={disabled} onChange={readOnly?undefined:stops=>change({stops})} track={<>
   <Box data-route-track sx={{position:'relative',mx:'var(--route-inset)',mt:1,mb:0}}>
     <Slider min={0} max={last} step={1} marks disableSwap
      disabled={!edits||last===1} value={valid?[start,end]:[0,last]}
      valueLabelDisplay="off"
      getAriaLabel={thumb=>thumb===0?firstCaption:t.delivery} getAriaValueText={pos=>label(nodes[pos])}
      onChange={(_,range)=>{if(range[0]<range[1])change({start:nodes[range[0]],end:nodes[range[1]]});}}
      sx={{
       display:'block',height:6,
       '& .MuiSlider-rail':{bgcolor:'text.disabled',opacity:.4},
       '& .MuiSlider-thumb':{
        width:28,height:28,border:'2px solid',borderColor:'background.paper',boxShadow:2,cursor:edits?'grab':'default',
        '&:active':{cursor:'grabbing'},
        '&::before':{width:7,height:10,borderInline:'2px solid',borderColor:'primary.contrastText',borderRadius:0,boxShadow:'none'},
        '&::after':{width:44,height:44}
       },
       '&.Mui-disabled':{color:'primary.main'}
      }}/>
     {nodes.slice(0,last).map((node,index)=>{
      if(mainScope&&index===mainIndex)return <Box key={node} data-main-carriage-span={mode} aria-hidden="true" sx={{
       position:'absolute',pointerEvents:'none',left:(index/last*100)+'%',width:(100/last)+'%',top:'50%',
       height:12,transform:'translateY(-50%)',display:'grid',placeItems:'center',
       color:mainScope==='INCLUDED'||mainScope==='PARTIAL'?'primary.main':'text.secondary',
       '&::before':{content:'""',position:'absolute',inset:'0 14px',borderBottom:'1px solid',
        borderBottomStyle:mainScope==='INCLUDED'?'solid':'dashed',borderInline:'1px solid',borderColor:'currentColor',opacity:.65}
      }}>
       <Box data-main-carriage-marker={mode} sx={{
        position:'absolute',top:'50%',left:'50%',transform:'translate(-50%,-50%)',
        width:32,height:23,display:'grid',placeItems:'center',borderRadius:1,border:'1px solid currentColor',bgcolor:'background.paper'
       }}><MainIcon sx={{fontSize:17}}/></Box>
      </Box>;
      return <Box key={node} component="svg" data-route-direction aria-hidden="true" viewBox="0 0 16 16" sx={{position:'absolute',pointerEvents:'none',left:((index+.5)/last*100)+'%',top:'50%',transform:'translate(-50%,-50%)',width:24,height:24,color:active(index)&&active(index+1)?'primary.main':'divider'}}><path d="M4 2 L13 8 L4 14 Z" fill="currentColor"/></Box>;
     })}
   </Box>
   <Box sx={{display:'grid',gridTemplateColumns:'var(--route-columns)',textAlign:'center',minHeight:20}}>
    {valid&&[[start,firstCaption],[end,t.delivery]].map(([i,title])=><Typography key={title} data-route-caption variant="caption" sx={{gridColumn:2*i+1,gridRow:1,lineHeight:1.4,fontWeight:600}}>{title}</Typography>)}
   </Box>
   <FreightMainCarriage inDiagram mode={mode} service={service} scope={value} incoterms={incoterms} namedPlace={namedPlace}
    languageCode={languageCode} confirmedCoverage={readOnly?confirmedCoverage:undefined}/>
   </>}>
    {nodes.map((node,index)=>{
     const included=active(index),Icon=terminal(node)?mode==='SEA'?Anchor:Flight:Warehouse;
     const optionalOrigin=node==='ORIGIN_DOOR'&&hasNamedOriginPickup(value);
     const detail=details[node]||{},entered=optionalOrigin&&!locations[node]?false:completed[node]??Boolean(locations[node]);
     const info=[detail.label,detail.country,locations[node],detail.contactName,detail.phone].filter(Boolean).join('\n');
     const services=extras(node);
     const secondary=locations[node]||(optionalOrigin?handoff.optionalOrigin:included?(index===start||index===end?r.clickLocation:t.later):'—');
     const mobileSecondary=locations[node]||(optionalOrigin?compact.optional:included?(index===start||index===end?compact.enter:compact.later):'—');
     const canOpenOptions=included&&terminal(node)&&(!readOnly||services.length>0||value[node==='ORIGIN_TERMINAL'?'originPayer':'destinationPayer']);
     return <Stack key={node} data-route-card={node} sx={{minWidth:0,border:1,borderColor:included?'primary.main':'divider',borderRadius:1.5,bgcolor:'background.paper',overflow:'hidden'}}>
      <Tooltip describeChild title={info}>
       <Box component={onNodeClick?ButtonBase:'div'} data-route-node={node} data-complete={entered}
        aria-label={onNodeClick?label(node):undefined} tabIndex={!onNodeClick&&info?0:undefined}
        disabled={onNodeClick?(!edits||!included):undefined} onClick={onNodeClick?()=>onNodeClick(node):undefined}
        sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:'18px minmax(0,1fr)'},gridTemplateRows:{xs:'16px 2.6em auto',sm:'2.6em auto',md:'1.5em auto'},fontSize:'0.75rem',columnGap:.75,rowGap:.375,alignContent:'start',alignItems:'start',justifyItems:'start',px:{xs:.625,sm:1.25},py:1,flex:1,minWidth:0,textAlign:'left',opacity:included?1:.56,'&:focus-visible':{outline:'2px solid',outlineColor:'primary.main',outlineOffset:-2}}}>
        <Icon sx={{gridColumn:1,gridRow:1,fontSize:{xs:16,sm:18},color:included?'primary.main':'text.secondary'}}/>
        <Typography data-card-title variant="caption" fontWeight={650} sx={{gridColumn:{xs:1,sm:2},gridRow:{xs:2,sm:1},lineHeight:1.3,wordBreak:'keep-all',overflowWrap:'break-word',display:'-webkit-box',WebkitBoxOrient:'vertical',WebkitLineClamp:{xs:2,md:1},overflow:'hidden'}}>
         <Box component="span" sx={{display:{xs:'none',sm:'inline'}}}>{label(node)}</Box><Box component="span" sx={{display:{xs:'inline',sm:'none'}}}>{compact[nodeLabelKey(node)]}</Box>
        </Typography>
        <Typography data-card-address variant="caption" color="text.secondary" sx={{gridColumn:{xs:1,sm:2},gridRow:{xs:3,sm:2},lineHeight:1.35,wordBreak:'keep-all',overflowWrap:'anywhere',display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical',overflow:'hidden'}}>
         <Box component="span" sx={{display:{xs:'none',sm:'inline'}}}>{secondary}</Box><Box component="span" sx={{display:{xs:'inline',sm:'none'}}}>{mobileSecondary}</Box>
        </Typography>
        {entered&&included&&<CheckCircleOutline titleAccess={r.entered} color="success" sx={{gridColumn:1,gridRow:2,display:{xs:'none',sm:'block'},fontSize:13,justifySelf:'center'}}/>}
       </Box>
      </Tooltip>
      {canOpenOptions&&<Button size="small" data-request-options={node} aria-label={label(node)+' · '+t.options} aria-expanded={openNode===node} disabled={disabled&&!readOnly}
       endIcon={<ExpandMore sx={{fontSize:'14px !important',transform:openNode===node?'rotate(180deg)':undefined}}/>}
       onClick={()=>setOpenNode(openNode===node?null:node)}
       sx={{minWidth:0,px:.5,py:.25,minHeight:24,textTransform:'none',borderRadius:0,borderTop:1,borderColor:'divider',fontSize:11,fontWeight:500,lineHeight:1.3,backgroundColor:'action.hover','& .MuiButton-endIcon':{ml:.25,mr:0,display:{xs:'none',sm:'inline-flex'}}}}>
       <Box component="span" sx={{display:{xs:'none',sm:'inline'}}}>{t.options}</Box>
       <Box component="span" sx={{display:{xs:'inline',sm:'none'},wordBreak:'keep-all'}}>{compact.options}</Box>
       {services.length?' ('+services.length+')':''}
      </Button>}
     </Stack>;
    })}
   </FreightRouteStops>
   {splitAtPickup ? <Box data-route-summary sx={{mt:1,py:.5,display:'grid',rowGap:.5,columnGap:1.25,gridTemplateColumns:{xs:'minmax(0,1fr)',sm:'max-content minmax(0,1fr)'},overflowWrap:'anywhere'}}>
    {[
     {title:handoff.customer,path:routeLine(routePoints.slice(0,pickupIndex+1)),attributes:{'data-route-customer-leg':true}},
     {title:handoff.forwarder,path:routeLine(routePoints.slice(pickupIndex)),attributes:{'data-route-forwarder-leg':true}}
    ].map(({title,path,attributes})=><Box key={title} {...attributes} sx={{display:'grid',alignItems:'baseline',gridColumn:'1/-1',gridTemplateColumns:'subgrid'}}>
     <Typography variant="caption" fontWeight={650} color="text.secondary">{title}</Typography>
     <Typography variant="body2">{path}</Typography>
    </Box>)}
    {summaryNotes.length>0&&<Typography variant="caption" color="text.secondary" sx={{gridColumn:'1/-1'}}>{summaryNotes.join(' · ')}</Typography>}
   </Box> : summary&&<Typography variant="body2" data-route-summary sx={{mt:1,overflowWrap:'anywhere'}}>{summary}</Typography>}
  </Box>
  <Stack direction={{xs:'column',sm:'row'}} gap={2}>
   {nodes.filter((node,index)=>terminal(node)&&active(index)&&node===openNode).map(node=>{
    const side=node==='ORIGIN_TERMINAL'?'origin':'destination';
    return <Box key={node} data-terminal-options={node} sx={{flex:1,minWidth:0,'& summary':{cursor:'pointer',fontSize:12,color:'text.secondary'}}}>
       <Stack spacing={1.5} mt={1.5}>
        {select(side+'Fees',t.fees,['','INCLUDED','EXCLUDED'],requestState)}
        {mode==='SEA'&&select(side+'Facility',t.facility,['','CY','CFS'],key=>key||s.UNCONFIRMED)}
        {select(side+'Customs',side==='origin'?s.exportCustoms:s.importCustoms,['','INCLUDED','EXCLUDED'],requestState)}
        {value[side+'Payer']&&<Typography variant="caption">{s.bearer} · {s[value[side+'Payer']]}</Typography>}
       </Stack>
    </Box>;
   })}
  </Stack>
 </Stack>;
}
