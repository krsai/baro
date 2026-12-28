import React,{useEffect,useId,useRef,useState} from 'react';
import DashboardDialog from './DashboardDialog';
import useModalDismiss from '../hooks/useModalDismiss';
import {DialogTitle,DialogContent,Box,Button,Menu,MenuList,Popover,Divider,MenuItem,ListItemIcon,ListItemText} from '@mui/material';
import ArrowDropDown from '@mui/icons-material/ArrowDropDown';
import DescriptionOutlined from '@mui/icons-material/DescriptionOutlined';
import UploadFileOutlined from '@mui/icons-material/UploadFileOutlined';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';
import RadioButtonUnchecked from '@mui/icons-material/RadioButtonUnchecked';

import {evidenceInputText} from '../constants/evidenceInput';

// Selection only opens the existing owner-controlled picker; it never mutates a document.
export default function EvidenceInputAction({scope,languageCode,onDirect, onApp,onFile,registered=false,fileDisabled,fileStatus,disabled,preparationOnly=false,buttonLabel,content,reviewDialog=false,closeDisabled=false}){
 const t=evidenceInputText[languageCode]||evidenceInputText.en;
 const menuId=useId(),statusId=useId();
 const [anchor,setAnchor]=useState(null);
 const popoverRoot=useRef(null);
 useEffect(()=>setAnchor(null),[scope,content?false:disabled,Boolean(onApp),Boolean(onFile)]);
 const close=()=>{if(!closeDisabled)setAnchor(null);};
 const dismiss=useModalDismiss({open:Boolean(anchor)&&Boolean(content)&&!reviewDialog,rootRef:popoverRoot,onClose:close,disableEscapeKeyDown:closeDisabled});
 const run=(event,action,unavailable=false,keepOpen=false)=>{
  event.stopPropagation();
  if(disabled||preparationOnly||unavailable||!action||event.detail>1)return;
  if(!keepOpen)setAnchor(null);action();
 };
 if(onDirect)return <Button variant="outlined" disabled={disabled} data-evidence-input-action data-evidence-registered={registered} aria-haspopup="dialog" onClick={onDirect} startIcon={registered?<CheckCircleOutline fontSize="small" color="success"/>:<RadioButtonUnchecked fontSize="small" color="disabled"/>} sx={{maxWidth:"100%",textTransform:"none"}}><Box component="span" sx={{overflow:"hidden",whiteSpace:"nowrap",textOverflow:"ellipsis"}}>{buttonLabel}</Box></Button>;
 if(!preparationOnly&&!onApp&&!onFile&&!content)return null;
 const options=[
   (onApp||preparationOnly)&&<MenuItem key="app" disabled={disabled||preparationOnly} aria-label={t.appAction} onClick={event=>run(event,onApp)}><ListItemIcon><DescriptionOutlined fontSize="small"/></ListItemIcon><ListItemText primary={t.appAction} secondary={preparationOnly?t.preparing:undefined}/></MenuItem>,
   (onFile||preparationOnly)&&<MenuItem key="file" disabled={disabled||preparationOnly||fileDisabled} aria-label={t.nasAction} aria-describedby={fileStatus||preparationOnly?statusId:undefined} onClick={event=>run(event,onFile,fileDisabled,Boolean(content))}><ListItemIcon><UploadFileOutlined fontSize="small"/></ListItemIcon><ListItemText primary={t.nasAction} secondary={(fileStatus||preparationOnly)&&<span id={statusId}>{preparationOnly?t.nasPreparing:fileStatus}</span>}/></MenuItem>,
 ];
 return <>
  <Button variant="outlined" disabled={disabled&&(!content||!registered)} onClick={event=>{event.stopPropagation();if(event.detail<=1)setAnchor(event.currentTarget);}} onDoubleClick={event=>event.stopPropagation()} onKeyDown={event=>{if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();event.stopPropagation();setAnchor(event.currentTarget);}}} data-evidence-input-action data-evidence-registered={registered} aria-label={buttonLabel||t.add} aria-haspopup={content?'dialog':'menu'} aria-expanded={Boolean(anchor)} aria-controls={anchor?menuId:undefined} title={registered?t.registered:t.empty} startIcon={registered?<CheckCircleOutline fontSize="small" color="success"/>:<RadioButtonUnchecked fontSize="small" color="disabled"/>} endIcon={<ArrowDropDown/>}>{buttonLabel||t.add}</Button>
  {content&&reviewDialog?<DashboardDialog id={menuId} open={Boolean(anchor)} onClose={close} closeDisabled={closeDisabled} languageCode={languageCode} fullWidth maxWidth="sm"><DialogTitle>{buttonLabel||t.add}</DialogTitle><DialogContent><Box data-evidence-review-dialog>{content}</Box></DialogContent></DashboardDialog>:content?<Popover ref={popoverRoot} id={menuId} anchorEl={anchor} open={Boolean(anchor)} onClose={dismiss} anchorOrigin={{vertical:'bottom',horizontal:'left'}} transformOrigin={{vertical:'top',horizontal:'left'}} slotProps={{paper:{sx:{width:480,maxWidth:'calc(100vw - 24px)',mt:.75,overflow:'hidden'}}}}><Box role="dialog" aria-label={t.add} data-evidence-popover sx={{display:'flex',flexDirection:'column',maxHeight:'calc(100dvh - 32px)'}}>{(onApp||onFile||preparationOnly)&&<><MenuList autoFocusItem={Boolean(anchor)} aria-label={t.title} sx={{flexShrink:0}}>{options}</MenuList><Divider/></>}<Box sx={{minHeight:0,overflowY:'auto'}}>{content}</Box><Divider/><Box sx={{display:'flex',justifyContent:'flex-end',px:1.5,py:1,flexShrink:0}}><Button variant="contained" size="small" disabled={closeDisabled} onClick={close}>{t.confirm}</Button></Box></Box></Popover>:<Menu id={menuId} anchorEl={anchor} open={Boolean(anchor)&&!disabled} onClose={close} slotProps={{list:{'aria-label':t.title}}}>{options}</Menu>}
 </>;
}
