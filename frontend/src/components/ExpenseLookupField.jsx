import React,{useEffect,useState} from 'react';
import {Button,Stack} from '@mui/material';
import LookupInput from './LookupInput';
import LookupSearchDialog from './LookupSearchDialog';
import {EXPENSE_LOOKUP_TEXT} from '../constants/expenseLookup';
export default function ExpenseLookupField({onNew,newLabel,newDisabled=false,dialogHeight,searchTools,label,options=[],value,onChange,columns,languageCode,directCode=false,disabled=false,required=false,hideLabel=false,showSearchIcon=true,error=false,helperText,multiple=false,getOptionKey=row=>row.id,getOptionLabel,getCode,placeholder,onDirectInput,directInputLabel,renderSelected,autoOpen=false,searchOnly=false,onSearchClose,onCommit,resetKey,renderDetails,previewDetails=false,getSearchValues,getOptionGroups}){
 const text=EXPENSE_LOOKUP_TEXT[languageCode]||EXPENSE_LOOKUP_TEXT.en;
 const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[selection,setSelection]=useState([]);
 const display=getOptionLabel||(row=>directCode?row.code||'':row.name||row.label||'');
 const searchValues=row=>[...columns.map(column=>column.value(row)),row.name,row.nameEn,row.nameKo,row.nameVi,...(getSearchValues?.(row)||[])];
 const searchText=row=>[display(row),row.code,...searchValues(row)].filter(Boolean).join(' ');
 useEffect(()=>{if(disabled)setOpen(false);},[disabled]);
 const openedAutomatically=React.useRef(false);
 useEffect(()=>{if(autoOpen&&!disabled&&!openedAutomatically.current){openedAutomatically.current=true;setQuery('');setOpen(true);}},[autoOpen,disabled]);
 const choose=row=>{if(multiple){if(!row)return;const selected=value||[];if(!selected.some(item=>getOptionKey(item)===getOptionKey(row)))onChange([...selected,row]);}else onChange(row);};
 const title=label+' \u00b7 '+text.search;
 return <Stack spacing={.5} sx={{minWidth:0}}>{searchOnly?null:!multiple&&value&&renderSelected?renderSelected({searchLabel:title,onSearch:()=>{setQuery('');setOpen(true);}}):<LookupInput onCommit={onCommit} resetKey={resetKey} multiple={multiple} selectedOptions={multiple?value||[]:[]} onRemoveOption={row=>onChange(value.filter(item=>getOptionKey(item)!==getOptionKey(row)))} showSearchIcon={showSearchIcon} label={label} hideLabel={hideLabel} options={options} value={multiple?null:value} getLabel={display} getCode={getCode} getValues={searchValues} getSearchText={searchText} getOptionKey={getOptionKey} onChange={choose} disabled={disabled} required={required} error={error} helperText={helperText} searchLabel={title} placeholder={placeholder} hasSelection={multiple&&value?.length>0} clearAfterChoose={multiple} onSearch={input=>{setQuery(input);setSelection(multiple?[...(value||[])]:[]);setOpen(true);}}/>}
 <LookupSearchDialog searchTools={searchTools} onNew={onNew} newLabel={newLabel} newDisabled={disabled||newDisabled} dialogHeight={dialogHeight} getOptionGroups={getOptionGroups} renderDetails={renderDetails} previewDetails={previewDetails} titleActions={onDirectInput?<Button onClick={()=>{setOpen(false);onDirectInput();}}>{directInputLabel}</Button>:undefined} open={open} onClose={()=>{setOpen(false);onSearchClose?.();}} title={title} query={query} onQueryChange={setQuery} options={options.filter(row=>row.isActive!==false&&row.base?.isActive!==false&&(!row.searchOnly||query.trim()&&(query.trim().toLocaleLowerCase()===display(row).toLocaleLowerCase()||[row.code,row.employeeNo,row.name,row.nameKo,row.nameVi].some(value=>String(value||'').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())))))} columns={columns} getSearchText={searchText} getOptionKey={getOptionKey} languageCode={languageCode} multiple={multiple} selected={selection} onSelect={row=>{if(multiple)setSelection(current=>current.some(item=>getOptionKey(item)===getOptionKey(row))?current.filter(item=>getOptionKey(item)!==getOptionKey(row)):[...current,row]);else{choose(row);setOpen(false);}}} {...(multiple?{onConfirm:()=>{onChange(selection);setOpen(false);}}:{})}/>
 </Stack>;
}
