import React from 'react';
import { Button } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import { useLanguage } from '../../../context/LanguageContext';

export default function WorkRecordCreateActions({ onCreate, disabled = false }) {
  const { languageCode } = useLanguage();
  const labels = {
    ko: ['자체 작업', '외주 작업'],
    en: ['In-house Work', 'Outsourced Work'],
    vi: ['Công việc nội bộ', 'Công việc gia công'],
  }[languageCode] || ['In-house Work', 'Outsourced Work'];
  return <>
    <Button variant="outlined" startIcon={<AddIcon />} disabled={disabled} onClick={() => onCreate('OUTSOURCING')}>{labels[1]}</Button>
    <Button variant="contained" startIcon={<AddIcon />} disabled={disabled} onClick={() => onCreate('EMPLOYEE')}>{labels[0]}</Button>
  </>;
}
