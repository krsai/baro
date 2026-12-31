import React from 'react';
import {Box,Button,IconButton,TextField,Stack,Typography} from '@mui/material';
import Add from '@mui/icons-material/Add';
import DeleteOutline from '@mui/icons-material/DeleteOutline';
import OpenInNew from '@mui/icons-material/OpenInNew';

const labels={
 ko:['특송사','운송장 번호 (Tracking Number)','운송업체','차량번호','차량 종류','기사명','연락처','추가','삭제','배송 조회','상차지','하차지','출발지','도착지','장소 선택','특송 정보','배차 정보'],
 en:['Courier','Tracking number','Trucker','License plate','Vehicle type','Driver','Phone','Add','Delete','Track shipment','Loading point','Unloading point','Pickup','Destination','Choose location','Express delivery','Vehicle dispatch'],
 vi:['Hãng chuyển phát','Mã vận đơn','Đơn vị vận tải','Biển số','Loại xe','Tài xế','Điện thoại','Thêm','Xóa','Tra cứu','Điểm bốc hàng','Điểm dỡ hàng','Điểm lấy hàng','Điểm giao hàng','Chọn địa điểm','Chuyển phát nhanh','Điều xe']
};
const links={
 DHL:'https://www.dhl.com/global-en/home/tracking.html?tracking-id=',
 FEDEX:'https://www.fedex.com/fedextrack/?trknbr=',
 UPS:'https://www.ups.com/track?tracknum=',
 EMS:'https://www.ems.post/en/global-network/tracking?itemId='
};
export function DoorLocations({languageCode,road,locations,disabled,onOpen}){
 const t=labels[languageCode]||labels.en;
 return <Box data-door-locations sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'1fr 1fr'},gap:1}}>
  {['ORIGIN_DOOR','DESTINATION_DOOR'].map((node,i)=>
   <Button key={node} data-route-node={node} type="button" variant="outlined" disabled={disabled}
    sx={{textTransform:'none',justifyContent:'start',minHeight:48,overflowWrap:'anywhere'}} onClick={()=>onOpen(node)}>
    {t[(road?10:12)+i]} · {locations[node]||t[14]}
   </Button>)}
 </Box>;
}
export default function DeliveryFields({rows=[],onChange,languageCode,disabled,dispatch=false}){
 const t=labels[languageCode]||labels.en;
 const keys=dispatch?['company','plate','vehicle','driver','phone']:['carrier','trackingNumber'];
 const items=rows.length?rows:[{}];
 const title=t[dispatch?16:15];
 return <Stack data-delivery-fields={dispatch?'dispatch':'express'} spacing={1}>
  <Stack direction="row" alignItems="center" justifyContent="space-between">
   <Typography variant="subtitle2">{title}</Typography>
   {onChange&&<Button type="button" size="small" startIcon={<Add/>} disabled={disabled||!rows.length||rows.length>=50||rows.some(r=>!Object.values(r).some(v=>v.trim()))}
    onClick={()=>onChange([...rows,{}])}>{t[7]}</Button>}
  </Stack>
  {items.map((row,index)=>{
   const base=links[row.carrier?.trim().toUpperCase()];
   return <Box key={index} sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:dispatch?'repeat(2,minmax(0,1fr)) auto':'1fr 2fr auto',lg:'repeat('+keys.length+',minmax(0,1fr)) auto'},gap:1,alignItems:'center'}}>
    {keys.map((key,i)=><TextField key={key} label={t[(dispatch?2:0)+i]} size="small" name={key} disabled={disabled}
     value={row[key]||''} slotProps={{htmlInput:{maxLength:120,'data-text-case':'preserve'}}}
     onChange={e=>{
      const updated=items.map((r,j)=>j===index?{...r,[key]:e.target.value}:r);
      onChange(updated.length===1&&!Object.values(updated[0]).some(Boolean)?[]:updated);
     }}/>)}
    <Stack direction="row">
     {!dispatch&&base&&row.trackingNumber?.trim()&&<IconButton aria-label={t[9]} title={t[9]} href={base+encodeURIComponent(row.trackingNumber.trim())} target="_blank" rel="noopener noreferrer"><OpenInNew fontSize="small"/></IconButton>}
     {onChange&&<IconButton disabled={disabled||!rows.length} aria-label={t[8]+' '+(index+1)} onClick={()=>onChange(rows.filter((_,j)=>j!==index))}><DeleteOutline fontSize="small"/></IconButton>}
    </Stack>
   </Box>;
  })}
 </Stack>;
}

export function DeliverySchedule({data,onChange,languageCode,road,disabled}){
 const labels=({ko:road?['상차 예정일시','하차 예정일시']:['픽업 예정일시','배송 예정일시'],
  en:road?['Planned loading','Planned unloading']:['Planned pickup','Planned delivery'],
  vi:road?['Dự kiến bốc hàng','Dự kiến dỡ hàng']:['Dự kiến lấy hàng','Dự kiến giao hàng']})[languageCode];
 return <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'1fr 1fr'},gap:1,mt:1.5}}>
  {['pickupScheduledAt','deliveryScheduledAt'].map((key,i)=><TextField key={key} name={key} label={labels[i]} size="small"
   type="datetime-local" disabled={disabled} value={data[key]||''} slotProps={{inputLabel:{shrink:true}}}
   onChange={e=>onChange?.(key,e.target.value)}/>)}
 </Box>;
}
