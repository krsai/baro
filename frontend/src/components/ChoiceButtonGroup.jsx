import React from 'react';
import {Button,Stack} from '@mui/material';

// The shared form navigator owns arrow/Home/End movement and advances after
// native Enter/Space confirmation. Moving focus never changes the choice.
export default function ChoiceButtonGroup({label,value,options,onChange,disabled=false}){
 return <Stack role="group" aria-label={label} data-focus-next="group" direction="row" spacing={.75} useFlexGap flexWrap="wrap">
  {options.map(option=><Button key={option.value} type="button" size="small" variant={value===option.value?'contained':'outlined'} aria-pressed={value===option.value} disabled={disabled||option.disabled} onClick={()=>onChange(option.value)}>{option.label}</Button>)}
 </Stack>;
}
