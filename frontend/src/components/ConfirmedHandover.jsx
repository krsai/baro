import React from 'react';
import {Box,MenuItem,Stack,TextField,Typography} from '@mui/material';

const labels={
 ko:{shared:'저장하면 고객의 운송의뢰에도 확정 내용이 표시됩니다.',title:'접수 후 확정한 인수·인도',origin:'실제 인수',destination:'실제 인도',original:'의뢰 내용대로',PACKING_CENTER:'포장센터',CFS:'CFS',OTHER:'별도 장소',place:'시설명과 주소',charge:'CFS 작업 정산',pending:'미협의',CUSTOMER:'작업 후 고객 청구',INCLUDED:'운임에 포함',EXCLUDED:'작업 제외',originNote:'고객이 반입하고 포워더가 인수',destinationNote:'포워더가 인도하고 고객이 인수'},
 en:{shared:'Saved handover details are visible on the customer’s shipping request.',title:'Confirmed handover',origin:'Receive at',destination:'Deliver to',original:'As requested',PACKING_CENTER:'Packing center',CFS:'CFS',OTHER:'Other location',place:'Facility and address',charge:'CFS handling',pending:'To be agreed',CUSTOMER:'Handle and bill customer',INCLUDED:'Included in freight',EXCLUDED:'Handling excluded',originNote:'Customer delivers, forwarder receives',destinationNote:'Forwarder delivers, customer receives'},
 vi:{shared:'Thông tin đã lưu sẽ hiển thị trên yêu cầu vận chuyển của khách.',title:'Giao nhận đã xác nhận',origin:'Điểm nhận thực tế',destination:'Điểm giao thực tế',original:'Theo yêu cầu',PACKING_CENTER:'Trung tâm đóng gói',CFS:'CFS',OTHER:'Địa điểm khác',place:'Tên cơ sở và địa chỉ',charge:'Phí xử lý CFS',pending:'Chưa thỏa thuận',CUSTOMER:'Thực hiện và thu phí khách hàng',INCLUDED:'Đã gồm trong cước',EXCLUDED:'Không thực hiện',originNote:'Khách giao, bên giao nhận tiếp nhận',destinationNote:'Bên giao nhận bàn giao, khách nhận'}
};

export default function ConfirmedHandover({value={},languageCode,onChange,disabled=false}){
 const t=labels[languageCode]||labels.en;
 const sides=['origin','destination'];
 const summary=side=>[t[side],t[value[side].kind],value[side].place,t[side+'Note'],value[side].kind==='CFS'&&t[value[side].charge||'pending']].filter(Boolean).join(' · ');
 if(!onChange){
  if(!sides.some(side=>value[side]))return null;
  return <Stack spacing={.5}><Typography variant="subtitle2">{t.title}</Typography>{sides.filter(side=>value[side]).map(side=><Typography key={side} variant="body2" sx={{overflowWrap:'anywhere'}}>{summary(side)}</Typography>)}</Stack>;
 }
 return <Box component="details" sx={{'& summary':{cursor:'pointer',fontWeight:600}}}><summary>{t.title}</summary><Typography variant="caption" color="text.secondary">{t.shared}</Typography>
  <Box sx={{mt:2,display:'grid',gridTemplateColumns:{xs:'1fr',sm:'1fr 1fr'},gap:2}}>{sides.map(side=>{
   const row=value[side];
   const update=next=>{const draft={...value};if(next)draft[side]=next;else delete draft[side];onChange(draft);};
   return <Stack key={side} spacing={1.5}>
    <TextField select size="small" label={t[side]} value={row?.kind||'original'} disabled={disabled} onChange={e=>update(e.target.value==='original'?null:{kind:e.target.value,place:row?.place||''})}>{['original','PACKING_CENTER','CFS','OTHER'].map(k=><MenuItem key={k} value={k}>{t[k]}</MenuItem>)}</TextField>
    {row&&<><Typography variant="caption">{t[side+'Note']}</Typography><TextField required size="small" label={t.place} value={row.place} disabled={disabled} inputProps={{maxLength:300}} onChange={e=>update({...row,place:e.target.value})}/></>}
    {row?.kind==='CFS'&&<TextField select size="small" label={t.charge} value={row.charge||'pending'} disabled={disabled} onChange={e=>update({...row,charge:e.target.value==='pending'?undefined:e.target.value})}>{['pending','CUSTOMER','INCLUDED','EXCLUDED'].map(k=><MenuItem key={k} value={k}>{t[k]}</MenuItem>)}</TextField>}
   </Stack>;
  })}</Box>
 </Box>;
}
