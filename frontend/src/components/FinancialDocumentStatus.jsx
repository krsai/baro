import React from 'react';
import {Stack} from '@mui/material';
import StatusLabel from './StatusLabel';
import {approvalWorkflowText,approvalStatusTone} from '../constants/approvalWorkflow';
import {financialWorkflowText} from '../constants/financialWorkflow';
import {financialDocumentStatusText} from '../constants/financialDocumentStatus';

export default function FinancialDocumentStatus({kind,status,bankReconciled,languageCode}){
 const t=financialDocumentStatusText[languageCode]||financialDocumentStatusText.en;
 const expense=kind==='expense',approved=status===(expense?'APPROVED':'ISSUED');
 const labels=expense?(approvalWorkflowText[languageCode]||approvalWorkflowText.en).statuses:(financialWorkflowText[languageCode]||financialWorkflowText.en);
 return <Stack spacing={.5} alignItems="flex-start" data-financial-document-status>
  <StatusLabel data-approval-status={expense?status:undefined} tone={approved?'green':expense?approvalStatusTone(status):'gray'} label={approved?t.approved:labels[status]||status}/>
  {(approved||bankReconciled===true)&&typeof bankReconciled==='boolean'&&<StatusLabel data-ledger-linked={String(bankReconciled)} title={t.ledger} tone={bankReconciled?'blue':'gray'} label={bankReconciled?t.linked:t.unlinked}/>}
 </Stack>;
}
