import React,{useState,useEffect,useRef} from 'react';
import {Stack,Typography,Button,MenuItem,TextField,Box,Dialog,DialogTitle,DialogContent,DialogActions,IconButton,Checkbox,FormControlLabel} from '@mui/material';
import BillUploadButton from './BillUploadButton';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {srCandidates,fillSr} from '../utils/srDraft.mjs';

const copy={
 ko:['서류로 작성','로컬 AI 분석 중 · 직접 입력 가능','분석 실패 · 파일 확인 후 다시 시도하세요','B/L · 패킹리스트 · 상업송장','B/L 유형 확인','House · 실제 화주 확인','Direct · House 없음, 실제 화주 확인','Master · 참조 전용','삭제','서류를 분리하거나 B/L 유형을 확인하세요. 의뢰당 House 한 건만 선택하세요.','같은 화물의 서류이며 당사자와 수치를 원본과 대조했습니다','빈칸에 적용','직접 입력','직접 확인','Master의 당사자와 합산 화물은 적용하지 않습니다','선택','원본 보기','입력값 유지 · 고객과 업무 범위는 직접 선택','분석 중단','적용 완료 · 아래에서 확인하세요'],
 en:['Fill from file','Local AI running · manual entry available','Analysis failed. Check the file and retry.','B/L · Packing List · Commercial Invoice','Confirm B/L type','House · actual parties checked','Direct · no House, actual parties checked','Master · reference only','Remove','Separate documents or confirm B/L type. Only one House per request.','Same shipment, parties and values checked against originals','Fill blanks','Manual entry','Review','Master parties and totals excluded','Select','View original','Existing entries kept · select customer and scope manually','Stop waiting','Applied · review below'],
 vi:['Nhập từ tệp','AI nội bộ đang xử lý · có thể nhập tay','Phân tích lỗi. Kiểm tra tệp và thử lại.','B/L · Phiếu đóng gói · Hóa đơn thương mại','Xác nhận loại B/L','House · đã kiểm tra chủ hàng','Direct · không có House, đã kiểm tra chủ hàng','Master · chỉ tham khảo','Xóa','Tách chứng từ hoặc xác nhận loại B/L. Chỉ một House mỗi yêu cầu.','Cùng lô hàng, đã đối chiếu các bên và số liệu với bản gốc','Điền ô trống','Nhập tay','Kiểm tra','Loại trừ các bên và tổng của Master','Chọn','Xem bản gốc','Giữ dữ liệu đã nhập · tự chọn khách hàng và phạm vi','Dừng chờ','Đã áp dụng · kiểm tra bên dưới']
};
const mime='application/pdf,image/jpeg,image/png';
import Upload from '@mui/icons-material/Upload';
import Close from '@mui/icons-material/Close';
import {screenSrFile,usableSrResult,srLimit} from '../utils/srDraft.mjs';

const messages={
 ko:{add:'파일 선택 또는 여기로 끌어 놓기',start:'선택한 서류 분석',invalid:'형식 또는 용량 확인',duplicate:'중복 파일',limit:'최대 5개',skip:'서류 종류 또는 추출 항목 확인 필요',close:'닫기',ready:'분석 대기',busy:'분석 중',stop:'대기 중단',done:'적용됨'},
 en:{add:'Choose files or drop here',start:'Analyze selected files',invalid:'Check format or size',duplicate:'Duplicate file',limit:'Up to 5 files',skip:'Check document type or missing fields',close:'Close',ready:'Queued',busy:'Analyzing',stop:'Stop waiting',done:'Applied'},
 vi:{add:'Chọn hoặc thả tệp vào đây',start:'Phân tích tệp đã chọn',invalid:'Kiểm tra loại hoặc kích thước',duplicate:'Tệp trùng',limit:'Tối đa 5 tệp',skip:'Kiểm tra loại chứng từ hoặc dữ liệu',close:'Đóng',ready:'Đang chờ',busy:'Đang phân tích',stop:'Dừng chờ',done:'Đã áp dụng'}
};
function Original({file,label}){
 const [url,setUrl]=useState('');
 useEffect(()=>{const link=URL.createObjectURL(file);setUrl(link);return()=>URL.revokeObjectURL(link);},[file]);
 return <Box>{file.type==='application/pdf'
  ? <Box component="iframe" title={file.name} src={url} sx={{border:0,width:'100%',height:'46vh'}}/>
  : <Box component="img" alt={file.name} src={url} sx={{width:'100%',maxHeight:'46vh',objectFit:'contain'}}/>}
 <Button component="a" href={url} target="_blank" rel="noopener noreferrer">{label}</Button></Box>;
}

