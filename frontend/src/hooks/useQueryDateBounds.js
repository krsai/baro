import { useEffect, useState } from 'react';
import dayjs from 'dayjs';
import { useManagementPeriod } from '../context/ManagementPeriodContext';

// Query periods belong to the company, regardless of the selected factory.
export default function useQueryDateBounds({ min, max, allowFuture = false, independentDateBounds = false } = {}) {
  const period = useManagementPeriod(!independentDateBounds);
  const [currentMonth, setCurrentMonth] = useState(() => dayjs().format('YYYY-MM'));
  useEffect(() => {
    let timer;
    const refresh = () => {
      const now = dayjs();
      setCurrentMonth(now.format('YYYY-MM'));
      window.clearTimeout(timer);
      const nextMonth = now.add(1, 'month').startOf('month');
      timer = window.setTimeout(refresh, Math.min(nextMonth.diff(now) + 100, 2 ** 31 - 1));
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => { window.clearTimeout(timer); window.removeEventListener('focus', refresh); };
  }, []);
  const dateKey = value => value && dayjs(value).isValid() ? dayjs(value).format('YYYY-MM-DD') : '';
  const minimum = [independentDateBounds ? '' : dateKey(period.startDate), dateKey(min)].filter(Boolean).sort().at(-1) || '';
  const maximum = [allowFuture ? '' : dayjs(currentMonth + '-01').endOf('month').format('YYYY-MM-DD'), dateKey(max)].filter(Boolean).sort()[0] || '';
  return { minimum, maximum, loading: !independentDateBounds && (period.loading || Boolean(period.error)) };
}
