import React,{useEffect,useState} from 'react';
import {Button,Table,TableBody,TableCell,TableContainer,TableHead,TableRow} from '@mui/material';
import TableStatusRow from './TableStatusRow';
import {activateOnKeyboard} from '../utils/keyboardPolicy.mjs';
import {ui} from '../theme/ui';

export default function DialogRecordList({rows,columns,getKey=row=>row.id,selectedKey,onSelect,onPreview=onSelect,previewDisabled=false,disabled=false,loading=false,error=false,loaded=true,onRetry,languageCode,renderAfterRow,...props}){
 const [activeKey,setActiveKey]=useState(null);
 useEffect(()=>setActiveKey(selectedKey??null),[selectedKey]);
 const preview=row=>{if(disabled||previewDisabled||loading||error)return;const key=getKey(row);setActiveKey(key);if(key!==selectedKey)onPreview?.(row);};
 return <TableContainer {...props} data-dialog-record-list data-preview-locked={previewDisabled||disabled||loading||error} sx={{maxHeight:{xs:220,sm:ui.dialog.paneMaxHeight},border:1,borderColor:'divider',borderRadius:1,...props.sx}}><Table data-table-kind="lookup" size="small" stickyHeader data-table-layout="fixed" sx={{tableLayout:'fixed'}}>
  <TableHead><TableRow>{columns.map(column=><TableCell key={column.key} data-table-content align={column.align||'left'} sx={{width:column.width}}>{column.label}</TableCell>)}</TableRow></TableHead>
  <TableBody>{!loading&&!error&&rows.map(row=><React.Fragment key={getKey(row)}><TableRow data-record-interaction="preview" key={getKey(row)} data-record-row data-record-active={getKey(row)===(activeKey??selectedKey)} data-record-ready={getKey(row)===selectedKey} aria-disabled={disabled||undefined} hover selected={getKey(row)===selectedKey} tabIndex={disabled?-1:0} onFocus={event=>{setActiveKey(getKey(row));if(event.target===event.currentTarget)preview(row);}} onKeyDown={event=>event.target===event.currentTarget&&!disabled&&activateOnKeyboard(event,()=>onSelect(row))} onClick={event=>{if(!disabled&&!event.target.closest('button,a,input'))onSelect(row);}}>
   {columns.map((column,index)=><TableCell key={column.key} data-table-content align={column.align||'left'} sx={{overflowWrap:'anywhere'}}>{index===0?<Button disabled={disabled} onClick={()=>onSelect(row)} aria-pressed={getKey(row)===selectedKey} sx={{minWidth:0,maxWidth:'100%',p:0,textTransform:'none',textAlign:'left',justifyContent:'flex-start',overflowWrap:'anywhere'}}>{column.value(row)||'—'}</Button>:column.value(row)||'—'}</TableCell>)}
  </TableRow>{renderAfterRow?.(row,columns.length)}</React.Fragment>)}{(loading||error||!rows.length)&&<TableStatusRow colSpan={columns.length} languageCode={languageCode} loading={loading} error={error} loaded={loaded} onRetry={onRetry}/>}</TableBody>
 </Table></TableContainer>;
}
