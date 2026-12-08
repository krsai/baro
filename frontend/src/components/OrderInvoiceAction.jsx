import React from 'react';
import {Box,IconButton,Tooltip} from '@mui/material';
import {orderInvoiceNavigationText} from '../constants/rowActions';

export default function OrderInvoiceAction({order,orgId,canAccess,languageCode,onView,onCreate}){
 const issued=Number(order.issuedInvoiceCount)>0;
 const create=!issued&&!order.invoiceManagementExcluded&&Number(order.sellerOrgId)===Number(orgId);
 const text=orderInvoiceNavigationText[languageCode]||orderInvoiceNavigationText.en;
 const label=create?text.create:text.view;
 const disabled=!canAccess||Boolean(order.invoiceManagementExcluded)||!issued&&!create;
 return <Tooltip title={label}><span><IconButton size="small" aria-label={label} disabled={disabled} sx={{'&.Mui-disabled':{filter:'grayscale(1)',opacity:0.38}}} onClick={event=>{event.stopPropagation();if(issued)onView(order.id);else onCreate('/invoices/new/order/'+encodeURIComponent(order.id));}}>
  <Box component="span" aria-hidden="true" sx={{position:'relative',display:'inline-flex'}}>🧾{create&&<Box component="span" sx={{position:'absolute',right:-4,bottom:-3,width:12,height:12,borderRadius:'50%',bgcolor:'background.paper',color:'primary.main',fontSize:13,fontWeight:700,lineHeight:'12px',textAlign:'center'}}>+</Box>}</Box>
 </IconButton></span></Tooltip>;
}