export default function SrAnalysis({orgId,customerMode,locked,languageCode,labels,setValue,units}){
 const t=copy[languageCode]||copy.en,m=messages[languageCode]||messages.en;
 const [open,show]=useState(false),[files,setFiles]=useState([]),[errors,setErrors]=useState([]);
 const [selected,select]=useState(''),[busy,setBusy]=useState('');
 const [choices,choose]=useState({}),[checked,check]=useState(false),[applied,setApplied]=useState(false);
 const run=useRef(0);
 useEffect(()=>()=>{run.current++;},[]);
 const update=list=>{setFiles(list);choose({});check(false);setApplied(false);};
 const disabled=locked||!!busy;
 const active=files.find(f=>f.key===selected)||files[0];
 const queue=files.filter(f=>!f.kind);
 const rows=srCandidates(files.filter(f=>f.kind));
 const fields=Object.fromEntries(Object.entries(rows||{}).map(([key,list])=>[key,choices[key]?.trim()??(list.length===1?list[0].value:undefined)]));
 const invalid=key=>{
  const value=fields[key];
  if(!value||value.length>500)return true;
  if(['quantity','weightKg','cbm'].includes(key))return !/^\d{1,11}(\.\d{1,6})?$/.test(value)||Number(value)<=0||key==='quantity'&&!Number.isInteger(Number(value));
  return false;
 };
 const receive=async batch=>{
  const token=++run.current,list=[...files],warnings=[];
  setBusy('checking');
  for(const file of batch){
   if(list.length>=srLimit){warnings.push(m.limit);break;}
   const item=await screenSrFile(file,list).catch(()=>({error:'invalid'}));
   if(run.current!==token)return;
   if(item.error)warnings.push(file.name+' · '+m[item.error]);
   else list.push(item);
  }
  if(list.length!==files.length)update(list);
  setErrors(warnings);setBusy('');
 };
 const api=(path,body)=>requestJSON((customerMode?'/shipping-requests':'/freight/transport-jobs')+'/sr-analysis'+path+buildQueryString({orgId}),{skipCache:true,...(body?{method:'POST',body:JSON.stringify(body)}:{})});
 const analyze=async ({file},token)=>{
   const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});
   if(run.current!==token)return;
   const {id}=await api('',{base64,mime:file.type});
   const deadline=Date.now()+900000;
   while(Date.now()<deadline){
    await new Promise(resolve=>setTimeout(resolve,3500));
    if(run.current!==token)return;
    const {status,result}=await api('/'+id);
    if(run.current!==token)return;
    if(status==='FAILED')throw Error();
    if(status!=='READY')continue;
    const ports=Object.create(null);
    for(const q of [result.data.origin,result.data.destination]){
     if(!q||q.length>80)continue;
     try{
      const {rows}=await requestJSON('/shipping-requests/ports'+buildQueryString({orgId,q,kind:'SEA'}),{skipCache:true});
      const matches=rows.filter(p=>[p.code,p.name.toUpperCase()].includes(q.toUpperCase()));
      if(matches.length===1)ports[q]=matches[0];
     }catch{ /* Manual lookup remains available. */ }
    }
    return {...result,id,ports,role:''};
   }
   throw Error();
 };
 const start=async()=>{
  const token=++run.current;
  let list=files;
  setErrors([]);
  for(const f of queue){
   setBusy(f.key);
   const result=await analyze(f,token).catch(()=>null);
   if(token!==run.current)return;
   if(result&&usableSrResult(result)){
    list=list.map(item=>item===f?{...item,...result}:item);
   }else{
    list=list.filter(item=>item!==f);
    setErrors(prev=>[...prev,f.name+' · '+(result?m.skip:t[2])]);
   }
   update(list);
  }
  setBusy('');
 };
 const close=()=>{show(false);check(false);};
 const apply=()=>{
  const ports=Object.assign(Object.create(null),...files.map(f=>f.ports));
  setValue(v=>fillSr(v,fields,ports,units));
  setApplied(true);close();
 };
 return <>
 <Button size="small" startIcon={<Upload/>} disabled={locked} onClick={()=>show(true)}>
  {t[0]}{busy?' · '+m.busy:applied?' · '+m.done:files.length?' ('+files.length+')':''}
 </Button>
 <Dialog open={open} onClose={close} fullWidth maxWidth={files.length?'lg':'sm'} aria-labelledby="sr-analysis-title">
  <DialogTitle id="sr-analysis-title" sx={{display:'flex',alignItems:'center',justifyContent:'space-between'}}>
   {t[0]}<IconButton aria-label={m.close} onClick={close}><Close/></IconButton>
  </DialogTitle>
  <DialogContent dividers sx={{overflowWrap:'anywhere'}}>
   <Stack spacing={1.5}>
    <Stack spacing={1} sx={{p:1.5,border:'1px dashed',borderColor:'divider',borderRadius:1,textAlign:'center'}}>
     <BillUploadButton accept={mime} disabled={disabled||files.length>=srLimit} label={m.add} languageCode={languageCode} onFiles={receive} variant="text"/>
     <Typography variant="body2" color="text.secondary">{t[3]} · PDF / JPG / PNG · 6 MiB · ≤10 p. · {m.limit}</Typography>
    </Stack>
    {!!errors.length&&<Typography role="alert" color="warning.main" variant="body2" sx={{whiteSpace:'pre-line'}}>{errors.join('\n')}</Typography>}
    {active&&<Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',md:'minmax(0,1fr) minmax(0,1fr)'},gap:2}}>
     <Stack spacing={1} sx={{minWidth:0}}>
      {files.map(f=><Stack key={f.key} direction="row" alignItems="center" sx={{borderRadius:1,bgcolor:f===active?'action.selected':undefined}}>
       <Button aria-pressed={f===active} sx={{flex:1,justifyContent:'flex-start',textAlign:'left',textTransform:'none'}} onClick={()=>select(f.key)}>{f.name}</Button>
       <Typography variant="caption" role="status">{f.kind|| (busy===f.key?m.busy:m.ready)} {f.data?.number}</Typography>
       <IconButton size="small" aria-label={t[8]+' '+f.name} disabled={disabled} onClick={()=>update(files.filter(x=>x!==f))}><Close fontSize="small"/></IconButton>
      </Stack>)}
      <Original key={active.key} file={active.file} label={t[16]}/>
     </Stack>
     <Stack spacing={1.5} sx={{minWidth:0,pt:1}}>
      {files.filter(f=>['HOUSE','BL'].includes(f.kind)).map(f=><TextField key={f.key} fullWidth size="small" select label={t[4]+' · '+f.name} value={f.role} disabled={disabled} onChange={e=>update(files.map(x=>x===f?{...x,role:e.target.value}:x))}>
       <MenuItem value="HOUSE">{t[5]}</MenuItem>{f.kind==='BL'&&<MenuItem value="DIRECT">{t[6]}</MenuItem>}<MenuItem value="MASTER">{t[7]}</MenuItem>
      </TextField>)}
      {files.some(f=>f.kind==='MASTER'||f.role==='MASTER')&&<Typography color="warning.main">{t[14]}</Typography>}
      {!rows&&<Typography color="warning.main">{t[9]}</Typography>}
      {Object.entries(rows||{}).map(([key,list])=><Box key={key} sx={{display:'grid',gridTemplateColumns:'32% minmax(0,1fr)',gap:1,borderBottom:1,borderColor:'divider',pb:1}}>
       <Typography variant="subtitle2" color={list.length>1?'warning.main':'text.primary'}>{labels[key]||key}{list.length>1?' · '+t[13]:''}</Typography>
       <Stack spacing={0.5}>{list.map(({value,sources})=>list.length===1?
        <TextField key={value} error={invalid(key)} size="small" disabled={disabled} slotProps={{htmlInput:{'aria-label':labels[key]||key}}} value={choices[key]??value} helperText={sources.join(', ')} onChange={e=>{choose({...choices,[key]:e.target.value});check(false);setApplied(false);}}/>:
        <Button key={value} disabled={disabled} variant={choices[key]===value?'contained':'outlined'} onClick={()=>{choose({...choices,[key]:value});check(false);setApplied(false);}}>{value} · {sources.join(', ')}</Button>)}</Stack>
      </Box>)}
      <Typography variant="body2" color="text.secondary">{busy?t[1]:t[17]}</Typography>
      {!!Object.keys(fields).length&&!queue.length&&<FormControlLabel control={<Checkbox checked={checked} disabled={disabled} onChange={e=>check(e.target.checked)}/>} label={t[10]}/>}
     </Stack>
    </Box>}
   </Stack>
  </DialogContent>
  <DialogActions>
   <Button onClick={close}>{m.close}</Button>
   {busy?<Button onClick={()=>{run.current++;setBusy('');}}>{m.stop}</Button>:queue.length?
    <Button variant="contained" disabled={locked} onClick={start}>{m.start} ({queue.length})</Button>:
    <Button variant="contained" disabled={locked||!checked||!Object.keys(fields).length||Object.keys(fields).some(invalid)} onClick={apply}>{t[11]}</Button>}
  </DialogActions>
 </Dialog>
 </>;
}
