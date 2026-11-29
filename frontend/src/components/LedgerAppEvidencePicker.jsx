import React,{useState} from 'react';
import {MenuItem,Stack,TextField} from '@mui/material';
import LedgerDocumentPicker from './LedgerDocumentPicker';
import ReadOnlyField from './ReadOnlyField';
import {ledgerEntryText} from '../constants/ledgerEntry';

const labels={ko:{row:'적용할 항목',type:'문서 종류',currency:'통화'},en:{row:'Target Item',type:'Document Type',currency:'Currency'},vi:{row:'Hạng Mục Áp Dụng',type:'Loại Hồ Sơ',currency:'Tiền Tệ'}};
const types=row=>row?.direction==='IN'?['INVOICE','OPENING']:['EXPENSE','PAYROLL','OPENING'];
export default function LedgerAppEvidencePicker({orgId,rows,accounts,languageCode,disabled,onClose,onSelect,onSelectMany,maxSelected=50}){
 const eligible=rows.filter(row=>row.entryKind==='BANK'&&!row.feeForClientKey&&!['ADJUSTMENT','BANK_FEE'].includes(row.evidenceType)&&row.counterparty?.kind!=='ACCOUNT');
 const [key,setKey]=useState(eligible[0]?.clientKey||''),[type,setType]=useState(types(eligible[0]).includes(eligible[0]?.evidenceType)?eligible[0].evidenceType:types(eligible[0])[0]);
 const row=eligible.find(item=>item.clientKey===key),account=accounts.find(item=>item.id===row?.accountId);
 const t=labels[languageCode]||labels.en,l=ledgerEntryText[languageCode]||ledgerEntryText.en;
 const tools=<Stack direction={{xs:'column',sm:'row'}} spacing={1} sx={{p:1}}>
   <TextField select fullWidth size="small" label={t.row} value={row?key:''} disabled={disabled} onChange={event=>{const next=eligible.find(item=>item.clientKey===event.target.value);setKey(event.target.value);setType(types(next).includes(next?.evidenceType)?next.evidenceType:types(next)[0]);}}>{eligible.map(item=><MenuItem key={item.clientKey} value={item.clientKey}>{'#'+(rows.indexOf(item)+1)+' / '+(item.purpose||[item.amount||'\u2014',accounts.find(account=>account.id===item.accountId)?.currencyCode||'\u2014'].join(' '))}</MenuItem>)}</TextField>
   <TextField select fullWidth size="small" label={t.type} value={type} disabled={disabled||!row} onChange={event=>setType(event.target.value)}>{types(row).map(value=><MenuItem key={value} value={value}>{l[value]}</MenuItem>)}</TextField>
   <ReadOnlyField label={t.currency} value={account?.currencyCode}/>
 </Stack>;
 return <LedgerDocumentPicker key={[row?.clientKey,account?.currencyCode,type,row?.direction].join(':')} searchOnly multiple={Boolean(onSelectMany)} maxSelected={maxSelected} searchTools={tools} orgId={orgId} currencyCode={account?.currencyCode} direction={row?.direction} type={type} value={row?.evidenceType===type?row.document:null} languageCode={languageCode} disabled={disabled} onClose={onClose} onConfirm={documents=>{if(disabled||!row)return;onSelectMany(row,type,documents);onClose();}} onChange={document=>{if(disabled||!row)return;onSelect(row,type,document);onClose();}}/>;
}
