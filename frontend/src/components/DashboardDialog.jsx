import React from 'react';
import {Box,IconButton,Tooltip} from '@mui/material';
import Close from '@mui/icons-material/Close';
import AppDialog from './AppDialog';

const closeText={ko:'닫기',en:'Close',vi:'Đóng'};
export function DashboardDialogClose({languageCode,onClose,disabled=false}){
 const label=closeText[languageCode]||closeText.en;
 return <Tooltip title={label}><span><IconButton size="small" aria-label={label} disabled={disabled} onClick={onClose}><Close fontSize="small"/></IconButton></span></Tooltip>;
}

// Dashboard-only geometry. The caller owns permissions, drafts and close guards.
export default function DashboardDialog({languageCode,onClose,closeDisabled=false,embeddedHeader=false,children,sx,...props}){
 return <AppDialog {...props} onClose={onClose} sx={[{
  '& .MuiDialog-paper':{borderRadius:2},
  '& .MuiDialog-paper > .MuiDialogTitle-root':{pr:7,py:2,fontSize:'1.125rem'},
  '& .MuiDialog-paper > .MuiDialogContent-root':{px:{xs:2,sm:2.5},pb:2},
  '& .MuiDialog-paper > .MuiDialogActions-root':{px:{xs:2,sm:2.5},py:1.5,gap:.75,flexWrap:'wrap'},
 },...(Array.isArray(sx)?sx:[sx])]}>
  {!embeddedHeader&&<Box sx={{position:'absolute',right:16,top:16,zIndex:2}}><DashboardDialogClose languageCode={languageCode} onClose={onClose} disabled={closeDisabled}/></Box>}
  {children}
 </AppDialog>;
}
