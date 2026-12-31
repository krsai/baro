import React,{useState,useEffect,useRef} from 'react';
import {Stack,Typography,Button,MenuItem,TextField,Box,LinearProgress,DialogContent,DialogActions,IconButton,Checkbox,FormControlLabel} from '@mui/material';
import AppDialog from './AppDialog';
import AppDialogTitle from './AppDialogTitle';
import DocumentIcon from '@mui/icons-material/DescriptionOutlined';
import BillUploadButton from './BillUploadButton';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {srCandidates,fillSr} from '../utils/srDraft.mjs';

const copy={
 ko:['서류로 자동 작성','로컬 AI 분석 중 · 직접 입력 가능','분석 실패 · 파일 확인 후 다시 시도하세요','B/L · 패킹리스트 · 상업송장','B/L 유형 확인','House · 실제 화주 확인','Direct · House 없음, 실제 화주 확인','Master · 운송건 연결만','삭제','서류를 분리하거나 B/L 유형을 확인하세요. 의뢰당 House 한 건만 선택하세요.','같은 화물의 서류이며 당사자와 수치를 원본과 대조했습니다','운송의뢰에 반영','직접 입력','직접 확인','Master의 당사자와 합산 화물은 적용하지 않습니다','선택','원본 보기','이미 입력한 값은 유지합니다. 반영 후 운송의뢰 화면에서 확인하고 저장하세요.','분석 중단','적용 완료 · 아래에서 확인하세요'],
 en:['Autofill from documents','Local AI running · manual entry available','Analysis failed. Check the file and retry.','B/L · Packing List · Commercial Invoice','Confirm B/L type','House · actual parties checked','Direct · no House, actual parties checked','Master · link only','Remove','Separate documents or confirm B/L type. Only one House per request.','Same shipment, parties and values checked against originals','Apply to request','Manual entry','Review','Master parties and totals excluded','Select','View original','Existing values are kept. Review and save the request after applying.','Stop waiting','Applied · review below'],
 vi:['Tự động điền từ chứng từ','AI nội bộ đang xử lý · có thể nhập tay','Phân tích lỗi. Kiểm tra tệp và thử lại.','B/L · Phiếu đóng gói · Hóa đơn thương mại','Xác nhận loại B/L','House · đã kiểm tra chủ hàng','Direct · không có House, đã kiểm tra chủ hàng','Master · chỉ liên kết','Xóa','Tách chứng từ hoặc xác nhận loại B/L. Chỉ một House mỗi yêu cầu.','Cùng lô hàng, đã đối chiếu các bên và số liệu với bản gốc','Áp dụng vào yêu cầu','Nhập tay','Kiểm tra','Loại trừ các bên và tổng của Master','Chọn','Xem bản gốc','Giữ nguyên dữ liệu đã nhập. Kiểm tra và lưu yêu cầu sau khi áp dụng.','Dừng chờ','Đã áp dụng · kiểm tra bên dưới']
};
const mime='application/pdf,image/jpeg,image/png,.xlsx,.xls';
import Upload from '@mui/icons-material/Upload';
import Close from '@mui/icons-material/Close';
import {screenSrFile,usableSrResult,srLimit} from '../utils/srDraft.mjs';

