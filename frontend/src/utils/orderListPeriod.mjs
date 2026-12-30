import dayjs from 'dayjs';
import { formatDateKeyInTimeZone } from './dateKey.mjs';

const zone = 'Asia/Ho_Chi_Minh';

export function orderListPeriod(now = new Date()) {
  const month = dayjs(formatDateKeyInTimeZone(now, zone)).startOf('month');
  return { from: month.subtract(11, 'month'), to: month.endOf('month') };
}
