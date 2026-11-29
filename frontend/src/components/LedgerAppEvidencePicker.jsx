import React,{useState} from 'react';
import {Stack} from '@mui/material';
import ChoiceButtonGroup from './ChoiceButtonGroup';
import LedgerDocumentPicker from './LedgerDocumentPicker';
import {ledgerEntryText} from '../constants/ledgerEntry';
const labels={ko:'문서 종류',en:'Document Type',vi:'Loại Hồ Sơ'};
export default function LedgerAppEvidencePicker({orgId,languageCode,disabled,onClose,onSelectMany,maxSelected=50,editingEntryId}){
 const [type,setType]=useState('EXPENSE');
 const l=ledgerEntryText[languageCode]||ledgerEntryText.en;
 const tools=<Stack sx={{p:1}}><ChoiceButtonGroup label={labels[languageCode]||labels.en} value={type} disabled={disabled} onChange={setType} options={['EXPENSE','INVOICE','PAYROLL','OPENING'].map(value=>({value,label:l[value]}))}/></Stack>;
 return <LedgerDocumentPicker searchOnly multiple maxSelected={maxSelected} searchTools={tools} orgId={orgId} editingEntryId={editingEntryId} type={type} languageCode={languageCode} disabled={disabled} onClose={onClose} onConfirm={documents=>{if(disabled)return;onSelectMany(type,documents);onClose();}}/>;
}
