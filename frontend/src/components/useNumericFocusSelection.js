import {useRef} from 'react';

// Reapply selection after the first pointer click positions the caret.
export default function useNumericFocusSelection(){
 const firstPointer=useRef(false);
 return {
  onPointerDown:event=>{firstPointer.current=document.activeElement!==event.target;},
  onFocus:event=>{event.target.select();},
  onClick:event=>{if(firstPointer.current){event.target.select();firstPointer.current=false;}},
  onBlur:()=>{firstPointer.current=false;},
 };
}
