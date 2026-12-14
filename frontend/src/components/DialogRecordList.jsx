import {formatNumericValue,isNumericColumn} from '../utils/numericPresentation.mjs';
import React,{useEffect,useState} from 'react';
import {Button,Checkbox,Table,TableBody,TableCell,TableContainer,TableHead,TableRow} from '@mui/material';
import TableStatusRow from './TableStatusRow';
import {RecordPreviewRow} from './RecordInteraction';
import {keyboardAction} from '../utils/keyboardPolicy.mjs';
import {ui} from '../theme/ui';

export default function DialogRecordList({rows,columns,getKey=row=>row.id,selectedKey,onSelect,onPreview=onSelect,previewDisabled=false,disabled=false,loading=false,error=false,errorCause,loaded=true,onRetry,languageCode,renderAfterRow,multiple=false,selected=[],onToggle,onConfirm,selectionLabel,getSelectionLabel,...props}){
 const [activeKey,setActiveKey]=useState(null);
 useEffect(()=>setActiveKey(selectedKey??null),[selectedKey]);
 const columnValue=(column,row)=>{const value=column.value(row);return isNumericColumn(column)&&['string','number'].includes(typeof value)?formatNumericValue(value):value??'\u2014';};
 const preview=row=>{if(disabled||previewDisabled||loading||error)return;const key=getKey(row);setActiveKey(key);if(key!==selectedKey)onPreview?.(row);};
 return <TableContainer {...props} data-dialog-record-list data-selection-mode={multiple?'multiple':'single'} onKeyDown={event=>{
  if(!multiple||disabled||loading||error||event.target.closest('button,a[href]'))return;
  const row=event.target.closest('[data-record-row]'),checkbox=event.target.matches('input[type="checkbox"]');if(!row||event.target!==row&&!checkbox)return;
  const action=keyboardAction(event,'lookup-multiple-results');
  if(['next-option','previous-option'].includes(action)){
   const items=[...event.currentTarget.querySelectorAll('[data-record-row]:not([aria-disabled="true"])')],index=items.indexOf(row),next=items[Math.max(0,Math.min(items.length-1,index+(action==='next-option'?1:-1)))];
   event.preventDefault();event.stopPropagation();next?.focus({preventScroll:true});next?.scrollIntoView({block:'nearest'});
  }
  if(action==='toggle-option'&&!checkbox){event.preventDefault();event.stopPropagation();if(!event.repeat)onToggle?.(rows.find(item=>String(getKey(item))===row.dataset.recordKey));}
  if(action==='confirm'){event.preventDefault();event.stopPropagation();if(!event.repeat)onConfirm?.();}
 }} data-preview-locked={previewDisabled||disabled||loading||error} sx={{maxHeight:{xs:220,sm:ui.dialog.paneMaxHeight},border:1,borderColor:'divider',borderRadius:1,...props.sx}}><Table data-table-kind="lookup" size="small" stickyHeader data-table-layout="fixed" sx={{tableLayout:'fixed'}}>
  <TableHead><TableRow>{multiple&&<TableCell sx={{width:64}}>{selectionLabel}</TableCell>}{columns.map(column=><TableCell key={column.key} data-table-content align={isNumericColumn(column)?'right':column.align||'left'} sx={{width:column.width}}>{column.label}</TableCell>)}</TableRow></TableHead>
  <TableBody>{!loading&&!error&&rows.map(row=><React.Fragment key={getKey(row)}><RecordPreviewRow interactionRole={multiple?"lookup-multiple":"preview"} key={getKey(row)} data-record-row data-record-key={getKey(row)} data-record-active={getKey(row)===(activeKey??selectedKey)} data-record-ready={getKey(row)===selectedKey} disabled={disabled} previewDisabled={previewDisabled||loading||error} hover selected={multiple?selected.some(item=>getKey(item)===getKey(row)):getKey(row)===selectedKey} aria-selected={multiple?selected.some(item=>getKey(item)===getKey(row)):getKey(row)===selectedKey} onPreview={()=>{setActiveKey(getKey(row));preview(row);}} onRequestPreview={()=>multiple?preview(row):onSelect(row)}>
   {multiple&&<TableCell><Checkbox size="small" checked={selected.some(item=>getKey(item)===getKey(row))} disabled={disabled} slotProps={{input:{'aria-label':getSelectionLabel?getSelectionLabel(row):String(columns.map(column=>column.value(row)).filter(v=>typeof v==='string'||typeof v==='number').join(' / '))}}} onChange={()=>onToggle?.(row)}/></TableCell>}
   {columns.map((column,index)=><TableCell key={column.key} data-table-content align={isNumericColumn(column)?'right':column.align||'left'} sx={{overflowWrap:'anywhere'}}>{index===0&&!multiple?<Button disabled={disabled} onClick={()=>onSelect(row)} aria-pressed={getKey(row)===selectedKey} sx={{minWidth:0,maxWidth:'100%',p:0,textTransform:'none',textAlign:isNumericColumn(column)?'right':'left',justifyContent:isNumericColumn(column)?'flex-end':'flex-start',overflowWrap:'anywhere'}}>{columnValue(column,row)}</Button>:columnValue(column,row)}</TableCell>)}
  </RecordPreviewRow>{renderAfterRow?.(row,columns.length+(multiple?1:0))}</React.Fragment>)}{(loading||error||!rows.length)&&<TableStatusRow colSpan={columns.length+(multiple?1:0)} languageCode={languageCode} loading={loading} error={error} errorCause={errorCause} loaded={loaded} onRetry={onRetry}/>}</TableBody>
 </Table></TableContainer>;
}
