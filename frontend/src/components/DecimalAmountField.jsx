import React from 'react';
import { InputAdornment, TextField } from '@mui/material';
import {currencySymbol} from '../constants/currencies';
import { formatEditableDecimal, normalizeEditableDecimal } from '../utils/editableDecimal.mjs';
import useNumericFocusSelection from './useNumericFocusSelection';

export default function DecimalAmountField({ value, onValueChange, inputProps, InputProps, currencyCode, allowNegative=false, allowPositiveSign=false, integerOnly=false, decimalScale, maxIntegerDigits, sx, ...props }) {
  const selection=useNumericFocusSelection();
  const focusProps=Object.fromEntries(Object.entries(selection).map(([key,handler])=>[key,event=>{handler(event);inputProps?.[key]?.(event);} ]));
  return <TextField {...props} data-text-case="preserve" sx={[{'& input':{textAlign:'right',fontVariantNumeric:'tabular-nums'}},...(Array.isArray(sx)?sx:[sx])]} InputProps={{...InputProps,...(currencyCode?{startAdornment:<>{InputProps?.startAdornment}<InputAdornment position="start">{currencySymbol(currencyCode)}</InputAdornment></>}: {})}} value={formatEditableDecimal(value)} inputProps={{ ...inputProps, ...focusProps, inputMode: integerOnly?'numeric':'decimal' }} onChange={event => {
    const input = event.target, raw = normalizeEditableDecimal(input.value.replace(/,/g, ''));
    if (!(allowPositiveSign?/^[+-]?\d*(?:\.\d*)?$/:allowNegative?/^-?\d*(?:\.\d*)?$/:/^\d*(?:\.\d*)?$/).test(raw)) return;
    const [whole,fraction='']=raw.replace(/^[+-]/,'').split('.');
    if(integerOnly&&raw.includes('.')||decimalScale!==undefined&&fraction.length>decimalScale||maxIntegerDigits!==undefined&&whole.length>maxIntegerDigits)return;
    const offset = normalizeEditableDecimal(input.value.slice(0, input.selectionStart ?? input.value.length).replace(/,/g, '')).length;
    onValueChange(raw);
    requestAnimationFrame(() => {
      if (document.activeElement !== input) return;
      const formatted = formatEditableDecimal(raw);
      let position = 0, count = 0;
      while (position < formatted.length && count < offset) { if (formatted[position] !== ',') count++; position++; }
      input.setSelectionRange(position, position);
    });
  }} />;
}
