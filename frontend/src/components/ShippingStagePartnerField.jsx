import React,{useEffect,useState} from 'react';
import {Button,Chip,IconButton,InputAdornment,Stack,TextField} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import ListDetailDialog from './ListDetailDialog';
import DialogRecordList from './DialogRecordList';
import SearchInput from './SearchInput';
import PageActions from './PageActions';

const labels={ko:{industry:'업종 구분',company:'업체',code:'코드',search:'업체 검색',apply:'선택',close:'닫기',clear:'선택 해제'},en:{industry:'Industry',company:'Company',code:'Code',search:'Search Companies',apply:'Select',close:'Close',clear:'Clear Selection'},vi:{industry:'Ngành nghề',company:'Công ty',code:'Mã',search:'Tìm công ty',apply:'Chọn',close:'Đóng',clear:'Bỏ chọn'}};
export const eligibleStageIndustries=(row,stage,mode,service)=>(row.logisticsIndustries||[]).filter(industry=>industry.stageKeys?.some(key=>key===stage+':*'||key===stage+':'+(service==='EXPRESS'?'EXPRESS':mode)));

export default function ShippingStagePartnerField({orgId,stage,mode,service,label,languageCode,options,value=[],onChange,disabled,placeholder}){
 const t=labels[languageCode]||labels.en;
 const name=row=>row?.[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'name']||row?.name||'';
 const industryName=row=>row?.[languageCode==='ko'?'nameKo':languageCode==='vi'?'nameVi':'nameEn']||row?.nameEn||row?.code;
 const [open,setOpen]=useState(false),[industryId,setIndustryId]=useState(null),[selected,setSelected]=useState([]),[query,setQuery]=useState('');
 useEffect(()=>{setOpen(false);setSelected([]);setQuery('');},[orgId,stage,mode,service]);
 const eligible=options.map(row=>({...row,industries:eligibleStageIndustries(row,stage,mode,service)})).filter(row=>row.industries.length);
 const industries=[...new Map(eligible.flatMap(row=>row.industries).map(row=>[row.id,row])).values()].sort((a,b)=>(a.sortOrder||0)-(b.sortOrder||0)||industryName(a).localeCompare(industryName(b)));
 const begin=()=>{if(disabled)return;const current=eligible.find(row=>value.some(item=>item.id===row.id));setIndustryId(current?.industries[0]?.id??industries[0]?.id??null);setSelected([...value]);setQuery('');setOpen(true);};
 const rows=eligible.filter(row=>row.industries.some(industry=>industry.id===industryId)&&[row.code,row.name,row.nameKo,row.nameVi].filter(Boolean).join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
 const apply=()=>{if(disabled)return;onChange(selected);setOpen(false);};
 const toggle=row=>{if(disabled)return;setSelected(old=>old.some(item=>item.id===row.id)?old.filter(item=>item.id!==row.id):[...old,row]);};
 return <>
  <TextField fullWidth size="small" label={label} value={value.map(name).join(', ')} title={value.map(name).join(', ')} disabled={disabled} placeholder={placeholder} onClick={begin} onKeyDown={event=>{if(!event.target.matches('input'))return;if(['Enter','F2','ArrowDown'].includes(event.key)){event.preventDefault();event.stopPropagation();begin();}}} slotProps={{inputLabel:{shrink:true},input:{readOnly:true,endAdornment:<InputAdornment position="end">{value.length>0&&!disabled&&<IconButton size="small" aria-label={t.clear} onClick={event=>{event.stopPropagation();onChange([]);}}><ClearIcon fontSize="small"/></IconButton>}<IconButton size="small" disabled={disabled} aria-label={label} onClick={event=>{event.stopPropagation();begin();}}><SearchIcon fontSize="small"/></IconButton></InputAdornment>},htmlInput:{'aria-label':label,'aria-haspopup':'dialog'}}}/>
  {open&&<ListDetailDialog open maxWidth="md" title={label} languageCode={languageCode} onClose={()=>setOpen(false)} layoutProps={{listWidth:'minmax(160px,1fr)',detailWidth:'minmax(0,2fr)'}}
   search={<SearchInput disabled={disabled} label={t.search} value={query} onChange={event=>{setQuery(event.target.value);}}/>}
   list={<DialogRecordList data-stage-industries disabled={disabled} rows={industries} columns={[{key:'industry',label:t.industry,value:industryName}]} selectedKey={industryId} onSelect={row=>{setIndustryId(row.id);}} languageCode={languageCode}/>}
   tools={selected.length>0&&<Stack direction="row" useFlexGap flexWrap="wrap" gap={.5}>{selected.map(row=><Chip disabled={disabled} key={row.id} label={name(row)} size="small" onDelete={()=>toggle(row)}/>)}</Stack>}
   detail={<DialogRecordList data-stage-companies rows={rows} columns={[{key:'code',label:t.code,value:row=>row.code},{key:'name',label:t.company,value:name}]} multiple selected={selected} onToggle={toggle} onConfirm={apply} selectionLabel={t.apply} getSelectionLabel={name} disabled={disabled} onPreview={()=>{}} languageCode={languageCode}/>}

   actions={<PageActions secondary={<Button onClick={()=>setOpen(false)}>{t.close}</Button>} primary={<Button variant="contained" disabled={disabled} onClick={apply}>{t.apply} ({selected.length})</Button>}/>}/ >}
 </>;
}
