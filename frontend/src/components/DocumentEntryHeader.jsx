import React from 'react';
import {Box} from '@mui/material';

export default function DocumentEntryHeader({children,approval,actions}){
 return <Box data-testid="document-entry-header" sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',lg:approval?'minmax(0,1fr) auto':'minmax(0,1fr)'},columnGap:1.5,rowGap:1.5,alignItems:'start',width:'100%',minWidth:0,boxSizing:'border-box',p:2,borderBottom:1,borderColor:'divider'}}>
  <Box data-testid="document-entry-fields" sx={{display:'flex',flexWrap:{xs:'wrap',lg:'nowrap'},gap:1,alignItems:'center',pt:approval?1.5:0,maxWidth:'100%',minWidth:0,'& > .MuiStack-root':{display:'contents'},'& > .MuiStack-root > *':{width:260,minWidth:0,flex:{lg:'1 1 160px'},maxWidth:'100%',margin:'0 !important'},'& > .MuiStack-root > :first-child,& > .MuiStack-root > [data-entry-field="date"],& > .MuiStack-root > [data-entry-field="schedule"]':{width:144,flex:{lg:'0 1 136px'}},'& > .MuiStack-root > [data-entry-field="payee"]':{width:328,flex:{lg:'0 1 328px'}},'& > .MuiStack-root > [data-entry-field="reference"]':{width:240,flex:{lg:'0 1 240px'}},'& > .MuiStack-root > [data-entry-field="currency"]':{width:104,flex:{lg:'0 1 104px'}},'& > .MuiStack-root > [data-entry-field="number"]':{width:180,flex:{lg:'0 1 168px'}}}}>{children}{actions&&<Box data-document-evidence-actions sx={{minWidth:0,maxWidth:'100%',flex:'0 0 auto'}}>{actions}</Box>}</Box>
  {approval&&<Box data-testid="document-entry-approval" sx={{width:{xs:522,lg:420},maxWidth:'100%',minWidth:0,minHeight:36,justifySelf:'end',display:'flex',flexDirection:'column',alignItems:'flex-end',justifyContent:'flex-start','& > .MuiStack-root':{width:'100%',alignItems:'flex-end'}}}>{approval}</Box>}
 </Box>;
}
