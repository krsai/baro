import AccountingReviewNotes from './AccountingReviewNotes';
import ApprovalRemarkField from './ApprovalRemarkField';
import DocumentPartyFields from './DocumentPartyFields';
import React from 'react';
import {Box,Stack,TableBody,TableContainer} from '@mui/material';
import DocumentEntryCard from './DocumentEntryCard';
import DocumentEntryHeader from './DocumentEntryHeader';
import DocumentItemsSection from './DocumentItemsSection';
import DocumentEntrySummary,{DocumentCurrencyTotal} from './DocumentEntrySummary';
import DocumentEvidenceFiles from './DocumentEvidenceFiles';
import LedgerEvidenceReview from './LedgerEvidenceReview';
import {ledgerEvidenceSelection} from '../utils/linkedLedgerEvidence.mjs';
import ReadOnlyField from './ReadOnlyField';
import LedgerEntryGrid from './LedgerEntryGrid';
import ExpenseEntryTable from './ExpenseEntryTable';
import ExpenseSourceLine from './ExpenseSourceLine';
import {ledgerApprovalSource} from '../utils/approvalFinancialSource.mjs';
import {ledgerEntryTotals} from '../utils/ledgerEntryTotals.mjs';
import {formatLedgerMoney} from '../utils/bankLedgerMoney.mjs';
import {formatCurrency} from '../utils/currencyFormat';
import {documentEvidence} from '../utils/documentEvidence.mjs';
import {ledgerEntryText} from '../constants/ledgerEntry';
import {bankLedgerMessages} from '../constants/bankLedgerMessages';
import {ledgerReferenceText} from '../utils/ledgerReferences.mjs';
import {EXPENSE_REQUEST_TEXT} from '../constants/expenseRequest';
import {cashScheduleText} from '../constants/cashSchedule';
const noop=()=>{};

export function LedgerApprovalSource({source={},payload={},codes:extraCodes=[],languageCode,orgId,approval,reviewItemId,reviewPath}){
 const form=ledgerApprovalSource(source,payload),l=ledgerEntryText[languageCode]||ledgerEntryText.en,t=bankLedgerMessages[languageCode]||bankLedgerMessages.en,ref=ledgerReferenceText[languageCode]||ledgerReferenceText.en;
 const codes=[...form.codes,...extraCodes.filter(code=>code&&!form.codes.some(item=>item.id===code.id))];
 const banks=form.rows.filter(row=>row.entryKind==='BANK');
 const sameDate=new Set(banks.map(row=>row.transactionDate)).size<=1,sameRemark=new Set(banks.map(row=>row.remark??row.purpose)).size<=1;
 const totals=ledgerEntryTotals(form.rows,form.accounts,form.parties);
 const linked=ledgerEvidenceSelection(form.rows),hasLinked=Boolean(linked.expenseItemIds.length||linked.expenseRequestIds.length||linked.invoiceIds.length);
 const files=source.entry?documentEvidence(source.entry.ledgerDocument,[...(source.entry.evidenceType==='FILE'?[source.entry]:[]),...(source.entry.documentEntries?.filter(row=>row.evidenceType==='FILE')||[])]):documentEvidence(source,payload.rows?.filter(row=>row.evidenceType==='FILE')||[]);
 return <Box data-approval-ledger-source><DocumentEntryCard>
  <DocumentEvidenceFiles registered={hasLinked} reviewContent={hasLinked?<LedgerEvidenceReview inline orgId={orgId} entryId={source.entry?.id} rows={form.rows} directFiles={files} languageCode={languageCode}/>:undefined} orgId={orgId} value={files} languageCode={languageCode} renderHeader={actions=><DocumentEntryHeader actions={actions}><Stack><ReadOnlyField data-entry-field="date" label={t.transactionDate} value={form.date}/><ReadOnlyField data-entry-field="number" label={ref.number} value={form.number||ref.automatic}/></Stack></DocumentEntryHeader>}/>
  <DocumentItemsSection><LedgerEntryGrid reviewItemId={reviewItemId} documentEvidence documentRemark={sameRemark} headerFields={sameDate} rows={form.rows} accounts={form.accounts} codes={codes} parties={form.parties} languageCode={languageCode} orgId={orgId} locked edit={noop} mutate={noop} resetEvidence={noop} selectDocument={noop} addChild={noop}/></DocumentItemsSection>
  <DocumentEntrySummary remarkNotes={reviewPath?<AccountingReviewNotes orgId={orgId} path={reviewPath} languageCode={languageCode}/>:undefined} totals={totals.map(total=><DocumentCurrencyTotal key={total.currency} currency={total.currency} rows={[{key:'in',label:t.IN,value:formatLedgerMoney(total.incoming,total.currency)},{key:'out',label:t.OUT,value:formatLedgerMoney(total.outgoing,total.currency)}]} totalLabel={l.netChange} total={formatLedgerMoney(total.net,total.currency)}/>)}><ApprovalRemarkField multiline minRows={4} label={l.documentRemark} value={form.remark} remarkTranslation={source.entry?{kind:source.entry.documentId||source.entry.ledgerDocument?.id?"BANK_LEDGER":"BANK_ENTRY",id:source.entry.documentId||source.entry.ledgerDocument?.id||source.entry.id}:null} approval={approval} languageCode={languageCode}/></DocumentEntrySummary>
 </DocumentEntryCard></Box>;
}