const messages={
 ko:{add:'파일 선택',start:'서류 분석',invalid:'형식 또는 용량 확인',duplicate:'중복 파일',limit:'최대 5개',skip:'서류 종류 또는 추출 항목 확인 필요',close:'닫기',ready:'분석 대기',busy:'분석 중',stop:'대기 중단',done:'반영됨'},
 en:{add:'Choose files or drop here',start:'Analyze selected files',invalid:'Check format or size',duplicate:'Duplicate file',limit:'Up to 5 files',skip:'Check document type or missing fields',close:'Close',ready:'Queued',busy:'Analyzing',stop:'Stop waiting',done:'Applied'},
 vi:{add:'Chọn hoặc thả tệp vào đây',start:'Phân tích tệp đã chọn',invalid:'Kiểm tra loại hoặc kích thước',duplicate:'Tệp trùng',limit:'Tối đa 5 tệp',skip:'Kiểm tra loại chứng từ hoặc dữ liệu',close:'Đóng',ready:'Đang chờ',busy:'Đang phân tích',stop:'Dừng chờ',done:'Đã áp dụng'}
};
const reviewText={
 ko:{drop:'같은 운송 건의 서류를 여기에 끌어 놓으세요',limits:'PDF, JPG, PNG, Excel (.xlsx, .xls)  ·  최대 5개  ·  파일당 6 MiB, 10페이지 이하',files:'선택한 서류',review:'분석 결과',skip:'반영 제외',keep:'기존 값 유지',none:'입력값은 그대로 두고 서류만 연결합니다.',hint:'서류를 분석하면 운송의뢰에 입력할 내용을 검토할 수 있습니다.'},
 en:{drop:'Drop documents for one shipment here',limits:'PDF, JPG, PNG, Excel (.xlsx, .xls)  ·  Up to 5 files  ·  6 MiB and 10 pages per file',files:'Selected files',review:'Analysis results',skip:'Excluded',keep:'Existing value kept',none:'Only the documents will be linked.',hint:'Analyze the files to review the shipment details.'},
 vi:{drop:'Thả chứng từ của cùng một lô hàng tại đây',limits:'PDF, JPG, PNG, Excel (.xlsx, .xls)  ·  Tối đa 5 tệp  ·  6 MiB và 10 trang mỗi tệp',files:'Tệp đã chọn',review:'Kết quả phân tích',skip:'Không áp dụng',keep:'Giữ giá trị hiện tại',none:'Chỉ liên kết chứng từ.',hint:'Phân tích chứng từ để kiểm tra thông tin vận chuyển.'}
};
function Original({file,label}){
 const [url,setUrl]=useState('');
 useEffect(()=>{const link=URL.createObjectURL(file);setUrl(link);return()=>URL.revokeObjectURL(link);},[file]);
 if(/\.xlsx?$/i.test(file.name))return <Button component="a" href={url} download={file.name}>{label}</Button>;
 return <Box>{file.type==='application/pdf'
  ? <Box component="iframe" title={file.name} src={url} sx={{border:0,width:'100%',height:'46vh'}}/>
  : <Box component="img" alt={file.name} src={url} sx={{width:'100%',maxHeight:'46vh',objectFit:'contain'}}/>}
 <Button component="a" href={url} target="_blank" rel="noopener noreferrer">{label}</Button></Box>;
}

