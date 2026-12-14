import React from 'react';
import {DialogTitle,IconButton,Stack,Tooltip,Typography} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import {getCurrentLanguageCode} from '../utils/appLanguage';

// Callers retain draft guards and decide when closing is allowed.
export default function AppDialogTitle({children,id,actions,onClose,closeDisabled=false,languageCode=getCurrentLanguageCode(),...props}){
 const label=({ko:'닫기',en:'Close',vi:'Đóng'})[languageCode]||'Close';
 return <DialogTitle component="div" {...props} id={id?`${id}-container`:undefined}><Stack direction="row" alignItems="center" gap={1}>
  <Typography id={id} component="h2" variant="h6" sx={{flex:1,minWidth:0,overflowWrap:'anywhere'}}>{children}</Typography>
  {actions}{onClose&&<Tooltip title={label}><span><IconButton aria-label={label} data-dialog-close disabled={closeDisabled} onClick={event=>{if(event.detail<=1)onClose(event,'closeButton');}}><CloseIcon/></IconButton></span></Tooltip>}
 </Stack></DialogTitle>;
}
