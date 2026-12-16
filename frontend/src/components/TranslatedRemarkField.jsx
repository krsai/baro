import React,{useState} from 'react';
import {TextField} from '@mui/material';
import RemarkTranslations from './RemarkTranslations';

// Translations are presentation only. Editing always starts from the saved source.
export default function TranslatedRemarkField({kind,id,languageCode,value='',...props}){
 const [focused,setFocused]=useState(false);
 return <RemarkTranslations kind={kind} id={id} sourceText={value} languageCode={languageCode} renderReason={translated=><TextField {...props} value={focused&&!props.disabled&&!props.InputProps?.readOnly?value:translated} onFocus={event=>{setFocused(true);props.onFocus?.(event);}} onBlur={event=>{setFocused(false);props.onBlur?.(event);}}/>}/>;
}
