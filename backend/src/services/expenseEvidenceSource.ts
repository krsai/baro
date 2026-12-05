import {loadExpenseEditorSource,expenseEditorRevision} from './expenseRequestEditor';
import {legacyExpenseNumber} from './documentNumber';
import {ExpenseEvidenceContext} from './expenseEvidenceNaming';
import {createHttpError} from '../utils/http';
import {expenseApplicationDate} from './expensePayee';

export async function expenseEvidenceSource(db:any,orgId:number,context:ExpenseEvidenceContext,input:any){
 const source=await loadExpenseEditorSource(db,orgId,context.sourceKind,context.sourceId);
 if(input.revision!==expenseEditorRevision(source)||source.document&&input.version!==source.document.version)throw createHttpError(409,'EXPENSE_REQUEST_CHANGED');
 context.requestDate=source.document?.requestDate||source.costs[0]?.transactionDate||expenseApplicationDate();
 return source.document?source.document.managementNumber||legacyExpenseNumber(source.document.id):undefined;
}
