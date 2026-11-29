import React,{useEffect,useId,useState} from 'react';
import {Button,DialogTitle,DialogContent,DialogActions,FormControlLabel,Radio,RadioGroup,Stack,Typography} from '@mui/material';
import AppDialog from './AppDialog';
import CheckCircleOutline from '@mui/icons-material/CheckCircleOutline';
import RadioButtonUnchecked from '@mui/icons-material/RadioButtonUnchecked';

import {evidenceInputText} from '../constants/evidenceInput';

// Selection only opens the existing owner-controlled picker; it never mutates a document.
export default function EvidenceInputAction({scope,languageCode,onApp,onLocal,onFile,registered=false,fileDisabled,fileStatus,disabled}){
 const t=evidenceInputText[languageCode]||evidenceInputText.en;
 const titleId=useId();
 const [open,setOpen]=useState(false),[mode,setMode]=useState(onApp?'APP':onLocal?'LOCAL':'NAS');
 useEffect(()=>{setOpen(false);setMode(onApp?'APP':onLocal?'LOCAL':'NAS');},[scope,Boolean(onApp),Boolean(onLocal)]);
 const close=()=>setOpen(false);
 const proceed=()=>{
  if(disabled||mode==='APP'&&!onApp||mode==='LOCAL'&&!onLocal||mode==='NAS'&&(fileDisabled||!onFile))return;
  close();if(mode==='APP')onApp();else if(mode==='LOCAL')onLocal();else onFile();
 };
 return <>
  <Button variant="outlined" disabled={disabled} onClick={()=>setOpen(true)} data-evidence-input-action data-evidence-registered={registered} aria-label={t.add} title={registered?t.registered:t.empty} endIcon={registered?<CheckCircleOutline fontSize="small" color="success"/>:<RadioButtonUnchecked fontSize="small" color="disabled"/>}>{t.add}</Button>
  <AppDialog open={open} onClose={close} fullWidth maxWidth="xs" aria-labelledby={titleId}>
   <DialogTitle id={titleId}>{t.title}</DialogTitle>
   <DialogContent><RadioGroup value={mode} onChange={event=>setMode(event.target.value)} aria-label={t.title}>
    {onApp&&<FormControlLabel value="APP" disabled={disabled} control={<Radio/>} label={t.app}/>}
    {onLocal&&<FormControlLabel value="LOCAL" disabled={disabled} control={<Radio/>} label={t.local}/>}
    {onFile&&<Stack><FormControlLabel value="NAS" disabled={disabled||fileDisabled} control={<Radio/>} label={t.nas}/>{fileStatus&&<Typography variant="caption" color="text.secondary" sx={{pl:4}}>{fileStatus}</Typography>}</Stack>}
   </RadioGroup></DialogContent>
   <DialogActions><Button onClick={close}>{t.cancel}</Button><Button variant="contained" disabled={disabled||mode==='APP'&&!onApp||mode==='NAS'&&(fileDisabled||!onFile)} onClick={proceed}>{t.open}</Button></DialogActions>
  </AppDialog>
 </>;
}
