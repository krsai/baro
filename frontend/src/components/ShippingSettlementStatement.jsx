import React from 'react';
import {Box,Button,Stack,Typography,Table,TableHead,TableBody,TableRow,TableCell,TableContainer} from '@mui/material';
import DocumentEntryCard from './DocumentEntryCard';
import DocumentEntrySummary,{DocumentCurrencyTotal} from './DocumentEntrySummary';
import DocumentItemsSection from './DocumentItemsSection';
import {formatShippingCharge} from '../utils/shippingChargeTotals.mjs';
import {settlementTotals,printShippingSettlement} from '../utils/shippingSettlementPrint.mjs';

export default function ShippingSettlementStatement({issued,labels,actions}){
 const s=issued.snapshot;
 const name=row=>row?.[labels.languageCode==='ko'?'nameKo':labels.languageCode==='vi'?'nameVi':'name']||row?.name||'';
 return <DocumentEntryCard fillHeight><Stack spacing={2} sx={{p:2,flex:1,minHeight:0,'& > :not([data-document-items])':{flexShrink:0}}} data-settlement-statement>
  <Stack direction="row" justifyContent="space-between" alignItems="center" useFlexGap flexWrap="wrap" gap={1}><Typography variant="h6">{labels.statement} · {s.number}</Typography><Button onClick={()=>printShippingSettlement(s,labels)}>{labels.print}</Button></Stack>
  <Typography>{labels.issued} · {String(issued.issuedAt).slice(0,10)}</Typography>
  <Typography>{s.chargeDate} · {s.jobNumber} · {s.bill?.number||labels.whole}</Typography>
  <Box><Typography fontWeight={600}>{name(s.company)}</Typography><Typography>{s.company?.address}</Typography></Box>
  <Box><Typography variant="caption">{labels.party}</Typography><Typography fontWeight={600}>{name(s.party)}</Typography><Typography>{s.party?.address}</Typography></Box>
  <DocumentItemsSection scrollable><TableContainer sx={{overflow:'auto',flex:1}}><Table data-table-kind="review" stickyHeader size="small" sx={{minWidth:800}}><TableHead><TableRow>{['#',labels.code,labels.description,labels.currency,labels.quantity,labels.unit,labels.unitPrice,'VAT (%)',labels.amount].map(label=><TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{s.items.map((row,index)=><TableRow key={row.id||index}><TableCell>{index+1}</TableCell><TableCell>{row.code||'—'}</TableCell><TableCell>{row.description}</TableCell><TableCell>{row.currencyCode||s.currencyCode}</TableCell><TableCell>{row.quantity}</TableCell><TableCell>{row.quantityUnit}</TableCell><TableCell>{row.unitPrice}</TableCell><TableCell>{row.vatRate??'0'}%</TableCell><TableCell>{formatShippingCharge(row.amount,row.currencyCode||s.currencyCode)}</TableCell></TableRow>)}</TableBody></Table></TableContainer></DocumentItemsSection>
  <DocumentEntrySummary totals={settlementTotals(s).map(row=><DocumentCurrencyTotal key={row.currencyCode} currency={row.currencyCode} totalLabel={labels.amount} total={formatShippingCharge(s.direction==='SALES'?row.sales:row.purchase)}/>) }><Box><Typography variant="caption">{labels.remark}</Typography><Typography sx={{whiteSpace:'pre-wrap'}}>{s.remark||'—'}</Typography></Box></DocumentEntrySummary>
  {actions}
 </Stack></DocumentEntryCard>;
}
