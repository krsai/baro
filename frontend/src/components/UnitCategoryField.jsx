import React,{useState} from 'react';
import {Box,Button,Chip,InputAdornment,Stack,TextField,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,Typography} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import ListDetailDialog from './ListDetailDialog';
import DialogRecordList from './DialogRecordList';
import SearchInput from './SearchInput';
import TableStatusRow from './TableStatusRow';
import {UNIT_CATEGORY_LABELS,unitCategoryLabel,unitCategoryFieldLabel} from '../constants/unitCategories';
import {materialItemName} from '../constants/materialItems';

export const unitCategoryPickerText={
 ko:{title:'단위 속성 선택',select:'단위 속성 선택',search:'속성·단위 검색',category:'속성',units:'소속 단위',code:'코드',name:'단위',count:'단위 수',check:'선택',apply:'적용',cancel:'취소'},
 en:{title:'Select unit categories',select:'Select unit categories',search:'Search categories or units',category:'Category',units:'Units in category',code:'Code',name:'Unit',count:'Units',check:'Select',apply:'Apply',cancel:'Cancel'},
 vi:{title:'Chọn thuộc tính đơn vị',select:'Chọn thuộc tính đơn vị',search:'Tìm thuộc tính hoặc đơn vị',category:'Thuộc tính',units:'Đơn vị thuộc nhóm',code:'Mã',name:'Đơn vị',count:'Số đơn vị',check:'Chọn',apply:'Áp dụng',cancel:'Hủy'}
};

export default function UnitCategoryField({units=[],value=[],onChange,disabled=false,languageCode='en'}){
 const [open,setOpen]=useState(false),t=unitCategoryPickerText[languageCode]||unitCategoryPickerText.en;
 const show=()=>{if(!disabled)setOpen(true);};
 return <>
  <TextField data-unit-category-field fullWidth size="small" required disabled={disabled} label={unitCategoryFieldLabel(languageCode)} value=""
   slotProps={{inputLabel:{shrink:true},htmlInput:{readOnly:true,tabIndex:-1,'aria-hidden':true,sx:{width:0,minWidth:0,p:0}},input:{
    startAdornment:<InputAdornment position="start" sx={{flex:1,minWidth:0,maxWidth:'none',height:'auto',maxHeight:'none',mr:0}}><Box sx={{display:'flex',gap:.5,minWidth:0,overflowX:'auto'}}>{value.map(category=><Chip key={category} size="small" variant="outlined" label={unitCategoryLabel(category,languageCode)} sx={{height:24,borderRadius:1,flexShrink:0}}/>)}</Box></InputAdornment>,
    endAdornment:<InputAdornment position="end"><Button size="small" disabled={disabled} aria-label={t.select} aria-haspopup="dialog" aria-expanded={open} startIcon={<SearchIcon fontSize="small"/>} onClick={show}>{t.check}</Button></InputAdornment>
   }}}/>
  {open&&<UnitCategoryDialog units={units} value={value} languageCode={languageCode} onClose={()=>setOpen(false)} onApply={categories=>{onChange(categories);setOpen(false);}}/>}
 </>;
}

function UnitCategoryDialog({units,value,languageCode,onClose,onApply}){
 const t=unitCategoryPickerText[languageCode]||unitCategoryPickerText.en;
 const [selected,setSelected]=useState([...value]),[preview,setPreview]=useState(value[0]||'LENGTH'),[query,setQuery]=useState('');
 const available=units.filter(unit=>unit.isActive!==false);
 const categories=Object.keys(UNIT_CATEGORY_LABELS).map(id=>({id,label:unitCategoryLabel(id,languageCode),units:available.filter(unit=>unit.categories?.includes(id))}));
 const term=query.trim().toLocaleLowerCase();
 const visible=categories.filter(category=>!term||[...UNIT_CATEGORY_LABELS[category.id],...category.units.flatMap(unit=>[unit.code,unit.nameKo,unit.nameEn,unit.nameVi])].join(' ').toLocaleLowerCase().includes(term));
 const current=categories.find(category=>category.id===preview)||categories[0];
 const toggle=category=>{setPreview(category.id);setSelected(current=>current.includes(category.id)?current.filter(id=>id!==category.id):[...current,category.id]);};
 const apply=()=>{if(selected.length)onApply(Object.keys(UNIT_CATEGORY_LABELS).filter(id=>selected.includes(id)));};
 return <ListDetailDialog open title={t.title} languageCode={languageCode} onClose={onClose}
  search={<SearchInput value={query} onChange={event=>setQuery(event.target.value)} placeholder={t.search} inputProps={{'aria-label':t.search}}/>}
  layoutProps={{listWidth:'minmax(240px, .8fr)',detailWidth:'minmax(0,1.2fr)'}}
  list={<DialogRecordList multiple rows={visible} selectedKey={current.id} selected={categories.filter(category=>selected.includes(category.id))} onPreview={category=>setPreview(category.id)} onToggle={toggle} onConfirm={apply} selectionLabel={t.check} getSelectionLabel={category=>category.label} columns={[{key:'category',label:t.category,value:category=>category.label},{key:'count',label:t.count,value:category=>category.units.length,align:'right',width:72}]} languageCode={languageCode} sx={{maxHeight:{xs:240,md:'none'}}}/>}
  detail={<Stack spacing={1} sx={{minHeight:0}}><Typography variant="subtitle2">{current.label} · {t.units}</Typography><TableContainer sx={{border:1,borderColor:'divider',borderRadius:1,overflow:'auto'}}><Table data-table-kind="lookup" size="small" stickyHeader aria-label={t.units}><TableHead><TableRow><TableCell>{t.code}</TableCell><TableCell>{t.name}</TableCell></TableRow></TableHead><TableBody>{current.units.map(unit=><TableRow key={unit.id}><TableCell sx={{overflowWrap:'anywhere'}}>{unit.code}</TableCell><TableCell sx={{overflowWrap:'anywhere'}}>{materialItemName(unit,languageCode)}</TableCell></TableRow>)}{!current.units.length&&<TableStatusRow colSpan={2} languageCode={languageCode} state="empty"/>}</TableBody></Table></TableContainer></Stack>}
  actions={<><Button onClick={onClose}>{t.cancel}</Button><Button variant="contained" data-page-primary disabled={!selected.length} onClick={apply}>{t.apply}</Button></>}/>
 ;
}
