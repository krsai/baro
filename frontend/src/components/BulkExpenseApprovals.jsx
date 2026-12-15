import React,{forwardRef,useImperativeHandle,useRef,useState} from 'react';
import {Box,Button} from '@mui/material';
import ExpenseApprovalSettings from './ExpenseApprovalSettings';
import {expenseLinePayload} from '../utils/expenseRequest.mjs';
import {expenseHeaderActions} from '../constants/expenseHeaderActions';

export default forwardRef(function BulkExpenseApprovals({items,payees,orgId,languageCode,disabled,onChange,selections={}},ref){
 const refs=useRef({}),scope=useRef(orgId);scope.current=orgId;
 const [busy,setBusy]=useState(false);
 const t=expenseHeaderActions[languageCode]||expenseHeaderActions.en;
 const prepare=async()=>{
  const company=orgId,result={};setBusy(true);
  try{
   for(const line of items){
    const selected=await refs.current[line.key]?.prepare();
    if(!selected||scope.current!==company)return null;
    result[line.key]=selected;
   }
   onChange(result);return result;
  }finally{setBusy(false);}
 };
 useImperativeHandle(ref,()=>({prepare}));
 return <><Button variant="outlined" disabled={disabled||busy||!items.length} onClick={prepare}>{t.approval} ({items.length})</Button><Box sx={{display:'none'}}>{items.map(line=><ExpenseApprovalSettings key={orgId+':'+line.key} ref={value=>{refs.current[line.key]=value;}} orgId={orgId} languageCode={languageCode} documentLabel={payees.find(row=>row.id===line.payeeKey)?.name} items={[expenseLinePayload(line)]} value={selections[line.key]||null} onChange={()=>{}} disabled={disabled}/>)}</Box></>;
});
