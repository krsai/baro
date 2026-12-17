import React,{forwardRef,useCallback,useRef} from 'react';
import {Dialog} from '@mui/material';
import useModalDismiss from '../hooks/useModalDismiss';
import {ui} from '../theme/ui';

// Common modal entry point. Callers retain close guards, focus, sizing and all mutations.
// Theme owns the shared title/content/footer geometry, including native picker dialogs.
export default forwardRef(function AppDialog({children,fullScreen=false,fullWidth=false,resultLayout,sx,open,onClose,disableEscapeKeyDown=false,...props},ref){
 const root=useRef(null),close=useModalDismiss({open,rootRef:root,onClose,disableEscapeKeyDown});
 const setRef=useCallback(node=>{root.current=node;if(typeof ref==='function')ref(node);else if(ref)ref.current=node;},[ref]);
 const resultFrame={height:`var(--lookup-dialog-height, ${ui.dialog.lookupHeight}px)`,'--ui-result-height':ui.results.paneHeight,'@media (max-width:599px)':{'--ui-result-height':ui.results.mobilePaneHeight}};
 return <Dialog scroll="paper" {...props} open={open} onClose={close} disableEscapeKeyDown={disableEscapeKeyDown} fullScreen={fullScreen} fullWidth={fullWidth||resultLayout==='list'} sx={[!fullScreen&&{'&:not([data-result-dialog="document"]) .MuiDialog-paper:has(.MuiTableContainer-root:not([data-result-layout="content"]) > table:is([data-table-kind="records"],[data-table-kind="lookup"]),[data-result-viewport])':resultFrame,...(resultLayout==='list'?{'& .MuiDialog-paper':resultFrame}:{})},fullScreen&&{'& .MuiDialog-container':{padding:'0 !important'},'& .MuiDialog-paper':{borderRadius:0,width:'100%',height:'100%',maxWidth:'none'}},...(Array.isArray(sx)?sx:[sx])]} ref={setRef} data-app-dialog="true">{children}</Dialog>;
});
