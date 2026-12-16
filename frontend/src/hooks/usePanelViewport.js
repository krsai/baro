import {useLayoutEffect,useRef,useState} from 'react';

// Measure the workspace, including nested dialogs, rather than assuming a header height.
export default function usePanelViewport(enabled){
 const ref=useRef(null),[height,setHeight]=useState(null);
 useLayoutEffect(()=>{
  if(!enabled||!ref.current)return;
  const node=ref.current;
  let frame=node.parentElement;
  while(frame&&!/(auto|scroll)/.test(getComputedStyle(frame).overflowY))frame=frame.parentElement;
  const measure=()=>{
   const top=node.getBoundingClientRect().top;
   const bottom=Math.min(window.innerHeight,frame?frame.getBoundingClientRect().bottom:window.innerHeight);
   // Scrolling an outer workspace must not shrink the panel or reset its position.
   setHeight(Math.max(160,Math.floor(bottom-top+(frame?.scrollTop||0)-16)));
  };
  measure();
  const observer=new ResizeObserver(measure);
  if(frame)observer.observe(frame);
  // Header wrapping, notices and toolbar changes can move the panel.
  for(let parent=node.parentElement;parent&&parent!==frame;parent=parent.parentElement){
   for(const sibling of parent.children)if(sibling!==node&&!sibling.contains(node))observer.observe(sibling);
  }
  window.addEventListener('resize',measure);
  return()=>{observer.disconnect();window.removeEventListener('resize',measure);};
 },[enabled]);
 return [ref,height];
}
