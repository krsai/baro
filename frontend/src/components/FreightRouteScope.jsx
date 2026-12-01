import React from 'react';
import {Box,Button,Checkbox,FormControlLabel,MenuItem,Slider,Stack,TextField,Typography} from '@mui/material';
import Warehouse from '@mui/icons-material/WarehouseOutlined';
import Anchor from '@mui/icons-material/AnchorOutlined';
import Flight from '@mui/icons-material/FlightTakeoffOutlined';
import ArrowForward from '@mui/icons-material/ArrowForward';
import Ship from '@mui/icons-material/DirectionsBoatOutlined';
import {routeNodes,routeScopeText} from '../constants/freightRouteScope';
import {servicePlanText} from '../constants/shippingServicePlan';

const copy={
 ko:{drag:'양쪽 손잡이로 의뢰 구간 선택',options:'터미널·통관 옵션',pickup:'인수 지점',delivery:'인도 지점',fees:'터미널 비용 정산 의뢰',yes:'의뢰에 포함',no:'의뢰에서 제외',facility:'터미널 유형',packing:'포장 요청',place:'별도 포장 장소 (선택)',sea:'해상 운송',air:'항공 운송'},
 en:{drag:'Drag the handles to select the route',options:'Terminal and customs options',pickup:'Receive at',delivery:'Deliver to',fees:'Request terminal charge settlement',yes:'Requested',no:'Excluded',facility:'Terminal type',packing:'Request packing',place:'Separate packing location (optional)',sea:'Ocean freight',air:'Air freight'},
 vi:{drag:'Kéo hai đầu để chọn chặng',options:'Tùy chọn cảng và hải quan',pickup:'Điểm nhận',delivery:'Điểm giao',fees:'Quyết toán phí cảng',yes:'Có yêu cầu',no:'Không yêu cầu',facility:'Loại kho bãi',packing:'Yêu cầu đóng gói',place:'Địa điểm đóng gói riêng (tùy chọn)',sea:'Vận tải biển',air:'Vận tải hàng không'}
};

