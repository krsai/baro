import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import {formatNumericValue,isNumericColumn} from '../utils/numericPresentation.mjs';
import SearchInput from './SearchInput';
import ListDetailDialog from './ListDetailDialog';
import ListPagination from './ListPagination';
import TableStatusRow from './TableStatusRow';
import RecordDetails from './RecordDetails';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Box,Button,Checkbox,IconButton,Tooltip,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,Typography} from '@mui/material';
import {EXPENSE_LOOKUP_TEXT} from '../constants/expenseLookup';
import {normalizeLookupText} from '../utils/expenseLookup.mjs';
import {advanceFromDialog} from '../utils/formFocus.mjs';
import {keyboardAction} from '../utils/keyboardPolicy.mjs';
import {RecordPreviewRow} from './RecordInteraction';
import useKeyboardNavigation from '../hooks/useKeyboardNavigation';
import {ui} from '../theme/ui';
const singleHelp={ko:'클릭·방향키: 미리보기 · 선택 버튼/더블클릭/Enter: 선택',en:'Click/arrows: preview · Select button/double-click/Enter: select',vi:'Nhấp/phím mũi tên: xem trước · Nút Chọn/nhấp đúp/Enter: chọn'};
const multipleHelp={ko:'\uBCF5\uC218 \uC120\uD0DD \u00B7 Space: \uC120\uD0DD/\uD574\uC81C \u00B7 Enter: \uCD5C\uC885 \uD655\uC778',en:'Multiple selection \u00B7 Space: select/unselect \u00B7 Enter: confirm',vi:'Ch\u1ecdn nhi\u1ec1u \u00B7 Space: ch\u1ecdn/b\u1ecf ch\u1ecdn \u00B7 Enter: x\u00e1c nh\u1eadn'};
const applyLabel={ko:'적용',en:'Apply',vi:'Áp dụng'};
const selectedText={ko:{only:'선택한 항목만 보기',all:'전체 목록 보기'},en:{only:'Show selected items',all:'Show all items'},vi:{only:'Chỉ xem mục đã chọn',all:'Xem tất cả'}};
const paging={ko:{previous:'이전',next:'다음'},en:{previous:'Previous',next:'Next'},vi:{previous:'Trước',next:'Tiếp'}};
export default function LookupSearchDialog({open,onClose,title,titleActions,onNew,newLabel,newDisabled=false,dialogHeight,query,onQueryChange,options=[],columns=[],getSearchText,filterOptions,getOptionKey=row=>row.id,onSelect,languageCode,details,renderDetails,previewDetails=false,highlightedKey,onHighlight,confirmLabel,onConfirm,confirmDisabled=false,multiple=false,selected=[],getOptionDisabled=()=>false,loading=false,feedback,searchInputRef,searchLabel,searchInputProps,tableMinWidth,searchTools,maxWidth,getOptionGroups,compareOptionGroups,compareOptions}){
 useKeyboardNavigation();
 const dialogRef=useRef(null),moveRowFocus=useRef(false),previewedKey=useRef(null);
 const [showSelected,setShowSelected]=useState(false),[selectedQuery,setSelectedQuery]=useState('');
 useEffect(()=>{setShowSelected(false);setSelectedQuery('');},[open]);
 const selectionView=multiple&&showSelected,searchQuery=selectionView?selectedQuery:query;
 const t=EXPENSE_LOOKUP_TEXT[languageCode]||EXPENSE_LOOKUP_TEXT.en,p=paging[languageCode]||paging.en;
 const [helpOpen,setHelpOpen]=useState(false);
 useEffect(()=>setHelpOpen(false),[open]);
 const help=multiple?(multipleHelp[languageCode]||multipleHelp.en):(singleHelp[languageCode]||singleHelp.en);
 const [page,setPage]=useState(0);useEffect(()=>setPage(0),[searchQuery,selectionView,open,options.length]);
 const [group,setGroup]=useState('');
 useEffect(()=>setGroup(''),[open]);
 const candidates=selectionView?selected:options;
 const matching=filterOptions?filterOptions(candidates,searchQuery):candidates.filter(row=>normalizeLookupText(getSearchText?getSearchText(row):columns.map(column=>column.value(row)).join(' ')).includes(normalizeLookupText(searchQuery)));
 const groups=new Map();
 if(getOptionGroups)matching.forEach(row=>getOptionGroups(row).forEach(item=>{const entry=groups.get(item.key);groups.set(item.key,{...item,count:(entry?.count||0)+1});}));
 const selectedGroup=groups.has(group)?group:'';
 const grouped=selectedGroup?matching.filter(row=>getOptionGroups(row).some(item=>item.key===selectedGroup)):matching;
 const filtered=compareOptions?[...grouped].sort((a,b)=>compareOptions(a,b,selectedGroup)):grouped;
 const pages=Math.max(1,Math.ceil(filtered.length/20)),current=Math.min(page,pages-1);
 const [activeKey,setActiveKey]=useState(null),tableRef=useRef(null);
 useEffect(()=>{setActiveKey(null);previewedKey.current=null;},[searchQuery,selectionView,open,group]);
 const hasDetails=Boolean(details)||Boolean(renderDetails)||previewDetails;
 const visibleRows=getOptionGroups?filtered:filtered.slice(current*20,current*20+20);
 const previewRow=visibleRows.find(row=>getOptionKey(row)===(activeKey??highlightedKey))||visibleRows[0];
 const preview=details||(open&&previewRow&&!loading?(renderDetails?renderDetails(previewRow):hasDetails?<RecordDetails fields={columns.map(column=>({key:column.key,label:column.label,value:column.value(previewRow)}))}/>:null):null);
 const cursor=visibleRows.findIndex(row=>getOptionKey(row)===(activeKey??highlightedKey));
 const highlight=row=>{const key=getOptionKey(row);setActiveKey(key);if(previewedKey.current!==key){previewedKey.current=key;onHighlight?.(row);}};
 const changePage=next=>{setPage(next);const first=filtered[next*20];if(first)highlight(first);else setActiveKey(null);};
 const confirmRow=visibleRows.find(row=>getOptionKey(row)===(activeKey??highlightedKey))||(filtered.length===1?filtered[0]:null);
 const select=row=>{
  if(!row||loading||confirmDisabled&&!multiple||getOptionDisabled(row))return;
  const removing=selectionView&&selected.some(item=>getOptionKey(item)===getOptionKey(row));
  const keepFocus=removing&&tableRef.current?.contains(document.activeElement);
  if(keepFocus){const index=visibleRows.findIndex(item=>getOptionKey(item)===getOptionKey(row)),next=visibleRows[index+1]||visibleRows[index-1];if(next)highlight(next);else setActiveKey(null);}
  if(!multiple)advanceFromDialog(dialogRef.current);
  onSelect(row);
  if(keepFocus)requestAnimationFrame(()=>{if(dialogRef.current?.isConnected)(tableRef.current?.querySelector('[data-lookup-active="true"]')||dialogRef.current.querySelector('[data-record-search] input'))?.focus({preventScroll:true});});
 };
 const confirm=()=>{if(multiple&&onConfirm&&!loading&&!confirmDisabled){advanceFromDialog(dialogRef.current);onConfirm();}};
 const keyboard=event=>{
  // Native row buttons and checkbox Space own their action. In a multiple
  // lookup, Enter confirms the whole draft instead of toggling one row.
  if(!event.currentTarget.contains(event.target)||event.target.closest('button,a[href]'))return;
  const checkbox=event.target.matches('input[type="checkbox"][data-lookup-selection]'),row=event.target.closest('tbody tr');
  if(row&&event.target!==row&&!checkbox)return;
  if(checkbox&&!multiple)return;
  const action=keyboardAction(event,multiple?'lookup-multiple-results':'lookup-results');
  if(row?.getAttribute('aria-disabled')==='true'&&['confirm','toggle-option'].includes(action)){event.preventDefault();event.stopPropagation();return;}
  if(['next-option','previous-option'].includes(action)&&visibleRows.length){event.preventDefault();event.stopPropagation();moveRowFocus.current=multiple||Boolean(row);const anchor=cursor<0?(action==='next-option'?visibleRows[0]:visibleRows.at(-1)):visibleRows[cursor];const anchorIndex=filtered.findIndex(item=>getOptionKey(item)===getOptionKey(anchor));const index=cursor<0?anchorIndex:Math.max(0,Math.min(filtered.length-1,anchorIndex+(action==='next-option'?1:-1)));highlight(filtered[index]);if(!getOptionGroups)setPage(Math.floor(index/20));}
  else if(action==='toggle-option'&&row&&!checkbox){event.preventDefault();event.stopPropagation();if(!event.repeat)select(cursor>=0?visibleRows[cursor]:null);}
  else if(action==='confirm'){event.preventDefault();event.stopPropagation();if(!event.repeat){if(multiple)confirm();else select(confirmRow);}}
 };
 useLayoutEffect(()=>{const row=tableRef.current?.querySelector('[data-lookup-active="true"]');row?.scrollIntoView({block:'nearest'});if(moveRowFocus.current){moveRowFocus.current=false;row?.focus({preventScroll:true});}},[activeKey,current]);
 const selectionCell=row=><TableCell><Checkbox size="small" slotProps={{input:{'data-lookup-selection':'true','aria-label':columns.map(column=>column.value(row)).filter(value=>typeof value==='string'||typeof value==='number').join(' · ')}}} checked={selected.some(item=>getOptionKey(item)===getOptionKey(row))} disabled={getOptionDisabled(row)} onChange={()=>select(row)}/></TableCell>;
 return <ListDetailDialog onNew={onNew} newLabel={newLabel} newDisabled={newDisabled} sx={dialogHeight?{"--lookup-dialog-height":`${dialogHeight}px`}:undefined} slotProps={dialogHeight?{paper:{sx:{height:dialogHeight}}}:undefined} languageCode={languageCode} data-lookup-dialog="true" data-selection-mode={multiple?"multiple":"single"} open={open} onClose={onClose} title={<Box component="span" sx={{display:'inline-flex',alignItems:'center',gap:.5}}>{title}<Tooltip title={help} open={helpOpen} onOpen={()=>setHelpOpen(true)} onClose={()=>setHelpOpen(false)} enterTouchDelay={0}><IconButton size="small" aria-label={help} onClick={()=>setHelpOpen(value=>!value)}><InfoOutlinedIcon fontSize="small"/></IconButton></Tooltip></Box>} titleActions={titleActions} aria-label={title} maxWidth={maxWidth||false} paperRef={dialogRef} search={<SearchInput sx={{width:'100%'}} inputRef={searchInputRef} onFocus={event=>event.target.select()} fullWidth size="small" label={searchLabel||t.keyword} inputProps={searchInputProps} value={searchQuery} onChange={event=>selectionView?setSelectedQuery(event.target.value):onQueryChange(event.target.value)} onKeyDown={keyboard}/>} tools={searchTools} listProps={{sx:{height:{md:'100%'}}}} list={<Box sx={{height:{md:'100%'},gridTemplateRows:{md:'minmax(0,1fr)'},display:'grid',gridTemplateColumns:getOptionGroups?{xs:'minmax(0,1fr)',sm:'200px minmax(0,1fr)'}:'minmax(0,1fr)',gap:2,minWidth:0}}>{getOptionGroups&&<Stack component="nav" aria-label={({ko:'분류',en:'Category',vi:'Phân loại'})[languageCode]||'Category'} spacing={.5} sx={{maxHeight:{xs:140,sm:ui.dialog.paneMaxHeight},overflowY:'auto',borderRight:{sm:1},borderColor:'divider',pr:1}}><Typography variant="subtitle2">{({ko:'분류',en:'Category',vi:'Phân loại'})[languageCode]||'Category'}</Typography>{[{key:'',label:({ko:'전체',en:'All',vi:'Tất cả'})[languageCode]||'All',count:matching.length},...[...groups.values()].sort(compareOptionGroups||(()=>0))].map(item=><Button key={item.key} aria-pressed={selectedGroup===item.key} variant={selectedGroup===item.key?'contained':'text'} sx={{justifyContent:'space-between',textAlign:'left'}} onClick={()=>setGroup(item.key)}><span>{item.label}</span><span>{formatNumericValue(item.count)}</span></Button>)}</Stack>}<Stack spacing={1} sx={{minWidth:0,minHeight:0,height:{md:'100%'},'& > :not(.MuiTableContainer-root)':{flexShrink:0}}}>{multiple&&<Button data-lookup-selected-only aria-pressed={selectionView} onClick={()=>{setShowSelected(value=>!value);setPage(0);setGroup('');}}>{(selectedText[languageCode]||selectedText.en)[selectionView?'all':'only']} ({selected.length})</Button>}{multiple&&<Typography variant="caption" color="text.secondary" role="status" aria-live="polite">{selected.length}</Typography>}<TableContainer ref={tableRef} onKeyDown={keyboard} sx={{height:{md:0},flex:{md:'1 1 0'},maxHeight:{xs:ui.dialog.paneMaxHeight,md:'none'},border:1,borderColor:'divider',borderRadius:1}}><Table data-multiple-selection={multiple||undefined} data-table-kind="lookup" data-table-layout="fixed" size="small" stickyHeader sx={{minWidth:tableMinWidth,tableLayout:"fixed",...(multiple?{"& th:first-child, & td:first-child":{width:64,textAlign:"center",boxShadow:"none !important"}}:{})}}><TableHead><TableRow>{multiple&&<TableCell sx={{width:64}}>{t.select}</TableCell>}{columns.map(column=><TableCell key={column.key} align={isNumericColumn(column)?'right':column.align||'left'} sx={{width:column.width,whiteSpace:'nowrap'}}>{column.label}</TableCell>)}</TableRow></TableHead><TableBody>
   {visibleRows.map(row=><RecordPreviewRow interactionRole={multiple?'lookup-multiple':'lookup-single'} disabled={loading||getOptionDisabled(row)} aria-selected={multiple?selected.some(item=>getOptionKey(item)===getOptionKey(row)):getOptionKey(row)===(activeKey??highlightedKey)} key={getOptionKey(row)} hover onPreview={()=>highlight(row)} onConfirm={()=>select(row)} data-lookup-active={getOptionKey(row)===(activeKey??highlightedKey)} selected={multiple?selected.some(item=>getOptionKey(item)===getOptionKey(row)):getOptionKey(row)===(activeKey??highlightedKey)}>{multiple&&selectionCell(row)}{columns.map(column=><TableCell key={column.key} align={isNumericColumn(column)?'right':column.align||'left'} sx={{overflowWrap:'anywhere'}}>{column.render?column.render(row):isNumericColumn(column)?formatNumericValue(column.value(row)):column.value(row)??'\u2014'}</TableCell>)}</RecordPreviewRow>)}
   {(feedback||!filtered.length)&&<TableStatusRow colSpan={columns.length+(multiple?1:0)} languageCode={languageCode} state={loading?"loading":feedback?"idle":"empty"} message={loading?undefined:feedback}/>}
   </TableBody></Table></TableContainer><>{getOptionGroups?<Typography variant="caption">{filtered.length}</Typography>:<ListPagination languageCode={languageCode} inset={false} onPrevious={()=>changePage(current-1)} onNext={()=>changePage(current+1)} previousDisabled={current===0} nextDisabled={current+1>=pages} previousLabel={p.previous} nextLabel={p.next} leading={<Typography variant="caption" sx={{mr:'auto'}}>{filtered.length}</Typography>}><Typography variant="caption">{current+1} / {pages}</Typography></ListPagination>}</></Stack></Box>} detail={hasDetails?<Box data-lookup-preview sx={{minWidth:0}}>{preview}</Box>:null}  actions={multiple?(onConfirm&&<Button variant="contained" disabled={loading||confirmDisabled} onClick={event=>{if(event.detail<=1)confirm();}}>{confirmLabel||applyLabel[languageCode]||applyLabel.en}</Button>):<Button variant="contained" disabled={loading||confirmDisabled||!confirmRow||getOptionDisabled(confirmRow)} onClick={event=>{if(event.detail<=1)select(confirmRow);}}>{confirmLabel||t.select}</Button>}/>;
}
