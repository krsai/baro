import React from 'react';
import {Box,Button,ButtonBase,Tooltip,Checkbox,FormControlLabel,MenuItem,Slider,Stack,TextField,Typography} from '@mui/material';
import Warehouse from '@mui/icons-material/WarehouseOutlined';
import Anchor from '@mui/icons-material/AnchorOutlined';
import Add from '@mui/icons-material/Add';
import FreightRouteStops,{routeStopLabel} from './FreightRouteStops';
import Flight from '@mui/icons-material/FlightTakeoffOutlined';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';

import {routeNodes,routeScopeText} from '../constants/freightRouteScope';
import {servicePlanText} from '../constants/shippingServicePlan';

const copy={
 ko:{later:'접수 후 지정 가능',drag:'양쪽 손잡이로 의뢰 구간 선택',options:'요청 추가',pickup:'인수 지점',delivery:'인도 지점',fees:'터미널 비용 정산 의뢰',yes:'의뢰에 포함',no:'의뢰에서 제외',facility:'터미널 유형',packing:'포장 요청',place:'별도 포장 장소 (선택)',sea:'해상 운송',air:'항공 운송'},
 en:{later:'Can be set after booking',drag:'Drag the handles to select the route',options:'Add request',pickup:'Receive at',delivery:'Deliver to',fees:'Request terminal charge settlement',yes:'Requested',no:'Excluded',facility:'Terminal type',packing:'Request packing',place:'Separate packing location (optional)',sea:'Ocean freight',air:'Air freight'},
 vi:{later:'Có thể bổ sung sau',drag:'Kéo hai đầu để chọn chặng',options:'Thêm yêu cầu',pickup:'Điểm nhận',delivery:'Điểm giao',fees:'Quyết toán phí cảng',yes:'Có yêu cầu',no:'Không yêu cầu',facility:'Loại kho bãi',packing:'Yêu cầu đóng gói',place:'Địa điểm đóng gói riêng (tùy chọn)',sea:'Vận tải biển',air:'Vận tải hàng không'}
};

