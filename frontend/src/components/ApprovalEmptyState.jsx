import React from 'react';
import {Box,Typography} from '@mui/material';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import {approvalDefaultsText} from '../constants/approvalDefaults';

// A terminal state of the approval line, not an approver or an approval decision.
export default function ApprovalEmptyState({languageCode,label,policy=false,sx,...props}){
 return <Box data-approval-empty-state {...props} sx={[{
  display:'flex',alignItems:'center',gap:1,boxSizing:'border-box',
  minWidth:0,minHeight:policy?70:40,px:1.25,py:.75,
  border:1,borderColor:'divider',borderRadius:1,bgcolor:'action.hover',color:'text.secondary',
  ...(policy?{width:208,minWidth:208,flexShrink:0}:{}),
 },...(Array.isArray(sx)?sx:[sx])]}>
  <InfoOutlined aria-hidden="true" sx={{fontSize:18,flexShrink:0,color:'text.secondary'}}/>
  <Typography component="span" variant="body2" sx={{fontSize: 'var(--ui-body-font-size)',fontWeight:500,lineHeight:1.5,whiteSpace:'normal',overflowWrap:'anywhere'}}>{label||(approvalDefaultsText[languageCode]||approvalDefaultsText.en).noApproval}</Typography>
 </Box>;
}
