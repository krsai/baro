import React from 'react';
import {Box,IconButton,Tooltip} from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import PendingIcon from '@mui/icons-material/HourglassEmpty';
import ProcessingIcon from '@mui/icons-material/Sync';
import ErrorIcon from '@mui/icons-material/ErrorOutline';
import FileIcon from '@mui/icons-material/DescriptionOutlined';
import EditIcon from '@mui/icons-material/EditOutlined';
import WarningIcon from '@mui/icons-material/WarningAmber';
import UnknownIcon from '@mui/icons-material/HelpOutline';

export function DocumentStatus({row,t}){
 const states=[['files','file'],['complete','complete'],['drafts','draft'],['pending','pending'],['processing','processing'],['failed','failed'],['registrationFailed','registerFailed'],['generated','generated']].filter(([key])=>row[key]).map(([key,text])=>t[text]+(row[key]>1?' '+row[key]:'')),label=states.join(' · ')||t.empty;
 const [Icon,color]=row.failed||row.registrationFailed?[ErrorIcon,'error.main']:row.processing?[ProcessingIcon,'primary.main']:row.pending?[PendingIcon,'primary.main']:row.complete||row.generated?[CheckIcon,'success.main']:row.files?[FileIcon,'primary.main']:row.drafts?[EditIcon,'warning.main']:[CloseIcon,'text.disabled'];
 return <Tooltip title={label}><Box component="span" role="img" aria-label={label} sx={{display:'inline-flex',verticalAlign:'middle',color}}><Icon fontSize="small"/></Box></Tooltip>;
}
export function DocumentReviewStatus({rows,bills,t,label,onOpen}){
 if(!bills.length)return <Box component="span" sx={{color:'text.disabled'}}>—</Box>;
 const current=bills.map(bill=>rows.find(row=>row.billId===bill.id)).filter(Boolean);rows=current;
 const stale=rows.some(row=>row.stale),issues=rows.reduce((sum,row)=>sum+(row.status==='READY'&&!row.stale&&!row.confirmedBy?row.result?.findings?.length||0:0),0),failed=rows.some(row=>row.status==='FAILED'),processing=rows.some(row=>row.status==='PROCESSING'),pending=rows.some(row=>row.status==='PENDING'),missing=rows.length<bills.length,insufficient=rows.some(row=>row.result?.checkedCount===0);
 const [Icon,color,state]=stale?[WarningIcon,'warning.main',t.stale]:failed?[ErrorIcon,'error.main',t.FAILED]:processing?[ProcessingIcon,'primary.main',t.PROCESSING]:pending?[PendingIcon,'primary.main',t.PENDING]:issues?[WarningIcon,'warning.main',t.issues+' '+issues]:missing?[UnknownIcon,'text.secondary',t.none]:insufficient?[UnknownIcon,'text.secondary',t.insufficient]:[CheckIcon,'success.main',rows.some(row=>row.confirmedBy)?t.confirmed:t.READY+' · '+t.clear];
 return <Tooltip title={state}><IconButton size="small" aria-label={label+' · '+state} sx={{color,p:.5}} onClick={onOpen}><Icon fontSize="small"/></IconButton></Tooltip>;
}
