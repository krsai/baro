import React from 'react';
import {Box,Stack,Typography} from '@mui/material';
import RecordDetails from './RecordDetails';
import {ledgerEntryText} from '../constants/ledgerEntry';
import {formatLedgerMoney} from '../utils/bankLedgerMoney.mjs';

export const ledgerEvidenceLabels={ko:{party:'거래처',date:'문서 날짜',items:'항목 내역'},en:{party:'Partner',date:'Document Date',items:'Document Items'},vi:{party:'Đối Tác',date:'Ngày Chứng Từ',items:'Chi Tiết Khoản Mục'}};
export default function LedgerEvidenceDetails({document,type,currencyCode,languageCode}){
 const t=ledgerEntryText[languageCode]||ledgerEntryText.en,l=ledgerEvidenceLabels[languageCode]||ledgerEvidenceLabels.en;
 const money=amount=>formatLedgerMoney(amount,document.currencyCode||currencyCode);
 return <Stack spacing={1.5} data-ledger-evidence-details>
  <RecordDetails fields={[
   {key:'reference',label:t[type],value:document.reference},
   {key:'party',label:l.party,value:document.payee},
   ...(document.date?[{key:'date',label:l.date,value:String(document.date).slice(0,10)}]:[]),
   ...(document.month?[{key:'month',label:l.date,value:document.month}]:[]),
   {key:'amount',label:t.total,value:money(document.amount)},
   {key:'remaining',label:t.remaining,value:money(document.remaining)},
   ...(document.remark?[{key:'remark',label:t.remark,value:document.remark}]:[]),
  ]}/>
  {document.items?.length>0&&<Stack spacing={1}><Typography variant="subtitle2">{l.items}</Typography>{document.items.map((item,index)=><Box key={item.id||index} sx={{borderTop:1,borderColor:'divider',pt:1}}>
   <Typography variant="body2" sx={{overflowWrap:'anywhere'}}>{[item.accountingCode?.code,item.description].filter(Boolean).join(' · ')}</Typography>
   <RecordDetails fields={[{key:'amount',label:t.total,value:money(item.amount)},{key:'remaining',label:t.remaining,value:money(item.remaining)}]}/>
  </Box>)}</Stack>}
 </Stack>;
}
