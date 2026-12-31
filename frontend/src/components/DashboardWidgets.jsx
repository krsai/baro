import PurchaseReviewInbox from './PurchaseReviewInbox';
import {canAccessPath} from '../utils/accessControl';
import DashboardFilter from './DashboardFilter';
import DashboardWidgetPresence from './DashboardWidgetPresence';
import DashboardReviewState from './DashboardReviewState';
import Dialog from './DashboardDialog';
import DashboardWidgetPolicy,{useDashboardWidgetPolicy,widgetPolicyText} from './DashboardWidgetPolicy';
import {useAuth} from '../context/AuthContext';
import {dashboardRole} from '../utils/dashboardAccess.mjs';
import {canManagePageSettings} from '../utils/settingsAccess.mjs';
import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Box,Button,Checkbox,CircularProgress,DialogActions,DialogContent,DialogTitle,FormControlLabel,IconButton,MenuItem,Paper,Stack,TextField,Typography} from '@mui/material';
import Alert from "./AppNotice";
import DashboardCustomizeIcon from '@mui/icons-material/DashboardCustomize';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import ViewColumnOutlinedIcon from '@mui/icons-material/ViewColumnOutlined';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import {DndContext,PointerSensor,closestCenter,useDraggable,useDroppable,useSensor,useSensors} from '@dnd-kit/core';
import AppPageContainer from './AppPageContainer';
import {dashboardSettingsTitle} from '../constants/dashboardRecipientSettings';
import {DashboardWidgetSettingsContext} from './DashboardWidgetSettings';
import {dashboardWidgetStorageKey,moveDashboardWidget,normalizeDashboardWidgets,resolveDashboardWidgetLayout} from '../utils/dashboardWidgets.mjs';

