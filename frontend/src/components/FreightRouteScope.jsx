import {usesIncoterms} from '../utils/shippingIncoterms.mjs';
import React from 'react';
import {Box,ButtonBase,Tooltip,Slider,Stack,Typography} from '@mui/material';
import Warehouse from '@mui/icons-material/WarehouseOutlined';
import Anchor from '@mui/icons-material/AnchorOutlined';
import FreightRouteStops from './FreightRouteStops';
import FreightMainCarriage from './FreightMainCarriage';
import Flight from '@mui/icons-material/FlightTakeoffOutlined';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';

import {routeNodes,routeScopeText} from '../constants/freightRouteScope';
import {effectivePickup,hasNamedOriginPickup,mainCarriageScope,seaScopeRange,seaScopeFromRange,terminalWorkIncluded} from '../utils/shippingRoute.mjs';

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

export default function FreightRouteScope({mode,service,incoterms,namedPlace,value:scope,onChange,languageCode,disabled,readOnly,locations={},completed={},onNodeClick,onMainCarriageClick,details={},confirmedCoverage,hideIncotermsSummary=false}){
 const hiddenStops=React.useRef([]);
 const value=scope||{};
 const t=copy[languageCode]||copy.en,r=routeScopeText[languageCode]||routeScopeText.en;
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
 const last=nodes.length-1,valid=start>=0&&end>start;
 const active=index=>valid&&index>=start&&index<=end;
 const edits=!(readOnly||disabled);
 const stops=value.stops||[];
 const pickupStop=effectivePickup(stops);
 const mainScope=mainCarriageScope(mode,service,value,pickupStop);
 const mainIndex=nodes.indexOf(mode==='ROAD'||service==='EXPRESS'?'ORIGIN_DOOR':'ORIGIN_TERMINAL');
 const slot=index=>index+(mainScope&&index>mainIndex?1:0);
 const slotCount=nodes.length+(mainScope?1:0),trackLast=slotCount-1;
 const carriageSlot=slot(mainIndex)+1;
 const workRange=valid?(mode==='SEA'?seaScopeRange(value):[slot(start),slot(end)]):[0,trackLast];
 // Both work boundaries can be at ocean carriage. Separate their hit targets
 // slightly so either handle can still be dragged out with mouse or touch.
 const oceanOnly=mode==='SEA'&&valid&&workRange[0]===carriageSlot&&workRange[1]===carriageSlot;
 const oceanMarks=oceanOnly?[carriageSlot-.125,carriageSlot+.125]:[carriageSlot];
 const marks=[...nodes.map((node,index)=>({value:slot(index)})),...(mode==='SEA'&&mainScope?oceanMarks.map(value=>({value})):[])].sort((a,b)=>a.value-b.value);
 const sliderRange=oceanOnly?oceanMarks:workRange;
 const firstCaption=pickupStop?.id?t.departure:t.pickup;
 return <Stack spacing={1.5} data-testid="freight-route-scope">
  {readOnly&&usesIncoterms(mode,service)&&!hideIncotermsSummary&&incoterms&&<Typography variant="body2">Incoterms · {[incoterms,namedPlace].filter(Boolean).join(' ')}</Typography>}
  <Box sx={{overflowX:'auto'}}><Box sx={{px:{xs:0,sm:2},minWidth:{xs:mainScope?580:0,sm:0}}}>
   <FreightRouteStops mode={mode} service={service} scope={value} stops={value.stops||[]} maxStops={50-hiddenStops.current.length} languageCode={languageCode}
    carriage={mainScope&&<FreightMainCarriage onClick={onMainCarriageClick} disabled={disabled||readOnly} inDiagram mode={mode} service={service} scope={value} incoterms={incoterms} namedPlace={namedPlace}
     languageCode={languageCode} confirmedCoverage={readOnly?confirmedCoverage:undefined}/>}
    disabled={disabled} onChange={readOnly?undefined:stops=>change({stops})} track={<>
   <Box data-route-track sx={{position:'relative',mx:'var(--route-inset)',mt:1,mb:0}}>
     <Slider min={0} max={trackLast} step={null} marks={marks} disableSwap
      disabled={!edits||last===1} value={sliderRange}
      valueLabelDisplay="off"
      getAriaLabel={thumb=>thumb===0?firstCaption:t.delivery} getAriaValueText={pos=>mode==='SEA'&&Math.abs(pos-carriageSlot)<.2?({ko:'해상 운송',en:'Ocean freight',vi:'Vận tải biển'}[languageCode]||'Ocean freight'):label(nodes.find((node,index)=>slot(index)===pos))}
      onChange={(_,range)=>{if(mode==='SEA'){const next=seaScopeFromRange(range.map(pos=>Math.abs(pos-carriageSlot)<.2?carriageSlot:pos));if(next)change(next);}else if(range[0]<range[1])change({start:nodes.find((node,index)=>slot(index)===range[0]),end:nodes.find((node,index)=>slot(index)===range[1])});}}
      sx={{
       display:'block',height:6,
       '& .MuiSlider-rail':{bgcolor:'text.disabled',opacity:.4},
       '& .MuiSlider-thumb':{
        width:28,height:28,border:'2px solid',borderColor:'background.paper',boxShadow:2,cursor:edits?'grab':'default',
        '&:active':{cursor:'grabbing'},
        '&::before':{display:'none'},
        '&::after':{width:44,height:44}
       },
       '&.Mui-disabled':{color:'primary.main'}
      }}/>
     {mode==='SEA'&&mainScope&&<Box data-main-carriage-drop-point aria-hidden="true" sx={{position:'absolute',left:carriageSlot/trackLast*100+'%',top:'50%',transform:'translate(-50%,-50%)',width:8,height:8,borderRadius:'50%',border:1,borderColor:'primary.main',bgcolor:'background.paper',pointerEvents:'none'}}/>}
     {Array.from({length:trackLast},(_,index)=>{
      const included=valid&&index>=workRange[0]&&index<workRange[1];
      return <Box key={index} component="svg" data-route-direction aria-hidden="true" viewBox="0 0 16 16" sx={{position:'absolute',pointerEvents:'none',left:((index+.5)/trackLast*100)+'%',top:'50%',transform:'translate(-50%,-50%)',width:24,height:24,color:included?'primary.main':'divider'}}><path d="M4 2 L13 8 L4 14 Z" fill="currentColor"/></Box>;
     })}
   </Box>
   <Box sx={{display:'grid',gridTemplateColumns:'var(--route-columns)',textAlign:'center',minHeight:20}}>
    {valid&&(workRange[0]===workRange[1]?[[workRange[0],firstCaption+' / '+t.delivery]]:[[workRange[0],firstCaption],[workRange[1],t.delivery]]).map(([i,title])=><Typography key={title} data-route-caption variant="caption" sx={{gridColumn:2*i+1,gridRow:1,lineHeight:1.4,fontWeight:600}}>{title}</Typography>)}
   </Box>

   </>}>
    {nodes.map((node,index)=>{
     const included=active(index)&&terminalWorkIncluded(value,node),Icon=terminal(node)?mode==='SEA'?Anchor:Flight:Warehouse;
     const optionalOrigin=node==='ORIGIN_DOOR'&&hasNamedOriginPickup(value);
     const detail=details[node]||{},entered=optionalOrigin&&!locations[node]?false:completed[node]??Boolean(locations[node]);
     const location=mode==='SEA'&&terminal(node)?locations[node]?.toUpperCase():locations[node];
     const info=[label(node),detail.label,detail.country,location,detail.contactName,detail.phone].filter(Boolean).join('\n');
     const secondary=location||(!included&&edits&&onNodeClick?r.clickLocation:null)||(optionalOrigin?handoff.optionalOrigin:included?(index===start||index===end?r.clickLocation:t.later):'—');
     const mobileSecondary=location||(!included&&edits&&onNodeClick?compact.enter:null)||(optionalOrigin?compact.optional:included?(index===start||index===end?compact.enter:compact.later):'—');
     return <Stack key={node} data-route-card={node} data-work-included={included} sx={{minWidth:0,border:1,borderColor:included?'primary.main':'divider',borderRadius:1.5,bgcolor:'background.paper',overflow:'hidden'}}>
      <Tooltip describeChild title={info}>
       <Box component={onNodeClick?ButtonBase:'div'} data-route-node={node} data-complete={entered}
        aria-label={onNodeClick?label(node):undefined} tabIndex={!onNodeClick&&info?0:undefined}
        disabled={onNodeClick?!edits:undefined} onClick={onNodeClick?()=>onNodeClick(node):undefined}
        sx={{position:'relative',display:'grid',gridTemplateColumns:'minmax(0,1fr)',gridTemplateRows:'1.5em auto',fontSize:'0.75rem',rowGap:.5,alignContent:'start',px:{xs:.625,sm:1.25},py:1,flex:1,minWidth:0,textAlign:'center',opacity:included?1:.56,'&:focus-visible':{outline:'2px solid',outlineColor:'primary.main',outlineOffset:-2}}}>
        <Icon aria-hidden="true" sx={{position:'absolute',right:4,bottom:0,fontSize:48,opacity:.07,color:'primary.main',pointerEvents:'none'}}/>
        <Typography data-card-title noWrap variant="caption" fontWeight={650} sx={{gridColumn:1,gridRow:1,lineHeight:1.5,minWidth:0,textAlign:'center'}}>
         <Box component="span" sx={{display:{xs:'none',sm:'inline'}}}>{label(node)}</Box><Box component="span" sx={{display:{xs:'inline',sm:'none'}}}>{compact[nodeLabelKey(node)]}</Box>
        </Typography>
        <Typography data-card-address noWrap variant="caption" color="text.secondary" sx={{gridColumn:1,gridRow:2,lineHeight:1.5,minWidth:0,textAlign:'center'}}>
         <Box component="span" sx={{display:{xs:'none',sm:'inline'}}}>{secondary}</Box><Box component="span" sx={{display:{xs:'inline',sm:'none'}}}>{mobileSecondary}</Box>
        </Typography>
        {entered&&<CheckCircleOutline titleAccess={r.entered} color="success" sx={{position:'absolute',top:3,right:3,fontSize:11}}/>}
       </Box>
      </Tooltip>
     </Stack>;
    })}
   </FreightRouteStops>
  </Box></Box>
 </Stack>;
}
