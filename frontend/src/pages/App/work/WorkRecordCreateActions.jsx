import React from 'react';
import { Button } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import { useLanguage } from '../../../context/LanguageContext';

export default function WorkRecordCreateActions({ onCreate, disabled = false }) {
  const { languageCode } = useLanguage();
  const labels = {
    ko: ['직원 작업 등록', '외주 작업 등록'],
    en: ['Add Employee Work', 'Add Outsourced Work'],
    vi: ['Thêm công việc nhân viên', 'Thêm công việc gia công'],
  }[languageCode] || ['Add Employee Work', 'Add Outsourced Work'];
  return <>
    <Button variant="contained" startIcon={<AddIcon />} disabled={disabled} onClick={() => onCreate('EMPLOYEE')}>{labels[0]}</Button>
    <Button variant="outlined" startIcon={<AddIcon />} disabled={disabled} onClick={() => onCreate('OUTSOURCING')}>{labels[1]}</Button>
  </>;
}
