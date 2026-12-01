import React from 'react';
import {Box,Button,Checkbox,FormControlLabel,MenuItem,Stack,TextField,Typography} from '@mui/material';
import Warehouse from '@mui/icons-material/WarehouseOutlined';
import Anchor from '@mui/icons-material/AnchorOutlined';
import Flight from '@mui/icons-material/FlightTakeoffOutlined';
import Truck from '@mui/icons-material/LocalShippingOutlined';
import Ship from '@mui/icons-material/DirectionsBoatOutlined';
import {routeNodes,routeScopeText} from '../constants/freightRouteScope';
import {servicePlanText} from '../constants/shippingServicePlan';

const copy={
 ko:{pickup:'인수 지점',delivery:'인도 지점',fees:'터미널 비용 정산',yes:'의뢰에 포함',no:'의뢰에서 제외',facility:'터미널 유형',packing:'포장 요청',place:'별도 포장 장소 (선택)',sea:'해상 운송',air:'항공 운송'},
 en:{pickup:'Receive at',delivery:'Deliver to',fees:'Terminal charge settlement',yes:'Requested',no:'Excluded',facility:'Terminal type',packing:'Request packing',place:'Separate packing location (optional)',sea:'Ocean freight',air:'Air freight'},
 vi:{pickup:'Điểm nhận',delivery:'Điểm giao',fees:'Quyết toán phí cảng',yes:'Có yêu cầu',no:'Không yêu cầu',facility:'Loại kho bãi',packing:'Yêu cầu đóng gói',place:'Địa điểm đóng gói riêng (tùy chọn)',sea:'Vận tải biển',air:'Vận tải hàng không'}
};

