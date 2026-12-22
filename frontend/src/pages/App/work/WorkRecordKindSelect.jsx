import React from 'react';
import { MenuItem, TextField } from '@mui/material';
import { useLanguage } from '../../../context/LanguageContext';

export default function WorkRecordKindSelect({ value, onChange, disabled = false }) {
  const { languageCode } = useLanguage();
  const labels = {
    ko: ['작업 기록 구분', '직원 작업', '외주 작업'],
    en: ['Work record type', 'Employee work', 'Outsourced work'],
    vi: ['Loại nhật ký', 'Công việc nhân viên', 'Công việc gia công'],
  }[languageCode] || ['Work record type', 'Employee work', 'Outsourced work'];
  return <TextField select size="small" label={labels[0]} value={value} disabled={disabled}
    onChange={event => onChange(event.target.value)} sx={{ minWidth: 180 }}>
    <MenuItem value="EMPLOYEE">{labels[1]}</MenuItem>
    <MenuItem value="OUTSOURCING">{labels[2]}</MenuItem>
  </TextField>;
}
