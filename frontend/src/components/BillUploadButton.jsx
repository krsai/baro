import React,{useRef,useState} from 'react';
import {Box,Button} from '@mui/material';
import {shippingDocumentEntryText} from '../constants/shippingDocumentEntry';

export default function BillUploadButton({accept="application/pdf,image/png,image/jpeg,text/plain",disabled,languageCode,label,onFiles,onFile,onError,variant='contained'}){
 const t=shippingDocumentEntryText[languageCode]||shippingDocumentEntryText.en;
 const [dragging,setDragging]=useState(false),depth=useRef(0);
 const hasFiles=event=>event.dataTransfer?.files?.length||Array.from(event.dataTransfer?.types||[]).includes('Files');
 const receive=files=>{if(disabled||!files.length)return;if(onFiles){void onFiles(files);return;}if(files.length!==1){onError?.(t.singleFile);return;}void onFile(files[0]);};
 const stop=event=>{event.preventDefault();event.stopPropagation();};
 return <Box data-bill-upload-zone data-dragging={dragging&&!disabled||undefined} title={onFiles?undefined:t.dropHint}
  onDragEnter={event=>{if(!hasFiles(event))return;stop(event);depth.current++;if(!disabled)setDragging(true);}}
  onDragOver={event=>{if(!hasFiles(event))return;stop(event);event.dataTransfer.dropEffect=disabled?'none':'copy';if(!disabled)setDragging(true);}}
  onDragLeave={event=>{if(depth.current>0)depth.current--;if(!depth.current)setDragging(false);}}
  onDrop={event=>{if(!hasFiles(event))return;stop(event);depth.current=0;setDragging(false);receive(Array.from(event.dataTransfer.files||[]));}}
  sx={{borderRadius:1,outline:dragging&&!disabled?'2px dashed':'none',outlineColor:'primary.main',outlineOffset:4,bgcolor:dragging&&!disabled?'action.selected':undefined}}>
  <Button fullWidth component="label" variant={variant} disabled={disabled}>{label}<input type="file" hidden multiple={!!onFiles} accept={accept} onChange={event=>{const files=Array.from(event.target.files||[]);event.target.value='';receive(files);}}/></Button>
 </Box>;
}
