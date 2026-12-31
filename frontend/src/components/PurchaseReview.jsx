import React,{useState,useEffect,useRef} from 'react';
import {Stack,Button,Typography,TextField,Checkbox,FormControlLabel,Box,Select,MenuItem} from '@mui/material';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {nasEvidence,evidenceFileName,openEvidenceFile} from '../utils/evidenceAttachments.mjs';
import {purchaseInboxText} from './PurchaseReviewInbox';
import {accountingCodeSearchValues} from '../utils/accountingCode.mjs';
import {servicePlanText} from '../constants/shippingServicePlan';
import {routeScopeText} from '../constants/freightRouteScope';
import {matchesAccountingDirection} from '../constants/accountingDirection';
import {CURRENCY_CODES} from '../constants/currencies';
import {fields,stageCheck,proposedRow,payable,samePayments,fingerprint,reviewReady} from '../utils/purchaseReview.mjs';

const words={
 ko:['AI 청구서 분석','먼저 증빙에 PDF, JPG, PNG 또는 Excel을 첨부하세요.','재판독','로컬 AI 처리 대기 중','분석 실패 · 파일과 AI 연결을 확인하세요.','원본 보기','최초 판독','재판독 결과','입력표에 적용','청구서 번호','최종 지급액','통화별 합계가 다릅니다. 원본과 입력표를 확인하세요.','원본·BL·업무 범위·파트너·통화별 지급액을 확인했습니다.','검토 이력','업무 범위 외','구간 미배정','다른 구간 · 일괄 청구 확인','구간 확인 필요','배정 일치','이미 등록한 청구서입니다.','현재 입력','직접 수정','청구 업체','정산처 배정을 운송 상세에서 확인하세요.','입력표에서 금액을 직접 확인하세요.','증빙을 다시 첨부하세요.','BL 확인 필요','지급액 수정','검토 취소','검토 대상 증빙','항목','적용 전','확정값'],
 en:['Analyze invoice','Attach a PDF, JPG, PNG or Excel file as evidence first.','Read again','Waiting for local AI','Analysis failed. Check the file and AI connection.','View original','First reading','New reading','Apply to form','Invoice number','Payable','Totals differ. Check the original and the form.','I checked the original, BL, scope, partner and totals by currency.','Review history','Outside scope','Unassigned','Other stage · check combined billing','Check stage','Assigned','Already registered','Current input','Manual edit','Supplier','Check partner assignments in shipment details.','Check amounts in the form.','Reattach evidence.','Check BL','Edit payable','Cancel review','Source file','Field','Before','Final'],
 vi:['AI đọc hóa đơn','Đính kèm PDF, JPG, PNG hoặc Excel trước.','Đọc lại','Đang chờ AI','Lỗi phân tích. Kiểm tra tệp và kết nối AI.','Xem bản gốc','Lần đầu','Đọc lại','Áp dụng','Số hóa đơn','Phải trả','Tổng tiền khác nhau. Kiểm tra bản gốc và bảng nhập.','Tôi đã kiểm tra bản gốc, BL, phạm vi, đối tác và tổng theo tiền tệ.','Lịch sử kiểm tra','Ngoài phạm vi','Chưa phân công','Chặng khác · kiểm tra hóa đơn gộp','Kiểm tra chặng','Khớp','Đã đăng ký','Hiện tại','Sửa thủ công','Nhà cung cấp','Kiểm tra phân công trong chi tiết vận chuyển.','Kiểm tra số tiền trong bảng.','Đính kèm lại.','Kiểm tra BL','Sửa số tiền','Hủy kiểm tra','Tệp nguồn','Mục','Trước','Cuối']
};
const norm=v=>String(v||'').trim().toUpperCase();
const mappingText={
 ko:{AUTO:'자동 제안',REVIEW:'코드 확인 필요',exclude:'이번 저장에서 제외',add:'입력표에 추가',VERIFIED:'파트너 검증 이력',EXACT:'명칭 일치',AI:'AI 판단',confirm:'코드 확인',done:'사용자 확인',select:'입력표에서 코드를 선택하세요.'},
 en:{AUTO:'Suggested',REVIEW:'Check code',exclude:'Exclude from this save',add:'Add to table',VERIFIED:'Partner history',EXACT:'Exact match',AI:'AI',confirm:'Confirm code',done:'User verified',select:'Select a code in the entry table.'},
 vi:{AUTO:'Đề xuất',REVIEW:'Cần kiểm tra mã',exclude:'Loại khỏi lần lưu này',add:'Thêm vào bảng',VERIFIED:'Lịch sử đối tác',EXACT:'Khớp tên',AI:'AI',confirm:'Xác nhận mã',done:'Đã xác nhận',select:'Chọn mã trong bảng nhập liệu.'}
};
const summary=rows=>rows.map(p=>p.currencyCode+' '+p.total).join(' · ');
const stages={pickup:'픽업',originHandling:'출발 터미널',mainCarriage:'본운송',destinationHandling:'도착 터미널',delivery:'배송',packing:'포장',exportCustoms:'수출 통관',importCustoms:'수입 통관'};
export default function PurchaseReview({onQueueBusy,resume,edit,setEdit,line,summarize,orgId,job,data,parties,confirmReplace,disabled,languageCode,t}){
 const inbox=purchaseInboxText[languageCode]||purchaseInboxText.en;
 const labels=mappingText[languageCode]||mappingText.en;
 const w=words[languageCode]||words.en;
 const plan=servicePlanText[languageCode]||servicePlanText.en;
 const scopeText=routeScopeText[languageCode]||routeScopeText.en;
 const stageName=stage=>plan[stage]||(languageCode==='ko'?stages[stage]:stage)||'—';
 const boundary=node=>node==='MAIN_CARRIAGE'?plan.mainCarriage:scopeText[node]||'—';
 const [first,setFirst]=useState(null),[last,setLast]=useState(null),[pending,setPending]=useState(()=>resume&&!resume.stale&&resume.status!=='FAILED'?{id:resume.id,attachmentId:resume.attachmentId}:null),[error,setError]=useState(''),[history,setHistory]=useState(null),[source,setSource]=useState('');
 const live=useRef(true);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 const files=(edit.evidenceFiles||[]).filter(nasEvidence);
 const file=files.find(f=>f.path===source)||files[0],attachmentId=file?.path.split('/')[2];
 const initialFiles=useRef(files.length),restored=useRef(resume?.id);
 useEffect(()=>{
  if(!resume||resume.id===restored.current||pending||first||edit.version||resume.stale||resume.status==='FAILED')return;
  restored.current=resume.id;
  setSource(resume.file.path);
  setPending({id:resume.id,attachmentId:resume.attachmentId});
 },[resume,pending,first,edit.version]);
 const root='/shipping-requests/'+encodeURIComponent(job.id),url=root+'/purchase-reviews',query=buildQueryString({orgId});
 const a=edit.purchaseReview;
 const update=changes=>setEdit(old=>({...old,purchaseReview:{...old.purchaseReview,...changes,confirmed:false}}));
 const content=()=>requestJSON('/evidence-attachments/'+attachmentId+'/content'+query,{skipCache:true});
 const analyze=async()=>{
  if(!file||pending||disabled||first&&first.attachmentId!==attachmentId)return;
  const id=crypto.randomUUID();
  if(a)update({});
  onQueueBusy(true);setError('');setPending({id,loading:true,attachmentId});
  try{
   const original=await content();
   if(!live.current)return;
   await requestJSON(url+query,{method:'POST',body:JSON.stringify({id,partyId:edit.partyId,chargeId:edit.id,targetBillId:edit.targetBillId,attachmentId,base64:original.contentBase64})});
   if(live.current)setPending({id,attachmentId});
  }catch{if(live.current){setError(w[4]);setPending(null);}}
  finally{if(live.current)onQueueBusy(false);}
 };
 useEffect(()=>{
  if(disabled||edit.version||first||pending)return;
  const added=initialFiles.current===0&&files.length===1;
  initialFiles.current=files.length;
  if(added&&/\.(pdf|jpe?g|png|xlsx?)$/i.test(evidenceFileName(file)))analyze();
 },[disabled,edit.version,attachmentId,files.length,first,pending]);
 useEffect(()=>{
  if(!pending||pending.loading)return;
  if(!files.some(f=>f.path.split('/')[2]===pending.attachmentId)){setPending(null);return;}
  let stop=false,timer;
  async function poll(){
   try{
    const r=await requestJSON(url+'/'+pending.id+buildQueryString({orgId,chargeId:edit.id,attachmentId:pending.attachmentId}),{skipCache:true});
    if(stop)return;
    if(r.status==='FAILED')throw Error();
    if(r.status!=='READY'){timer=setTimeout(poll,3000);return;}
    if(r.duplicate){setError(w[19]);setPending(null);return;}
    setFirst(old=>old||{...r,attachmentId:pending.attachmentId});setLast(r);setPending(null);
   }catch{if(!stop){setError(w[4]);setPending(null);}}
  }
  poll();return()=>{stop=true;clearTimeout(timer);};
 },[pending,url,orgId,edit.id,w,edit.evidenceFiles]);
 const label=k=>({currencyCode:t.currency,quantityUnit:t.unit,vatRate:'VAT (%)',unitPrice:t.unitPrice,quantity:t.quantity,description:t.description}[k]||k);
 const allowed=data.currencies.map(c=>c.code).filter(c=>CURRENCY_CODES.includes(c));
 if(edit.version)return <Stack>
  <Button sx={{alignSelf:'start'}} onClick={async()=>{try{setHistory(history?null:await requestJSON(root+'/purchase-history/'+edit.id+query,{skipCache:true}));}catch{setError(w[4]);}}}>{w[13]}</Button>
  {error}{history?.length===0&&'—'}
  {history?.map(h=><Box key={h.id}><strong>{h.decision.name} · {new Date(h.confirmedAt).toLocaleString()} · {h.decision.number} · {summary(h.decision.payments)}</strong>
   <div>{w[6]} · {h.decision.first.number} · {summary(h.decision.first.payments)} · {new Date(h.decision.firstAt).toLocaleString()}</div>
   <div>{w[7]} · {h.result.number} · {summary(h.result.payments)} · {new Date(h.decision.reviewedAt).toLocaleString()}</div>
   <div>{w[22]} · {h.result.supplier} → {data.parties.find(p=>p.id===h.decision.partyId)?.name||h.decision.partyId} · {h.decision.chargeDate}</div>
   {h.decision.excluded?.map(({id,item})=>{
    if(edit.entryLines.some(l=>l.id===id))return null;
    return <Button key={id} disabled={disabled||edit.entryLines.length>=50} onClick={()=>setEdit(old=>summarize(old,[...old.entryLines,
     {...line(),...proposedRow(item,allowed),id}]))}>{labels.add} · {item.description} · {item.currencyCode} {item.net}</Button>;
   })}
   {h.decision.lines.map((l,index)=>{const i=h.decision.previousIds.indexOf(l.id);return <details key={l.id}><summary>{index+1}. {l.description} · {l.currencyCode} {l.amount}</summary>
    {h.decision.codeMappings?.filter(m=>m.lineId===l.id).map(m=><div key={m.lineId}>{m.description} · {labels[m.suggestion.source]} {m.suggestion.options.join(' / ')} → {m.code} · {m.verified?labels.done:labels.AUTO} · {m.suggestion.reason}</div>)}
    {fields.map(k=><div key={k}>{label(k)} · {w[31]} {h.decision.previous?.[i]?.[k]||'—'} · {w[6]} {h.decision.first.lines[i]?.[k]||'—'} · {w[7]} {h.result.lines[i]?.[k]||'—'} · {w[32]} {l[k]} ({w[{first:6,last:7,keep:20}[h.decision.choices[l.id]?.[k]]??(h.decision.choices[l.id]?.[k]==='manual'?21:7)]})</div>)}</details>;})}
  </Box>)}
 </Stack>;
 const r=last?.result;
 const matches=parties.filter(p=>r?.supplier&&[p.name,p.nameKo,p.nameVi].some(n=>norm(n)===norm(r.supplier)));
 const target=data.bills?.find(b=>b.id===edit.targetBillId);
 const totals=payable(edit.entryLines);
 const equal=a&&samePayments(totals,a.payments);
 const partyId=edit.partyId||(matches.length===1?matches[0].id:null);
 const needsCheck=a&&a.mappedParty!==edit.partyId&&edit.entryLines.some(l=>l.transactionCodeId&&a.previousIds.includes(l.id)&&a.choices[l.id]?.transactionCodeId!=='manual');
 const exclude=id=>{
  const rows=edit.entryLines.filter(l=>l.id!==id);
  const payments=payable(rows);
  const review={...a,excludedIds:[...(a.excludedIds||[]),id],confirmed:false,payments:equal&&payments.length?payments:a.payments};
  setEdit(summarize({...edit,purchaseReview:review},rows));
 };
 const apply=async()=>{
  if((edit.entryLines.length>1||edit.entryLines.some(l=>l.description||l.unitPrice||l.transactionCodeId))&&!await confirmReplace())return;
  if(!live.current)return;
  const previous=edit.entryLines;
  const rows=r.lines.map((item,i)=>{
   const proposed=proposedRow(item,allowed,r.payments);
   const old={...line(),id:previous[i]?.id||crypto.randomUUID()};
   const codes=data.codes.filter(c=>matchesAccountingDirection(c,'OUT')&&accountingCodeSearchValues(c).some(v=>norm(v)===norm(item.description)));
   const suggestion=r.codeSuggestions?.[i];
   const code=suggestion?data.codes.find(c=>c.id===suggestion.transactionCodeId&&matchesAccountingDirection(c,'OUT')&&
    (suggestion.partyId==null||suggestion.partyId===partyId)):codes.length===1?codes[0]:null;
   return {...old,...proposed,...(code?{transactionCodeId:code.id,code:code.code,codeDescription:code.nameEn||''}:{})};
  });
  const choices=Object.fromEntries(rows.map(l=>[l.id,Object.fromEntries(fields.map(k=>[k,first.id===last.id?'first':last.id]))]));
  setEdit(summarize({...edit,partyId,
   remark:edit.remark||r.remark,chargeDate:/^\d{4}-\d\d-\d\d$/.test(r.chargeDate)?r.chargeDate:edit.chargeDate,
   purchaseReview:{id:last.id,appliedId:last.id,mappedParty:partyId,firstId:first.id,header:{chargeDate:edit.chargeDate,partyId:edit.partyId,remark:edit.remark},previous,previousIds:rows.map(l=>l.id),choices,number:r.number,payments:r.payments.map(({currencyCode,total})=>({currencyCode,total})),confirmed:false,attachmentId}},rows));
 };
 const choose=(i,k,from)=>{
  const current=edit.entryLines.find(l=>l.id===a.previousIds[i]);
  const raw=from==='first'?first.result.lines[i]:r.lines[i];
  const value=from==='keep'?a.previous[i]?.[k]:raw&&proposedRow(raw,allowed,from==='first'?first.result.payments:r.payments)[k];
  if(value==null||!current)return;
  const choices={...a.choices,[current.id]:{...a.choices[current.id],[k]:from==='last'?last.id:from}};
  setEdit(summarize({...edit,purchaseReview:{...a,id:last.id,confirmed:false,choices}},edit.entryLines.map(l=>l.id===current.id?{...l,[k]:value}:l)));
 };
 const locked=disabled||!!pending;
 return <Stack spacing={1} sx={{py:1}}>
  <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
   {files.length>1&&<Select size="small" inputProps={{'aria-label':w[29]}} sx={{maxWidth:'100%'}}
    disabled={locked||!!first} value={file.path} onChange={e=>setSource(e.target.value)}>
    {files.map(f=><MenuItem key={f.path} value={f.path}>{evidenceFileName(f)}</MenuItem>)}
   </Select>}
   <Button variant="outlined" disabled={locked||!file||!!first&&first.attachmentId!==attachmentId} onClick={analyze}>{first?w[2]:w[0]}</Button>
   {first&&<Button disabled={locked} onClick={async()=>{
    if(a){
     if(!await confirmReplace()||!live.current)return;
     const {purchaseReview,...rest}=edit;
     setEdit(summarize({...rest,...a.header},a.previous));
    }
    setFirst(null);setLast(null);setSource('');setError('');
   }}>{w[28]}</Button>}
   {!file&&<Typography variant="caption">{w[1]}</Typography>}
   {file&&<Button onClick={async()=>{const popup=window.open('','_blank');try{const f=await content();if(live.current)openEvidenceFile(f,popup);else popup?.close();}catch{popup?.close();setError(w[4]);}}}>{w[5]} · {evidenceFileName(file)}</Button>}
   {pending&&<span>{w[3]}{!pending.loading&&' · '+inbox[6]}</span>}{!pending&&!first&&(resume?.stale||resume?.status==='FAILED')&&<Typography color="warning.main">{inbox[4]}</Typography>}{error&&<Typography color="error">{error}</Typography>}
  </Stack>
  {!r&&edit.partyId&&job.stagePartnerIds&&<Typography variant="caption">
   {Object.entries(job.stagePartnerIds).filter(([,ids])=>ids.includes(edit.partyId)).map(([stage])=>{
    const scope=job.data?.workScope||{};
    const state=stageCheck({...job,start:scope.startPoint||scope.start,end:scope.endPoint||scope.end,partners:job.stagePartnerIds,services:job.data?.servicePlan?.services},stage,edit.partyId);
    return stageName(stage)+' · '+w[state==='outside'?14:state==='match'?18:17];
   }).join(' / ')}
  </Typography>}
  {r&&<Box sx={{maxHeight:340,overflow:'auto',border:1,borderColor:'divider',borderRadius:1,p:1}}>
   <strong>{w[22]} · {r.supplier} · {r.number} · {r.chargeDate} · BL {r.bill||'—'}</strong>
   <Typography color="warning.main">{matches.length!==1||edit.partyId&&matches[0]?.id!==edit.partyId?w[23]:''} {(!r.bill||!target?.number||norm(target.number)!==norm(r.bill))&&w[26]}</Typography>
   <Typography variant="body2">{scopeText.title} · {boundary(last.context.start)} → {boundary(last.context.end)} · {r.remark}</Typography>
   {first.id!==last.id&&<details><summary>{w[6]} · {first.result.number} · {summary(first.result.payments)}</summary>
    <div>{first.result.supplier} · {first.result.chargeDate} · BL {first.result.bill}</div>
    {first.result.lines.map((l,i)=><div key={i}>{i+1}. {l.description} · {l.quantity} {l.quantityUnit} × {l.priceCurrency} {l.unitPrice} · {l.currencyCode} {l.net} + VAT {l.vat} · {l.evidence}</div>)}
   </details>}
   {r.lines.map((item,i)=>{
    const current=a&&edit.entryLines.find(l=>l.id===a.previousIds[i]);
    const suggestion=r.codeSuggestions?.[i];
    const checked=current&&a.choices[current.id]?.transactionCodeId==='manual';
    const review=suggestion&&(suggestion.status!=='AUTO'||suggestion.partyId!=null&&suggestion.partyId!==partyId||a&&!current?.transactionCodeId||needsCheck&&!checked);
    const state=stageCheck(last.context,item.stage,edit.partyId);
    const service=last.context.services?.[item.stage];
    const assigned=(Object.hasOwn(last.context.partners,item.stage)?last.context.partners[item.stage]:[]).map(id=>data.parties.find(p=>p.id===id)?.name||id);
    return <Box key={i} sx={{borderBottom:1,borderColor:'divider',py:1}}>
     <Typography color={state==='match'?'success.main':'warning.main'}>{i+1}. {item.description} · {stageName(item.stage)} · {assigned.join(', ')} · {w[{outside:14,missing:15,other:16,unknown:17,match:18}[state]]}</Typography>
     {current&&!current.transactionCodeId&&edit.entryLines.length>1&&<Button size="small" disabled={locked} onClick={()=>exclude(current.id)}>{labels.exclude}</Button>}
     {(!a||current)&&suggestion?.status!=='MISSING'&&(suggestion||needsCheck)&&<Stack direction="row" alignItems="center" useFlexGap flexWrap="wrap" gap={1}>
      <Typography color={review&&!checked?'warning.main':'text.secondary'} variant="body2">
       {suggestion?<>{labels[suggestion.source]} · {suggestion.options.join(' / ')} · {labels[review&&suggestion.status==='AUTO'?'REVIEW':suggestion.status]} {suggestion.reason}</>:labels.REVIEW}
       {current?.transactionCodeId?' → '+current.code+(checked?' · '+labels.done:''):a?' '+labels.select:''}
      </Typography>
      {current?.transactionCodeId&&!checked&&<Button size="small" disabled={locked} onClick={()=>update({choices:{...a.choices,[current.id]:{...a.choices[current.id],transactionCodeId:'manual'}}})}>{labels.confirm}</Button>}
     </Stack>}
     {service&&<Typography variant="caption">{plan.bearer} · {plan[service.bearer]||plan.UNCONFIRMED} · {plan.quote} · {plan[service.quote]||plan.UNCONFIRMED}</Typography>}
     <div>{item.quantity} {item.quantityUnit} × {item.priceCurrency||'?'} {item.unitPrice} {item.rate&&' × '+item.rate} → {item.currencyCode||'?'} {item.net} + VAT {item.vatRate||'?'}% {item.vatCurrency} {item.vat}</div>
     <Typography variant="caption">{item.evidence}</Typography>
     {a&&current&&<details open={first.id!==last.id}><summary>{w[30]}</summary>
      {fields.map(k=><Stack key={k} direction="row" alignItems="center" spacing={1}>
       <strong>{label(k)} · {current[k]}</strong>
       {['keep','first','last'].map((from,n)=>{
        const raw=[a.previous[i],first.result.lines[i],item][n];
        return raw&&(n!==2||last.id!==first.id)&&<Button key={from} disabled={locked} onClick={()=>choose(i,k,from)}>{w[[20,6,7][n]]} · {raw[k]||'—'}</Button>;
       })}
      </Stack>)}</details>}
    </Box>;
   })}
   {!!last.warnings?.length&&<Typography color="warning.main">{w[24]} {last.warnings.join(' · ')}</Typography> }
   <strong>{w[10]} · {summary(r.payments)}</strong>
   {r.payments.map((p,i)=><div key={i}>{p.evidence}</div>)}
   {!a&&<Button variant="contained" disabled={locked||first.attachmentId!==attachmentId} onClick={apply}>{w[8]}</Button>}
  </Box>}
  {a&&<Stack spacing={1}>
   {needsCheck&&a.previousIds.slice(r.lines.length).map(id=>{
    const current=edit.entryLines.find(l=>l.id===id);
    if(!current?.transactionCodeId||a.choices[id]?.transactionCodeId==='manual')return null;
    return <Button key={id} disabled={locked} onClick={()=>update({choices:{...a.choices,[id]:{...a.choices[id],transactionCodeId:'manual'}}})}>{labels.confirm} · {current.description} → {current.code}</Button>;
   })}
   <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center">
    <TextField size="small" label={w[9]} value={a.number} disabled={locked} onChange={e=>update({number:e.target.value})}/>
    {a.payments.map((p,i)=><TextField key={i} size="small" label={w[10]+' '+p.currencyCode} disabled={locked} value={p.total} onChange={e=>update({payments:a.payments.map((v,j)=>i===j?{...v,total:e.target.value}:v)})}/>)}
    <Button disabled={locked||!totals.length} onClick={()=>update({payments:totals.map(p=>({currencyCode:p.currencyCode,total:''}))})}>{w[27]}</Button>
    <strong>{summary(totals)}</strong>
   </Stack>
   {!equal&&<Typography color="error">{w[11]}</Typography>}
   {a.attachmentId!==attachmentId&&<Typography color="error">{w[25]}</Typography>}
   <FormControlLabel label={w[12]} control={<Checkbox checked={reviewReady(edit)&&last?.id===a.id} disabled={locked||needsCheck||!equal||!a.number.trim()||!last||a.attachmentId!==attachmentId} onChange={e=>setEdit({...edit,purchaseReview:{...a,id:last.id,confirmed:e.target.checked,stamp:fingerprint(edit)}})}/>}/>
  </Stack>}
 </Stack>;
}
