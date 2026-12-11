import React from 'react';
import {Box,DialogActions,DialogContent,DialogTitle,IconButton,Stack,Tooltip} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import {getCurrentLanguageCode} from '../utils/appLanguage';
import AppDialog from './AppDialog';
import ListDetailLayout from './ListDetailLayout';
import PageSectionHeader from './PageSectionHeader';
import AddActionButton from './AddActionButton';
import DialogDetailPanel from './DialogDetailPanel';
import {ui} from '../theme/ui';
import {keyboardAction} from '../utils/keyboardPolicy.mjs';
import {RECORD_ACTION_SELECTOR} from '../utils/recordInteraction.mjs';

// Shared presentation for lookup/preview and record managers. No implicit selection or save.
export default function ListDetailDialog({title,titleActions,onNew,newLabel,newDisabled=false,search,tools,list,detail,detailTitle,detailActions,detailFooter,frameDetail=false,actions,contentRef,contentProps={},layoutProps={},listProps={},detailProps={},paperRef,slotProps={},maxWidth=false,documentLayout=false,fitContent=false,languageCode=getCurrentLanguageCode(),closeDisabled=false,...props}){
 const closeLabel=({ko:'닫기',en:'Close',vi:'Đóng'})[languageCode]||'Close';
 const split=detail!==null&&detail!==undefined&&detail!==false;
 const paperSlot=ownerState=>{const paper=(typeof slotProps.paper==='function'?slotProps.paper(ownerState):slotProps.paper)||{};return {...paper,ref:paperRef||paper.ref,sx:[{width:maxWidth?undefined:split?ui.dialog.lookupDetailsWidth:ui.dialog.lookupWidth,height:documentLayout?ui.dialog.documentHeight:fitContent?'auto':ui.dialog.lookupHeight,maxWidth:maxWidth?undefined:'calc(100% - 32px)'},...(Array.isArray(paper.sx)?paper.sx:[paper.sx])]};};
 const navigateRecords=event=>{
  props.onKeyDownCapture?.(event);
  if(event.defaultPrevented||!event.currentTarget.contains(event.target))return;
  const root=event.target.closest('[data-list-detail-dialog]');if(root!==event.currentTarget)return;
  const list=event.target.closest('[data-dialog-record-list]')||root.querySelector('[data-dialog-record-list]');
  if(!list||list.dataset.previewLocked==='true'||!event.target.closest('[data-record-search],[data-record-row]'))return;
  if(event.target.closest('[data-record-row]')&&event.target.closest(RECORD_ACTION_SELECTOR))return;
  const action=keyboardAction(event,'lookup-results');if(!['next-option','previous-option','confirm'].includes(action))return;
  const rows=[...list.querySelectorAll('[data-record-row]:not([aria-disabled="true"])')];if(!rows.length)return;
  event.preventDefault();event.stopPropagation();if(event.repeat&&action==='confirm')return;
  const active=rows.findIndex(row=>row.dataset.recordActive==='true');
  if(action!=='confirm'){const next=active<0?(action==='next-option'?0:rows.length-1):Math.max(0,Math.min(rows.length-1,active+(action==='next-option'?1:-1)));rows[next].focus({preventScroll:true});rows[next].scrollIntoView({block:'nearest'});return;}
  if(active<0){rows[0].focus({preventScroll:true});return;}
  if(rows[active].dataset.recordReady!=='true')return;
  const primary=root.querySelector('[data-record-actions] [data-page-primary]');
  if(primary&&!primary.disabled&&primary.getAttribute('aria-disabled')!=='true')primary.click();
 };
 return <AppDialog {...props} onKeyDownCapture={navigateRecords} fullWidth maxWidth={maxWidth} data-list-detail-dialog="true" slotProps={{...slotProps,paper:paperSlot}}>
  <DialogTitle component="div"><PageSectionHeader title={title} titleVariant="h6" actions={<>{titleActions}{onNew&&<AddActionButton showLabel title={newLabel} disabled={newDisabled} onClick={onNew}/>} {props.onClose&&<Tooltip title={closeLabel}><span><IconButton aria-label={closeLabel} data-dialog-close disabled={closeDisabled} onClick={event=>{if(event.detail<=1)props.onClose(event,'closeButton');}}><CloseIcon/></IconButton></span></Tooltip>}</>}/></DialogTitle>
  <DialogContent {...contentProps} ref={contentRef} dividers sx={[{display:'flex',flexDirection:'column',minHeight:0,overflowY:fitContent?'auto':{xs:'auto',md:'hidden'}},...(Array.isArray(contentProps.sx)?contentProps.sx:[contentProps.sx])]}><Stack spacing={2} sx={{flex:fitContent?'0 0 auto':'1 1 auto',minHeight:0,width:'100%','& > :not([data-list-detail])':{flexShrink:0}}}>
   {tools}{search&&<div data-record-search data-initial-focus-search>{search}</div>}
   <ListDetailLayout fillHeight={!fitContent} {...layoutProps} list={list==null?null:<Box {...listProps}>{list}</Box>} detail={split?<Box {...detailProps} sx={[{display:'flex',flexDirection:'column',minHeight:0,height:{md:'100%'},'& > [data-dialog-detail]':{maxHeight:{md:'none'},flex:{md:'1 1 auto'},minHeight:0}},...(Array.isArray(detailProps.sx)?detailProps.sx:[detailProps.sx])]}>{frameDetail?<DialogDetailPanel title={detailTitle} actions={detailActions} footer={detailFooter}>{detail}</DialogDetailPanel>:detail}</Box>:null}/>
  </Stack></DialogContent>
  {actions&&<DialogActions data-record-actions>{actions}</DialogActions>}
 </AppDialog>;
}
