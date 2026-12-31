import {PageResultTable} from './ResultViewport';
import {useShippingColumns} from './ShippingColumnControls';
import useListColumns from './useListColumns';
import {shippingListFinancialText} from '../constants/shippingListFinancials';
import {formatShippingCharge} from '../utils/shippingChargeTotals.mjs';
import React from 'react';
import ShippingTradeDirection from './ShippingTradeDirection';
import {shippingTradeDirectionText} from '../utils/shippingTradeDirection.mjs';
import {IconButton,MenuItem,Paper,Stack,Table,TableCell,TableHead,TableRow,TableSortLabel,TextField,Tooltip,Typography} from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import ImportExportIcon from '@mui/icons-material/ImportExport';
import AppPageContainer from './AppPageContainer';
import SearchPanel from './SearchPanel';
import SearchInput from './SearchInput';
import ListPagination from './ListPagination';
import TableStatusRow from './TableStatusRow';
import StatusLabel from './StatusLabel';
import {TableActionsCell,TableActionsHeader} from './TableActions';
import {RecordInteractionScope,RecordRow,RecordOpenButton,RecordText} from './RecordInteraction';
import {shippingListCargo,shippingListCargoText} from '../utils/shippingListCargo.mjs';
import {shippingModeLabel,shippingRequestDate,shippingEndpointLabel} from '../utils/shippingPresentation';
import {shippingState} from '../utils/shippingState.mjs';
import {shippingText,shippingStatusTone} from '../constants/shippingRequests';
import {shippingOperationText} from '../constants/shippingOperations';
import {freightWorkflowText} from '../constants/freightWorkflow';
import {jobText} from '../constants/freightJobs';
import {formatPageTitle} from '../utils/pageNaming.mjs';

const statuses=['PENDING','ACCEPTED','REJECTED','BOOKED','IN_TRANSIT','ARRIVED','DELIVERED','CANCELLED'];
const widths={direction:44,status:90,srDate:112,number:104,mode:84,cargoSummary:180,counterparty:180,origin:200,destination:200,sales:150,purchase:150,profit:150,marginPercent:120,actions:120};
const financialKeys=['sales','purchase','profit','marginPercent'];
const financialValue=(total,key)=>`${total.currencyCode} ${key==='marginPercent'?(total[key]==null?'\u2014':total[key]+'%'):formatShippingCharge(total[key])}`;

// One page and action contract for both audiences. Controllers supply only the
// authorized projection and callbacks; customer access never fetches owner data.
export default function ShippingListPage({languageCode,list,title,titleActions,children,...props}){
 const t={...(jobText[languageCode]||jobText.en),...(shippingText[languageCode]||shippingText.en)};
 const customer=list?.customerView;
 const available=Object.fromEntries(Object.entries(widths).filter(([key])=>key!=='actions'&&(!customer||!financialKeys.includes(key))));
 const layout=useListColumns(list&&(customer?'customer-shipping':'shipping'),available,'number',languageCode);
 const labels={...t,...(shippingListFinancialText[languageCode]||shippingListFinancialText.en),
  direction:(shippingTradeDirectionText[languageCode]||shippingTradeDirectionText.en).title,
  cargoSummary:(shippingListCargoText[languageCode]||shippingListCargoText.en).cargo,counterparty:t[customer?'forwarder':'customer']};
 return <AppPageContainer {...props} title={title??formatPageTitle(t.title,'list',languageCode)} titleActions={titleActions}>
  <Stack spacing={2}>{list&&<ShippingList key={layout.key} labels={labels} layout={layout} languageCode={languageCode} {...list}/>}{children}</Stack>
 </AppPageContainer>;
}

