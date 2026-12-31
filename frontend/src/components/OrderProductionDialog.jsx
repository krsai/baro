import React, {useEffect, useRef, useState} from 'react';
import Alert from './AppNotice';
import TableStatusRow from './TableStatusRow';
import NumericTextField from './NumericTextField';
import {Box, Button, Checkbox, DialogActions, DialogContent, DialogTitle, Stack, Table,
  TableBody, TableCell, TableHead, TableRow, TextField, Typography} from '@mui/material';
import Dialog from './AppDialog';
import {buildQueryString,requestJSON} from '../utils/apiClient';

const labels = {
  ko: {
    title: "생산 관리",
    complete: "생산 완료",
    reopen: "완료 취소",
    history: "처리 이력",
    style: "스타일 / 공장",
    status: "상태", actor: "처리자", action: "처리", adjusted: "처리 일시", noPlans: "배정된 작업이 없습니다.",
    ordered: "주문",
    planned: "배정",
    recorded: "기록 완성",
    progress: "진행률",
    actual: "실제 완성",
    date: "완료일",
    reason: "처리 사유",
    close: "닫기",
    all: "선택 가능 항목 전체",
    unassigned: "미배정 수량", excess: "초과 배정 수량",
    completed: "완료",
    locked: "처리 잠김",
    selected: "선택",
    rows: "건",
    confirm: "확인",
    back: "돌아가기",
    empty: "처리 이력이 없습니다.",
    explanation: "작업 기록과 급여는 유지됩니다. 수동 완료한 배정은 AT 학습에서 제외됩니다.",
    checkValues: "최근 작업일보다 이른 날짜나 기록된 완성 수량보다 적은 수량은 입력할 수 없습니다.",
    failed: "목록을 다시 열어 최신 상태와 입력값을 확인해 주세요.",
    unknown: "처리 결과를 확인하지 못했습니다. 같은 요청을 다시 확인해 주세요.",
    retry: "다시 확인",
    difference: "실제 수량과 배정 수량이 다릅니다.",
    undo: "선택한 수동 완료를 취소하고 작업 기록으로 다시 계산합니다.",
    loading: "조회 중…",
    open: "미완료",
  },
  en: {
    title: "Production",
    complete: "Complete production",
    reopen: "Reopen",
    history: "History",
    style: "Style / Factory",
    status: "Status", actor: "Updated by", action: "Action", adjusted: "Updated at", noPlans: "No assignments.",
    ordered: "Order",
    planned: "Assigned",
    recorded: "Recorded",
    progress: "Progress",
    actual: "Actual",
    date: "Completion date",
    reason: "Reason",
    close: "Close",
    all: "Select all available",
    unassigned: "Unassigned quantity", excess: "Excess assigned quantity",
    completed: "Complete",
    locked: "Locked",
    selected: "Selected",
    rows: "rows",
    confirm: "Confirm",
    back: "Back",
    empty: "No history.",
    explanation: "Work logs and payroll stay unchanged. Manual completions are excluded from AT training.",
    checkValues: "Check the latest work date and recorded quantity before entering actuals.",
    failed: "Reopen this list to check the latest status and values.",
    unknown: "Result unknown. Retry the same request.",
    retry: "Retry",
    difference: "Actual and assigned quantities differ.",
    undo: "Reopen selected manual completions and recalculate from work logs.",
    loading: "Loading…",
    open: "Open",
  },
  vi: {
    title: "Quản lý sản xuất",
    complete: "Hoàn tất sản xuất",
    reopen: "Mở lại",
    history: "Lịch sử",
    style: "Mẫu / Xưởng",
    status: "Trạng thái", actor: "Người xử lý", action: "Thao tác", adjusted: "Thời gian", noPlans: "Chưa có phân công.",
    ordered: "Đặt hàng",
    planned: "Đã giao",
    recorded: "Ghi nhận",
    progress: "Tiến độ",
    actual: "Thực tế",
    date: "Ngày hoàn thành",
    reason: "Lý do",
    close: "Đóng",
    all: "Chọn tất cả mục khả dụng",
    unassigned: "Số lượng chưa phân công", excess: "Số lượng phân công vượt mức",
    completed: "Hoàn tất",
    locked: "Đã khóa",
    selected: "Đã chọn",
    rows: "dòng",
    confirm: "Xác nhận",
    back: "Quay lại",
    empty: "Chưa có lịch sử.",
    explanation: "Giữ nguyên nhật ký và lương. Không dùng phân công hoàn tất thủ công để huấn luyện AT.",
    checkValues: "Kiểm tra ngày làm việc gần nhất và số lượng đã ghi nhận.",
    failed: "Mở lại danh sách để kiểm tra trạng thái và dữ liệu mới nhất.",
    unknown: "Chưa xác định kết quả. Hãy thử lại cùng yêu cầu.",
    retry: "Thử lại",
    difference: "Số lượng thực tế khác số lượng đã giao.",
    undo: "Mở lại các mục đã chọn và tính lại theo nhật ký.",
    loading: "Đang tải…",
    open: "Chưa hoàn tất",
  },
};

