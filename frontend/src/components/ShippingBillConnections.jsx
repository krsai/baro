import React from 'react';
import {Box,Button,Stack,Typography} from '@mui/material';
import EntityDetailSection from './EntityDetailSection';
import {RecordOpenButton,RecordText} from './RecordInteraction';

const titles={ko:'연결된 BL',en:'Linked BLs',vi:'BL đã liên kết'};
export default function ShippingBillConnections({job,t,languageCode,disabled,canLink,onLink,onOpen,onUnlink,onAssign}){
 const bills=job.bills||[],masters=bills.filter(row=>row.kind==='MASTER'),houses=bills.filter(row=>row.kind==='HOUSE');

 const line=row=><Stack direction="row" spacing={1} alignItems="center" data-connected-bill={row.id} sx={{minWidth:0,py:.5}}><Typography variant="caption" color="text.secondary" sx={{width:42,flexShrink:0}}>{job.mode==='AIR'?(row.kind==='MASTER'?'MAWB':'HAWB'):(row.kind==='MASTER'?'MBL':'HBL')}</Typography><Box sx={{minWidth:0,flex:1}}><RecordText title={row.number}>{row.number}</RecordText></Box><>{canLink&&row.kind==='MASTER'&&<Button size="small" disabled={disabled} onClick={()=>onUnlink(row)}>{t.unlink}</Button>}{canLink&&row.kind==='HOUSE'&&<Button size="small" disabled={disabled} onClick={()=>onAssign(row)}>{t.link}</Button>}</><RecordOpenButton iconOnly disabled={disabled} aria-label={t.openDocument+' · '+row.number} onOpen={()=>onOpen(row.id)}/></Stack>;
 return <EntityDetailSection title={titles[languageCode]||titles.en} actions={canLink&&<Button type="button" size="small" disabled={disabled} onClick={onLink}>{t.linkMaster}</Button>}>
  {!bills.length&&<Typography variant="body2" color="text.secondary">{t.noMaster}</Typography>}
  <Box data-shipping-bill-connections component="ul" sx={{m:0,p:0,listStyle:'none',maxHeight:320,overflowY:'auto'}}>
   {masters.map(master=><Box key={master.id} component="li">{line(master)}{master.partyBasis==='HOUSE_EXPECTED'&&<Typography variant="caption" color="warning.main" data-house-expected={master.id}>{({ko:'BL 구성·수하인 역할 확인 필요',en:'Confirm BL structure and consignee role',vi:'Cần xác nhận cấu trúc BL và vai trò người nhận'})[languageCode]||'Confirm BL structure and consignee role'}</Typography>}{houses.some(house=>house.masterId===master.id)&&<Box component="ul" data-master-children={master.id} sx={{m:0,ml:1.5,pl:1.5,listStyle:'none',borderLeft:1,borderColor:'divider'}}>{houses.filter(house=>house.masterId===master.id).map(house=><Box component="li" key={house.id}>{line(house)}</Box>)}</Box>}</Box>)}
   {houses.filter(house=>!masters.some(master=>master.id===house.masterId)).map(house=><Box component="li" key={house.id}>{line(house)}</Box>)}
  </Box>
 </EntityDetailSection>;
}
