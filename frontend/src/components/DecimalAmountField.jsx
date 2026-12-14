import React from 'react';
import { InputAdornment, TextField } from '@mui/material';
import {currencySymbol} from '../constants/currencies';
import { formatEditableDecimal, normalizeEditableDecimal } from '../utils/editableDecimal.mjs';
import useNumericFocusSelection from './useNumericFocusSelection';

export default function DecimalAmountField({ value, onValueChange, inputProps, InputProps, slotProps, currencyCode, allowNegative=false, allowPositiveSign=false, integerOnly=false, decimalScale, maxIntegerDigits, sx, ...props }) {
  const selection=useNumericFocusSelection();
  const htmlInput=ownerState=>{
    const supplied={...inputProps,...(typeof slotProps?.htmlInput==='function'?slotProps.htmlInput(ownerState):slotProps?.htmlInput)};
    return {...supplied,...Object.fromEntries(Object.entries(selection).map(([key,handler])=>[key,event=>{handler(event);supplied[key]?.(event);} ])),inputMode:integerOnly?'numeric':'decimal'};
  };
  const input=ownerState=>{
    const supplied={...InputProps,...(typeof slotProps?.input==='function'?slotProps.input(ownerState):slotProps?.input)};
    return {...supplied,...(currencyCode?{startAdornment:<>{supplied.startAdornment}<InputAdornment position="start">{currencySymbol(currencyCode)}</InputAdornment></>}: {})};
  };
  return <TextField {...props} data-numeric-input data-text-case="preserve" sx={[{'& input':{textAlign:'right',fontVariantNumeric:'tabular-nums'}},...(Array.isArray(sx)?sx:[sx])]} slotProps={{...slotProps,input,htmlInput}} value={formatEditableDecimal(value)} onChange={event => {
    const input = event.target, raw = normalizeEditableDecimal(input.value.replace(/,/g, ''));
    if (!(allowPositiveSign?/^[+-]?\d*(?:\.\d*)?$/:allowNegative?/^-?\d*(?:\.\d*)?$/:/^\d*(?:\.\d*)?$/).test(raw)) return;
    const [whole,fraction='']=raw.replace(/^[+-]/,'').split('.');
    if(integerOnly&&raw.includes('.')||decimalScale!==undefined&&fraction.length>decimalScale||maxIntegerDigits!==undefined&&whole.length>maxIntegerDigits)return;
    const offset = normalizeEditableDecimal(input.value.slice(0, input.selectionStart ?? input.value.length).replace(/,/g, '')).length;
    onValueChange?.(raw,event);
    requestAnimationFrame(() => {
      if (document.activeElement !== input) return;
      const formatted = formatEditableDecimal(raw);
      let position = 0, count = 0;
      while (position < formatted.length && count < offset) { if (formatted[position] !== ',') count++; position++; }
      input.setSelectionRange(position, position);
    });
  }} />;
}
