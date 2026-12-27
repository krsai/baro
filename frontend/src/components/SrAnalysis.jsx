import React,{useState,useEffect,useRef} from 'react';
import {Stack,Typography,Button,MenuItem,TextField,Paper,Checkbox,FormControlLabel} from '@mui/material';
import BillUploadButton from './BillUploadButton';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {srCandidates,fillSr} from '../utils/srDraft.mjs';

const copy={
 ko:['서류로 작성','로컬 AI 분석 중 · 직접 입력 가능','분석 실패 · 파일 확인 후 다시 시도하세요','B/L · 패킹리스트 · 상업송장 (한 번에 한 파일)','B/L 유형 확인','House · 실제 화주 확인','Direct · House 없음, 실제 화주 확인','Master · 참조 전용','삭제','서류를 분리하거나 B/L 유형을 확인하세요. 의뢰당 House 한 건만 선택하세요.','같은 화물의 서류이며 당사자와 수치를 원본과 대조했습니다','빈칸에 적용','직접 입력','직접 확인','Master의 당사자와 합산 화물은 적용하지 않습니다','선택','원본 보기','입력값 유지 · 고객과 업무 범위는 직접 선택','분석 중단','적용 완료 · 아래에서 확인하세요'],
 en:['Fill from file','Local AI running · manual entry available','Analysis failed. Check the file and retry.','B/L · Packing List · Commercial Invoice (one file at a time)','Confirm B/L type','House · actual parties checked','Direct · no House, actual parties checked','Master · reference only','Remove','Separate documents or confirm B/L type. Only one House per request.','Same shipment, parties and values checked against originals','Fill blanks','Manual entry','Review','Master parties and totals excluded','Select','View original','Existing entries kept · select customer and scope manually','Stop waiting','Applied · review below'],
 vi:['Nhập từ tệp','AI nội bộ đang xử lý · có thể nhập tay','Phân tích lỗi. Kiểm tra tệp và thử lại.','B/L · Phiếu đóng gói · Hóa đơn thương mại (từng tệp)','Xác nhận loại B/L','House · đã kiểm tra chủ hàng','Direct · không có House, đã kiểm tra chủ hàng','Master · chỉ tham khảo','Xóa','Tách chứng từ hoặc xác nhận loại B/L. Chỉ một House mỗi yêu cầu.','Cùng lô hàng, đã đối chiếu các bên và số liệu với bản gốc','Điền ô trống','Nhập tay','Kiểm tra','Loại trừ các bên và tổng của Master','Chọn','Xem bản gốc','Giữ dữ liệu đã nhập · tự chọn khách hàng và phạm vi','Dừng chờ','Đã áp dụng · kiểm tra bên dưới']
};
const mime='application/pdf,image/jpeg,image/png';
function Original({file,label}){
 const [url,setUrl]=useState('');
 useEffect(()=>{const link=URL.createObjectURL(file);setUrl(link);return()=>URL.revokeObjectURL(link);},[file]);
 return <Button component="a" href={url} target="_blank" rel="noopener noreferrer">{label}</Button>;
}
export default function SrAnalysis({orgId,customerMode,locked,languageCode,labels,setValue,units}){
 const t=copy[languageCode]||copy.en;
 const [files,setFiles]=useState([]),[pending,setPending]=useState(false),[error,setError]=useState(''),[choices,choose]=useState({}),[checked,check]=useState(false),[applied,setApplied]=useState(false);
 const run=useRef(0);
 useEffect(()=>()=>{run.current++;},[]);
 const update=list=>{setFiles(list);choose({});check(false);setError('');};
 const api=(path,body)=>requestJSON((customerMode?'/shipping-requests':'/freight/transport-jobs')+'/sr-analysis'+path+buildQueryString({orgId}),{skipCache:true,...(body?{method:'POST',body:JSON.stringify(body)}:{})});
 const analyze=async file=>{
  const token=++run.current;
  setPending(true);setError('');check(false);
  try{
   if(!mime.split(',').includes(file.type)||file.size>6291456||!file.size)throw Error();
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
    if(run.current===token)update([...files,{...result,id,file,name:file.name,ports,role:''}]);
    return;
   }
   throw Error();
  }catch{if(run.current===token)setError(t[2]);}
  finally{if(run.current===token)setPending(false);}
 };
 const rows=srCandidates(files);
 const fields=Object.fromEntries(Object.entries(rows||{}).map(([key,list])=>[key,list.length===1?list[0].value:choices[key]]));
 const disabled=locked||pending;
 if(applied)return <Typography color="primary">{t[19]}</Typography>;
 return <Stack spacing={1} sx={{overflowWrap:'anywhere'}}>
 <Typography variant="body2">{t[3]} · PDF / JPG / PNG · 6 MiB · ≤10 p.</Typography>
 <BillUploadButton accept={mime} disabled={disabled||files.length>=5} label={pending?t[1]:t[0]} languageCode={languageCode} onFile={analyze} onError={setError} variant="outlined"/>
 {pending&&<Button onClick={()=>{run.current++;setPending(false);}}>{t[18]}</Button>}
 {error&&<Typography role="alert" color="error">{error}</Typography>}
 {files.map(f=><Paper key={f.id} variant="outlined" sx={{p:1}}>
 <Typography>{f.name} · {f.kind} {f.data.number}</Typography>
 <Original file={f.file} label={t[16]}/><Button disabled={disabled} onClick={()=>update(files.filter(x=>x!==f))}>{t[8]}</Button>
 {['HOUSE','BL'].includes(f.kind)&&<TextField fullWidth size="small" select label={t[4]} value={f.role} disabled={disabled} onChange={e=>update(files.map(x=>x===f?{...x,role:e.target.value}:x))}>
 <MenuItem value="HOUSE">{t[5]}</MenuItem>{f.kind==='BL'&&<MenuItem value="DIRECT">{t[6]}</MenuItem>}<MenuItem value="MASTER">{t[7]}</MenuItem></TextField>}
 {(f.kind==='MASTER'||f.role==='MASTER')&&<Typography color="warning.main">{t[14]}</Typography>}
 </Paper>)}
 {!rows&&<Typography color="warning.main">{t[9]}</Typography>}
 {Object.entries(rows||{}).map(([key,list])=><Stack key={key} spacing={0.5}>
 <Typography variant="subtitle2">{labels[key]||key}{list.length>1?' · '+t[13]:''}</Typography>
 {list.map(({value,sources})=>list.length===1?<Typography key={value}>{value} · {sources.join(', ')}</Typography>:<Button key={value} disabled={disabled} variant={choices[key]===value?'contained':'outlined'} onClick={()=>{choose({...choices,[key]:value});check(false);}}>{value} · {sources.join(', ')}</Button>)}
 </Stack>)}
 {!!Object.keys(fields).length&&<>
 <Typography variant="body2">{t[17]}</Typography>
 <FormControlLabel control={<Checkbox checked={checked} disabled={disabled} onChange={e=>check(e.target.checked)}/>} label={t[10]}/>
 <Button variant="contained" disabled={disabled||!checked||Object.values(fields).some(v=>!v)} onClick={()=>{
 const ports=Object.assign(Object.create(null),...files.map(f=>f.ports));
 setValue(v=>fillSr(v,fields,ports,units));setApplied(true);
 }}>{t[11]}</Button></>}
 {!!files.length&&<Button disabled={disabled} onClick={()=>update([])}>{t[12]}</Button>}
 </Stack>;
}
