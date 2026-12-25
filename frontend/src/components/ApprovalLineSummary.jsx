import React from 'react';
import {Box,Button,Typography} from '@mui/material';
import StatusLabel from './StatusLabel';
import ApprovalEmptyState from './ApprovalEmptyState';
import {approvalStepLabels,approvalStepTone} from '../utils/approvalStepState.mjs';

export default function ApprovalLineSummary({cells,languageCode,onClick,disabled,label,testId='approval-line-summary',stagesTestId,readOnly=false,noApproval=false}){
 const interactive=!readOnly&&typeof onClick==='function';
 const Root=interactive?Button:Box;
 const labels=approvalStepLabels[languageCode]||approvalStepLabels.en;
 return <Root {...(interactive?{variant:'text',disabled,onClick}:{})} aria-label={label} data-testid={testId} sx={{p:0,minWidth:0,maxWidth:(cells.length+(noApproval?1:0))*174,width:'100%',textTransform:'none',borderRadius:1}}>
  <Box data-testid={stagesTestId} sx={{display:'grid',gridTemplateRows:'auto auto',gridTemplateColumns:`repeat(${cells.length+(noApproval?1:0)},minmax(0,1fr))`,maxWidth:'100%',width:'100%'}}>
   {cells.map(cell=><Box key={cell.key} data-approval-summary-cell sx={{width:'100%',maxWidth:'100%',minWidth:0,boxSizing:'border-box',p:.75,display:'grid',gridTemplateRows:'subgrid',gridRow:'span 2',gap:.25}}>
    <Typography variant="caption" color="text.secondary" title={cell.label} data-approval-summary-title sx={{fontSize: 'var(--ui-caption-font-size)',textAlign:'center',width:'100%',overflowWrap:'anywhere'}}>{cell.label}</Typography>
    {cell.name==='—'?<Typography variant="body2" color="text.disabled" sx={{textAlign:'center',minHeight:40,flex:1,display:'flex',alignItems:'center',justifyContent:'center'}}>—</Typography>:<StatusLabel tone={approvalStepTone(cell.status)} label={<><span>{cell.name}</span><span style={{fontSize: 'var(--ui-caption-font-size)'}}>{cell.stateLabel||labels[cell.status]}</span></>} title={cell.description||cell.name} aria-label={cell.description||cell.name} data-approval-state={cell.status} sx={{height:'auto',minHeight:40,flex:1,borderRadius:.75,width:'100%',minWidth:0,'& .MuiChip-label':{px:1,py:.5,fontSize: 'var(--ui-body-font-size)',display:'flex',flexDirection:'column',gap:.125,whiteSpace:'normal',overflowWrap:'anywhere',lineHeight:1.3}}}/>}
   </Box>)}
   {noApproval&&<Box data-approval-summary-cell data-approval-summary-empty sx={{p:.75,display:'grid',gridTemplateRows:'subgrid',gridRow:'span 2',gap:.25,minWidth:0}}><span aria-hidden="true"/><ApprovalEmptyState languageCode={languageCode} sx={{height:'100%',minHeight:40,width:'100%',justifyContent:'center',border:0,borderRadius:.75,gap:.5,'& .MuiSvgIcon-root':{fontSize:16},'& .MuiTypography-root':{fontSize: 'var(--ui-body-font-size)',lineHeight:1.3,textAlign:'center'}}}/></Box>}
  </Box>
 </Root>;
}
