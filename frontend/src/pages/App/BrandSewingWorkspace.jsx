import {PageResultTable} from '../../components/ResultViewport';
import useListColumns from '../../components/useListColumns';
import LocalizedTextField from '../../components/LocalizedTextField';
import {explainUserNotice} from '../../utils/userNotice';
import {isDefinitiveRequestError} from '../../utils/requestFailure.mjs';
import {TableActionsCell,TableActionsHeader} from '../../components/TableActions';
import {RecordInteractionScope, RecordRow, RecordOpenButton, RecordText} from '../../components/RecordInteraction';
import Dialog from '../../components/AppDialog';
import TableStatusRow from '../../components/TableStatusRow';
import StyleBoard from './style/StyleBoard';

import React,{useCallback,useEffect,useState} from 'react';
import {Box,Button,DialogActions,DialogContent,DialogTitle,LinearProgress,Paper,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,Typography} from '@mui/material';
import Alert from "../../components/AppNotice";
import {useLocation} from 'react-router-dom';
import AppPageContainer from '../../components/AppPageContainer';
import SearchPanel from '../../components/SearchPanel';
import SearchInput from '../../components/SearchInput';
import SaveButton from '../../components/SaveButton';
import {useAuth} from '../../context/AuthContext';
import {useLanguage} from '../../context/LanguageContext';
import {useAppActions} from '../../context/AppContext';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import useWorkspaceRefreshOnEvent from '../../hooks/useWorkspaceRefreshOnEvent';
import {requestJSON,buildQueryString} from '../../utils/apiClient';
import {emitWorkspaceDataChanged,WORKSPACE_DATA_TOPICS} from '../../utils/workspaceDataEvents';

