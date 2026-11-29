import React from 'react';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import {Accordion,AccordionSummary,AccordionDetails,Box,Stack,Typography} from '@mui/material';
import InvoiceFormHeader from './InvoiceFormHeader';
import InvoiceFormSummary from './InvoiceFormSummary';
import DocumentItemsSection from './DocumentItemsSection';
import {generalInvoiceText} from '../constants/generalInvoice';
import {formatInvoiceMoney} from '../utils/invoiceItemGrid.mjs';

export default function GeneralInvoiceBody({fields,languageCode,readOnly=false,onChange,currencyCode,currencyTotals,children,summaryProps,numberReadOnly=false,entryLayout=false,itemCount}){
 const t=generalInvoiceText[languageCode]||generalInvoiceText.en;
 return <>
  {entryLayout?<Accordion disableGutters elevation={0} sx={{borderBottom:1,borderColor:'divider','&:before':{display:'none'}}}><AccordionSummary expandIcon={<ExpandMoreIcon/>}><Typography variant="subtitle2">{t.partyDetails}</Typography></AccordionSummary><AccordionDetails sx={{p:0}}><InvoiceFormHeader hideIdentifiers fields={fields} languageCode={languageCode} onChange={onChange}/></AccordionDetails></Accordion>:<InvoiceFormHeader hideNumber={!readOnly&&!numberReadOnly} numberReadOnly={numberReadOnly} fields={fields} languageCode={languageCode} readOnly={readOnly} onChange={onChange}/>}
  {readOnly?children:<DocumentItemsSection languageCode={languageCode} count={itemCount}>{children}</DocumentItemsSection>}
  <InvoiceFormSummary entryLayout={entryLayout} {...summaryProps} subtotals={currencyTotals} fields={fields} languageCode={languageCode} readOnly={readOnly} currencyCode={currencyCode} currencyTotals={currencyTotals}/>
 </>;
}
