import React from 'react';
import InvoiceFormHeader from './InvoiceFormHeader';
import InvoiceFormSummary from './InvoiceFormSummary';
import DocumentItemsSection from './DocumentItemsSection';

export default function GeneralInvoiceBody({fields,languageCode,readOnly=false,onChange,currencyCode,currencyTotals,children,summaryProps,numberReadOnly=false,entryLayout=false}){
 return <>
  {!entryLayout&&<InvoiceFormHeader hideNumber={!readOnly&&!numberReadOnly} numberReadOnly={numberReadOnly} fields={fields} languageCode={languageCode} readOnly={readOnly} onChange={onChange}/>}
  {readOnly?children:<DocumentItemsSection>{children}</DocumentItemsSection>}
  <InvoiceFormSummary entryLayout={entryLayout} {...summaryProps} subtotals={currencyTotals} fields={fields} languageCode={languageCode} readOnly={readOnly} currencyCode={currencyCode} currencyTotals={currencyTotals}/>
 </>;
}
