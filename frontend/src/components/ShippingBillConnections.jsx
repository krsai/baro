import React from 'react';
import {Box,Button,Stack,Typography} from '@mui/material';
import EntityDetailSection from './EntityDetailSection';
import {RecordOpenButton} from './RecordInteraction';

const titles={ko:'연결된 BL',en:'Linked BLs',vi:'BL đã liên kết'};
export default function ShippingBillConnections({job,t,languageCode,disabled,canLink,linkDisabled,onLink,onOpen}){
 const bills=job.bills||[],masters=bills.filter(row=>row.kind==='MASTER'),houses=bills.filter(row=>row.kind==='HOUSE');

 const missing=!masters.length||houses.some(h=>!masters.some(m=>m.id===h.masterId))||masters.some(m=>m.partyBasis==='HOUSE_EXPECTED'&&!houses.some(h=>h.masterId===m.id));
 const line=row=><Stack direction="row" spacing={1} alignItems="center" data-connected-bill={row.id} sx={{minWidth:0,py:.5}}><Typography variant="caption" color="text.secondary" sx={{width:72,flexShrink:0}}>{job.mode==='AIR'?(row.kind==='MASTER'?'MAWB':'HAWB'):(row.kind==='MASTER'?'Master BL':'House BL')}</Typography><RecordOpenButton disabled={disabled} title={row.number} onOpen={()=>onOpen(row.id)} sx={{textDecoration:'underline',textUnderlineOffset:'3px',overflowWrap:'anywhere'}}>{row.number}</RecordOpenButton></Stack>;
 return <EntityDetailSection title={titles[languageCode]||titles.en} actions={canLink&&<Button type="button" size="small" disabled={disabled||linkDisabled} onClick={onLink}>{t.linkMaster}</Button>}>
   {missing&&<Typography data-link-needed variant="body2" color="warning.main">{canLink?({ko:'BL을 연결해 주세요.',vi:'Vui lòng liên kết BL.',en:'Please link the BLs.'}[languageCode]||'Please link the BLs.'):t.standaloneHouse.replace('MBL',job.mode==='AIR'?'MAWB':'Master BL')}</Typography>}
  <Box data-shipping-bill-connections component="ul" sx={{m:0,p:0,listStyle:'none',maxHeight:320,overflowY:'auto'}}>
   {masters.map(master=><Box key={master.id} component="li">{line(master)}{master.partyBasis==='HOUSE_EXPECTED'&&<Typography variant="caption" color="warning.main" data-house-expected={master.id}>{({ko:'BL 구성·수하인 역할 확인 필요',en:'Confirm BL structure and consignee role',vi:'Cần xác nhận cấu trúc BL và vai trò người nhận'})[languageCode]||'Confirm BL structure and consignee role'}</Typography>}{houses.some(house=>house.masterId===master.id)&&<Box component="ul" data-master-children={master.id} sx={{m:0,ml:1.5,pl:1.5,listStyle:'none',borderLeft:1,borderColor:'divider'}}>{houses.filter(house=>house.masterId===master.id).map(house=><Box component="li" key={house.id}>{line(house)}</Box>)}</Box>}</Box>)}
  </Box>
 </EntityDetailSection>;
}