export default function FreightRouteScope({mode,service,incoterms,namedPlace,value:scope,onChange,languageCode,disabled,readOnly,locations={},onNodeClick,details={}}){
 const value=scope||{};
 const t=copy[languageCode]||copy.en,r=routeScopeText[languageCode]||routeScopeText.en,s=servicePlanText[languageCode]||servicePlanText.en;
 const nodes=routeNodes(mode,service),start=nodes.indexOf(value.start),end=nodes.indexOf(value.end);
 const terminal=node=>node.endsWith('TERMINAL');
 const label=node=>mode==='AIR'&&terminal(node)?r[node==='ORIGIN_TERMINAL'?'originAirport':'destinationAirport']:mode==='ROAD'?r[node==='ORIGIN_DOOR'?'truckOrigin':'truckDestination']:r[node];
 const change=(patch)=>{
  const updated={...value,...patch};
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
 const hasCarrier=nodes.length===4,Carrier=mode==='SEA'?Ship:Flight;
 const positions=hasCarrier?[0,1,3,4]:[0,1];
 const columns=positions.at(-1)+1;
 const active=index=>start>=0&&index>=start&&index<=end;
 const edits=!(readOnly||disabled);
 const endpoint=(node)=>node&&(locations[node]||label(node));
 const requestState=key=>key==='INCLUDED'?t.yes:key==='EXCLUDED'?t.no:s.UNCONFIRMED;
 return <Stack spacing={1.5} data-testid="freight-route-scope">
  {readOnly&&incoterms&&<Typography variant="body2">Incoterms · {[incoterms,namedPlace].filter(Boolean).join(' ')}</Typography>}
  <Box sx={{border:1,borderColor:'divider',borderRadius:2,overflow:'hidden'}}>
   <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1} sx={{px:2,py:1.5,bgcolor:'action.hover'}}>
    <Typography variant="subtitle2">{endpoint(value.start)||s.UNCONFIRMED}</Typography><ArrowForward sx={{fontSize:16,color:'text.secondary'}}/><Typography variant="subtitle2">{endpoint(value.end)||s.UNCONFIRMED}</Typography>
   {edits&&hasCarrier&&<Typography variant="caption" color="text.secondary" sx={{ml:{sm:'auto'}}}>{t.drag}</Typography>}
   </Stack>
   <Box sx={{px:{xs:.5,sm:2},pt:2,pb:1}}>
    <Box sx={{display:'grid',gridTemplateColumns:'repeat('+columns+',minmax(0,1fr))',alignItems:'start'}}>
     {nodes.map((node,index)=>{
      const Icon=terminal(node)?mode==='SEA'?Anchor:Flight:Warehouse;
      return <Stack key={node} alignItems="center" spacing={.75} sx={{gridColumn:positions[index]+1,gridRow:1,minWidth:0,color:active(index)?'text.primary':'text.secondary'}}>
       <Box sx={{display:'grid',placeItems:'center',width:36,height:36,borderRadius:'50%',bgcolor:active(index)?'action.selected':'action.hover',color:active(index)?'primary.main':'text.disabled'}}><Icon fontSize="small"/></Box>
       <Typography align="center" variant="caption" fontWeight={600} sx={{lineHeight:1.3}}>{label(node)}</Typography>
      </Stack>;
     })}
     {hasCarrier&&<Stack alignItems="center" spacing={.75} sx={{gridColumn:3,gridRow:1,color:start<=1&&end>=2?'primary.main':'text.disabled'}}><Carrier sx={{height:36}}/><Typography variant="caption" align="center">{mode==='SEA'?t.sea:t.air}</Typography></Stack>}
    </Box>
    <Box sx={{mx:(50/columns)+'%',mt:1,mb:3.5}}>
     <Slider min={0} max={positions.at(-1)} step={null} marks={positions.map(value=>({value}))} disableSwap
      disabled={!edits||!hasCarrier} value={[positions[start]??0,positions[end]??positions.at(-1)]}
      valueLabelDisplay="on" valueLabelFormat={(_,thumb)=>thumb===0?t.pickup:t.delivery}
      getAriaLabel={thumb=>thumb===0?t.pickup:t.delivery} getAriaValueText={pos=>label(nodes[positions.indexOf(pos)])}
      onChange={(_,range)=>{if(range[0]<range[1])change({start:nodes[positions.indexOf(range[0])],end:nodes[positions.indexOf(range[1])]});}}
      sx={{
       display:'block',height:6,
       '& .MuiSlider-rail':{bgcolor:'text.disabled',opacity:.4},
       '& .MuiSlider-thumb':{
        width:28,height:28,border:'2px solid',borderColor:'background.paper',boxShadow:2,cursor:edits?'grab':'default',
        '&:active':{cursor:'grabbing'},
        '&::before':{width:7,height:10,borderInline:'2px solid',borderColor:'primary.contrastText',borderRadius:0,boxShadow:'none'},
        '&::after':{width:44,height:44}
       },
       '& .MuiSlider-valueLabel':{
        top:'100%',transform:'translateY(2px)',background:'transparent',color:'text.primary',
        fontSize:11,fontWeight:700,whiteSpace:'nowrap',padding:0,'&::before':{display:'none'}
       },
       '&.Mui-disabled':{color:'primary.main'}
      }}/>
    </Box>
   </Box>
   <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'repeat('+Math.max(1,end-start+1)+',minmax(0,1fr))'},borderTop:1,borderColor:'divider'}}>
    {nodes.map((node,index)=>{
     if(!active(index))return null;
     const side=node.startsWith('ORIGIN')?'origin':'destination',detail=details[node]||{};
     return <Stack key={node} spacing={.5} sx={{minWidth:0,px:2,py:1,'& + &':{borderColor:'divider',borderLeft:{sm:1},borderTop:{xs:1,sm:0}}}}>
      <Typography variant="caption" color="text.secondary">{label(node)}</Typography>
      {readOnly?<Typography variant="body2" sx={{whiteSpace:'pre-line'}}>{[locations[node],detail.contactName,detail.phone].filter(Boolean).join('\n')}</Typography>:<Button data-route-node={node} aria-label={label(node)} disabled={disabled} onClick={()=>onNodeClick(node)} sx={{alignSelf:'start',px:0,justifyContent:'start',textAlign:'left',textTransform:'none',overflowWrap:'anywhere'}}>{locations[node]||r.clickLocation}</Button>}
      {terminal(node)&&<Box component="details" sx={{'& summary':{cursor:'pointer',fontSize:12,lineHeight:1.6,color:'text.secondary',py:.5}}}>
       <summary>{[t.options,value[side+'Fees']&&t.fees+' '+requestState(value[side+'Fees']),value[side+'Facility']].filter(Boolean).join(' · ')}</summary>
       <Stack spacing={1.5} mt={1.5}>
        {select(side+'Fees',t.fees,['','INCLUDED','EXCLUDED'],requestState)}
        {mode==='SEA'&&select(side+'Facility',t.facility,['','CY','CFS'],key=>key||s.UNCONFIRMED)}
        {select(side+'Customs',side==='origin'?s.exportCustoms:s.importCustoms,['','INCLUDED','EXCLUDED'],requestState)}
        {value[side+'Payer']&&<Typography variant="caption">{s.bearer} · {s[value[side+'Payer']]}</Typography>}
       </Stack>
      </Box>}
     </Stack>;
    })}
   </Box>
  </Box>
  {(!readOnly||value.packing)&&<Box><FormControlLabel control={<Checkbox checked={!!value.packing} disabled={disabled||readOnly} onChange={event=>onChange({...value,packing:event.target.checked,packingPlace:event.target.checked?value.packingPlace:undefined})}/>} label={t.packing}/>{value.packing&&<TextField fullWidth size="small" label={t.place} disabled={disabled||readOnly} value={value.packingPlace||''} inputProps={{maxLength:300}} onChange={event=>change({packingPlace:event.target.value})}/>}</Box>}
 </Stack>;
}
