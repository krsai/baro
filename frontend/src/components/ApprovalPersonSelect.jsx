import React from 'react';
import {Autocomplete,Stack,TextField,Typography} from '@mui/material';
import {normalizeLookupText} from '../utils/expenseLookup.mjs';
import {workTimeText} from '../constants/workTime';

// A compact inline employee picker; selection remains an actual employee ID.
export default function ApprovalPersonSelect({textFieldProps={},languageCode, ...props}){
 const t=workTimeText[languageCode]||workTimeText.en;
 const labels={ko:{empty:'검색 결과 없음',clear:'선택 해제',open:'결재자 목록',close:'목록 닫기'},en:{empty:'No matching approvers',clear:'Clear',open:'Approvers',close:'Close'},vi:{empty:'Không tìm thấy người duyệt',clear:'Bỏ chọn',open:'Người duyệt',close:'Đóng'}}[languageCode]||{empty:'No matching approvers',clear:'Clear',open:'Approvers',close:'Close'};
 return <Autocomplete {...props} size="small" autoHighlight selectOnFocus clearOnBlur
  noOptionsText={labels.empty} clearText={labels.clear} openText={labels.open} closeText={labels.close}
  getOptionKey={person=>person.id}
  filterOptions={(people,{inputValue})=>{
   const words=normalizeLookupText(inputValue).split(/\s+/).filter(Boolean);
   return people.filter(person=>{const text=normalizeLookupText([person.name,person.employeeNo,t[person.orgRole]].filter(Boolean).join(' '));return words.every(word=>text.includes(word));});
  }}
  slotProps={{popper:{sx:{minWidth:280,maxWidth:'calc(100vw - 32px)'}},listbox:{sx:{maxHeight:280}}}}
  renderOption={(optionProps,person)=>{const {key,...attributes}=optionProps;return <li key={person.id} {...attributes}><Stack sx={{minWidth:0}}><Typography variant="body2" sx={{overflowWrap:'anywhere'}}>{person.name}</Typography><Typography variant="caption" color="text.secondary">{[person.employeeNo,t[person.orgRole]].filter(Boolean).join(' · ')}</Typography></Stack></li>;}}
  renderInput={params=><TextField {...params} {...textFieldProps} inputProps={{...params.inputProps,'aria-label':textFieldProps.label||textFieldProps.placeholder||t.manager,...textFieldProps.inputProps}}/>}
 />;
}
