import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {currentExpenseInput} from './ready-evidence.mjs';
const require=createRequire(import.meta.url);

// Build actual current financial documents before exercising the ledger. This
// helper never posts a ledger row or substitutes for evidence validation.
export async function appLedgerRow(db,seed,row,{currency='USD',documentAmount=row.direction==='IN'?'1000000':row.amount,expense:existingExpense}={}){
 const orgId=seed.company.id,actor=seed.people.admin;
 if(row.counterparty?.kind==='ACCOUNT')throw Error('Transfers do not use financial document evidence');
 const {evidenceType,evidenceNumber,expenseItems,materialItemId,materialVariantId,materialVariantRevision,materialRevision,...input}=row;
 const material=materialItemId?{materialItemId,materialVariantId,materialVariantRevision}:{};
 if(input.direction==='IN'){
  const {saveInvoiceDraft}=require('../../backend/dist/services/invoiceDraftStore');
  const {issueInvoiceDraft}=require('../../backend/dist/services/invoiceIssueStore');
  const draft=await saveInvoiceDraft(db,orgId,actor.email,{clientKey:randomUUID(),documentKind:'GENERAL',buyerOrgId:seed.vendor.id,orders:[],currency,
   fields:{date:input.transactionDate,expectedCollectionDate:'2026-12-15',seller:{name:seed.company.name},buyer:{name:seed.vendor.name},notes:''},
   lines:[{key:randomUUID(),transactionCodeId:input.accountingCodeId||seed.code.id,description:'Ledger fixture invoice',unit:'pcs',quantity:'1',unitPrice:documentAmount,vatRate:'0',...material}]});
  const invoice=await issueInvoiceDraft(db,orgId,actor.email,draft.id,draft.revision);
  return {...input,evidenceType:'INVOICE',evidenceNumber:invoice.invoiceNumber};
 }
 const {registerExpenseRequest}=require('../../backend/dist/services/expenseRequest');
 const expense=existingExpense||await db.$transaction(tx=>registerExpenseRequest(tx,orgId,actor.id,currentExpenseInput(seed,{clientKey:randomUUID(),partnerOrgId:seed.vendor.id,requestDate:input.transactionDate,
  items:[{transactionCodeId:input.accountingCodeId||seed.code.id,currency,quantity:'1',unitPrice:documentAmount,vatRate:'0',details:{reference:'Ledger fixture expense'},...material}]})));
 return {...input,evidenceType:'EXPENSE',evidenceNumber:'',expenseItems:[{itemId:expense.items[0].id,amount:input.amount}]};
}
