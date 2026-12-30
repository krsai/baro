import React,{useEffect,useRef,useState} from 'react';
import AppNotice from './AppNotice';
import {Box,Button,MenuItem,Select,Stack,Typography} from '@mui/material';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {visiblePoll} from '../utils/visiblePoll';
import {instructionDraft} from '../utils/instructionRows.mjs';

const labels={
 ko:['작업지시서','AI 자동 입력','원본만 첨부','직접 입력하거나 작지를 여러 장 선택하세요. 주문 저장 시 원본도 함께 보관합니다.','대기 중','분석 중','분석 실패 · 원본을 보고 직접 입력하세요.','적용','첨부 제외','파일당 6MB 이하의 XLSX, XLS, PDF, PNG, JPG 파일을 선택하세요.','파일 처리 실패','다시 조회','발주자를 선택하세요.','주문번호가 다릅니다.','미연결 항목이 있습니다. 스타일·색상·성별·사이즈를 확인하세요.','수량 중복 가능성','확인 후 합산','입력 반영됨','분석 완료','원본 첨부','현재 수량 + 추가 수량 = 합계','분석이 끝나기 전에 주문을 저장하면 원본만 첨부됩니다.','파일 업로드 중','기존 주문번호와 납기일은 유지합니다.','원본 다운로드'],
 en:['Work instructions','Fill with AI','Attach only','Enter manually or select multiple files. Originals are linked when saving.','Queued','Analyzing','Analysis failed. Enter manually.','Apply','Remove','Select XLSX, XLS, PDF, PNG or JPG up to 6 MB each.','File request failed','Refresh','Select a buyer.','Different order number.','Check unmatched style, color, gender or size.','Possible duplicate','Confirm addition','Applied','Ready','Attached','Current + added = total','Saving before analysis finishes attaches originals only.','Uploading','Existing order number and due date are kept.','Download original'],
 vi:['Tài liệu sản xuất','Nhập bằng AI','Chỉ đính kèm','Nhập thủ công hoặc chọn nhiều tệp. Bản gốc được lưu cùng đơn hàng.','Đang chờ','Đang phân tích','Phân tích thất bại. Vui lòng nhập thủ công.','Áp dụng','Bỏ tệp','Chọn XLSX, XLS, PDF, PNG hoặc JPG tối đa 6 MB mỗi tệp.','Lỗi xử lý tệp','Tải lại','Chọn bên đặt hàng.','Khác số đơn hàng.','Kiểm tra mã hàng, màu, giới tính và cỡ chưa khớp.','Có thể trùng số lượng','Xác nhận cộng','Đã áp dụng','Đã phân tích','Đã đính kèm','Hiện tại + thêm = tổng','Lưu trước khi phân tích xong sẽ chỉ đính kèm bản gốc.','Đang tải lên','Giữ số đơn và hạn giao đã nhập.','Tải bản gốc']
};
const fieldLabels={ko:{style:'스타일',color:'색상',gender:'성별',size:'사이즈'},en:{style:'Style',color:'Color',gender:'Gender',size:'Size'},vi:{style:'Mã hàng',color:'Màu',gender:'Giới tính',size:'Cỡ'}};
const pending=f=>['PENDING','PROCESSING'].includes(f.status);
function encode(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(reader.result.split(',')[1]);
  reader.onerror=reject;reader.readAsDataURL(file);
 });
}
export default function OrderInstructions({orgId,order,revision,languageCode,disabled,uploading,setUploading,files,setFiles,form,setForm,options,buyers,selectBuyer}){
 const t=labels[languageCode]||labels.en;
 const [saved,setSaved]=useState([]),[error,setError]=useState(''),[reload,setReload]=useState(0);
 const live=useRef(true),lock=useRef(false);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 const ids=files.filter(pending).map(f=>f.id).join(',');
 const url=(suffix,params)=>'/orders/instructions/'+suffix+buildQueryString({orgId,...params});
 useEffect(()=>{
  if(!order&&!ids)return;
  let active=true,cancel;
  const load=async()=>{
   try{
    const rows=await requestJSON(url('files',{order,ids}),{skipCache:true,skipGlobalLoading:true});
    if(!active)return;
    if(!Array.isArray(rows))throw Error();
    const wanted=ids?ids.split(','):[];
    if(wanted.some(id=>!rows.some(r=>r.id===id)))throw Error();
    if(order)setSaved(rows.filter(r=>!wanted.includes(r.id)));
    if(ids)setFiles(old=>old.map(f=>rows.find(r=>r.id===f.id)||f));
    if(rows.some(pending))cancel=visiblePoll(load,4000);
   }catch{if(active)setError(t[10]);}
  };
  load();
  return()=>{active=false;cancel?.();};
 },[orgId,order,revision,ids,reload]);
 async function upload(event,analyze){
  const selected=Array.from(event.target.files);event.target.value='';
  if(!selected.length||lock.current||disabled)return;
  if(files.length+selected.length>50||selected.some(f=>!f.size||f.size>6291456||!/[.](xlsx?|pdf|png|jpe?g)$/i.test(f.name))){setError(t[9]+' (max 50)');return;}
  lock.current=true;setUploading(true);setError('');
  try{
   for(const file of selected){
    if(!live.current)break;
    const base64=await encode(file);
    if(!live.current)break;
    const row=await requestJSON(url('upload'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fileName:file.name,base64,analyze}),skipGlobalLoading:true});
    if(live.current)setFiles(old=>[...old,row]);
   }
  }catch{if(live.current)setError(t[10]);}
  finally{lock.current=false;if(live.current)setUploading(false);}
 }
 async function download(file){
  try{
   const data=await requestJSON(url('files/'+encodeURIComponent(file.id)),{skipCache:true});
   if(!live.current)return;
   const link=document.createElement('a');
   link.href=URL.createObjectURL(new Blob([Uint8Array.from(atob(data.base64),c=>c.charCodeAt(0))],{type:data.mime}));
   link.download=file.fileName;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }catch{setError(t[10]);}
 }
 const busy=disabled||uploading;
 return <Stack spacing={1} sx={{mb:2}}>
  <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
   <Typography fontWeight={700}>{t[0]} ({files.length+saved.length})</Typography>
   {!disabled&&[true,false].map(ai=><Button component="label" key={String(ai)} variant={ai?'outlined':'text'} disabled={busy}>{t[ai?1:2]}
    <input hidden type="file" multiple disabled={busy} accept=".xlsx,.xls,.pdf,.png,.jpg,.jpeg" onChange={e=>upload(e,ai)}/>
   </Button>)}
   {!disabled&&<Typography variant="caption" color="text.secondary">{uploading?t[22]:ids?t[21]:t[3]}</Typography>}
  </Stack>
  {error&&<AppNotice languageCode={languageCode} severity="error" action={<Button onClick={()=>{setError('');setReload(n=>n+1);}}>{t[11]}</Button>}>{error}</AppNotice>}
  {[...saved,...files].map(file=>{
   const draft=files.includes(file),r=draft&&!file.applied&&file.result;
   const plan=r&&instructionDraft(form,r,options);
   const matches=r?.buyer?buyers.filter(b=>[b.name,b.nameKo,b.nameVi].some(n=>n?.trim().toUpperCase()===r.buyer.trim().toUpperCase())):[];
   const buyerConflict=matches.length===1&&form.buyerOrgId&&Number(matches[0].id)!==Number(form.buyerOrgId);
   const reason=plan&&(plan.conflicting?t[13]:buyerConflict||(r.rows.length&&!form.buyerOrgId)?t[12]:plan.missing.length?t[14]:'');
   return <Box key={file.id} sx={{borderTop:1,borderColor:'divider',pt:0.5}}>
    <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
     <Button title={file.originalFileName||t[24]} onClick={()=>download(file)} sx={{overflowWrap:'anywhere'}}>{file.fileName}</Button>
     <Typography variant="caption">{file.applied?t[17]:t[{PENDING:4,PROCESSING:5,FAILED:6,READY:18,ATTACHED:19}[file.status]]}</Typography>
     {draft&&!file.applied&&<Button disabled={busy} onClick={()=>setFiles(old=>old.filter(f=>f.id!==file.id))}>{t[8]}</Button>}
    </Stack>
    {r&&<Stack spacing={0.5} alignItems="flex-start">
     <Typography variant="body2">{[r.orderNumber,r.buyer,r.dueDate].filter(Boolean).join(' · ')}</Typography>
     <Box sx={{maxHeight:135,overflow:'auto',width:'100%',whiteSpace:'pre-wrap',fontSize:13}}>{r.rows.map(a=>[a.style,a.color,a.gender,a.size,a.quantity].join(' · ')).join('\n')}</Box>
     {reason&&<Typography color="warning.dark">{reason}</Typography>}
     {!form.buyerOrgId&&matches.length===1&&<Button onClick={()=>selectBuyer(null,matches[0])} disabled={busy}>{t[7]} · {matches[0].name}</Button>}
     {!!form.buyerOrgId&&plan.missing.length>0&&<Box sx={{maxHeight:180,overflow:'auto',width:'100%'}}>
      {plan.missing.map(({index,fields})=>{
       const row=r.rows[index];
       return <Stack direction="row" key={index} alignItems="center" flexWrap="wrap" gap={1} py={0.5}>
        <Typography variant="caption">{[row.style,row.color,row.gender,row.size,row.quantity].join(' · ')}</Typography>
        {fields.map(field=>{
         const choices={style:options.styles,color:options.colors,size:options.sizes,gender:options.genders}[field];
         const label=(fieldLabels[languageCode]||fieldLabels.en)[field];
         return <Select key={field} disabled={busy} displayEmpty size="small" inputProps={{"aria-label":label}} sx={{maxWidth:230}} value="" onChange={event=>{
          const value=event.target.value;
          setFiles(old=>old.map(f=>f.id===file.id?{...f,result:{...r,rows:r.rows.map((a,i)=>i===index?{...a,[field]:value}:a)}}:f));
         }}>
          <MenuItem value="" disabled>{label}</MenuItem>
          {choices.map(o=><MenuItem key={o.id??o} value={o.code||o.name||o}>{typeof o==='string'?o:[o.code,o.displayName||o.name].filter(Boolean).join(' · ')}</MenuItem>)}
         </Select>;
        })}
       </Stack>;
      })}
     </Box>}
     {!!plan.overlaps.length&&<Box role="note" sx={{color:"warning.dark",p:1,whiteSpace:'pre-line',maxHeight:150,overflow:'auto'}}>{[t[15],t[20],...plan.overlaps].join('\n')}</Box>}
     <Stack direction="row" gap={1} alignItems="center">
      <Button variant="contained" disabled={busy||!!reason} onClick={()=>{setForm(plan.next);setFiles(old=>old.map(f=>f.id===file.id?{...f,applied:true}:f));}}>{plan.overlaps.length?t[16]:t[7]}</Button>
      <Typography variant="caption">{t[23]}</Typography>
     </Stack>
    </Stack>}
   </Box>;
  })}
 </Stack>;
}
