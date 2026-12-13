import React from 'react';
import {Typography} from '@mui/material';
import {financialWorkflowText} from '../constants/financialWorkflow';
export default function FinancialOrigin({origin,languageCode}){
 if(!origin)return null;
 const t=financialWorkflowText[languageCode]||financialWorkflowText.en;
 return <Typography component="div" variant="caption" color="text.secondary" data-financial-origin={origin.type} data-origin-job={origin.jobId||undefined} data-origin-charge={origin.chargeId||undefined} sx={{whiteSpace:'normal',overflowWrap:'anywhere'}}>{[t[origin.type]||origin.type,origin.jobNumber,origin.billNumber].filter(Boolean).join(' · ')}</Typography>;
}
