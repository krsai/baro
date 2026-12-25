import React from 'react';
import { useLocation } from 'react-router-dom';
import WorkList from './work/WorkList';

export default function Work() {
  const { search } = useLocation();
  const kind = new URLSearchParams(search).get('recordKind');
  const recordKind = ['EMPLOYEE', 'OUTSOURCING'].includes(kind) ? kind : 'ALL';
  return <WorkList key={recordKind} recordKind={recordKind} />;
}
