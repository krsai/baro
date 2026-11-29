import React,{useEffect,useId,useState} from 'react';
import {Button,DialogTitle,DialogContent,DialogActions,FormControlLabel,Radio,RadioGroup,Stack,Typography} from '@mui/material';
import AppDialog from './AppDialog';

import {evidenceInputText} from '../constants/evidenceInput';

// Selection only opens the existing owner-controlled picker; it never mutates a document.
export default function EvidenceInputAction({scope,languageCode,onApp,onFile,fileDisabled,fileStatus,disabled}){
 const t=evidenceInputText[languageCode]||evidenceInputText.en;
 const titleId=useId();
 const [open,setOpen]=useState(false),[mode,setMode]=useState(onApp?'APP':'NAS');
 useEffect(()=>{setOpen(false);setMode(onApp?'APP':'NAS');},[scope,Boolean(onApp)]);
 const close=()=>setOpen(false);
 const proceed=()=>{
  if(disabled||mode==='APP'&&!onApp||mode==='NAS'&&(fileDisabled||!onFile))return;
  close();if(mode==='APP')onApp();else onFile();
 };
 return <>
  <Button variant="outlined" disabled={disabled} onClick={()=>setOpen(true)} data-evidence-input-action>{t.add}</Button>
  <AppDialog open={open} onClose={close} fullWidth maxWidth="xs" aria-labelledby={titleId}>
   <DialogTitle id={titleId}>{t.title}</DialogTitle>
   <DialogContent><RadioGroup value={mode} onChange={event=>setMode(event.target.value)} aria-label={t.title}>
    {onApp&&<FormControlLabel value="APP" disabled={disabled} control={<Radio/>} label={t.app}/>}
    {onFile&&<Stack><FormControlLabel value="NAS" disabled={disabled||fileDisabled} control={<Radio/>} label={t.nas}/>{fileStatus&&<Typography variant="caption" color="text.secondary" sx={{pl:4}}>{fileStatus}</Typography>}</Stack>}
   </RadioGroup></DialogContent>
   <DialogActions><Button onClick={close}>{t.cancel}</Button><Button variant="contained" disabled={disabled||mode==='APP'&&!onApp||mode==='NAS'&&(fileDisabled||!onFile)} onClick={proceed}>{t.open}</Button></DialogActions>
  </AppDialog>
 </>;
}
