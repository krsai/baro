import React,{forwardRef,useCallback,useLayoutEffect,useRef} from 'react';
import {Box,TableContainer} from '@mui/material';
import {ui} from '../theme/ui';

// Result count never owns the surrounding page/dialog geometry. Forms and
// documents retain their own layout; only declared query results use this frame.
export const resultViewportSx={
 height:`var(--ui-result-height, ${ui.results.pageHeight})`,
 minHeight:0,minWidth:0,overflow:'auto',scrollbarGutter:'stable',
 overscrollBehavior:'contain',flexShrink:0,
 '& > table > thead > tr > th':{position:'sticky',top:0,zIndex:2,backgroundColor:'var(--color-background-dark, #f8fafc)'},
 '@media print':{height:'auto',maxHeight:'none',overflow:'visible'},
};
export const resultTableContainerSx={
 '&:not([data-result-layout="content"]):has(> table[data-table-kind="records"]), &:not([data-result-layout="content"]):has(> table[data-table-kind="lookup"]), &[data-result-viewport]':resultViewportSx,
};
// Keep the frame independent of row count. Observe the controls around the
// table, including toolbars whose collapse only moves the top of the table.
function usePageFrame(ref,enabled,property){
 const nodeRef=useRef(null);
 const attach=useCallback(node=>{
  nodeRef.current=node;
  if(typeof ref==='function')ref(node);else if(ref)ref.current=node;
 },[ref]);
 useLayoutEffect(()=>{
  const node=nodeRef.current;
  if(!enabled||!node||node.closest('[role="dialog"],[data-list-detail-content]'))return;
  const workspace=node.closest('[data-workspace-viewport]');
  const layout=node.closest('.app-page-layout');
  const containers=[],after=[],targets=new Set([node,workspace,layout].filter(Boolean));
  for(let child=node;child.parentElement&&child.parentElement!==workspace;child=child.parentElement){
   const parent=child.parentElement;
   if(parent===document.body)break;
   containers.push(parent);
   targets.add(parent);
   for(const sibling of parent.children){
    if(sibling===child)continue;
    targets.add(sibling);
    if(child.compareDocumentPosition(sibling)&Node.DOCUMENT_POSITION_FOLLOWING)after.push(sibling);
   }
   if(parent===layout||!layout)break;
  }
  let frame;
  const measure=()=>{
   if(!node.getClientRects().length)return;
   const rect=node.getBoundingClientRect();
   const bottom=workspace?Math.min(workspace.getBoundingClientRect().bottom,window.innerHeight):window.innerHeight;
   const top=rect.top+(workspace?.scrollTop??window.scrollY);
   let edge=rect.bottom;
   for(const sibling of after){
    if(!sibling.getClientRects().length||['fixed','absolute'].includes(getComputedStyle(sibling).position))continue;
    edge=Math.max(edge,sibling.getBoundingClientRect().bottom);
   }
   const padding=containers.reduce((sum,parent)=>{
    const style=getComputedStyle(parent);
    return sum+(parseFloat(style.paddingBottom)||0)+(parseFloat(style.borderBottomWidth)||0);
   },0);
   const height=Math.max(240,Math.floor(bottom-top-padding-(edge-rect.bottom)))+'px';
   if(node.style.getPropertyValue(property)!==height)node.style.setProperty(property,height);
  };
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(measure);};
  const observer=new ResizeObserver(schedule);
  targets.forEach(target=>observer.observe(target));
  window.addEventListener('resize',schedule);measure();
  return()=>{observer.disconnect();window.removeEventListener('resize',schedule);cancelAnimationFrame(frame);node.style.removeProperty(property);};
 },[enabled,property]);
 return attach;
}

export const PageResultTable=forwardRef(function PageResultTable(props,ref){
 const attach=usePageFrame(ref,true,'--ui-result-height');
 return <TableContainer ref={attach} data-result-viewport {...props}/>;
});

export default forwardRef(function ResultViewport({sx,fillAvailable=false,...props},ref){
 const attach=usePageFrame(ref,fillAvailable,'--page-result-height');
 return <Box ref={attach} data-result-viewport {...props} sx={[resultViewportSx,fillAvailable?{height:'var(--page-result-height, '+ui.results.pageHeight+')','--ui-result-height':'100%'}:null,...(Array.isArray(sx)?sx:[sx])]}/>;
});