function deliveryReference(row){
 const data=row.data||{},work=data.workDetails||{};
 const refs=(work.courierRefs??data.courierRefs??[]).map(r=>[r.carrier,r.trackingNumber].filter(Boolean).join(' '));
 const values=(row.mode==='ROAD'?(work.dispatchRows||[]).map(r=>r.plate):refs).filter(Boolean);
 return values.length?<span data-truncate-text title={values.join(', ')}>{values[0]}{values.length>1?' +'+(values.length-1):''}</span>:null;
}
function ShippingList({labels,layout,languageCode,rows,total,offset,onOffset,sort,sortDirection,onSortMode,search,source,status,onQuery,onReset,loading,busy,error,onRetry,onOpen,onPreview,onRemove,canDelete,name,companyCountry,customerView=false}){
 const t={...(jobText[languageCode]||jobText.en),...(shippingText[languageCode]||shippingText.en)},w=freightWorkflowText[languageCode]||freightWorkflowText.en,op=shippingOperationText[languageCode]||shippingOperationText.en;
 const financialText=shippingListFinancialText[languageCode]||shippingListFinancialText.en;
 const editor=useShippingColumns(layout,languageCode);
 const editing=Boolean(editor.draft);
 const items=editor.draft?.items||layout.visible;
 const columnWidths=Object.fromEntries(items.map(({id,width})=>[id,editing?Math.max(80,width):width]));
 const tableWidth=Object.values(columnWidths).reduce((sum,width)=>sum+width,widths.actions);
 const hasDetails=typeof onPreview==='function';
 return <>
  <SearchPanel onReset={onReset} controls={<>
   <TextField select size="small" label={w.source} value={source} onChange={event=>onQuery('source',event.target.value)}>{['','CUSTOMER','FORWARDER'].map(key=><MenuItem key={key} value={key}>{key?w[key]:w.all}</MenuItem>)}</TextField>
   <TextField select size="small" label={t.status} value={status} onChange={event=>onQuery('status',event.target.value)}>{['',...statuses].map(key=><MenuItem key={key} value={key}>{key?t[key]:w.all}</MenuItem>)}</TextField>
  </>} search={<SearchInput placeholder={t.search} inputProps={{'aria-label':t.search}} value={search} onChange={event=>onQuery('search',event.target.value)}/>}/>
  <Paper variant="outlined" sx={{width:'100%',minWidth:0,overflow:'hidden',borderRadius:2}}>{editor.toolbar}<PageResultTable>
   <Table data-table-kind="records" data-table-layout="fixed" data-shipping-list size="small" sx={{tableLayout:'fixed',minWidth:tableWidth,width:'100%', '& th[data-drop]':{boxShadow:'inset 0 -3px var(--color-primary, #1976d2)',backgroundColor:'action.selected'}}}>
    <TableHead><TableRow>{items.map((item,index)=>{
     const key=item.id;
     if(editing)return <TableCell key={key} data-column={key} data-drop={editor.drop===key||undefined} sx={{position:'relative',width:columnWidths[key],px:1}}>
      {editor.header(item,labels[key],index,key===layout.required)}
     </TableCell>;
     return <TableCell key={key} sx={{width:columnWidths[key],...(financialKeys.includes(key)?{textAlign:'right'}:{}),...(key==='direction'?{px:1,textAlign:'center'}:{})}} sortDirection={key==='mode'&&sort==='mode'?sortDirection:false}>
     {financialKeys.includes(key)?<Tooltip title={financialText.basis}><span>{financialText[key]}</span></Tooltip>:key==='direction'?<Tooltip title={(shippingTradeDirectionText[languageCode]||shippingTradeDirectionText.en).title}><ImportExportIcon fontSize="small" titleAccess={(shippingTradeDirectionText[languageCode]||shippingTradeDirectionText.en).title}/></Tooltip>:key==='cargoSummary'?(shippingListCargoText[languageCode]||shippingListCargoText.en).cargo:key==='counterparty'?t[customerView?'forwarder':'customer']:key==='mode'?<TableSortLabel sx={{whiteSpace:'normal','& .MuiTableSortLabel-icon':{mx:0}}} active={sort==='mode'} direction={sort==='mode'?sortDirection:'asc'} onClick={onSortMode}>{t.mode}</TableSortLabel>:t[key]}
    </TableCell>;
    })}
    <TableActionsHeader languageCode={languageCode} headerAction={editor.button} sx={{width:widths.actions,whiteSpace:'nowrap',position:'sticky',right:0,zIndex:3}}/>
    </TableRow></TableHead>
    <RecordInteractionScope>{rows.map(row=><RecordRow key={row.id} recordKey={row.id} hover openPresentation={hasDetails?'page':'modal'} openLabel={hasDetails?op.viewWaybill:op.viewSr} data-shipping-row={row.id} data-cancelled={row.status==='CANCELLED'||row.receiptStatus==='CANCELLED'} disabled={editing||loading||busy} onOpen={()=>onOpen(row.id)}>
     {layout.cells({
      direction:<TableCell align="center" sx={{px:1}}><ShippingTradeDirection job={row} companyCountry={companyCountry} languageCode={languageCode} iconOnly/></TableCell>,
      status:<TableCell><Stack spacing={.5} alignItems="flex-start"><StatusLabel label={t[shippingState(row)]} tone={shippingStatusTone(shippingState(row))}/>{row.scopeChanged&&<Typography variant="caption" color="primary.main">{op.scopeUpdated}</Typography>}</Stack></TableCell>,
      srDate:<TableCell sx={{whiteSpace:'nowrap'}}>{shippingRequestDate(row)}</TableCell>,
      number:<TableCell><RecordText title={row.number}>{String(row.number||'').match(/\d+$/)?.[0]||row.number}</RecordText></TableCell>,
      mode:<TableCell sx={{whiteSpace:'nowrap'}}>{shippingModeLabel(row,languageCode)}</TableCell>,
      cargoSummary:<TableCell><span data-truncate-text title={shippingListCargo(row,languageCode)}>{shippingListCargo(row,languageCode)}</span>{deliveryReference(row)}</TableCell>,
      counterparty:<TableCell><span data-truncate-text title={customerView?row.company:name(row.data?.customer)}>{customerView?row.company:name(row.data?.customer)}</span>{row.data?.generalCustomer&&<Typography variant="caption" component="span" data-truncate-text title={[row.data.actualRequesterName,row.data.actualRequesterPhone].filter(Boolean).join(' · ')}>{[row.data.actualRequesterName,row.data.actualRequesterPhone].filter(Boolean).join(' · ')}</Typography>}</TableCell>,
      ...Object.fromEntries(['origin','destination'].map(key=>[key,<TableCell key={key}><span data-truncate-text title={row.data?.[key]||''}>{shippingEndpointLabel(row,key)}</span></TableCell>])),
      ...(!customerView&&Object.fromEntries(financialKeys.map(key=>[key,<TableCell key={key} align="right" data-shipping-financial={key} sx={{fontVariantNumeric:'tabular-nums',whiteSpace:'nowrap'}}>{row.financialSummary?.incomplete?<Typography variant="caption" color="text.secondary">{financialText.incomplete}</Typography>:row.financialSummary?.totals?.length?<Stack spacing={.25}>{row.financialSummary.totals.map(total=><Typography key={total.currencyCode} component="span" variant="body2" noWrap title={financialValue(total,key)} color={['profit','marginPercent'].includes(key)&&String(total[key]).startsWith('-')?'error.main':undefined}>{financialValue(total,key)}</Typography>)}</Stack>:'\u2014'}</TableCell>]))),
     },false,items)}
     <TableActionsCell languageCode={languageCode} showOpen={hasDetails} previewAction={<RecordOpenButton iconOnly openPresentation="modal" color="primary" disabled={editing||loading||busy} aria-label={op.viewSr+' · '+row.number} onOpen={()=>hasDetails?onPreview(row.id):onOpen(row.id)}/>}>
      <Tooltip title={t.deleteUnused}><span><IconButton color="error" size="small" disabled={editing||busy||loading||!canDelete(row)} aria-label={t.deleteUnused+' '+row.number} onClick={()=>onRemove(row)}><DeleteOutlineIcon fontSize="small"/></IconButton></span></Tooltip>
     </TableActionsCell>
    </RecordRow>)}{(loading||error||!rows.length)&&<TableStatusRow colSpan={items.length+1} languageCode={languageCode} loading={loading} error={Boolean(error)} onRetry={onRetry}/>}</RecordInteractionScope>
   </Table>
  </PageResultTable><ListPagination languageCode={languageCode} onPrevious={()=>onOffset(offset-50)} onNext={()=>onOffset(offset+50)} previousDisabled={!offset||loading} nextDisabled={offset+50>=total||loading} previousLabel={t.previous} nextLabel={t.next}/></Paper>
 </>;
}
