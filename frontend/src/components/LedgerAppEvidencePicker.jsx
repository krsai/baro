import LedgerEvidenceReview from './LedgerEvidenceReview';
import React,{useState} from 'react';
import {Stack,Box} from '@mui/material';
import ChoiceButtonGroup from './ChoiceButtonGroup';
import LedgerDocumentPicker from './LedgerDocumentPicker';
import {ledgerEntryText} from '../constants/ledgerEntry';
const labels={ko:'문서 종류',en:'Document Type',vi:'Loại Hồ Sơ'};
export default function LedgerAppEvidencePicker({orgId,languageCode,disabled,onClose,onSelectMany,maxSelected=50,editingEntryId,linkedRows=[],directFiles=[]}){
 const [type,setType]=useState(()=>editingEntryId?linkedRows.find(row=>['EXPENSE','INVOICE','PAYROLL','OPENING'].includes(row.evidenceType))?.evidenceType||'EXPENSE':'EXPENSE');
 const l=ledgerEntryText[languageCode]||ledgerEntryText.en;
 const tools=<Stack spacing={1.5} sx={{p:1}}>{editingEntryId&&<Box sx={{maxHeight:260,overflowY:"auto",px:1,py:.5,borderBottom:1,borderColor:"divider"}}><LedgerEvidenceReview inline orgId={orgId} entryId={editingEntryId} rows={linkedRows} directFiles={directFiles} languageCode={languageCode} onSourceOpen={onClose}/></Box>}<ChoiceButtonGroup label={labels[languageCode]||labels.en} value={type} disabled={disabled} onChange={setType} options={['EXPENSE','INVOICE','PAYROLL','OPENING'].map(value=>({value,label:l[value]}))}/></Stack>;
 return <LedgerDocumentPicker linkedRows={editingEntryId?linkedRows:[]} searchOnly multiple maxSelected={maxSelected} searchTools={tools} orgId={orgId} editingEntryId={editingEntryId} type={type} languageCode={languageCode} disabled={disabled} onClose={onClose} onConfirm={documents=>{if(disabled)return;onSelectMany(type,documents);onClose();}}/>;
}
