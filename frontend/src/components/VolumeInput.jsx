import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {TextField} from '@mui/material';
import {parseVolumeInput} from '../utils/volumeFormula.mjs';
import {reviewVolumeFormula} from '../utils/volumeFormulaReview.mjs';
import {useAppActions} from '../context/AppContext';
import {shippingEditorText} from '../constants/shippingEditor';
import {formatEditableDecimal,normalizeEditableDecimal} from '../utils/editableDecimal.mjs';
import useNumericFocusSelection from './useNumericFocusSelection';

export default function VolumeInput({value='',formula='',quantity='',onChange,label,disabled,languageCode,name='cbm',sx,required=false}){
 const display=value==null||value===''?'0':normalizeEditableDecimal(value);
 const [editing,setEditing]=useState(false),[draft,setDraft]=useState(formula||display);
 const {showNotification}=useAppActions(),t=shippingEditorText[languageCode]||shippingEditorText.en;
 const lastReview=useRef('');
 const selection=useNumericFocusSelection();
 const inputRef=useRef(null);
 // Switching from the formatted amount to the formula resets the caret.
 useLayoutEffect(()=>{
  if(editing && inputRef.current===document.activeElement)inputRef.current?.select();
 },[editing]);
 useEffect(()=>{if(!editing)setDraft(formula||display);},[formula,display,editing]);
 useEffect(()=>{
  if(editing||disabled)return;
  const review=reviewVolumeFormula(formula,quantity);
  if(!review){lastReview.current='';return;}
  const signature=JSON.stringify([formula,quantity]);if(lastReview.current===signature)return;
  lastReview.current=signature;
  showNotification(t.volumeCountWarning.replace('{quantity}',String(review.quantity)).replace('{terms}',String(review.terms)),'warning');
 },[editing,disabled,formula,quantity,t.volumeCountWarning,showNotification]);
 const invalid=parseVolumeInput(editing?draft:formula||display)===null;
 return <TextField inputRef={inputRef} fullWidth size="small" name={name} sx={[{'& input':{textAlign:'right',fontVariantNumeric:'tabular-nums'}},...(Array.isArray(sx)?sx:[sx])]} required={required} label={label} disabled={disabled} value={editing?draft:invalid?formula||draft:formatEditableDecimal(display)} error={invalid}
  data-text-case="preserve" slotProps={{inputLabel:{shrink:true},htmlInput:{'aria-label':label,title:formula||'',maxLength:200,'data-text-case':'preserve',spellCheck:false}}}
  onPointerDown={selection.onPointerDown} onClick={selection.onClick}
  onFocus={event=>{setDraft(formula||display);setEditing(true);selection.onFocus(event);}}
  onChange={event=>{const input=event.target.value,raw=input.trim().startsWith('=')?input:normalizeEditableDecimal(input.replace(/,/g,''));setDraft(raw);const parsed=parseVolumeInput(raw);onChange(parsed||{cbm:'',cbmFormula:raw});}}
  onBlur={()=>{selection.onBlur();setEditing(false);if(parseVolumeInput(draft)===null)showNotification(t.volumeInvalid,'error');}}/>;
}
