import React,{useEffect,useId,useState} from 'react';
import {Button,Menu,MenuItem,ListItemIcon,ListItemText} from '@mui/material';
import ArrowDropDown from '@mui/icons-material/ArrowDropDown';
import DescriptionOutlined from '@mui/icons-material/DescriptionOutlined';
import FolderOutlined from '@mui/icons-material/FolderOutlined';
import UploadFileOutlined from '@mui/icons-material/UploadFileOutlined';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';
import RadioButtonUnchecked from '@mui/icons-material/RadioButtonUnchecked';

import {evidenceInputText} from '../constants/evidenceInput';

// Selection only opens the existing owner-controlled picker; it never mutates a document.
export default function EvidenceInputAction({scope,languageCode,onApp,onLocal,onFile,registered=false,fileDisabled,fileStatus,disabled,preparationOnly=false,buttonLabel}){
 const t=evidenceInputText[languageCode]||evidenceInputText.en;
 const menuId=useId(),statusId=useId();
 const [anchor,setAnchor]=useState(null);
 useEffect(()=>setAnchor(null),[scope,disabled,Boolean(onApp),Boolean(onLocal),Boolean(onFile)]);
 const close=()=>setAnchor(null);
 const run=(event,action,unavailable=false)=>{
  event.stopPropagation();
  if(disabled||preparationOnly||unavailable||!action||event.detail>1)return;
  setAnchor(null);action();
 };
 if(!preparationOnly&&!onApp&&!onLocal&&!onFile)return null;
 return <>
  <Button variant="outlined" disabled={disabled} onClick={event=>{event.stopPropagation();if(event.detail<=1)setAnchor(event.currentTarget);}} onDoubleClick={event=>event.stopPropagation()} onKeyDown={event=>{if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();event.stopPropagation();setAnchor(event.currentTarget);}}} data-evidence-input-action data-evidence-registered={registered} aria-label={buttonLabel||t.add} aria-haspopup="menu" aria-expanded={Boolean(anchor)} aria-controls={anchor?menuId:undefined} title={registered?t.registered:t.empty} startIcon={registered?<CheckCircleOutline fontSize="small" color="success"/>:<RadioButtonUnchecked fontSize="small" color="disabled"/>} endIcon={<ArrowDropDown/>}>{buttonLabel||t.add}</Button>
  <Menu id={menuId} anchorEl={anchor} open={Boolean(anchor)&&!disabled} onClose={close} slotProps={{list:{'aria-label':t.title}}}>
   {(onApp||preparationOnly)&&<MenuItem disabled={disabled||preparationOnly} aria-label={t.appAction} onClick={event=>run(event,onApp)}><ListItemIcon><DescriptionOutlined fontSize="small"/></ListItemIcon><ListItemText primary={t.appAction} secondary={preparationOnly?t.preparing:undefined}/></MenuItem>}
   {(onLocal||preparationOnly)&&<MenuItem disabled={disabled||preparationOnly} aria-label={t.localAction} onClick={event=>run(event,onLocal)}><ListItemIcon><FolderOutlined fontSize="small"/></ListItemIcon><ListItemText primary={t.localAction} secondary={preparationOnly?t.preparing:undefined}/></MenuItem>}
   {(onFile||preparationOnly)&&<MenuItem disabled={disabled||preparationOnly||fileDisabled} aria-label={t.nasAction} aria-describedby={fileStatus||preparationOnly?statusId:undefined} onClick={event=>run(event,onFile,fileDisabled)}><ListItemIcon><UploadFileOutlined fontSize="small"/></ListItemIcon><ListItemText primary={t.nasAction} secondary={(fileStatus||preparationOnly)&&<span id={statusId}>{preparationOnly?t.nasPreparing:fileStatus}</span>}/></MenuItem>}
  </Menu>
 </>;
}