export const brandSewingText={
 ko:{styles:'스타일',orders:'주문',progress:'현황판',progressRate:'진행률',add:'스타일 등록',edit:'스타일 상세',save:'저장',close:'닫기',retry:'다시 조회',search:'코드·이름·주문번호 검색',empty:'표시할 항목이 없습니다.',failed:'자료를 불러오지 못했습니다.',saveFailed:'저장하지 못했습니다. 입력 내용을 확인해 주세요.',conflict:'다른 곳에서 변경되었습니다. 입력을 보존했습니다. 다시 조회한 내용을 확인해 주세요.',uncertain:'저장 결과를 확인하지 못했습니다. 같은 내용으로 다시 저장해 확인하세요.',saved:'저장했습니다.',code:'스타일 코드',name:'스타일명',registrationDate:'등록일',designer:'디자이너',season:'시즌',order:'주문번호',manufacturer:'제조사',due:'납기',quantity:'주문 수량',produced:'완성품 / 주문',status:'상태',done:'완료',working:'생산 중',unassigned:'미배정',unknown:'확인 필요',color:'색상',sizes:'사이즈별 수량',daily:'일일 완성품',date:'작업일',link:'스타일 연결 확인 필요'},
 en:{styles:'Styles',orders:'Orders',progress:'Status Board',progressRate:'Progress',add:'Register style',edit:'style Details',save:'Save',close:'Close',retry:'Reload',search:'Search code, name or order',empty:'No items to display.',failed:'Unable to load data.',saveFailed:'Unable to save. Review your entries.',conflict:'The record changed. Your input is preserved. Reload and review.',uncertain:'The save result is unconfirmed. Retry with the same entries.',saved:'Saved.',code:'Style code',name:'Style name',registrationDate:'Registration date',designer:'Designer',season:'Season',order:'Order',manufacturer:'Manufacturer',due:'Due',quantity:'Order quantity',produced:'Finished / Order',status:'Status',done:'Completed',working:'In production',unassigned:'Unassigned',unknown:'Review required',color:'Color',sizes:'Quantities by size',daily:'Daily finished quantity',date:'Work date',link:'Review style link'},
 vi:{styles:'Mẫu',orders:'Đơn hàng',progress:'Bảng tình hình',progressRate:'Tiến độ',add:'Đăng ký mẫu',edit:'Chi tiết mẫu',save:'Lưu',close:'Đóng',retry:'Tải lại',search:'Tìm mã, tên hoặc đơn hàng',empty:'Không có dữ liệu.',failed:'Không thể tải dữ liệu.',saveFailed:'Không thể lưu. Kiểm tra nội dung.',conflict:'Dữ liệu đã thay đổi. Nội dung nhập được giữ lại. Tải lại để kiểm tra.',uncertain:'Chưa xác nhận kết quả lưu. Thử lại với cùng nội dung.',saved:'Đã lưu.',code:'Mã mẫu',name:'Tên mẫu',registrationDate:'Ngày đăng ký',designer:'Nhà thiết kế',season:'Mùa',order:'Đơn hàng',manufacturer:'Nhà sản xuất',due:'Hạn giao',quantity:'Số lượng đặt',produced:'Thành phẩm / Đặt hàng',status:'Trạng thái',done:'Hoàn thành',working:'Đang sản xuất',unassigned:'Chưa phân công',unknown:'Cần kiểm tra',color:'Màu',sizes:'Số lượng theo cỡ',daily:'Thành phẩm mỗi ngày',date:'Ngày làm',link:'Kiểm tra liên kết mẫu'},
};
const blank=()=>({code:'',name:'',registrationDate:new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}),designer:'',season:'',imageUrls:[]});
const qty=value=>value==null?'—':Number(value).toLocaleString('en-US');
export default function BrandSewingWorkspace({mode='styles'}){const {activeOrgId}=useAuth();return <Page key={activeOrgId+':'+mode} orgId={activeOrgId} mode={mode}/>;}
function Page({orgId,mode}){
 const {languageCode}=useLanguage(),t=brandSewingText[languageCode]||brandSewingText.en,{showNotification,confirmDiscardUnsavedChanges}=useAppActions(),location=useLocation();
 const [data,setData]=useState(null),[error,setError]=useState(false),[loading,setLoading]=useState(true),[search,setSearch]=useState(''),[reload,setReload]=useState(0),[selected,setSelected]=useState(null),[draft,setDraft]=useState(null),[baseline,setBaseline]=useState(''),[saving,setSaving]=useState(false),[saveError,setSaveError]=useState(''),[uncertain,setUncertain]=useState(false);
 const [noticeErrorCause,setNoticeErrorCause]=useState(null);
 const dirty=Boolean(draft)&&JSON.stringify(draft)!==baseline;useUnsavedChanges(dirty||uncertain);
 const url='/brand-sewing/'+mode+buildQueryString({orgId});
 useEffect(()=>{if(mode==='styles'){setLoading(false);return;}let live=true;const controller=new AbortController();setLoading(true);(setNoticeErrorCause(null), setError(false));requestJSON(url,{skipCache:true,signal:controller.signal}).then(result=>{if(!Array.isArray(result))throw new Error('INVALID_BRAND_RESPONSE');if(live)setData(result);}).catch(e=>{if(live&&e.name!=='AbortError')(setNoticeErrorCause(e), setError(true));}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;controller.abort();};},[url,reload,mode]);
 const refresh=useCallback(()=>setReload(value=>value+1),[]);
 useWorkspaceRefreshOnEvent({orgId,topics:[WORKSPACE_DATA_TOPICS.STYLES,WORKSPACE_DATA_TOPICS.ORDERS,WORKSPACE_DATA_TOPICS.ASSIGNMENT_BOARD],isBlocked:dirty||saving||uncertain,onRefresh:refresh});
 const edit=row=>{setSelected(row||null);const fields=row?{...blank(),...row.fields}:blank();setDraft(fields);setBaseline(JSON.stringify(fields));setSaveError('');setUncertain(false);};
 const close=async()=>{if(saving||uncertain)return;if(dirty&&!await confirmDiscardUnsavedChanges({path:location.pathname}))return;setDraft(null);setSelected(null);};
 const save=async()=>{if(saving)return;setSaving(true);setSaveError('');try{await requestJSON('/brand-sewing/styles'+(selected?'/'+selected.id:'')+buildQueryString({orgId}),{method:selected?'PUT':'POST',body:JSON.stringify({fields:draft,...(selected?{revision:selected.revision}:{})})});setDraft(null);setSelected(null);setUncertain(false);setReload(n=>n+1);emitWorkspaceDataChanged({orgId,topics:[WORKSPACE_DATA_TOPICS.STYLES]});showNotification(t.saved,'success');}catch(e){const unknown=!isDefinitiveRequestError(e);setUncertain(unknown);setSaveError(explainUserNotice(e, unknown?t.uncertain:e.status===409?t.conflict:t.saveFailed, languageCode));}finally{setSaving(false);}};
 const rows=(data||[]).filter(row=>JSON.stringify(mode==='styles'?[row.fields.code,row.fields.name,row.fields.designer,row.fields.season]:{orderNumber:row.orderNumber,manufacturer:row.manufacturer,items:row.items}).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
 const orders=mode==='orders';
 const layout=useListColumns(orders&&'brand-orders',{order:140,manufacturer:200,due:120,quantity:112,name:220},'order',languageCode);
 const status=row=>row.isCompleted?t.done:row.isAssigned===false?t.unassigned:row.progressPercent==null?t.unknown:row.progressPercent>0?t.working:t.unassigned;
 const manufacturer=row=>row.manufacturer?.[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'name']||row.manufacturer?.name||'—';
 const columns=orders?layout.visible:['status','order','manufacturer','due','produced','progressRate'].map(id=>({id}));
 const renderCells=row=>{
  const common={
   order:<TableCell><RecordText>{row.orderNumber}</RecordText></TableCell>,
   manufacturer:<TableCell>{manufacturer(row)}</TableCell>,
   due:<TableCell>{row.dueDate||'?'}</TableCell>,
  };
  if(orders)return layout.cells({
   ...common,
   quantity:<TableCell align="right">{qty(row.totalQuantity)}</TableCell>,
   name:<TableCell sx={{overflowWrap:'anywhere'}}>{[...new Set(row.items.map(item=>item.linkVerified?item.code||item.name:t.link))].join(', ')}</TableCell>,
  });
  return <><TableCell>{status(row)}</TableCell>{common.order}{common.manufacturer}{common.due}
   <TableCell align="right" sx={{whiteSpace:'nowrap'}}>{qty(row.producedQuantity)} / {qty(row.totalQuantity)}</TableCell>
   <TableCell align="right">{row.progressPercent==null?'—':<Stack direction="row" alignItems="center" spacing={1}>
    <LinearProgress aria-label={t.progressRate} sx={{flex:1,minWidth:48}} variant="determinate" value={Math.max(0,Math.min(100,row.progressPercent))}/>
    <Typography variant="caption" sx={{minWidth:40}}>{row.progressPercent}%</Typography>
   </Stack>}</TableCell>
  </>;
 };
 return <>
  {mode==='styles' ? <StyleBoard refreshKey={reload} onOpenStyle={row=>edit(row)}/> : <AppPageContainer title={t[mode]} titleActions={mode==='styles'?<Button variant="contained" disabled={loading||error} onClick={()=>edit(null)}>{t.add}</Button>:null}>
  <SearchPanel search={<SearchInput placeholder={t.search} value={search} onChange={event=>setSearch(event.target.value)}/>} onReset={()=>setSearch('')}/>
  {error&&<Alert cause={noticeErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={refresh}>{t.retry}</Button>}>{t.failed}</Alert>}{loading&&<LinearProgress/>}
  <Paper variant="outlined" sx={{overflow:'hidden',borderRadius:2}}><PageResultTable><Table data-table-kind="records" size="small" data-table-layout={orders&&layout.customized?"fixed":undefined} sx={orders&&layout.customized?{tableLayout:"fixed",minWidth:layout.width+128,width:"100%","& td":{overflow:"hidden",textOverflow:"ellipsis"}}:undefined}><TableHead><TableRow>{columns.map(({id:key,width})=><TableCell key={key} sx={orders&&layout.customized?{width}:undefined} align={['quantity','produced'].includes(key)?'right':'left'}>{t[key]}</TableCell>)}<TableActionsHeader languageCode={languageCode} headerAction={orders&&layout.editor(t)}/></TableRow></TableHead><RecordInteractionScope>
   {!loading&&!error&&!rows.length&&<TableStatusRow colSpan={columns.length+1} languageCode={languageCode} state="empty"/>}
   {rows.map(row=><RecordRow openPresentation="modal" key={row.id} hover  sx={{cursor:'pointer'}} recordKey={row.id} onOpen={()=>mode==='styles'?edit(row):setSelected(row)} >
    {renderCells(row)}
   <TableActionsCell languageCode={languageCode}/></RecordRow>)}
  </RecordInteractionScope></Table></PageResultTable></Paper>
  </AppPageContainer>}
  <Dialog open={Boolean(draft)} onClose={close} fullWidth maxWidth="sm"><DialogTitle>{selected?t.edit:t.add}</DialogTitle><DialogContent><Stack spacing={2}>{saveError&&<Alert severity="error">{saveError}</Alert>}{['code','name','registrationDate','designer','season'].map(key=><LocalizedTextField key={key} label={t[key]} type={key==='registrationDate'?'date':'text'} InputLabelProps={key==='registrationDate'?{shrink:true}:undefined} required={['code','name'].includes(key)} value={draft?.[key]||''} disabled={saving||uncertain} inputProps={{maxLength:key==='code'?200:500}} onChange={event=>setDraft(current=>({...current,[key]:event.target.value}))}/>)}</Stack></DialogContent><DialogActions><Button disabled={saving||uncertain} onClick={close}>{t.close}</Button><SaveButton loading={saving} disabled={!draft?.code.trim()||!draft?.name.trim()||!dirty&&!uncertain} onClick={save}>{t.save}</SaveButton></DialogActions></Dialog>
  <Dialog open={mode!=='styles'&&Boolean(selected)} onClose={()=>setSelected(null)} fullWidth maxWidth="md"><DialogTitle>{selected?.orderNumber}</DialogTitle><DialogContent><Stack spacing={2}><Typography>{manufacturer(selected||{})} · {t.due}: {selected?.dueDate||'—'} · {qty(selected?.totalQuantity)}</Typography><TableContainer><Table data-table-kind="summary" size="small"><TableHead><TableRow>{['code','name','color','sizes','quantity'].map(key=><TableCell key={key} align={key==='quantity'?'right':'left'}>{t[key]}</TableCell>)}</TableRow></TableHead><TableBody>{selected?.items?.map((item,index)=><TableRow key={index}><TableCell>{item.code||t.link}</TableCell><TableCell>{item.name||'—'}</TableCell><TableCell>{item.color||'—'}</TableCell><TableCell sx={{overflowWrap:'anywhere'}}>{Object.entries(item.sizeQuantities||{}).map(([size,value])=>size+': '+qty(value)).join(' · ')||'—'}</TableCell><TableCell align="right">{qty(item.totalQuantity)}</TableCell></TableRow>)}</TableBody></Table></TableContainer>
   {mode==='progress'&&selected?.styles?.map((style,index)=>{
    const summary=<Typography component="span" fontWeight={600}>{selected.items.find(item=>item.styleId===style.styleId)?.code||t.link} · {qty(style.producedQuantity)} / {qty(style.orderedQuantity)} · {status(style)}</Typography>;
    if(!style.dailyProducedQuantities?.length)return <Box key={index}>{summary}</Box>;
    return <Box component="details" open={selected.styles.length===1 && style.dailyProducedQuantities.length<=5} key={index} sx={{borderBottom:1,borderColor:'divider'}}>
     <Box component="summary" sx={{cursor:'pointer',py:1}}>{summary} · {t.daily} ({style.dailyProducedQuantities.length})</Box>
     <Box sx={{maxHeight:'35vh',overflow:'auto'}}>
      <Table data-table-kind="summary" size="small" stickyHeader>
       <TableHead><TableRow><TableCell>{t.date}</TableCell><TableCell align="right">{t.daily}</TableCell></TableRow></TableHead>
       <TableBody>{style.dailyProducedQuantities.map(day=><TableRow key={day.date}><TableCell>{day.date}</TableCell><TableCell align="right">{qty(day.quantity)}</TableCell></TableRow>)}</TableBody>
      </Table>
     </Box>
    </Box>;
   })}
  </Stack></DialogContent><DialogActions><Button onClick={()=>setSelected(null)}>{t.close}</Button></DialogActions></Dialog>
 </>;
}
