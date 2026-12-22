import React from 'react';
import { useLocation } from 'react-router-dom';
import WorkList from './work/WorkList';

export default function Work() {
  const { search } = useLocation();
  const recordKind = new URLSearchParams(search).get('recordKind') === 'OUTSOURCING' ? 'OUTSOURCING' : 'EMPLOYEE';
  return <WorkList key={recordKind} recordKind={recordKind} />;
}
