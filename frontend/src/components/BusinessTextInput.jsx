import React,{forwardRef,useRef,useSyncExternalStore} from 'react';
import {FilledInput,Input,InputLabel,OutlinedInput} from '@mui/material';
import {textFieldCase,normalizeTextValue,titleCaseWords,subscribeTextAcronyms,textAcronymVersion} from '../utils/humanTextCase.mjs';

// MUI TextField's input slot keeps the original input, textarea and variant contracts.
const BusinessTextInput=forwardRef(function BusinessTextInput({ownerState={},onChange,onFocus,onBlur,onCompositionStart,onCompositionEnd,...props},ref){
 useSyncExternalStore(subscribeTextAcronyms,textAcronymVersion,textAcronymVersion);
 const composing=useRef(false),Component=ownerState.variant==='standard'?Input:ownerState.variant==='filled'?FilledInput:OutlinedInput;
 const changed=useRef(false);
 const policy=textFieldCase({...ownerState,...props});
 const format=value=>normalizeTextValue(value,policy);
 // Retrieved values remain verbatim. Normalize only actual user edits.
 const normalize=event=>{
  if(!changed.current||composing.current||event.nativeEvent?.isComposing||!onChange||!['title','party','upper','person'].includes(policy))return;
  const before=event.target.value,next=format(before);
  if(next!==before){event.target.value=next;onChange(event);}
 };
 return <Component {...props} ref={ref}
  onFocus={event=>{changed.current=false;onFocus?.(event);}}
  onChange={event=>{changed.current=true;onChange?.(event);}}
  onCompositionStart={event=>{composing.current=true;onCompositionStart?.(event);}}
  onCompositionEnd={event=>{composing.current=false;onCompositionEnd?.(event);}}
  onBlur={event=>{normalize(event);changed.current=false;onBlur?.(event);}}/>;
});
export default BusinessTextInput;
export const BusinessInputLabel=forwardRef(function BusinessInputLabel({ownerState,children,...props},ref){
 useSyncExternalStore(subscribeTextAcronyms,textAcronymVersion,textAcronymVersion);
 return <InputLabel {...props} ref={ref}>{typeof children==='string'?titleCaseWords(children):children}</InputLabel>;
});
