import React,{useCallback,useEffect,useRef} from 'react';
import {Box,DialogTitle,IconButton,Paper,Stack,Tooltip,Typography} from '@mui/material';
import {useAuth} from '../context/AuthContext';
import * as AppContext from '../context/AppContext';
import {usePageDialogs} from './PageDialogProvider';
import {canAccessPath} from '../utils/accessControl';
import {approvalDialogText} from '../utils/approvalSource.mjs';

export function ApprovalDialogTitle({children,languageCode='ko',sourcePath,onOpenSource,onNavigate,onClose,closeGuardsDraft=false,disabled=false,dirty=false,initialFocus=false,titleProps={}}){
 const auth=useAuth(),actions=(AppContext.useOptionalAppActions||AppContext.useAppActions)(),dialogs=usePageDialogs(),t=approvalDialogText[languageCode]||approvalDialogText.en;
 const title=useRef(null),externalRef=titleProps.ref;
 const setTitle=useCallback(node=>{title.current=node;if(typeof externalRef==='function')externalRef(node);else if(externalRef)externalRef.current=node;},[externalRef]);
 useEffect(()=>{if(!initialFocus||disabled)return;const frame=requestAnimationFrame(()=>{const node=title.current;if(node?.isConnected&&!node.closest('[aria-hidden="true"],[inert]'))node.focus({preventScroll:true});});return()=>cancelAnimationFrame(frame);},[initialFocus,disabled]);
 const allowed=Boolean(onOpenSource||sourcePath&&(!auth||canAccessPath(sourcePath,auth)));
 const navigate=onNavigate||actions?.navigateToPath;
 const open=async()=>{
  if(disabled||!allowed)return;
  if(dirty&&!closeGuardsDraft&&!await dialogs.confirm(t.discard,{purpose:'discard'}))return;
  if(onOpenSource){await onOpenSource();return;}
  if(!navigate||!closeGuardsDraft&&actions?.confirmDiscardUnsavedChanges&&!await actions.confirmDiscardUnsavedChanges())return;
  if(await onClose?.()===false)return;
  navigate(sourcePath,{skipUnsavedChangesCheck:true});
 };
 return <DialogTitle {...titleProps} ref={setTitle} tabIndex={initialFocus?-1:titleProps.tabIndex} data-approval-title><Stack direction="row" alignItems="center" gap={1}><Typography component="span" variant="inherit" sx={{flex:1,minWidth:0,overflowWrap:'anywhere'}}>{children}</Typography><Tooltip title={allowed?t.source:sourcePath?t.denied:t.unavailable}><span><IconButton size="small" aria-label={t.source} data-approval-source disabled={disabled||!allowed||!onOpenSource&&!navigate} onClick={open}><span aria-hidden="true">🔗</span></IconButton></span></Tooltip></Stack></DialogTitle>;
}

export function ApprovalRequestSummary({languageCode='ko',drafter,date,reference,target,reason,fields:extraFields=[],children}){
 const t=approvalDialogText[languageCode]||approvalDialogText.en;
 const fields=[['date',date],['drafter',drafter],...extraFields].filter(([,value])=>value);
 return <Paper variant="outlined" data-approval-request-summary sx={{p:1.5,minWidth:0}}><Stack spacing={1}>
 {fields.length>0&&<Box component="dl" sx={{m:0,display:'grid',gridTemplateColumns:{xs:'1fr',sm:`repeat(${Math.min(fields.length,3)},minmax(0,1fr))`},gap:1}}>{fields.map(([key,value])=><Box key={key} data-approval-summary-field={key} sx={{display:'flex',alignItems:'baseline',gap:1,minWidth:0}}><Typography component="dt" sx={{flexShrink:0}} variant="caption" color="text.secondary">{t[key]||key}</Typography><Typography component="dd" variant="body2" sx={{m:0,overflowWrap:'anywhere'}}>{value}</Typography></Box>)}</Box>}
 {reason!==undefined&&<Box data-approval-request-reason sx={{display:'flex',alignItems:'baseline',gap:1,minWidth:0}}><Typography sx={{flexShrink:0}} variant="caption" color="text.secondary">{t.reason}</Typography><Typography variant="body2" sx={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{reason||'—'}</Typography></Box>}
 {(reference||target)&&<Typography variant="caption" color="text.secondary" sx={{overflowWrap:'anywhere'}}>{[[t.reference,reference],[t.target,target]].filter(([,value])=>value).map(([label,value])=>label+': '+value).join(' / ')}</Typography>}{children}
 </Stack></Paper>;
}

export function ApprovalSection({title,children,...props}){
 return <Paper variant="outlined" {...props} sx={{p:1.5,minWidth:0,...props.sx}}>{title&&<Typography variant="subtitle2" sx={{mb:1}}>{title}</Typography>}{children}</Paper>;
}
