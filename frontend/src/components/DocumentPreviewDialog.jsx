import React from 'react';
import {Button,DialogActions,DialogContent} from '@mui/material';
import AppDialog from './AppDialog';
import AppDialogTitle from './AppDialogTitle';

// The caller supplies the stored document renderer and existing print action.
export default function DocumentPreviewDialog({open,title,html,onClose,onPrint,printLabel,languageCode}){
 return <AppDialog open={open} fullWidth maxWidth="xl" onClose={onClose}>
  <AppDialogTitle languageCode={languageCode} onClose={onClose}>{title}</AppDialogTitle>
  <DialogContent>{open&&<iframe title={title} sandbox="" srcDoc={html} style={{display:'block',width:'100%',height:'65dvh',border:0}}/>}</DialogContent>
  {onPrint&&<DialogActions><Button variant="contained" onClick={event=>{if(event.detail<=1)onPrint();}}>{printLabel}</Button></DialogActions>}
 </AppDialog>;
}
