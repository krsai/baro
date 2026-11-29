import React,{useState} from 'react';
import {MenuItem,Stack,TextField} from '@mui/material';
import LedgerDocumentPicker from './LedgerDocumentPicker';
import {ledgerEntryText} from '../constants/ledgerEntry';
const labels={ko:'문서 종류',en:'Document Type',vi:'Loại Hồ Sơ'};
export default function LedgerAppEvidencePicker({orgId,languageCode,disabled,onClose,onSelectMany,maxSelected=50,editingEntryId}){
 const [type,setType]=useState('EXPENSE');
 const l=ledgerEntryText[languageCode]||ledgerEntryText.en;
 const tools=<Stack sx={{p:1}}><TextField select fullWidth size="small" label={labels[languageCode]||labels.en} value={type} disabled={disabled} onChange={event=>setType(event.target.value)}>{['EXPENSE','INVOICE','PAYROLL','OPENING'].map(value=><MenuItem key={value} value={value}>{l[value]}</MenuItem>)}</TextField></Stack>;
 return <LedgerDocumentPicker key={type} searchOnly multiple maxSelected={maxSelected} searchTools={tools} orgId={orgId} editingEntryId={editingEntryId} type={type} languageCode={languageCode} disabled={disabled} onClose={onClose} onConfirm={documents=>{if(disabled)return;onSelectMany(type,documents);onClose();}}/>;
}