export default function FreightRouteScope({mode,service,incoterms,namedPlace,value:scope,onChange,languageCode,disabled,readOnly,locations={},onNodeClick,details={}}){
 const value=scope||{};
 const t=copy[languageCode]||copy.en,r=routeScopeText[languageCode]||routeScopeText.en,s=servicePlanText[languageCode]||servicePlanText.en;
 const nodes=routeNodes(mode,service),start=nodes.indexOf(value.start),end=nodes.indexOf(value.end);
 const terminal=node=>node.endsWith('TERMINAL');
 const label=node=>mode==='AIR'&&terminal(node)?r[node==='ORIGIN_TERMINAL'?'originAirport':'destinationAirport']:mode==='ROAD'?r[node==='ORIGIN_DOOR'?'truckOrigin':'truckDestination']:r[node];
 const change=(key,next)=>{
  const updated={...value,[key]:next};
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
  return <TextField select fullWidth size="small" label={title} value={value[key]||''} disabled={disabled} slotProps={{inputLabel:{shrink:true},select:{displayEmpty:true,SelectDisplayProps:{'aria-label':title,'aria-labelledby':undefined}}}} onChange={event=>change(key,event.target.value||undefined)}>{choices.map(option=><MenuItem key={option} value={option}>{display(option)}</MenuItem>)}</TextField>;
 };
 const main=nodes.length===4&&start>=0&&start<=1&&end>=2,Carrier=mode==='SEA'?Ship:Flight;
 return <Stack spacing={2} data-testid="freight-route-scope">
  {readOnly&&incoterms&&<Typography variant="body2">Incoterms · {[incoterms,namedPlace].filter(Boolean).join(' ')}</Typography>}
  <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'1fr 1fr'},gap:1.5}}>
   {select('start',t.pickup,nodes.slice(0,end>0?end:-1),key=>key?label(key):s.UNCONFIRMED)}
   {select('end',t.delivery,nodes.slice(Math.max(start+1,1)),key=>key?label(key):s.UNCONFIRMED)}
  </Box>

  <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',md:'repeat('+ (nodes.length+(main?1:0))+', minmax(0,1fr))'},gap:{xs:1,md:2},alignItems:'stretch'}}>
  {nodes.map((node,index)=>{
   const active=start>=0&&index>=start&&index<=end,side=node.startsWith('ORIGIN')?'origin':'destination',Icon=terminal(node)?mode==='SEA'?Anchor:Flight:Warehouse;
   const detail=details[node]||{};
   return <React.Fragment key={node}>
    {index===2&&main&&<Stack alignItems="center" justifyContent="center" direction={{xs:'row',md:'column'}} gap={1} sx={{color:'primary.main'}}><Carrier/><Typography variant="body2">{mode==='SEA'?t.sea:t.air}</Typography></Stack>}
    <Stack spacing={1.5} sx={{position:'relative',alignSelf:'start',p:1.5,minWidth:0,border:1,
      '&::after':active&&index<end?{content:{xs:'"↓"',md:'"→"'},position:'absolute',fontWeight:700,color:'primary.main',fontSize:14,lineHeight:1,left:{xs:'50%',md:'100%'},top:{xs:'100%',md:'50%'},transform:{xs:'translate(-50%, -15%)',md:'translateX(1px)'}}:undefined,borderColor:active?'primary.main':'divider',borderRadius:2,color:active?'text.primary':'text.secondary',bgcolor:active?'background.paper':'action.hover'}}>
     <Stack direction="row" alignItems="center" gap={1}><Icon color={active?'primary':'disabled'}/><Typography variant="subtitle2">{label(node)}</Typography></Stack>
     {active&&<>{readOnly?<Typography variant="body2" sx={{whiteSpace:'pre-line'}}>{[locations[node],detail.contactName,detail.phone].filter(Boolean).join('\n')}</Typography>:<Button data-route-node={node} aria-label={label(node)} variant="outlined" disabled={disabled} onClick={()=>onNodeClick(node)} sx={{textTransform:'none',overflowWrap:'anywhere'}}>{locations[node]||r.clickLocation}</Button>}
      {terminal(node)&&<>
       {select(side+'Fees',t.fees,['','INCLUDED','EXCLUDED'],key=>key==='INCLUDED'?t.yes:key==='EXCLUDED'?t.no:s.UNCONFIRMED)}
       <Box component="details" sx={{'& summary':{cursor:'pointer',fontSize:'0.8rem',color:'text.secondary'}}}>
        <summary>{[mode==='SEA'?(value[side+'Facility']||t.facility):null,side==='origin'?s.exportCustoms:s.importCustoms,value[side+'Payer']?s[value[side+'Payer']]:s.bearer].filter(Boolean).join(' · ')}</summary>
        <Stack spacing={1.5} mt={1.5}>
         {mode==='SEA'&&select(side+'Facility',t.facility,['','CY','CFS'],key=>key||s.UNCONFIRMED)}
         {select(side+'Customs',side==='origin'?s.exportCustoms:s.importCustoms,['','INCLUDED','EXCLUDED'],key=>key==='INCLUDED'?t.yes:key==='EXCLUDED'?t.no:s.UNCONFIRMED)}
         {select(side+'Payer',s.bearer,['','SELLER','BUYER','CUSTOMER','OTHER'],key=>s[key]||s.UNCONFIRMED)}
        </Stack>
       </Box>
      </>}
      {!terminal(node)&&nodes.length===4&&<Stack direction="row" gap={1} alignItems="center"><Truck fontSize="small"/><Typography variant="caption">{side==='origin'?s.pickup:s.delivery}</Typography></Stack>}
     </>}
    </Stack>
   </React.Fragment>;
  })}
  </Box>
  {(!readOnly||value.packing)&&<Box><FormControlLabel control={<Checkbox checked={!!value.packing} disabled={disabled||readOnly} onChange={event=>onChange({...value,packing:event.target.checked,packingPlace:event.target.checked?value.packingPlace:undefined})}/>} label={t.packing}/>{value.packing&&<TextField fullWidth size="small" label={t.place} disabled={disabled||readOnly} value={value.packingPlace||''} inputProps={{maxLength:300}} onChange={event=>change('packingPlace',event.target.value)}/>}</Box>}
 </Stack>;
}