const TEXT={
 ko:{select:'위젯 선택',preview:'배치 미리보기',available:'사용할 위젯',drag:'손잡이를 드래그하거나 방향키로 순서를 바꾸세요.',half:'절반 너비',full:'전체 너비',width:'너비',apply:'저장',reset:'기본 배치',empty:'표시할 위젯을 선택하세요.',error:'배치를 저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요.',saved:'저장했습니다.'},
 en:{select:'Select widgets',preview:'Layout preview',available:'Widgets',drag:'Drag the handle or use arrow keys to reorder.',half:'Half width',full:'Full width',width:'Width',apply:'Save',reset:'Default layout',empty:'Select widgets to display.',error:'Could not save the layout. Check browser storage.',saved:'Saved.'},
 vi:{select:'Chọn tiện ích',preview:'Xem trước bố cục',available:'Tiện ích',drag:'Kéo tay nắm hoặc dùng phím mũi tên để đổi thứ tự.',half:'Nửa chiều rộng',full:'Toàn chiều rộng',width:'Chiều rộng',apply:'Lưu',reset:'Bố cục mặc định',empty:'Chọn tiện ích để hiển thị.',error:'Không thể lưu bố cục. Kiểm tra bộ nhớ trình duyệt.',saved:'Đã lưu.'}
};
function readStoredLayout(key){
 let value=null;try{const raw=localStorage.getItem(key);if(raw!==null){const parsed=JSON.parse(raw);if(Array.isArray(parsed))value={legacy:true,items:parsed};else if(parsed?.version===2&&Array.isArray(parsed.items))value=parsed;}}catch{}
 return {key,value};
}
const SETTINGS_TEXT={ko:{settings:'설정',back:'배치로 돌아가기',cancel:'취소'},en:{settings:'Settings',back:'Back to layout',cancel:'Cancel'},vi:{settings:'Cài đặt',back:'Trở về bố cục',cancel:'Hủy'}};
function PreviewTile({item,label,onWidth,onMove,t}){
 const {attributes,listeners,setNodeRef,transform,isDragging}=useDraggable({id:item.id});
 const {setNodeRef:setDropRef,isOver}=useDroppable({id:item.id});
 return <Box ref={setDropRef} sx={{gridColumn:item.width==='full'?'span 2':'span 1',minWidth:0}}>
  <Paper ref={setNodeRef} variant="outlined" data-widget-preview={item.id} sx={{p:1.25,minHeight:64,position:'relative',zIndex:isDragging?2:0,borderColor:isOver?'primary.main':'divider',bgcolor:isOver?'action.hover':'background.paper',transform:transform?`translate3d(${transform.x}px,${transform.y}px,0)`:undefined,opacity:isDragging?.8:1}}>
   <Stack direction="row" alignItems="center" spacing={.5}>
    <IconButton {...attributes} {...listeners} size="small" aria-label={label} onKeyDown={event=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();onMove(event.key==='ArrowUp'||event.key==='ArrowLeft'?-1:1);}else listeners?.onKeyDown?.(event);}} sx={{touchAction:'none',cursor:isDragging?'grabbing':'grab'}}><DragIndicatorIcon fontSize="small"/></IconButton>
    <Typography variant="subtitle2" sx={{flex:1,minWidth:0,overflowWrap:'anywhere'}}>{label}</Typography>
    <IconButton size="small" aria-label={t.width+': '+(item.width==='full'?t.full:t.half)} title={item.width==='full'?t.half:t.full} onClick={()=>onWidth(item.width==='full'?'half':'full')}><ViewColumnOutlinedIcon fontSize="small"/></IconButton>
   </Stack>
  </Paper>
 </Box>;
}
export default function DashboardWidgets({reviewInbox=false,reviewTitle,onOpenReviews,title,widgets:allWidgets,companyId,userId,languageCode,onSaved,children,onWidgetSettings,canManageWidgetSettings=true}){
 const t=TEXT[languageCode]||TEXT.en,key=dashboardWidgetStorageKey(companyId,userId);
 const [stored,setStored]=useState(()=>readStoredLayout(key)),[open,setOpen]=useState(false),[draft,setDraft]=useState([]),[error,setError]=useState(false);
 const [noticeErrorCause,setNoticeErrorCause]=useState(null);
 const [settingsId,setSettingsId]=useState(null),[gridHeight,setGridHeight]=useState(null),gridRef=useRef(null),s=SETTINGS_TEXT[languageCode]||SETTINGS_TEXT.en;
 const [directSettings,setDirectSettings]=useState(false);
 useEffect(()=>{setStored(readStoredLayout(key));setOpen(false);(setNoticeErrorCause(null), setError(false));},[key]);
 const auth=useAuth()||{},[policyOpen,setPolicyOpen]=useState(false);
 const companyScope=Number(companyId)>0&&!!auth.activeProfile?.employeeId&&auth.activeProfile?.entryType!=='SYSTEM';
 const purchaseReviews=companyScope&&auth.activeProfile.orgType==='SERVICE'&&canAccessPath('/shipping',auth)&&canAccessPath('/outsourcing-record',auth)&&
  <PurchaseReviewInbox key={companyId+':'+auth.activeProfile.employeeId+':'+auth.activeProfile.orgRole} compact={!reviewInbox} onOpen={onOpenReviews} orgId={companyId} languageCode={languageCode}/>;
 const policy=useDashboardWidgetPolicy(companyId,auth.activeProfile?.employeeId,companyScope,open||policyOpen);
 const eligibleWidgets=allWidgets.filter(widget=>(widget.policyId||widget.id)!=='suspected-errors'||dashboardRole(auth)==='ADMIN');
 const widgets=companyScope?eligibleWidgets.filter(widget=>policy.value?.allowed?.includes(widget.policyId||widget.id)):eligibleWidgets;
 const pt=widgetPolicyText[languageCode]||widgetPolicyText.en;
 useEffect(()=>setPolicyOpen(false),[key]);
 const savedValue=stored?.key===key?stored.value:readStoredLayout(key).value;
 const layout=resolveDashboardWidgetLayout(savedValue,widgets);
 const [category,setCategory]=useState('');
 const reviews=[...widgets.filter(item=>item.id==='work-requests'),...widgets.filter(item=>item.review)];
 const selected=reviews.some(item=>item.id===category)?category:'';
 const byId=useMemo(()=>new Map(widgets.map(widget=>[widget.id,widget])),[widgets]);
 useLayoutEffect(()=>{
  const node=gridRef.current;if(!node)return;
  const viewport=node.closest('[data-workspace-viewport]');
  const measure=()=>{if(!node.getClientRects().length||!node.clientWidth)return;const parent=node.closest('.app-page-content')?.parentElement,padding=parent?parseFloat(getComputedStyle(parent).paddingBottom)||0:24;const siblings=[...(node.parentElement?.children||[])].filter(child=>child!==node&&child.getBoundingClientRect().height>0);const extra=siblings.reduce((total,child)=>total+child.getBoundingClientRect().height+16,0);const bottom=viewport?viewport.getBoundingClientRect().bottom:window.innerHeight;setGridHeight(Math.max(0,Math.floor(bottom-node.getBoundingClientRect().top-padding-extra-1)));};
  const observer=new ResizeObserver(measure);observer.observe(node.parentElement);if(viewport)observer.observe(viewport);window.addEventListener('resize',measure);measure();return()=>{observer.disconnect();window.removeEventListener('resize',measure);};
 },[key,layout.length]);
 const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:6}}));
 const dirty=JSON.stringify(draft)!==JSON.stringify(layout);
 const close=()=>{setOpen(false);setSettingsId(null);setDirectSettings(false);(setNoticeErrorCause(null), setError(false));};
 const openWidgetSettings=id=>{if(!canManagePageSettings(auth))return;setDraft(layout);setSettingsId(id);setDirectSettings(true);(setNoticeErrorCause(null), setError(false));setOpen(true);};
 const save=()=>{
  const next=[...normalizeDashboardWidgets(draft,widgets),...(Array.isArray(savedValue?.items)?savedValue.items.filter(item=>!(item.id==='suspected-errors'&&widgets.some(widget=>widget.review))&&!widgets.some(widget=>widget.id===item.id)):[])];
  const value={version:2,items:next,defaultsApplied:[...new Set([...(savedValue?.defaultsApplied||[]),...widgets.map(widget=>widget.defaultTag).filter(Boolean)])]};
  try{localStorage.setItem(key,JSON.stringify(value));}catch (noticeFailure){(setNoticeErrorCause(noticeFailure), setError(true));return;}
  setStored({key,value});close();onSaved?.(t.saved);
 };
 if(reviewInbox)return <AppPageContainer title={reviewTitle}>
  {purchaseReviews}
  {companyScope&&!policy.value&&!policy.error&&<CircularProgress size={22}/>}
  {policy.error&&<Alert cause={policy.errorCause} languageCode={languageCode} severity="error" action={<Button onClick={policy.retry}>{pt.retry}</Button>}>{pt.failed}</Alert>}
  {policy.value&&!reviews.length&&!purchaseReviews&&<Typography color="text.secondary">{({ko:'사용 가능한 검토 항목이 없습니다.',en:'No review categories available.',vi:'Không có mục kiểm tra.'})[languageCode]}</Typography>}
  {reviews.length>1&&<DashboardFilter id="review-category" label={reviewTitle} value={selected||'ALL'} onChange={id=>setCategory(id==='ALL'?'':id)}
   options={[{value:'ALL',label:({ko:'전체 분류',en:'All categories',vi:'Tất cả'})[languageCode]},...reviews.map(({id,label})=>({value:id,label}))]}/>}
  <Stack spacing={2} sx={{mt:1}}>
   {reviews.map(item=><DashboardWidgetPresence key={key+':'+item.id} data-review-category={item.id} conditional={Boolean(item.review&&!selected)} sx={{display:selected&&selected!==item.id?'none':'block','& > .MuiPaper-root':{height:'auto',maxHeight:'65vh'}}}>
    {item.review?<DashboardReviewState scope={key} languageCode={languageCode}>{item.content}</DashboardReviewState>:item.content}
   </DashboardWidgetPresence>)}
  </Stack>
  {children}
 </AppPageContainer>;
 return <AppPageContainer showWorkspaceViews title={title} titleActions={<Stack direction="row" spacing={1}>{purchaseReviews}{companyScope&&onOpenReviews&&<Button onClick={onOpenReviews}>{reviewTitle}</Button>}<Button variant="outlined" startIcon={<DashboardCustomizeIcon/>} disabled={companyScope&&!policy.value} onClick={()=>{setDraft(layout);setSettingsId(null);setDirectSettings(false);(setNoticeErrorCause(null), setError(false));setOpen(true);}}>{t.select}</Button></Stack>}>
  <Box ref={gridRef} data-testid="dashboard-widget-layout" sx={{display:layout.length?'grid':'none',height:gridHeight??'calc(100dvh - 180px)',minHeight:0,gridTemplateColumns:{xs:'minmax(0,1fr)',lg:'repeat(2,minmax(0,1fr))'},gridAutoRows:'minmax(0,1fr)',gap:2,alignItems:'stretch'}}>
   {layout.map(item=><DashboardWidgetPresence key={key+':'+item.id} conditional={byId.get(item.id)?.review} data-dashboard-widget={item.id} sx={{gridColumn:{lg:item.width==='full'?'span 2':'span 1'},minWidth:0,minHeight:0,'& > .MuiPaper-root':{height:'100%',minHeight:0,boxSizing:'border-box',overflow:'hidden'}}}><DashboardWidgetSettingsContext.Provider value={canManageWidgetSettings&&canManagePageSettings(auth)?{label:byId.get(item.id)?.label+' '+s.settings,open:()=>onWidgetSettings&&!byId.get(item.id)?.review?onWidgetSettings({id:item.id,label:byId.get(item.id)?.label}):openWidgetSettings(item.id)}:null}>{(item.id==='suspected-errors'||byId.get(item.id)?.review)?<DashboardReviewState key={key} scope={key} languageCode={languageCode}>{typeof byId.get(item.id)?.content==='function'?byId.get(item.id).content(item):byId.get(item.id)?.content}</DashboardReviewState>:typeof byId.get(item.id)?.content==='function'?byId.get(item.id).content(item):byId.get(item.id)?.content}</DashboardWidgetSettingsContext.Provider></DashboardWidgetPresence>)}
  </Box>
  {companyScope&&!policy.value&&!policy.error&&<CircularProgress size={22}/>}
  {!layout.length&&(!companyScope||policy.value)&&<Typography color="text.secondary">{t.empty}</Typography>}
  {companyScope&&policy.error&&<Alert cause={policy.errorCause} languageCode={languageCode} severity="error" action={<Button onClick={policy.retry}>{pt.retry}</Button>}>{pt.failed}</Alert>}
  {policyOpen&&companyScope&&dashboardRole(auth)==='ADMIN'&&<DashboardWidgetPolicy key={key} orgId={companyId} languageCode={languageCode} onClose={()=>setPolicyOpen(false)} onSaved={onSaved}/>}
  {children}
  <Dialog languageCode={languageCode} open={open} onClose={()=>settingsId&&!directSettings?setSettingsId(null):close()} fullWidth maxWidth="md"><DialogTitle>{settingsId?dashboardSettingsTitle(byId.get(settingsId)?.label,languageCode):t.select}</DialogTitle><DialogContent>{!settingsId&&companyScope&&dashboardRole(auth)==='ADMIN'&&<Button sx={{mb:2}} onClick={()=>setPolicyOpen(true)}>{pt.title}</Button>}{settingsId?<Stack spacing={2} data-testid="dashboard-widget-settings">
   <TextField select size="small" label={t.width} value={draft.find(item=>item.id===settingsId)?.width||'half'} onChange={event=>setDraft(current=>current.map(item=>item.id===settingsId?{...item,width:event.target.value}:item))}><MenuItem value="half">{t.half}</MenuItem><MenuItem value="full">{t.full}</MenuItem></TextField>
   {byId.get(settingsId)?.options?.map(option=><FormControlLabel key={option.id} label={option.label} control={<Checkbox checked={draft.find(item=>item.id===settingsId)?.settings?.[option.id]!==false} onChange={event=>setDraft(current=>current.map(row=>row.id===settingsId?{...row,settings:{...row.settings,[option.id]:event.target.checked}}:row))}/>}/>)}</Stack>:<Box sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:'200px minmax(0,1fr)'},gap:2}}>
   <Stack><Typography variant="subtitle2" sx={{mb:1}}>{t.available}</Typography>{[...draft.map(item=>byId.get(item.id)).filter(Boolean),...widgets.filter(widget=>!draft.some(item=>item.id===widget.id))].map(widget=>{const index=draft.findIndex(item=>item.id===widget.id),item=draft[index];return <Box key={widget.id}>
    <Stack direction="row" alignItems="center"><FormControlLabel sx={{flex:1}} label={widget.label} control={<Checkbox checked={index>=0} onChange={event=>setDraft(current=>normalizeDashboardWidgets(event.target.checked?[...current,{id:widget.id,width:widget.width||'half'}]:current.filter(item=>item.id!==widget.id),widgets))}/>}/>{item&&canManagePageSettings(auth)&&<IconButton size="small" aria-label={widget.label+' '+s.settings} onClick={()=>setSettingsId(widget.id)}><SettingsOutlinedIcon fontSize="small"/></IconButton>}</Stack></Box>;})}</Stack>
   <Stack spacing={1}><Typography variant="subtitle2">{t.preview}</Typography>
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({active,over})=>{if(over)setDraft(current=>moveDashboardWidget(current,active.id,over.id));}}>
     <Box data-testid="dashboard-widget-preview" sx={{p:1.5,bgcolor:'background.default',border:1,borderColor:'divider',borderRadius:1.5,minHeight:240,display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',alignContent:'start',gap:1}}>
      {draft.map((item,index)=><PreviewTile key={item.id} item={item} label={byId.get(item.id)?.label} t={t} onWidth={width=>setDraft(current=>current.map(row=>row.id===item.id?{...row,width}:row))} onMove={delta=>{const target=draft[index+delta];if(target)setDraft(current=>moveDashboardWidget(current,item.id,target.id));}}/>)}
      {!draft.length&&<Typography variant="body2" sx={{gridColumn:'span 2'}}>{t.empty}</Typography>}
     </Box>
    </DndContext>
   </Stack>
  </Box>}{error&&<Alert cause={noticeErrorCause} languageCode={languageCode} severity="error" sx={{mt:2}}>{t.error}</Alert>}</DialogContent><DialogActions sx={{px:3,pb:2}}>{settingsId&&!directSettings?<Button onClick={()=>setSettingsId(null)}>{s.back}</Button>:<>{directSettings&&<Button onClick={close}>{s.cancel}</Button>}{!directSettings&&<Button onClick={()=>setDraft(normalizeDashboardWidgets(null,widgets))}>{t.reset}</Button>}<Button variant="contained" disabled={!dirty} onClick={save}>{t.apply}</Button></>}</DialogActions></Dialog>
 </AppPageContainer>;
}