export default function FreightRouteScope({mode,service,incoterms,namedPlace,value:scope,onChange,languageCode,disabled,readOnly,locations={},completed={},onNodeClick,details={}}){
 const [openNode,setOpenNode]=React.useState(null);
 const hiddenStops=React.useRef([]);
 const value=scope||{};
 const t=copy[languageCode]||copy.en,r=routeScopeText[languageCode]||routeScopeText.en,s=servicePlanText[languageCode]||servicePlanText.en;
 const nodes=routeNodes(mode,service),start=nodes.indexOf(value.start),end=nodes.indexOf(value.end);
 const terminal=node=>node.endsWith('TERMINAL');
 const label=node=>mode==='AIR'&&terminal(node)?r[node==='ORIGIN_TERMINAL'?'originAirport':'destinationAirport']:mode==='ROAD'?r[node==='ORIGIN_DOOR'?'truckOrigin':'truckDestination']:r[node];
 const change=(patch)=>{
  const updated={...value,...patch};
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
 const routeNames=(value.stops?.length?nodes.slice(start,end+1):[nodes[start],nodes[end]]).filter(Boolean).flatMap(node=>[
  locations[node]||label(node),
  ...(value.stops||[]).filter(stop=>stop.after===node).map(stop=>stop.place||routeStopLabel(stop,languageCode))
 ]);
 const summary=valid?[routeNames.join(' → '),...nodes.filter((node,i)=>terminal(node)&&active(i)).flatMap(node=>extras(node).map(item=>label(node)+' '+item)),value.packing&&t.packing].filter(Boolean).join('  ·  '):'';
 return <Stack spacing={1.5} data-testid="freight-route-scope">
  {readOnly&&incoterms&&<Typography variant="body2">Incoterms · {[incoterms,namedPlace].filter(Boolean).join(' ')}</Typography>}
  <Box sx={{px:{xs:0,sm:2}}}>
   <FreightRouteStops mode={mode} service={service} scope={value} stops={value.stops||[]} maxStops={50-hiddenStops.current.length} languageCode={languageCode}
    disabled={disabled} onChange={readOnly?undefined:stops=>change({stops})} track={<>
   <Box data-route-track sx={{position:'relative',mx:(50/nodes.length)+'%',mt:1,mb:0}}>
     <Slider min={0} max={last} step={1} marks disableSwap
      disabled={!edits||last===1} value={valid?[start,end]:[0,last]}
      valueLabelDisplay="off"
      getAriaLabel={thumb=>thumb===0?t.pickup:t.delivery} getAriaValueText={pos=>label(nodes[pos])}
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
     {nodes.slice(0,last).map((node,index)=><Box key={node} component="svg" data-route-direction aria-hidden="true" viewBox="0 0 16 16" sx={{position:'absolute',pointerEvents:'none',left:((index+.5)/last*100)+'%',top:'50%',transform:'translate(-50%,-50%)',width:24,height:24,color:active(index)&&active(index+1)?'primary.main':'divider'}}><path d="M4 2 L13 8 L4 14 Z" fill="currentColor"/></Box>)}
   </Box>
   <Box sx={{display:'grid',gridTemplateColumns:'repeat('+nodes.length+',minmax(0,1fr))',textAlign:'center',minHeight:20}}>
    {valid&&[[start,t.pickup],[end,t.delivery]].map(([i,title])=><Typography key={title} data-route-caption variant="caption" sx={{gridColumn:i+1,gridRow:1,lineHeight:1.4,fontWeight:600}}>{title}</Typography>)}
   </Box>
   </>}>
    {nodes.map((node,index)=>{
     const included=active(index),Icon=terminal(node)?mode==='SEA'?Anchor:Flight:Warehouse;
     const detail=details[node]||{},entered=completed[node]??Boolean(locations[node]);
     const info=[detail.label,detail.country,locations[node],detail.contactName,detail.phone].filter(Boolean).join('\n');
     const services=extras(node);
     const secondary=locations[node]||(included?(index===start||index===end?r.clickLocation:t.later):'—');
     const canOpenOptions=included&&terminal(node)&&(!readOnly||services.length>0||value[node==='ORIGIN_TERMINAL'?'originPayer':'destinationPayer']);
     return <Stack key={node} sx={{minWidth:0,border:1,borderColor:included?'primary.main':'divider',borderRadius:1.5,bgcolor:'background.paper',overflow:'hidden'}}>
      <Tooltip describeChild title={info}>
       <Box component={onNodeClick?ButtonBase:'div'} data-route-node={node} data-complete={entered}
        aria-label={onNodeClick?label(node):undefined} tabIndex={!onNodeClick&&info?0:undefined}
        disabled={onNodeClick?(!edits||!included):undefined} onClick={onNodeClick?()=>onNodeClick(node):undefined}
        sx={{display:'flex',flexDirection:'column',alignItems:'stretch',justifyContent:'center',gap:.5,px:{xs:.75,sm:1.25},py:.75,minHeight:50,flex:1,minWidth:0,textAlign:'left',opacity:included?1:.56,'&:focus-visible':{outline:'2px solid',outlineColor:'primary.main',outlineOffset:-2}}}>
        <Stack direction={{xs:'column',sm:'row'}} alignItems={{xs:'flex-start',sm:'center'}} gap={.5}>
         <Icon sx={{fontSize:18,color:included?'primary.main':'text.secondary'}}/>
         <Typography variant="caption" fontWeight={650} sx={{lineHeight:1.3,overflowWrap:'anywhere'}}>{label(node)}</Typography>
         {entered&&included&&<CheckCircleOutline titleAccess={r.entered} color="success" sx={{display:{xs:'none',sm:'block'},ml:'auto',fontSize:14}}/>}
        </Stack>
        <Typography variant="caption" color="text.secondary" sx={{lineHeight:1.35,overflowWrap:'anywhere',display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical',overflow:'hidden'}}>{secondary}</Typography>
       </Box>
      </Tooltip>
      {canOpenOptions&&<Button size="small" data-request-options={node} aria-expanded={openNode===node} disabled={disabled&&!readOnly}
       startIcon={!services.length?<Add sx={{fontSize:'14px !important'}}/>:undefined}
       onClick={()=>setOpenNode(openNode===node?null:node)}
       sx={{minWidth:0,px:.75,py:.25,minHeight:24,textTransform:'none',borderRadius:0,borderTop:1,borderColor:'divider',fontSize:11,fontWeight:500,lineHeight:1.3,backgroundColor:'action.hover','& .MuiButton-startIcon':{mr:.25,ml:0}}}>
       {services.length?services.join(' · '):t.options}
      </Button>}
     </Stack>;
    })}
   </FreightRouteStops>
   {summary&&<Typography variant="body2" data-route-summary sx={{mt:1,overflowWrap:'anywhere'}}>{summary}{last===3&&active(1)&&active(2)?' · '+(mode==='SEA'?t.sea:t.air):''}</Typography>}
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
  {(!readOnly||value.packing)&&<Box><FormControlLabel control={<Checkbox checked={!!value.packing} disabled={disabled||readOnly} onChange={event=>onChange({...value,packing:event.target.checked,packingPlace:event.target.checked?value.packingPlace:undefined})}/>} label={t.packing}/>{value.packing&&<TextField fullWidth size="small" label={t.place} disabled={disabled||readOnly} value={value.packingPlace||''} inputProps={{maxLength:300}} onChange={event=>change({packingPlace:event.target.value})}/>}</Box>}
 </Stack>;
}
