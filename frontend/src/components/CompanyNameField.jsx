import React, { useRef } from 'react';
import { TextField } from '@mui/material';
import {personMasterName} from '../utils/humanTextCase.mjs';

// Normalize actual input while preserving Korean/Vietnamese IME composition.
export default function CompanyNameField({ partyKind, businessLegalForm, onChange, onCompositionStart, onCompositionEnd, ...props }) {
  const composing = useRef(false);
  const normalize=value=>partyKind==='INDIVIDUAL'||businessLegalForm==='SOLE_PROPRIETOR'?personMasterName(value):value.toUpperCase();
  const commit = event => {
    if (!composing.current && !event.nativeEvent?.isComposing) event.target.value = normalize(event.target.value);
    onChange?.(event);
  };
  return <TextField {...props} data-text-case="preserve" onChange={commit}
    onCompositionStart={event => { composing.current = true; onCompositionStart?.(event); }}
    onCompositionEnd={event => {
      composing.current = false;
      event.target.value = normalize(event.target.value);
      onChange?.(event);
      onCompositionEnd?.(event);
    }} />;
}