export default function OrderProductionDialog({orgId,order,languageCode,onClose,onSaved}){
  const t=labels[languageCode]||labels.en;
  const path='/orders/'+order.dbId+'/production-control'+buildQueryString({orgId});
  const [data,setData]=useState(null);
  const [mode,setMode]=useState('COMPLETE');
  const [drafts,setDrafts]=useState({});
  const {checked=[],reason=''}=drafts[mode]||{};
  const updateDraft=patch=>setDrafts(current=>({...current,[mode]:{...current[mode],...patch}}));
  const setChecked=ids=>updateDraft({checked:ids});
  const [values,setValues]=useState({});
  const [date,setDate]=useState('');
  const [review,setReview]=useState(false);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const pending=useRef(null), alive=useRef(false), sending=useRef(false);
  useEffect(()=>{
    alive.current=true;
    const controller=new AbortController();
    requestJSON(path,{signal:controller.signal,skipCache:true,forceRefresh:true}).then(result=>{
      if(controller.signal.aborted)return;
      setData(result);
      setValues(Object.fromEntries(result.plans.map(p=>[p.id,String(p.planned??'')])));
    }).catch(()=>{if(!controller.signal.aborted)setError('failed');});
    return ()=>{alive.current=false;controller.abort();};
  },[path]);
  const closing=mode==='COMPLETE',history=mode==='HISTORY';
  const plans=data?.plans||[];
  const available=plans.filter(p=>p.action===mode);
  const selected=available.filter(p=>checked.includes(p.id));
  const invalid=p=>!/^\d+$/.test(values[p.id])||Number(values[p.id])<Math.max(1,p.recorded||0,p.minQuantity||0)||Number(values[p.id])>2147483647;
  const last=selected.map(p=>p.lastDate||'').sort().at(-1)||'';
  const valid=selected.length&&reason.trim()&&(!closing||(date&&date>=last&&date<=data.today&&!selected.some(invalid)));
  const events=plans.flatMap(p=>p.history.map(h=>({...h,style:p.style,factory:p.factory}))).sort((a,b)=>String(b.adjustedAt).localeCompare(String(a.adjustedAt)));
  const save=async()=>{
    if(sending.current||!valid)return;
    sending.current=true;
    setBusy(true);
    pending.current??={requestId:crypto.randomUUID(),action:mode,version:data.version,reason:reason.trim(),
      completedDate:closing?date:undefined,items:selected.map(p=>({id:p.id,version:p.version,quantity:closing?Number(values[p.id]):undefined}))};
    try{
      await requestJSON(path,{method:'POST',body:JSON.stringify(pending.current)});
    }catch(e){
      if(!alive.current)return;
      const status=e?.status??e?.response?.status;
      const rejected=status>=400&&status<500&&status!==408;
      if(rejected){pending.current=null;setReview(false);}
      setError(rejected?'failed':'unknown');
      sending.current=false;setBusy(false);return;
    }
    if(alive.current)onSaved();
  };
  const locked=busy||error==='unknown';
  return <Dialog open fullWidth maxWidth="lg" onClose={locked?undefined:onClose} data-production-control>
    <DialogTitle sx={{display:'flex',alignItems:'center',flexWrap:'wrap',gap:1}}>
      <Box component="span" sx={{flex:'1 1 auto',overflowWrap:'anywhere'}}>{t.title} · {order.orderNumber}</Box>
      {data&&<Stack direction="row" flexWrap="wrap" gap={0.5}>
        {['COMPLETE','REOPEN','HISTORY'].map((key,i)=><Button key={key} size="small" aria-pressed={mode===key}
          disabled={review} variant={mode===key?'contained':'text'}
          onClick={()=>{if(key===mode)return;setMode(key);setError('');}}>{[t.complete,t.reopen,t.history][i]}</Button>)}
      </Stack>}
    </DialogTitle>
    <DialogContent dividers>
      <Stack spacing={1.5}>
        {error&&<Alert severity="error">{error==='unknown'?t.unknown:t.failed}</Alert>}
        {!data&&!error&&<Typography>{t.loading}</Typography>}
        {data&&<>
          {history ? !events.length?<Typography>{t.empty}</Typography>:<Box sx={{overflow:'auto',maxHeight:'55vh'}}>
            <Table data-table-kind="summary" data-table-layout="wide" size="small" stickyHeader sx={{minWidth:900}}>
              <TableHead><TableRow>{[t.adjusted,t.style,t.action,t.actual,t.date,t.reason,t.actor].map((label,i)=>
                <TableCell key={label} align={i===3?'right':'left'}>{label}</TableCell>)}</TableRow></TableHead>
              <TableBody>{events.map((e,i)=><TableRow hover key={i}>
                <TableCell sx={{whiteSpace:'nowrap'}}>{new Date(e.adjustedAt).toLocaleString(languageCode,{timeZone:'Asia/Ho_Chi_Minh'})}</TableCell>
                <TableCell>{e.style} · {e.factory}</TableCell>
                <TableCell>{e.action==='REOPEN'?t.reopen:t.complete}</TableCell>
                <TableCell align="right">{e.quantity??'—'}</TableCell>
                <TableCell sx={{whiteSpace:'nowrap'}}>{e.completedDate||'—'}</TableCell>
                <TableCell sx={{minWidth:180,overflowWrap:'anywhere',whiteSpace:'pre-wrap'}}>{e.reason}</TableCell>
                <TableCell>{e.actor}</TableCell>
              </TableRow>)}</TableBody>
            </Table>
          </Box> : <>
            <Typography variant="body2" color="text.secondary">{closing?t.explanation:t.undo}</Typography>
            {!!data.allocationGaps?.length&&<Stack direction="row" flexWrap="wrap" gap={1} role="status" sx={{color:'warning.dark'}}>
              {data.allocationGaps.map(gap=><Typography variant="body2" key={gap.styleId}>
                {gap.name} · {gap.quantity>0?t.unassigned:t.excess} {Math.abs(gap.quantity).toLocaleString()}
              </Typography>)}
            </Stack>}
            <Box sx={{overflow:'auto',maxHeight:'43vh',border:1,borderColor:'divider',borderRadius:1}}>
              <Table data-table-kind="entry" data-table-layout="wide" stickyHeader size="small" sx={{minWidth:850}}>
                <TableHead><TableRow>
                  <TableCell padding="checkbox">{!review&&<Checkbox inputProps={{'aria-label':t.all}} disabled={!available.length}
                    checked={!!available.length&&selected.length===available.length} indeterminate={!!selected.length&&selected.length<available.length}
                    onChange={(_,v)=>setChecked(v?available.map(p=>p.id):[])}/>}</TableCell>
                  {[t.status,t.style,t.ordered,t.planned,t.recorded,t.progress,t.actual].map((label,i)=><TableCell key={label} align={i>1?'right':'left'}>{label}</TableCell>)}
                </TableRow></TableHead>
                <TableBody>{!plans.length&&<TableStatusRow languageCode={languageCode} colSpan={8} message={t.noPlans}/>}
                {(review?selected:plans).map(p=><TableRow key={p.id} hover selected={checked.includes(p.id)}>
                  <TableCell padding="checkbox"><Checkbox disabled={review||p.action!==mode} checked={checked.includes(p.id)}
                    inputProps={{'aria-label':p.style+' '+p.factory+' #'+p.id}}
                    onChange={(_,v)=>setChecked(v?[...checked,p.id]:checked.filter(id=>id!==p.id))}/></TableCell>
                  <TableCell sx={{whiteSpace:'nowrap'}}>{[p.completed?t.completed:t.open,p.completedDate||p.lastDate,!p.action&&t.locked].filter(Boolean).join(' · ')}</TableCell>
                  <TableCell sx={{overflowWrap:'anywhere'}}>{p.style} · {p.factory} #{p.id}</TableCell>
                  {[p.ordered,p.planned,p.recorded,p.percent==null?'—':p.percent+'%'].map((v,i)=><TableCell align="right" key={i}>{v??'—'}</TableCell>)}
                  <TableCell align="right">{closing&&p.action===mode&&!review?<NumericTextField integerOnly allowNegative={false} maxIntegerDigits={10} size="small" sx={{width:148}} disabled={!checked.includes(p.id)}
                    value={values[p.id]} inputProps={{inputMode:'numeric','aria-label':t.actual+' '+p.style}}
                    error={checked.includes(p.id)&&invalid(p)} onChange={e=>setValues({...values,[p.id]:e.target.value})}/>:p.completed?p.quantity??'—':review?values[p.id]:'—'}</TableCell>
                </TableRow>)}</TableBody>
              </Table>
            </Box>
            {!!available.length&&<Stack direction={{xs:'column',sm:'row'}} gap={1.5} sx={{pt:0.5}}>
              {closing&&<TextField type="date" required size="small" label={t.date} sx={{flexShrink:0,width:{sm:180}}} InputLabelProps={{shrink:true}}
                inputProps={{min:last,max:data.today}} disabled={review} value={date} onChange={e=>setDate(e.target.value)}/>}
              <TextField size="small" fullWidth required label={t.reason} disabled={review} inputProps={{maxLength:1000}} value={reason} onChange={e=>updateDraft({reason:e.target.value})}/>
            </Stack>}
            {closing&&((date&&date<last)||selected.some(invalid))&&<Alert severity="error">{t.checkValues} {last}</Alert>}
            {closing&&selected.some(p=>Number(values[p.id])!==p.planned)&&<Alert severity="warning">{t.difference}</Alert>}
          </>}
        </>}
      </Stack>
    </DialogContent>
    <DialogActions>
      {!history&&<Typography variant="body2" sx={{mr:'auto'}}>{t.selected} {selected.length} {t.rows}</Typography>}
      {!locked&&<Button onClick={review?()=>setReview(false):onClose}>{review?t.back:t.close}</Button>}
      {!history&&!!available.length&&<Button variant="contained" disabled={!valid||busy} onClick={review?save:()=>setReview(true)}>
        {error==='unknown'?t.retry:review?t.confirm:closing?t.complete:t.reopen}
      </Button>}
    </DialogActions>
  </Dialog>;
}
