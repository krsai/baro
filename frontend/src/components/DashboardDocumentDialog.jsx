import Dialog,{DashboardDialogClose} from './DashboardDialog';
import {DashboardDocumentActionsProvider} from '../context/DashboardDocumentContext';
import OpenInNew from '@mui/icons-material/OpenInNew';
import React,{Suspense,useCallback} from 'react';
import {Routes,Route,UNSAFE_RouteContext} from 'react-router-dom';
import {Box,CircularProgress,DialogContent,IconButton,Stack,Tooltip} from '@mui/material';
import {AppActionsScope,useAppActions} from '../context/AppContext';
import {PageNamingProvider} from '../context/PageNamingContext';
import {useAuth} from '../context/AuthContext';
import {canAccessPath} from '../utils/accessControl';
import DashboardDocumentBoundary from './DashboardDocumentBoundary';
import {reloadAfterConfirmation} from '../utils/confirmedReload.mjs';
// Load source editors with the dashboard, before a later deployment can remove
// files that an already-open dashboard has not downloaded yet.
import Order from '../pages/App/Order';
import Employee from '../pages/App/Employee';
import Partners from '../pages/App/TradePartners';
import Ledger from '../pages/App/BankLedgerEntry';
import Expense from '../pages/App/TransactionRequestEntry';
import Invoice from '../pages/App/invoice/InvoiceWorkspace';
const TEXT={ko:{title:'원본 상세',move:'원래 화면으로 이동'},en:{title:'Source details',move:'Open full page'},vi:{title:'Chi tiết bản gốc',move:'Mở trang đầy đủ'}};
// A dialog renders an absolute source route while /dashboard remains mounted.
// Reset only matched route ancestry; keep the real router, auth and app scopes.
const DOCUMENT_ROUTE_CONTEXT={outlet:null,matches:[],isDataRoute:false};
export default function DashboardDocumentDialog({row,languageCode,onClose,onNavigate}){
 const actions=useAppActions(),auth=useAuth(),t=TEXT[languageCode]||TEXT.en;
 const close=useCallback(async()=>{if(await actions.confirmDiscardUnsavedChanges())onClose();},[actions,onClose]);
 const navigate=useCallback(async(path,options)=>{if(options?.skipUnsavedChangesCheck){onClose();return;}if(!await actions.confirmDiscardUnsavedChanges())return;if(['/bank-ledger','/outsourcing-record','/invoices'].includes(path)){onClose();return;}onClose();onNavigate(path,{...options,skipUnsavedChangesCheck:true});},[actions,onClose,onNavigate]);
 const openPage=async()=>{if(await actions.confirmDiscardUnsavedChanges()){onClose();onNavigate(row.path,{skipUnsavedChangesCheck:true});}};
 const headerActions=<Stack direction="row" alignItems="center" spacing={.5} data-dashboard-document-actions><Tooltip title={t.move}><span><IconButton size="small" aria-label={t.move} onClick={openPage}><OpenInNew fontSize="small"/></IconButton></span></Tooltip><DashboardDialogClose languageCode={languageCode} onClose={close}/></Stack>;
 if(!row||!canAccessPath(row.path,auth))return null;
 return <Dialog open embeddedHeader languageCode={languageCode} aria-label={t.title} onClose={close} fullWidth maxWidth="xl" slotProps={row.path.startsWith('/outsourcing-record/edit/')?{paper:{sx:{width:'100%',maxWidth:2080}}}:undefined}><DialogContent sx={{
  '& .app-page':{minHeight:0},
  '& .app-page > .app-page-layout':{px:0,pb:0,minHeight:0},
  '& .app-page-header':{pt:0,bgcolor:'background.paper'},
 }}><DashboardDocumentActionsProvider actions={headerActions}><PageNamingProvider path={row.path}><AppActionsScope navigateToPath={navigate}><DashboardDocumentBoundary key={row.path} languageCode={languageCode} actions={headerActions} onReload={async()=>{if(await actions.confirmDiscardUnsavedChanges())reloadAfterConfirmation();}}><Suspense fallback={<Box sx={{minHeight:120}}><Stack direction="row" justifyContent="flex-end">{headerActions}</Stack><CircularProgress size={24}/></Box>}><UNSAFE_RouteContext.Provider value={DOCUMENT_ROUTE_CONTEXT}><Routes location={row.path}><Route path="/order" element={<Order/>}/><Route path="/employee" element={<Employee/>}/><Route path="/customer" element={<Partners initialType="CUSTOMER"/>}/><Route path="/bank-ledger/edit/:entryId" element={<Ledger/>}/><Route path="/outsourcing-record/edit/:sourceKind/:sourceId" element={<Expense/>}/><Route path="/invoices/:invoiceId" element={<Invoice view="detail"/>}/></Routes></UNSAFE_RouteContext.Provider></Suspense></DashboardDocumentBoundary></AppActionsScope></PageNamingProvider></DashboardDocumentActionsProvider></DialogContent></Dialog>;
}
