import React,{useEffect,useState} from 'react';
import {Button,Table,TableBody,TableCell,TableContainer,TableHead,TableRow} from '@mui/material';
import TableStatusRow from './TableStatusRow';
import {RecordPreviewRow} from './RecordInteraction';
import {ui} from '../theme/ui';

export default function DialogRecordList({rows,columns,getKey=row=>row.id,selectedKey,onSelect,onPreview=onSelect,previewDisabled=false,disabled=false,loading=false,error=false,loaded=true,onRetry,languageCode,renderAfterRow,...props}){
 const [activeKey,setActiveKey]=useState(null);
 useEffect(()=>setActiveKey(selectedKey??null),[selectedKey]);
 const preview=row=>{if(disabled||previewDisabled||loading||error)return;const key=getKey(row);setActiveKey(key);if(key!==selectedKey)onPreview?.(row);};
 return <TableContainer {...props} data-dialog-record-list data-preview-locked={previewDisabled||disabled||loading||error} sx={{maxHeight:{xs:220,sm:ui.dialog.paneMaxHeight},border:1,borderColor:'divider',borderRadius:1,...props.sx}}><Table data-table-kind="lookup" size="small" stickyHeader data-table-layout="fixed" sx={{tableLayout:'fixed'}}>
  <TableHead><TableRow>{columns.map(column=><TableCell key={column.key} data-table-content align={column.align||'left'} sx={{width:column.width}}>{column.label}</TableCell>)}</TableRow></TableHead>
  <TableBody>{!loading&&!error&&rows.map(row=><React.Fragment key={getKey(row)}><RecordPreviewRow interactionRole="preview" key={getKey(row)} data-record-row data-record-active={getKey(row)===(activeKey??selectedKey)} data-record-ready={getKey(row)===selectedKey} disabled={disabled} previewDisabled={previewDisabled||loading||error} hover selected={getKey(row)===selectedKey} onPreview={()=>{setActiveKey(getKey(row));preview(row);}} onRequestPreview={()=>onSelect(row)}>
   {columns.map((column,index)=><TableCell key={column.key} data-table-content align={column.align||'left'} sx={{overflowWrap:'anywhere'}}>{index===0?<Button disabled={disabled} onClick={()=>onSelect(row)} aria-pressed={getKey(row)===selectedKey} sx={{minWidth:0,maxWidth:'100%',p:0,textTransform:'none',textAlign:'left',justifyContent:'flex-start',overflowWrap:'anywhere'}}>{column.value(row)||'—'}</Button>:column.value(row)||'—'}</TableCell>)}
  </RecordPreviewRow>{renderAfterRow?.(row,columns.length)}</React.Fragment>)}{(loading||error||!rows.length)&&<TableStatusRow colSpan={columns.length} languageCode={languageCode} loading={loading} error={error} loaded={loaded} onRetry={onRetry}/>}</TableBody>
 </Table></TableContainer>;
}
