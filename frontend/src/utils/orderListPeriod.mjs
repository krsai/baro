import dayjs from 'dayjs';
import { formatDateKeyInTimeZone } from './dateKey.mjs';

const zone = 'Asia/Ho_Chi_Minh';

export function orderListPeriod(now = new Date()) {
  const month = dayjs(formatDateKeyInTimeZone(now, zone)).startOf('month');
  return { from: month.subtract(11, 'month'), to: month.endOf('month') };
}

export function matchesOrderPeriod(createdAt, { from, to }) {
  if (!createdAt) return true;
  const date = formatDateKeyInTimeZone(createdAt, zone);
  return (!from || date >= from.format('YYYY-MM-DD')) && (!to || date <= to.format('YYYY-MM-DD'));
}
