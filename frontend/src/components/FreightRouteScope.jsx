import React from 'react';
import {Box,ButtonBase,Tooltip,Checkbox,FormControlLabel,MenuItem,Slider,Stack,TextField,Typography} from '@mui/material';
import Warehouse from '@mui/icons-material/WarehouseOutlined';
import Anchor from '@mui/icons-material/AnchorOutlined';
import Flight from '@mui/icons-material/FlightTakeoffOutlined';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';

import {routeNodes,routeScopeText} from '../constants/freightRouteScope';
import {servicePlanText} from '../constants/shippingServicePlan';

const copy={
 ko:{drag:'양쪽 손잡이로 의뢰 구간 선택',options:'터미널·통관 옵션',pickup:'인수 지점',delivery:'인도 지점',fees:'터미널 비용 정산 의뢰',yes:'의뢰에 포함',no:'의뢰에서 제외',facility:'터미널 유형',packing:'포장 요청',place:'별도 포장 장소 (선택)',sea:'해상 운송',air:'항공 운송'},
 en:{drag:'Drag the handles to select the route',options:'Terminal and customs options',pickup:'Receive at',delivery:'Deliver to',fees:'Request terminal charge settlement',yes:'Requested',no:'Excluded',facility:'Terminal type',packing:'Request packing',place:'Separate packing location (optional)',sea:'Ocean freight',air:'Air freight'},
 vi:{drag:'Kéo hai đầu để chọn chặng',options:'Tùy chọn cảng và hải quan',pickup:'Điểm nhận',delivery:'Điểm giao',fees:'Quyết toán phí cảng',yes:'Có yêu cầu',no:'Không yêu cầu',facility:'Loại kho bãi',packing:'Yêu cầu đóng gói',place:'Địa điểm đóng gói riêng (tùy chọn)',sea:'Vận tải biển',air:'Vận tải hàng không'}
};

export default function FreightRouteScope({mode,service,incoterms,namedPlace,value:scope,onChange,languageCode,disabled,readOnly,locations={},completed={},onNodeClick,details={}}){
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
 const last=nodes.length-1,valid=start>=0&&end>start;
 const active=index=>valid&&index>=start&&index<=end;
 const edits=!(readOnly||disabled);
 const requestState=key=>key==='INCLUDED'?t.yes:key==='EXCLUDED'?t.no:s.UNCONFIRMED;
 return <Stack spacing={1.5} data-testid="freight-route-scope">
  {readOnly&&incoterms&&<Typography variant="body2">Incoterms · {[incoterms,namedPlace].filter(Boolean).join(' ')}</Typography>}
  <Box sx={{px:{xs:0,sm:2}}}>
   <Box sx={{display:'grid',gridTemplateColumns:'repeat('+nodes.length+',minmax(0,1fr))',gap:{xs:.5,sm:1.5}}}>
    {nodes.map((node,index)=>{
     const included=active(index),Icon=terminal(node)?mode==='SEA'?Anchor:Flight:Warehouse;
     const detail=details[node]||{},entered=completed[node]??Boolean(locations[node]);
     const info=readOnly?[detail.label,detail.country,locations[node],detail.contactName,detail.phone].filter(Boolean).join('\n'):'';
     return <Tooltip key={node} describeChild title={info}>
      <Box component={onNodeClick?ButtonBase:'div'} data-route-node={node} data-complete={entered}
       aria-label={onNodeClick?label(node):undefined} tabIndex={!onNodeClick&&info?0:undefined}
       disabled={onNodeClick?(!edits||!included):undefined} onClick={onNodeClick?()=>onNodeClick(node):undefined}
       sx={{display:'flex',flexDirection:'column',justifyContent:'center',alignItems:'center',gap:.5,p:{xs:.5,sm:1.5},minHeight:120,minWidth:0,textAlign:'center',border:1,borderRadius:1.5,borderColor:included?'primary.main':'divider',bgcolor:included?'action.selected':'background.default',opacity:included?1:.45,overflowWrap:'anywhere','&:focus-visible':{outline:'2px solid',outlineColor:'primary.main'}}}>
       <Icon color={included?'primary':'disabled'}/>
       <Typography variant="caption" fontWeight={600}>{label(node)}</Typography>
       {included&&<>
        <Stack direction="row" alignItems="center" gap={.5}>{entered&&<CheckCircleOutline color="success" fontSize="small"/>}<Typography variant="caption" color={entered?'success.main':'text.secondary'}>{entered?r.entered:r.notEntered}</Typography></Stack>
        <Typography variant="caption">{locations[node]||(readOnly?'—':r.clickLocation)}</Typography>
       </>}
      </Box>
     </Tooltip>;
    })}
   </Box>
   <Box data-route-track sx={{position:'relative',mx:(50/nodes.length)+'%',mt:1,mb:3}}>
     <Slider min={0} max={last} step={1} marks disableSwap
      disabled={!edits||last===1} value={valid?[start,end]:[0,last]}
      valueLabelDisplay="on" valueLabelFormat={(_,thumb)=>thumb===0?t.pickup:t.delivery}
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
       '& .MuiSlider-valueLabel':{
        top:'100%',transform:'translateY(2px)',background:'transparent',color:'text.primary',
        fontSize:11,fontWeight:700,whiteSpace:'nowrap',padding:0,'&::before':{display:'none'}
       },
       '&.Mui-disabled':{color:'primary.main'}
      }}/>
     {last===3&&active(1)&&active(2)&&<Typography variant="caption" sx={{position:'absolute',left:'50%',top:'100%',transform:'translateX(-50%)',color:'primary.main',pointerEvents:'none',whiteSpace:'nowrap'}}>{mode==='SEA'?t.sea:t.air}</Typography>}
     {nodes.slice(0,last).map((node,index)=><Box key={node} component="svg" data-route-direction aria-hidden="true" viewBox="0 0 16 16" sx={{position:'absolute',pointerEvents:'none',left:((index+.5)/last*100)+'%',top:'50%',transform:'translate(-50%,-50%)',width:24,height:24,color:active(index)&&active(index+1)?'primary.main':'divider'}}><path d="M4 2 L13 8 L4 14 Z" fill="currentColor"/></Box>)}
   </Box>
  </Box>
  <Stack direction={{xs:'column',sm:'row'}} gap={2}>
   {nodes.filter((node,index)=>terminal(node)&&active(index)).map(node=>{
    const side=node==='ORIGIN_TERMINAL'?'origin':'destination';
    return <Box key={node} component="details" data-terminal-options={node} sx={{flex:1,minWidth:0,'& summary':{cursor:'pointer',fontSize:12,color:'text.secondary'}}}>
       <summary>{[label(node),t.options,value[side+'Fees']&&t.fees+' '+requestState(value[side+'Fees']),value[side+'Facility']].filter(Boolean).join(' · ')}</summary>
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