export default function SrAnalysis({job,orgId,customerMode,locked,languageCode,labels,setValue,units}){
 const t=copy[languageCode]||copy.en,m=messages[languageCode]||messages.en;
 const [open,show]=useState(false),[files,setFiles]=useState([]),[errors,setErrors]=useState([]);
 const [selected,select]=useState(''),[busy,setBusy]=useState('');
 const [choices,choose]=useState({}),[checked,check]=useState(false),[applied,setApplied]=useState(false);
 const run=useRef(0);
 useEffect(()=>()=>{run.current++;},[]);
 const update=list=>{setFiles(list);choose({});check(false);setApplied(false);};
 const bg={
  ko:['등록 후 분석','서류 종류','종류를 선택하고 운송의뢰를 저장하세요. 승인·접수 후 운송 서류에서 분석 결과를 확인할 수 있습니다.','등록 시 분석 예약','영어 OCR 데이터가 없습니다. 분석 PC에서 PrepareDocuments를 실행하세요.','업로드 실패. 다시 시도하세요.'],
  en:['Analyze after registration','Document type','Select each type and save the request. Review results in shipment documents after approval and acceptance.','Queued on save','English OCR data missing. Run PrepareDocuments on the worker.','Upload failed. Retry.'],
  vi:['Phân tích sau khi đăng ký','Loại chứng từ','Chọn loại và lưu yêu cầu. Xem kết quả trong chứng từ vận chuyển sau khi được duyệt và tiếp nhận.','Xếp hàng khi lưu','Thiếu dữ liệu OCR tiếng Anh. Chạy PrepareDocuments trên máy phân tích.','Tải lên thất bại. Thử lại.']
 };
 const b=bg[languageCode]||bg.en;
 const uploading=({ko:'원본 업로드 중',en:'Uploading originals',vi:'Đang tải bản gốc lên'})[languageCode];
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
 const upload=async ({file,mime},token,deferred=false)=>{
   const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});
   if(run.current!==token)return;
   return api('',{base64,mime,fileName:file.name,deferred});
 };
 const defer=async()=>{
  const token=++run.current,refs=[];
  setErrors([]);setBusy('upload');
  try{
   for(const f of files){
    const {id}=f.stagedId?{id:f.stagedId}:await upload(f,token,true);
    if(token!==run.current)return;
    setFiles(prev=>prev.map(x=>x.key===f.key?{...x,stagedId:id}:x));
    refs.push({id,role:f.later});
   }
   setValue(v=>({...v,srDocuments:refs}));
   setApplied(true);close();
  }catch{if(token===run.current)setErrors([b[5]]);}
  finally{if(token===run.current)setBusy('');}
 };
 const analyze=async (item,token)=>{
   const {id}=await upload(item,token);
   const deadline=Date.now()+900000;
   while(Date.now()<deadline){
    await new Promise(resolve=>setTimeout(resolve,3500));
    if(run.current!==token)return;
    const {status,result,match,errorCode}=await api('/'+id);
    if(run.current!==token)return;
    if(status==='FAILED')throw Error(errorCode);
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
    return {...result,id,ports,match,role:['BL','HOUSE'].includes(result.kind)?'':result.kind,number:result.data.number||''};
   }
   throw Error();
 };
 const start=async()=>{
  const token=++run.current;
  let list=files;
  setErrors([]);
  for(const f of queue){
   setBusy(f.key);
   const result=await analyze(f,token).catch(error=>error.message==='BL_OCR_UNAVAILABLE'?{ocr:true}:null);
   if(token!==run.current)return;
   if(result?.kind&&usableSrResult(result)){
    list=list.map(item=>item===f?{...item,...result}:item);
   }else{
    setErrors(prev=>[...prev,f.name+' · '+(result?.ocr?b[4]:result?m.skip:t[2])]);
   }
   update(list);
  }
  setBusy('');
 };
 const close=()=>{if(busy==='upload')return;show(false);check(false);};
 const r=reviewText[languageCode]||reviewText.en;
 const ports=Object.assign(Object.create(null),...files.map(f=>f.ports));
 const preview=open&&rows&&files.length?fillSr(job,fields,ports,units).data:job.data;
 const target={origin:'originPortCode',destination:'destinationPortCode',shipper:'shipperParty',consignee:'consigneeParty'};
 const changed=key=>preview[target[key]||key]!==job.data[target[key]||key];
 const booking=files.find(f=>['HOUSE','DIRECT'].includes(f.role))?.data?.containers;
 const fillBooking=!!booking?.length&&job.mode==='SEA'&&job.data.shipmentType!=='LCL'&&!job.data.containers?.some(c=>c.count||c.type||c.size);
 const count=Object.keys(fields).filter(changed).length+Number(fillBooking);
 const bills=files.filter(f=>['BL','MASTER','HOUSE'].includes(f.kind));
 const repeated=files.find(f=>f.match&&['HOUSE','DIRECT'].includes(f.role));
 const invoice=files.find(f=>f.match&&f.kind==='INVOICE');
 const warning=({ko:['같은 B/L로 이미 등록했거나 결재 중인 운송의뢰가 있습니다.','같은 송장 번호가 있습니다. 분할 선적 여부를 확인하세요.'],en:['This B/L has already been submitted.','Invoice number already used. Check for split shipments.'],vi:['B/L này đã được gửi.','Số hóa đơn đã dùng. Kiểm tra giao hàng từng phần.']})[languageCode];
 const validNumbers=!repeated&&bills.every(f=>f.number?.trim()&&f.number.length<=120)&&bills.filter(f=>f.role==='MASTER').length<=1;
 const note=({ko:'반영한 서류 원본은 승인·접수 후 운송건에 등록됩니다.',en:'Original files will be registered after approval and acceptance.',vi:'Chứng từ gốc sẽ được lưu sau khi phê duyệt và tiếp nhận.'})[languageCode];
 const reviewing=!!rows&&!!files.length&&!queue.length;
 const apply=()=>{
  setValue(v=>{
   const next=fillSr(v,fields,ports,units);
   if(fillBooking)next.data.containers=booking;
   return {...next,srDocuments:files.map(({id,role,number})=>({id,role,number}))};
  });
  setApplied(true);close();
 };
 return <>
 <Button size="small" startIcon={<Upload/>} disabled={locked} onClick={()=>show(true)}>
  {t[0]}{busy?' · '+(busy==='upload'?uploading:m.busy):applied?' · '+(files.some(f=>f.stagedId&&job.srDocuments?.some(d=>d.id===f.stagedId))?b[3]:m.done):files.length?' ('+files.length+')':''}
 </Button>
 <AppDialog open={open} onClose={close} fullWidth maxWidth={active?'lg':'sm'} aria-labelledby="sr-analysis-title">
  <AppDialogTitle id="sr-analysis-title" languageCode={languageCode} onClose={close}>{t[0]}</AppDialogTitle>
  <DialogContent dividers sx={{overflowWrap:'anywhere'}}>
   <Stack spacing={2}>
    <Stack direction={active?'row':'column'} alignItems="center" justifyContent="space-between" gap={1}>
     <Box>
      <Typography variant="subtitle2">{active?r.files+' ('+files.length+'/'+srLimit+')':t[3]}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{mt:0.5}}>{r.limits}</Typography>
     </Box>
     {files.length<srLimit&&<Box sx={active?{flexShrink:0}:{width:'100%',pt:1,'& .MuiButton-root':{height:'auto',py:3.5,border:'1px dashed',borderColor:'divider',bgcolor:'action.hover',textTransform:'none','&:hover':{borderColor:'primary.main',bgcolor:'action.selected'}}}}>
      <BillUploadButton accept={mime} disabled={disabled} label={active?m.add:
       <Stack component="span" alignItems="center" gap={1}>
        <Upload sx={{fontSize:32}}/>
        <Typography component="span" variant="body2" color="text.primary">{r.drop}</Typography>
        <Typography component="span" variant="subtitle2" sx={{mt:0.5,px:2.5,py:0.75,bgcolor:'primary.main',color:'primary.contrastText',borderRadius:1}}>{m.add}</Typography>
       </Stack>} languageCode={languageCode} onFiles={receive} variant={active?'outlined':'text'}/>
     </Box>}
    </Stack>
    {busy&&<LinearProgress/>}
    {!!errors.length&&<Typography role="alert" color="warning.main" variant="body2" sx={{whiteSpace:'pre-line'}}>{errors.join('\n')}</Typography>}
    {active&&<Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',md:'minmax(0,1fr) minmax(0,1fr)'},gap:2}}>
     <Stack spacing={1} sx={{minWidth:0,alignSelf:'start',position:{md:'sticky'},top:0}}>
      {files.map(f=><Stack key={f.key} direction="row" alignItems="center" sx={{borderRadius:1,pr:0.5,bgcolor:f===active?'action.selected':undefined}}>
       <Button aria-pressed={f===active} sx={{flex:1,justifyContent:'flex-start',textAlign:'left',textTransform:'none'}} startIcon={<DocumentIcon/>} color={f===active?"primary":"inherit"} onClick={()=>select(f.key)}><Typography component="span" variant="body2" noWrap title={f.name}>{f.name}</Typography></Button>
       <Typography variant="caption" role="status">{f.kind|| (busy===f.key?m.busy:m.ready)} {f.data?.number}</Typography>
       <IconButton size="small" aria-label={t[8]+' '+f.name} disabled={disabled} onClick={()=>{update(files.filter(x=>x!==f));if(job.srDocuments?.some(d=>(d.id===f.id||d.id===f.stagedId)))setValue(v=>({...v,srDocuments:v.srDocuments.filter(d=>d.id!==f.id&&d.id!==f.stagedId)}));}}><Close fontSize="small"/></IconButton>
      </Stack>)}
      <Original key={active.key} file={active.file} label={t[16]}/>
     </Stack>
     <Stack spacing={1.5} sx={{minWidth:0,pl:{md:2},borderLeft:{md:1},borderColor:{md:'divider'}}}>
      <Typography variant="subtitle1" fontWeight={600}>{r.review}</Typography>
      {queue.length>0&&<Typography variant="body2" color="text.secondary">{busy==='upload'?uploading:busy?t[1]:r.hint}</Typography>}
      {queue.length===files.length&&<><Typography variant="body2">{b[2]}</Typography>
       {files.map(f=><TextField key={f.key} select size="small" label={b[1]+' · '+f.name} value={f.later||''} disabled={disabled} onChange={e=>{
         const later=e.target.value;
         update(files.map(x=>x===f?{...x,later}:x));
         if(f.stagedId)setValue(v=>v.srDocuments?.some(d=>d.id===f.stagedId)
          ?{...v,srDocuments:v.srDocuments.map(d=>d.id===f.stagedId?{...d,role:later}:d)}:v);
        }}>
        {Object.entries({HOUSE:'House B/L',MASTER:'Master B/L',PACKING:'Packing List',INVOICE:'Commercial Invoice'}).map(([role,label])=><MenuItem key={role} value={role} disabled={['HOUSE','MASTER'].includes(role)&&files.some(x=>x!==f&&x.later===role)}>{label}</MenuItem>)}
       </TextField>)}</>}
      {reviewing&&<Typography variant="body2" color="text.secondary">{t[17]}</Typography>}
      {files.filter(f=>['HOUSE','BL'].includes(f.kind)).map(f=><TextField key={f.key} fullWidth size="small" select label={t[4]+' · '+f.name} value={f.role} disabled={disabled} onChange={e=>update(files.map(x=>x===f?{...x,role:e.target.value}:x))}>
       <MenuItem value="HOUSE">{t[5]}</MenuItem>{f.kind==='BL'&&<MenuItem value="DIRECT">{t[6]}</MenuItem>}<MenuItem value="MASTER">{t[7]}</MenuItem>
      </TextField>)}
      {bills.map(f=><TextField key={f.id} size="small" label={'B/L No. · '+f.name} required value={f.number} disabled={disabled||!!f.data.number} onChange={e=>update(files.map(x=>x===f?{...x,number:e.target.value}:x))}/>)}
      {(repeated||invoice)&&<Typography role="alert" color="warning.main" variant="body2">
       {warning?.[repeated?0:1]} {(repeated||invoice).data.number}
       {!customerMode&&(repeated||invoice).match.id&&<Button component="a" target="_blank" rel="noopener noreferrer" href={'/shipping/'+encodeURIComponent((repeated||invoice).match.id)}>{(repeated||invoice).match.number}</Button>}
      </Typography>}
      {booking?.length>0&&<Typography variant="body2">{booking.map(c=>c.count+' × '+c.size+c.type).join(' + ')} {!fillBooking&&r.keep}</Typography>}
      {reviewing&&<Typography variant="body2">{note}</Typography>}
      {files.some(f=>f.kind==='MASTER'||f.role==='MASTER')&&<Typography color="warning.main">{t[14]}</Typography>}
      {(!rows||bills.filter(f=>f.role==='MASTER').length>1)&&<Typography color="warning.main">{t[9]}</Typography>}
      {Object.entries(rows||{}).map(([key,list])=><Box key={key} sx={{display:'grid',gridTemplateColumns:'30% minmax(0,1fr)',gap:1,borderBottom:1,borderColor:'divider',pb:1}}>
       <Typography variant="subtitle2" color={list.length>1?'warning.main':'text.primary'}>{labels[key]||key}{list.length>1?' · '+t[13]:''}
        {fields[key]&&!changed(key)&&<Typography component="span" display="block" variant="caption" color="text.secondary">{job.data[target[key]||key]||job.data[key+'Id']?r.keep:r.skip}</Typography>}
       </Typography>
       <Stack spacing={0.5}>{list.map(({value,sources})=>list.length===1?
        <TextField key={value} error={invalid(key)} size="small" disabled={disabled} slotProps={{htmlInput:{'aria-label':labels[key]||key}}} value={choices[key]??value} helperText={sources.join(', ')} onChange={e=>{choose({...choices,[key]:e.target.value});check(false);setApplied(false);}}/>:
        <Button key={value} disabled={disabled} variant={choices[key]===value?'contained':'outlined'} onClick={()=>{choose({...choices,[key]:value});check(false);setApplied(false);}}>{value} · {sources.join(', ')}</Button>)}</Stack>
      </Box>)}
      {reviewing&&!count&&!Object.keys(fields).some(invalid)&&<Typography variant="body2">{r.none}</Typography>}
     </Stack>
    </Box>}
   </Stack>
  </DialogContent>
  {(busy||queue.length>0||reviewing)&&<DialogActions sx={{flexWrap:'wrap',gap:1}}>
   {reviewing&&<FormControlLabel sx={{flex:'1 1 300px',m:0}} control={<Checkbox checked={checked} disabled={disabled} onChange={e=>check(e.target.checked)}/>} label={<Typography variant="body2">{t[10]}</Typography>}/>}
   {!busy&&queue.length===files.length&&<Button variant="contained" disabled={locked||files.some(f=>!f.later)} onClick={defer}>{b[0]}</Button>}
   {busy==='upload'?<Typography>{uploading}…</Typography>:busy?<Button onClick={()=>{run.current++;setBusy('');}}>{m.stop}</Button>:queue.length?
    <Button variant="outlined" disabled={locked} onClick={start}>{m.start} ({queue.length})</Button>:
    <Button variant="contained" disabled={locked||!checked||!validNumbers||Object.keys(fields).some(invalid)} onClick={apply}>{t[11]}{count?" ("+count+")":""}</Button>}
  </DialogActions>}
 </AppDialog>
 </>;
}
