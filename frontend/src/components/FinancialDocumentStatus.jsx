import React from 'react';
import {Stack} from '@mui/material';
import StatusLabel from './StatusLabel';
import {approvalWorkflowText,approvalStatusTone} from '../constants/approvalWorkflow';
import {financialWorkflowText} from '../constants/financialWorkflow';
import {financialDocumentStatusText} from '../constants/financialDocumentStatus';

export default function FinancialDocumentStatus({kind,status,bankReconciled,languageCode}){
 const t=financialDocumentStatusText[languageCode]||financialDocumentStatusText.en;
 const expense=kind==='expense',approved=status===(expense?'APPROVED':'ISSUED');
 const completed=approved&&bankReconciled===true;
 const exceptional=['REJECTED','CANCELLED','DELETED','UNKNOWN','SUPERSEDED'].includes(status);
 const labels=expense?(approvalWorkflowText[languageCode]||approvalWorkflowText.en).statuses:(financialWorkflowText[languageCode]||financialWorkflowText.en);
 const issuedLabel=expense?t.approved:labels.ISSUED,pendingLabel=expense?t.unapproved:t.unissued;
 return <Stack spacing={.5} alignItems="flex-start" data-financial-document-status>
  <StatusLabel data-approval-status={expense?status:undefined} data-ledger-linked={typeof bankReconciled==='boolean'?String(bankReconciled):undefined} title={completed?t.ledger:labels[status]||status} tone={completed?'blue':approved?'green':expense?approvalStatusTone(status):'gray'} label={completed?t.completed:approved?issuedLabel:exceptional||!expense&&['DRAFT','PENDING'].includes(status)?labels[status]||status:pendingLabel}/>
 </Stack>;
}
