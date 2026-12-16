import React,{forwardRef,useCallback,useLayoutEffect,useRef,useState} from 'react';
import {Box} from '@mui/material';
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
export default forwardRef(function ResultViewport({sx,fillAvailable=false,...props},ref){
 const nodeRef=useRef(null),[availableHeight,setAvailableHeight]=useState(null);
 const attachRef=useCallback(node=>{nodeRef.current=node;if(typeof ref==='function')ref(node);else if(ref)ref.current=node;},[ref]);
 useLayoutEffect(()=>{
  if(!fillAvailable)return;
  const node=nodeRef.current;if(!node)return;
  const workspace=node.closest('[data-workspace-viewport]'),layout=node.closest('.app-page-layout');
  let frame;
  const measure=()=>{
   if(!node.getClientRects().length)return;
   const bottom=workspace?Math.min(workspace.getBoundingClientRect().bottom,window.innerHeight):window.innerHeight;
   const padding=layout?parseFloat(getComputedStyle(layout).paddingBottom)||0:0;
   const top=node.getBoundingClientRect().top+(workspace?.scrollTop||0);
   const next=Math.max(240,Math.floor(bottom-top-padding));
   setAvailableHeight(previous=>previous===next?previous:next);
  };
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(measure);};
  const observer=new ResizeObserver(schedule);
  for(const target of new Set([workspace,layout,node.parentElement].filter(Boolean)))observer.observe(target);
  window.addEventListener('resize',schedule);measure();
  return()=>{observer.disconnect();window.removeEventListener('resize',schedule);cancelAnimationFrame(frame);};
 },[fillAvailable]);
 return <Box ref={attachRef} data-result-viewport {...props} sx={[resultViewportSx,fillAvailable&&availableHeight!==null?{height:availableHeight,'--ui-result-height':'100%'}:null,...(Array.isArray(sx)?sx:[sx])]}/>;
});
