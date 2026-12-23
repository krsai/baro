import {compactMeasureHeading} from './CompactHeading';
import {DocumentEntryTable} from './DocumentEntryCard';
import {getRowActionsLabel} from '../constants/rowActions';
import React from 'react';
import {Box,Table,TableHead,TableBody,TableRow,TableCell} from '@mui/material';
import {generalInvoiceText} from '../constants/generalInvoice';
import {formatInvoiceMoney} from '../utils/invoiceItemGrid.mjs';
import {invoiceNumber} from '../utils/invoiceStyleRows.mjs';
import {generalInvoiceColumns} from '../utils/generalInvoiceLayout.mjs';
import {TableActionsCell} from './TableActions';
export default function GeneralInvoiceLineTable({lines,currencyCode,languageCode,renderers,gridRef}){
 const t=generalInvoiceText[languageCode]||generalInvoiceText.en;
 const columns=[...(renderers?[{key:'row',width:56},{key:'code',width:128},{key:'description',width:220},{key:'currency',width:104},{key:'quantity',width:85,numeric:true},{key:'unit',width:80},{key:'price',width:152,numeric:true},{key:'vat',width:80,numeric:true},{key:'subtotal',width:120,numeric:true},{key:'tax',width:110,numeric:true},{key:'total',width:130,numeric:true}]:generalInvoiceColumns),...(renderers?[{key:'actions',width:88}]:[])];
 const LineTable=renderers?DocumentEntryTable:Table;
 const display=(key,line,index)=>key==='row'?index+1:key==='description'?line.description:key==='unit'?line.unit:key==='currency'?line.currencyCode||currencyCode:key==='quantity'?invoiceNumber(line.quantity):key==='price'?invoiceNumber(line.unitPrice):key==='vat'?invoiceNumber(line.vatRate)+'%':formatInvoiceMoney(key==='tax'?line.vatAmount:line.amount,line.currencyCode||currencyCode);
 return <Box ref={gridRef} className="invoice-line-scroll" sx={{overflowX:'auto'}}><LineTable data-table-kind="entry" className="invoice-lines" data-table-layout={renderers?"wide":"document"} data-invoice-entry-grid={renderers?true:undefined} size="small" sx={{minWidth:renderers?1280:1128,tableLayout:'fixed',...(renderers?{'& .MuiFormControl-root':{width:'100%'}}:{})}}>
  <colgroup>{columns.map(column=><col key={column.key} style={{width:column.width}}/>)}</colgroup>
  <TableHead><TableRow>{columns.map(column=><TableCell key={column.key} align={column.numeric||column.key==='actions'?'right':'left'}>{column.key==='row'?'#':column.key==='actions'?getRowActionsLabel(languageCode):renderers&&['quantity','unit'].includes(column.key)?compactMeasureHeading(t[column.key]):t[column.key]}</TableCell>)}</TableRow></TableHead>
  <TableBody>{lines.map((line,index)=><TableRow key={line.key||line.lineKey||index} data-testid={renderers?'general-invoice-line':undefined} data-invoice-line-key={line.key||line.lineKey}>{columns.map(column=>column.key==='actions'?<TableActionsCell key={column.key} languageCode={languageCode} showOpen={false}>{renderers?.[column.key]?renderers[column.key](line,index):display(column.key,line,index)}</TableActionsCell>:<TableCell key={column.key} align={column.numeric?'right':'left'}>{renderers?.[column.key]?renderers[column.key](line,index):display(column.key,line,index)}</TableCell>)}</TableRow>)}</TableBody>
 </LineTable></Box>;
}