export function ExpenseApprovalSource({source={},languageCode,orgId,approval,reviewItemId,reviewPath}){
 const document=source.document||{},items=source.costs||document.items||[],t=EXPENSE_REQUEST_TEXT[languageCode]||EXPENSE_REQUEST_TEXT.en,schedule=cashScheduleText[languageCode]||cashScheduleText.en;
 const totals=document.currencyTotals||[];
 const money=(value,currency)=>value==null?'—':formatCurrency(value,{currencyCode:currency,languageCode});
 return <Box data-approval-expense-source><DocumentEntryCard>
  <DocumentEvidenceFiles orgId={orgId} value={documentEvidence(document,items)} languageCode={languageCode} renderHeader={actions=><DocumentEntryHeader actions={actions}><Stack>
   <ReadOnlyField data-entry-field="date" label={t.date} value={document.requestDate}/><ReadOnlyField data-entry-field="number" label={t.numbering} value={document.managementNumber}/><DocumentPartyFields data-entry-field="payee" name={document.payeeEmployee?.name||document.partner?.name} nameLabel={t.payee}><ReadOnlyField label={t.payee} value={document.payeeEmployee?.employeeNo||document.partner?.code}/></DocumentPartyFields><ReadOnlyField data-entry-field="schedule" label={schedule.payment} value={document.scheduledPaymentDate}/>
  </Stack></DocumentEntryHeader>}/>
  <DocumentItemsSection><TableContainer><ExpenseEntryTable labels={t} languageCode={languageCode} data-testid="expense-entry-table"><TableBody>{items.map((item,index)=><ExpenseSourceLine key={item.id||item.itemId||index} line={{...item,paymentSchedule:item.paymentSchedule||(document.paymentSchedule||[]).filter(row=>row.expenseItemId===item.id)}} review={Boolean(reviewItemId&&(Array.isArray(reviewItemId)?reviewItemId:[reviewItemId]).some(id=>[item.id,item.itemId].includes(id)))} index={index} labels={t} languageCode={languageCode}/>)}</TableBody></ExpenseEntryTable></TableContainer></DocumentItemsSection>
  <DocumentEntrySummary remarkNotes={reviewPath?<AccountingReviewNotes orgId={orgId} path={reviewPath} languageCode={languageCode}/>:undefined} totals={totals.map(total=><DocumentCurrencyTotal key={total.currency} currency={total.currency} rows={[{key:'subtotal',label:t.subtotal,value:money(total.subtotal,total.currency)},{key:'vat',label:t.tax,value:money(total.vatAmount,total.currency)}]} totalLabel={t.total} total={money(total.amount,total.currency)}/>)}><ApprovalRemarkField multiline minRows={4} label="REMARK" value={document.remark} remarkTranslation={{kind:"EXPENSE",id:document.id}} approval={approval} languageCode={languageCode}/></DocumentEntrySummary>
 </DocumentEntryCard></Box>;
}
