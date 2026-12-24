import React from 'react';
import {Box,Button,Stack,Typography} from '@mui/material';
import EntityDetailSection from './EntityDetailSection';
import {RecordOpenButton} from './RecordInteraction';

const titles={ko:'연결된 BL',en:'Linked BLs',vi:'BL đã liên kết'};
export default function ShippingBillConnections({job,t,languageCode,disabled,canLink,linkDisabled,onLink,onOpen}){
 const bills=job.bills||[],masters=bills.filter(row=>row.kind==='MASTER'),houses=bills.filter(row=>row.kind==='HOUSE');

 const missing=!masters.length||houses.some(h=>!masters.some(m=>m.id===h.masterId))||masters.some(m=>m.partyBasis==='HOUSE_EXPECTED'&&!houses.some(h=>h.masterId===m.id));
 const line=(row,hasChildren=false)=>{
  const master=row.kind==='MASTER';
  const label=job.mode==='AIR'?(master?'MAWB':'HAWB'):(master?'Master BL':'House BL');
  return <Stack direction="row" alignItems="center" gap={1} data-connected-bill={row.id} sx={{
   position:'relative',minWidth:0,minHeight:40,pr:1.5,pl:master?'32px':'54px',
   bgcolor:master?'action.selected':'transparent',
   '&::before':{content:'""',position:'absolute',left:master?13:37,top:'50%',transform:'translateY(-50%)',
    width:master?10:8,height:master?10:8,boxSizing:'border-box',borderRadius:'50%',border:2,borderColor:'primary.main',
    bgcolor:master?'primary.main':'background.paper',zIndex:1},
   ...(hasChildren&&{'&::after':{content:'""',position:'absolute',left:17,top:'50%',bottom:0,borderLeft:2,borderColor:'primary.light'}}),
  }}>
   <Typography variant="caption" color={master?'text.primary':'text.secondary'} sx={{fontWeight:master?700:500,flexShrink:0}}>{label}</Typography>
   <RecordOpenButton disabled={disabled} title={row.number} onOpen={()=>onOpen(row.id)}
    sx={{textDecoration:'underline',textUnderlineOffset:'3px',overflowWrap:'anywhere',fontWeight:master?700:500}}>{row.number}</RecordOpenButton>
  </Stack>;
 };
 return <EntityDetailSection title={titles[languageCode]||titles.en} actions={canLink&&<Button type="button" size="small" disabled={disabled||linkDisabled} onClick={onLink}>{t.linkMaster}</Button>}>
   {missing&&<Typography data-link-needed variant="body2" color="warning.main">{canLink?({ko:'BL을 연결해 주세요.',vi:'Vui lòng liên kết BL.',en:'Please link the BLs.'}[languageCode]||'Please link the BLs.'):t.standaloneHouse.replace('MBL',job.mode==='AIR'?'MAWB':'Master BL')}</Typography>}
  <Box data-shipping-bill-connections component="ul" sx={{m:0,p:0,listStyle:'none',maxHeight:320,overflowY:'auto'}}>
   {masters.map(master=>{
    const children=houses.filter(house=>house.masterId===master.id);
    return <Box key={master.id} component="li" sx={{border:1,borderColor:'divider',borderRadius:1.5,overflow:'hidden','& + li':{mt:1}}}>
     {line(master,children.length>0)}
     {children.length>0&&<Box component="ul" data-master-children={master.id} sx={{m:0,p:0,listStyle:'none'}}>
      {children.map(house=><Box component="li" key={house.id} sx={{
       position:'relative',
       '&::before':{content:'""',position:'absolute',left:17,top:0,height:'50%',width:24,borderLeft:2,borderBottom:2,
        borderColor:'primary.light',borderBottomLeftRadius:8,boxSizing:'border-box'},
       '&:not(:last-child)::after':{content:'""',position:'absolute',left:17,top:0,bottom:0,borderLeft:2,borderColor:'primary.light'},
      }}>{line(house)}</Box>)}
     </Box>}
     {master.partyBasis==='HOUSE_EXPECTED'&&<Typography variant="caption" sx={{display:'block',px:1.5,py:.5}} color="warning.main" data-house-expected={master.id}>{({ko:'BL 구성·수하인 역할 확인 필요',en:'Confirm BL structure and consignee role',vi:'Cần xác nhận cấu trúc BL và vai trò người nhận'})[languageCode]||'Confirm BL structure and consignee role'}</Typography>}
    </Box>;
   })}
  </Box>
 </EntityDetailSection>;
}
