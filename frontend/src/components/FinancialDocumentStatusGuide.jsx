import React from 'react';
import {Box,Stack,Typography} from '@mui/material';
import ArrowForward from '@mui/icons-material/ArrowForward';
import FinancialDocumentStatus from './FinancialDocumentStatus';

const expenseSteps=[{status:'NOT_REQUESTED'},{status:'APPROVED'},{status:'APPROVED',bankReconciled:true}];
const invoiceSteps=[{status:'DRAFT'},{status:'ISSUED'},{status:'ISSUED',bankReconciled:true}];

export default function FinancialDocumentStatusGuide({text,languageCode,kind='expense'}){
 const steps=kind==='invoice'?invoiceSteps:expenseSteps;
 const label=step=><FinancialDocumentStatus kind={kind} {...step} languageCode={languageCode}/>;
 return <Stack spacing={2.5} data-financial-status-guide>
  <Stack direction={{xs:'column',sm:'row'}} alignItems="center" justifyContent="center" spacing={{xs:1,sm:2}} aria-label={text.paragraphs[0]} sx={{bgcolor:'action.hover',borderRadius:2,px:2,py:2}}>
   {steps.map((step,index)=><React.Fragment key={index}>{index>0&&<ArrowForward aria-hidden sx={{fontSize:18,color:'text.disabled',transform:{xs:'rotate(90deg)',sm:'none'}}}/>}{label(step)}</React.Fragment>)}
  </Stack>
  <Stack spacing={2}>
   {steps.map((step,index)=><Box key={index} data-status-explanation sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'88px minmax(0,1fr)'},gap:{xs:.75,sm:2},alignItems:'start'}}>
    <Box sx={{pt:{sm:.25}}}>{label(step)}</Box>
    <Typography variant="body2" sx={{lineHeight:1.8,overflowWrap:'anywhere'}}>{text.paragraphs[index+1].split(': ').slice(1).join(': ')}</Typography>
   </Box>)}
  </Stack>
  <Stack spacing={1} sx={{borderTop:1,borderColor:'divider',pt:2}}>
   <Stack direction="row" spacing={1}>
    {label({status:'REJECTED'})}
    <FinancialDocumentStatus kind="invoice" status="CANCELLED" languageCode={languageCode}/>
   </Stack>
   <Typography variant="body2" color="text.secondary">{text.paragraphs[4]}</Typography>
  </Stack>
 </Stack>;
}
