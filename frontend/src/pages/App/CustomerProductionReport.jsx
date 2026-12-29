import ResultViewport from '../../components/ResultViewport';
import {explainUserNotice} from '../../utils/userNotice';
import {TableActionsCell,TableActionsHeader} from '../../components/TableActions';
import {RecordMenuButton} from '../../components/RecordInteraction';
import {isRecordActionTarget} from '../../utils/recordInteraction.mjs';
import CompletionFilter from '../../components/CompletionFilter';
import Dialog from '../../components/AppDialog';
import ActionNotice from '../../components/ActionNotice';
import SearchPanel from '../../components/SearchPanel';
import PageContentStack from '../../components/PageContentStack';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {Box,Button,Chip,CircularProgress,DialogContent,DialogTitle,FormControl,InputLabel,LinearProgress,IconButton,Menu,MenuItem,Paper,Select,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,Tooltip,Typography} from '@mui/material';
import Alert from "../../components/AppNotice";
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import AppPageContainer from '../../components/AppPageContainer';
import SearchInput from '../../components/SearchInput';
import QuantityReviewDrawer from '../../components/QuantityReviewDrawer';
import PriorCompletionDialog from '../../components/PriorCompletionDialog';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { buildQueryString, requestJSON } from '../../utils/apiClient';
import useWorkspaceRefreshOnEvent from '../../hooks/useWorkspaceRefreshOnEvent';
import { emitWorkspaceDataChanged, WORKSPACE_DATA_TOPICS } from '../../utils/workspaceDataEvents';
import { captureReportImage } from '../../utils/captureReportImage.mjs';

const TEXT = {
  ko: {
    report: "고객 보고서", orders: n => `주문 ${n}건`,
    copy: '이미지 복사', copying: '복사 중…', copied: '이미지가 클립보드에 복사되었습니다. 붙여넣기로 공유하세요.', copyError: '이미지를 복사하지 못했습니다. 브라우저의 클립보드 권한을 확인해 주세요.',
    title: '현황판', customer: '고객', allCustomers: '전체 고객', search: '주문번호·스타일 검색', orderTotal: '주문 전체',
    order: '주문번호', style: '스타일', due: '납기',
    quantity: '완성품/주문', produced: '완성품 수량', progress: '공정 진행률 (AT)', status: '상태', schedule: '스케줄',
    scheduleNote: '본 스케줄은 생산 완료 일정이며, 출고 일자와는 다릅니다.',
    empty: '조건에 맞는 현황판 항목이 없습니다.',
    loadError: '생산 현황판을 불러오지 못했습니다.',
    completedCount: (count, total) => `완료 ${count}/${total}`,
    dailyProduced: '일일 내역', dailyProducedTitle: '일일 완성품 수량', close: '닫기', noDailyProduced: '등록된 일일 완성품 내역이 없습니다.',
  },
  en: {
    report: "Customer report", orders: n => `${n} order${n === 1 ? "" : "s"}`,
    copy: 'Copy image', copying: 'Copying…', copied: 'Image copied to clipboard. Paste it to share.', copyError: 'Unable to copy the image. Check your browser clipboard permissions.',
    title: 'Status Board', customer: 'Customer', allCustomers: 'All customers', search: 'Search order or style', orderTotal: 'Order total',
    order: 'Order', style: 'Style', due: 'Due', quantity: 'Finished/Order',
    produced: 'Finished qty', progress: 'Process progress (AT)', status: 'Status', schedule: 'Schedule',
    scheduleNote: 'This schedule shows production completion dates, which differ from shipment dates.',
    empty: 'No report rows match the filters.',
    loadError: 'Failed to load the production progress report.',
    completedCount: (count, total) => `${count}/${total} completed`,
    dailyProduced: 'Daily details', dailyProducedTitle: 'Daily finished quantity', close: 'Close', noDailyProduced: 'No daily finished quantities are recorded.',
  },
  vi: {
    report: "Báo cáo khách hàng", orders: n => `${n} đơn hàng`,
    copy: 'Sao chép ảnh', copying: 'Đang sao chép…', copied: 'Đã sao chép ảnh vào bộ nhớ tạm. Dán để chia sẻ.', copyError: 'Không thể sao chép ảnh. Vui lòng kiểm tra quyền truy cập bộ nhớ tạm của trình duyệt.',
    title: 'Bảng tình hình', customer: 'Khách hàng', allCustomers: 'Tất cả khách hàng', search: 'Tìm đơn hàng hoặc kiểu dáng', orderTotal: 'Toàn bộ đơn hàng',
    order: 'Đơn hàng', style: 'Kiểu dáng', due: 'Hạn giao', quantity: 'Thành phẩm/Đơn hàng',
    produced: 'Số lượng thành phẩm', progress: 'Tiến độ công đoạn (AT)', status: 'Trạng thái', schedule: 'Lịch',
    scheduleNote: 'Lịch này thể hiện thời gian hoàn thành sản xuất, khác với ngày xuất hàng.',
    empty: 'Không có dữ liệu phù hợp.',
    loadError: 'Không thể tải báo cáo tiến độ sản xuất.',
    completedCount: (count, total) => `Hoàn thành ${count}/${total}`,
    dailyProduced: 'Chi tiết ngày', dailyProducedTitle: 'Số lượng thành phẩm theo ngày', close: 'Đóng', noDailyProduced: 'Không có số lượng thành phẩm theo ngày.',
  },
};

const STATUS = {
  COMPLETED: { ko: '생산 완료', en: 'Completed', vi: 'Hoàn thành', color: 'success' },
  IN_PROGRESS: { ko: '생산 중', en: 'In production', vi: 'Đang sản xuất', color: 'primary' },
  SCHEDULED: { ko: '배정 완료', en: 'Assigned', vi: 'Đã phân công', color: 'info' },
  UNASSIGNED: { ko: '미배정', en: 'Unassigned', vi: 'Chưa phân công', color: 'default' },
};
const fmt = (value) => value == null ? '—' : Math.max(0, Number(value) || 0).toLocaleString('en-US');
const reportLocale = (languageCode) => languageCode === 'ko' ? 'ko-KR' : languageCode === 'vi' ? 'vi-VN' : 'en-US';
const isReportDateKey = (date) => /^\d{4}-\d{2}-\d{2}$/.test(String(date || ''));
const toDateKey = (date) => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
const buildProductionCalendarDays = (dailyProducedQuantities) => {
  const producedDates = (dailyProducedQuantities || []).map((daily) => daily?.date).filter(isReportDateKey).sort();
  if (!producedDates.length) return [];
  const start = new Date(`${producedDates[0]}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  const end = new Date(`${producedDates[producedDates.length - 1]}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + (6 - end.getUTCDay()));
  const days = [];
  for (const cursor = new Date(start); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) days.push(toDateKey(cursor));
  return days;
};
const customerLabel = (customer, languageCode) =>
  (languageCode === 'ko' ? customer?.nameKo : languageCode === 'vi' ? customer?.nameVi : null) || customer?.name || '-';
const rowCustomerLabel = (row, languageCode) =>
  (languageCode === 'ko' ? row?.customerNameKo : languageCode === 'vi' ? row?.customerNameVi : null) || row?.customerName || '-';
// Matches OrderList.jsx's formatStyleSummary: "AJ1527 외 9개" instead of a bare
// count, so a multi-style order reads the same way here as it does on the
// order screen.
const resolveStyleSummaryLabel = (styles, languageCode) => {
  const names = (Array.isArray(styles) ? styles : [])
    .map((row) => String(row?.styleName || row?.styleCode || '').trim())
    .filter(Boolean);
  if (names.length === 0) return '-';
  if (names.length === 1) return names[0];
  const remaining = names.length - 1;
  if (languageCode === 'vi') return `${names[0]} + ${remaining} style`;
  if (languageCode === 'en') return `${names[0]} + ${remaining} styles`;
  return `${names[0]} 외 ${remaining}개`;
};
// The backend also reports an internal "REVIEW_REQUIRED" state when per-process
// quantities have not exactly reconciled yet. That is an internal production
// bookkeeping detail, not something a customer needs to see or worry about, so
// it is folded into the ordinary in-production status before it ever reaches
// rendering or grouping below.
const normalizeCustomerFacingStatus = (status) => (status === 'REVIEW_REQUIRED' ? 'IN_PROGRESS' : status);
const resolveOrderStatus = (styles) => {
  if (styles.length > 0 && styles.every((row) => row.status === 'COMPLETED')) return 'COMPLETED';
  if (styles.some((row) => row.status === 'IN_PROGRESS')) return 'IN_PROGRESS';
  if (styles.some((row) => row.status === 'SCHEDULED')) return 'SCHEDULED';
  return 'UNASSIGNED';
};
const groupRowsByOrder = (styleRows) => {
  const groups = new Map();
  styleRows.forEach((row) => {
    const key = `${row.customerId ?? 'none'}:${row.workOrderId ?? row.orderId ?? row.orderNumber}`;
    const styles = groups.get(key) || [];
    styles.push(row);
    groups.set(key, styles);
  });
  return Array.from(groups.entries()).map(([key, styles]) => {
    const first = styles[0];
    const orderedQuantity = styles.reduce((sum, row) => sum + Math.max(0, Number(row.orderedQuantity) || 0), 0);
    const assignedQuantity = styles.reduce((sum, row) => sum + Math.max(0, Number(row.assignedQuantity) || 0), 0);
    const dailyProducedByDate = new Map();
    styles.forEach((row) => (Array.isArray(row.dailyProducedQuantities) ? row.dailyProducedQuantities : []).forEach((daily) => {
      const date = String(daily?.date || '');
      const quantity = Math.max(0, Number(daily?.quantity) || 0);
      if (!date || quantity <= 0) return;
      const bucket = dailyProducedByDate.get(date) || { quantity: 0, styles: new Map() };
      const styleKey = String(row.styleId || row.styleCode || row.styleName || 'style');
      const styleLabel = row.styleName || row.styleCode || '-';
      bucket.quantity += quantity;
      bucket.styles.set(styleKey, { label: styleLabel, quantity: (bucket.styles.get(styleKey)?.quantity || 0) + quantity });
      dailyProducedByDate.set(date, bucket);
    }));
    const status = first.orderProductionCompleted ? 'COMPLETED' : resolveOrderStatus(styles);
    return {
      ...first,
      key,
      styles,
      status,
      orderedQuantity,
      assignedQuantity,
      producedQuantity: first.orderProducedQuantity,
      dailyProducedQuantities: Array.from(dailyProducedByDate.entries()).sort(([left], [right]) => left.localeCompare(right)).map(([date, bucket]) => ({ date, quantity: bucket.quantity, styles: Array.from(bucket.styles.values()) })),
      unassignedQuantity: styles.reduce((sum, row) => sum + Math.max(0, Number(row.unassignedQuantity) || 0), 0),
      progressPercent: first.orderProgressPercent,
      completedStyleCount: styles.filter((row) => row.status === 'COMPLETED').length,
    };
  });
};

const ReportStatusChip = ({ status: statusKey, languageCode, onClick }) => {
  const status = STATUS[statusKey] || STATUS.UNASSIGNED;
  return <Chip data-report-status-label size="small" label={status[languageCode] || status.en} color={status.color} variant={statusKey === 'COMPLETED' ? 'filled' : 'outlined'} onClick={onClick} sx={{ fontWeight: 400 }} />;
};

const ReportProgressCell = ({ percent }) => (
  <Stack spacing={0.5}>
    <LinearProgress variant="determinate" value={Math.min(100, Number(percent) || 0)} />
    <Typography variant="caption">{percent == null ? '—' : `${percent}%`}</Typography>
  </Stack>
);

const groupCustomerOrders = rows => {
  const groups = new Map();
  for (const order of rows) {
    const key = order.customerId == null ? order.key : String(order.customerId);
    if (!groups.has(key)) groups.set(key, { key, orders: [], produced: 0, ordered: 0 });
    const group = groups.get(key);
    group.orders.push(order);
    group.ordered += order.orderedQuantity;
    group.produced = group.produced == null || order.producedQuantity == null
      ? null : group.produced + Number(order.producedQuantity);
  }
  return [...groups.values()];
};

const SHEET = {
  ko: {
    title: '생산 현황 보고서', date: '기준일', ordered: '주문 수량', finished: '완성 수량', remaining: '잔여 수량',
    progress: '공정 진행률', history: '완성품 내역', prior: '이전 완료', total: '전체 합계',
    note: '공정 진행률에는 작업 중인 물량도 반영될 수 있어 완성품 비율과 다를 수 있습니다.',
  },
  en: {
    title: 'Production status report', date: 'As of', ordered: 'Ordered', finished: 'Finished', remaining: 'Remaining',
    progress: 'Process progress', history: 'Finished output', prior: 'Prior output', total: 'Grand total',
    note: 'Process progress may include work in progress and can differ from the percentage of units finished.',
  },
  vi: {
    title: 'Báo cáo tiến độ sản xuất', date: 'Ngày báo cáo', ordered: 'Số lượng đặt', finished: 'Thành phẩm', remaining: 'Còn lại',
    progress: 'Tiến độ công đoạn', history: 'Chi tiết thành phẩm', prior: 'Hoàn thành trước', total: 'Tổng cộng',
    note: 'Tiến độ công đoạn có thể bao gồm sản phẩm đang sản xuất nên có thể khác tỷ lệ thành phẩm.',
  },
};

const CustomerReportSheet = ({ captureRef, report, generatedAt, text, languageCode }) => {
  const labels = SHEET[languageCode] || SHEET.en;
  const multiple = report.orders.length > 1;
  // Surplus on one style cannot fulfill a different style.
  const remaining = row => {
    if (row.producedQuantity == null) return null;
    const items = row.styles?.length > 1 ? row.styles : [row];
    if (items.some(item => item.producedQuantity == null)) return null;
    return items.reduce((sum, item) => sum + Math.max(0, item.orderedQuantity - item.producedQuantity), 0);
  };
  const quantities = row => <>
    <td>{fmt(row.orderedQuantity)}</td>
    <td>{fmt(row.producedQuantity)}</td>
    <td>{fmt(remaining(row))}</td>
  </>;
  const progress = percent => percent == null ? '—' : <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
    <Box sx={{ flex: 1, bgcolor: '#dce7f4', height: 6 }}>
      <Box sx={{ height: '100%', bgcolor: '#2767bd', width: Math.min(100, Math.max(0, percent)) + '%' }} />
    </Box>
    <strong>{percent}%</strong>
  </Box>;
  return <Box ref={captureRef} data-customer-report="" sx={{
    bgcolor: '#fff', color: '#173451', p: 3, minWidth: 880, fontSize: 14, fontVariantNumeric: 'tabular-nums',
    borderTop: '4px solid #225fae', overflowWrap: 'anywhere',
    '& table': { width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse' },
    '& th, & td': { p: '10px 12px', textAlign: 'right', borderBottom: '1px solid #dae4ee', whiteSpace: 'normal' },
    '& th': { fontSize: 13, fontWeight: 500, color: '#49627b', bgcolor: '#f2f6fb' },
    '& tr > :first-child, & tr > :nth-child(2)': { textAlign: 'left' },
    '& tfoot': { fontWeight: 700, bgcolor: '#f2f6fb' },
  }}>
    <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={2}>
      <Box component="h2" sx={{ m: 0, fontSize: 22 }}>{labels.title}</Box>
      {generatedAt && <span>{labels.date} · {new Date(generatedAt).toLocaleDateString(reportLocale(languageCode), { timeZone: 'Asia/Ho_Chi_Minh' })}</span>}
    </Stack>
    <Box sx={{ mt: 0.5, fontSize: 16, fontWeight: 600, color: '#225fae' }}>
      {rowCustomerLabel(report.orders[0], languageCode)}{multiple && ' · ' + text.orders(report.orders.length)}
    </Box>
    {report.orders.map(order => {
      const single = order.styles.length === 1;
      const history = order.dailyProducedQuantities.map(day => ({ period: day.date, quantity: day.quantity }));
      const prior = new Map();
      for (const style of order.styles) {
        for (const entry of style.priorCompletions || []) {
          if (!entry.canceledAt && entry.quantity > 0) {
            prior.set(entry.completedPeriod, (prior.get(entry.completedPeriod) || 0) + Number(entry.quantity));
          }
        }
      }
      const output = [...prior].map(([period, quantity]) => ({ period, quantity, prior: true }))
        .concat(history).sort((a, b) => String(a.period).localeCompare(String(b.period)));
      return <Box component="section" key={order.key} sx={{ mt: 2.5 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}
          sx={{ bgcolor: '#193e66', color: '#fff', px: 1.5, py: 1 }}>
          <span>{text.order} &nbsp; <strong>{order.orderNumber}</strong></span>
          {order.dueDate && <span>{text.due} &nbsp; {order.dueDate}</span>}
        </Stack>
        <table aria-label={order.orderNumber}>
          <colgroup>
            <col style={{ width: '29%' }} /><col style={{ width: '16%' }} />
            <col style={{ width: '12%' }} /><col style={{ width: '12%' }} /><col style={{ width: '12%' }} /><col />
          </colgroup>
          <thead><tr>
            <th>{text.style}</th><th>{text.status}</th><th>{labels.ordered}</th>
            <th>{labels.finished}</th><th>{labels.remaining}</th><th>{labels.progress}</th>
          </tr></thead>
          <tbody>{order.styles.map((style, index) => {
            const row = single ? order : style;
            const status = STATUS[row.status] || STATUS.UNASSIGNED;
            return <tr key={index}>
              <td>{style.styleName || style.styleCode || '—'}</td>
              <td>{status[languageCode] || status.en}</td>
              {quantities(row)}
              <td>{progress(row.progressPercent)}</td>
            </tr>;
          })}</tbody>
          {!single && <tfoot><tr>
            <td>{text.orderTotal}</td><td>{STATUS[order.status][languageCode] || STATUS[order.status].en}</td>
            {quantities(order)}<td>{progress(order.progressPercent)}</td>
          </tr></tfoot>}
        </table>
        {output.length > 0 && <Box sx={{ px: 1.5, py: 1.25, borderBottom: '1px solid #dae4ee' }}>
          <strong>{labels.history}</strong>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
            {output.map((item, index) => <Box key={index} sx={{ bgcolor: '#eef5fc', px: 1.25, py: 0.75 }}>
              {item.prior && labels.prior + ' · '}{item.period} &nbsp; <strong>{fmt(item.quantity)}</strong>
            </Box>)}
          </Box>
        </Box>}
      </Box>;
    })}
    {multiple && <Stack direction="row" justifyContent="space-between" sx={{ mt: 2, p: 1.5, bgcolor: '#e7f0fb', fontWeight: 700 }}>
      <span>{labels.total}</span><span>{labels.ordered} &nbsp; {fmt(report.ordered)}</span>
      <span>{labels.finished} &nbsp; {fmt(report.produced)}</span>
    </Stack>}
    <Box sx={{ mt: 2, color: '#50677f', fontSize: 13 }}>{labels.note}</Box>
  </Box>;
};

const CustomerProductionReport = () => {
  const { activeOrgId, activeOrgRole } = useAuth();
  const { languageCode } = useLanguage();
  const text = TEXT[languageCode] || TEXT.en;
  const [data, setData] = useState({ customers: [], rows: [], generatedAt: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [search, setSearch] = useState('');
  const [includeCompleted, setIncludeCompleted] = useState(false);
  const [contextMenuState, setContextMenuState] = useState(null);
  const [activeQuantityReviewRow, setActiveQuantityReviewRow] = useState(null);
  const [dailyProducedRow, setDailyProducedRow] = useState(null);
  const [priorCompletionRow, setPriorCompletionRow] = useState(null);
  const [collapsed, setCollapsed] = useState(new Set());
  const [reportKey, setReportKey] = useState(null);
  const customerCaptureRef = useRef(null);
  const scheduleCaptureRef = useRef(null);
  const [copying, setCopying] = useState(false);
  const [copyResult, setCopyResult] = useState(null);

  const copyReportImage = async (element) => {
    if (!element || copying) return;
    setCopying(true);
    setCopyResult(null);
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error('Clipboard unavailable');
      // Start the clipboard write during the click gesture; rendering resolves
      // its PNG promise later so browsers can retain user activation.
      const imagePromise = (async () => {
        const canvas = await captureReportImage(element);
        return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG conversion failed')), 'image/png'));
      })();
      // Observe rendering failure even if clipboard permission rejects first.
      imagePromise.catch(() => {});
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': imagePromise })]);
      setCopyResult({ severity: 'success', message: text.copied });
    } catch {
      setCopyResult({ severity: 'error', message: text.copyError });
    } finally {
      setCopying(false);
    }
  };

  const openDailyProducedCalendar = useCallback((row) => {
    setCopyResult(null);
    setDailyProducedRow(row);
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const result = await requestJSON(`/customer-production-reports${buildQueryString({ orgId: activeOrgId, view: 'board' })}`, {
        skipGlobalLoading: true, skipCache: true, forceRefresh: true,
      });
      setData({ customers: result?.customers || [], rows: result?.rows || [], generatedAt: result?.generatedAt || null });
      setDailyProducedRow(current => current ? groupRowsByOrder(result?.rows || []).find(row => row.orderId === current.orderId && row.customerId === current.customerId) || null : null);
      return result;
    } catch (loadError) {
      setError(explainUserNotice(loadError, loadError?.message || text.loadError, languageCode));
      return false;
    } finally { setLoading(false); }
  }, [activeOrgId, text.loadError]);

  useEffect(() => { void load(); }, [load]);
  useWorkspaceRefreshOnEvent({
    orgId: activeOrgId,
    topics: [WORKSPACE_DATA_TOPICS.ORDERS, WORKSPACE_DATA_TOPICS.ASSIGNMENT_BOARD],
    onRefresh: load,
  });

  const rows = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    const scopedStyleRows = data.rows
      .filter((row) => !customerId || String(row.customerId) === customerId)
      .map((row) => ({ ...row, status: normalizeCustomerFacingStatus(row.status) }));
    return groupRowsByOrder(scopedStyleRows).filter((row) => {
      if (!includeCompleted && row.status === 'COMPLETED') return false;
      if (!keyword) return true;
      return row.styles.some((styleRow) =>
        [styleRow.orderNumber, styleRow.styleCode, styleRow.styleName]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(keyword)
      );
    });
  }, [customerId, data.rows, includeCompleted, search]);
  const handleRowContextMenu = useCallback((event, styleRow) => {
    if(event.type==='contextmenu'&&isRecordActionTarget(event))return;
    event.preventDefault();
    setContextMenuState({
      mouseX: event.clientX - 2,
      mouseY: event.clientY - 4,
      styleRow,
    });
  }, []);
  const handleContextMenuClose = useCallback(() => setContextMenuState(null), []);
  const contextMenuExternalId = useMemo(() => {
    const ids = contextMenuState?.styleRow?.assignmentPlanExternalIds;
    return Array.isArray(ids) && ids.length === 1 ? ids[0] : null;
  }, [contextMenuState]);
  const handleContextOpenQuantityReview = useCallback(() => {
    if (!contextMenuExternalId || !contextMenuState?.styleRow) return;
    setActiveQuantityReviewRow(contextMenuState.styleRow);
    setContextMenuState(null);
  }, [contextMenuExternalId, contextMenuState]);
  const handleCloseQuantityReview = useCallback(() => setActiveQuantityReviewRow(null), []);

  const groups = useMemo(() => groupCustomerOrders(rows), [rows]);
  const report = groups.find(group => group.key === reportKey);
  const summary = group => [rowCustomerLabel(group.orders[0], languageCode), text.orders(group.orders.length),
    text.quantity + ' ' + fmt(group.produced) + '/' + fmt(group.ordered)].join('  ·  ');

  return <AppPageContainer
    title={text.title}
    toolbar={<SearchPanel onReset={()=>{setCollapsed(new Set());setSearch('');setIncludeCompleted(false);setCustomerId('');}}  search={<SearchInput value={search} onChange={(event) => setSearch(event.target.value)} placeholder={text.search}  />} filters={<><CompletionFilter include={includeCompleted} onChange={setIncludeCompleted} /><FormControl size="small" sx={{ width: { xs: '100%', sm: 220 }, flexShrink: 0 }}><InputLabel shrink>{text.customer}</InputLabel><Select value={customerId} label={text.customer} displayEmpty onChange={(event) => setCustomerId(event.target.value)} renderValue={(value) => value ? customerLabel(data.customers.find((customer) => String(customer.id) === String(value)), languageCode) : text.allCustomers}><MenuItem value="">{text.allCustomers}</MenuItem>{data.customers.map((customer) => <MenuItem key={customer.id} value={String(customer.id)}>{customerLabel(customer, languageCode)}</MenuItem>)}</Select></FormControl></>} />}
  >
    <PageContentStack  className="customer-production-report">
      {error ? <Alert severity="error">{error}</Alert> : null}
      <ResultViewport fillAvailable>{loading ? <Box sx={{ py: 8, textAlign: 'center' }}><CircularProgress size={30} /></Box> : rows.length === 0 ? <Paper variant="outlined" sx={{ p: 5, textAlign: 'center' }}><Typography color="text.secondary">{text.empty}</Typography></Paper> :
        <TableContainer component={Paper} variant="outlined">
          <Table data-table-kind="review" data-table-layout="wide" size="small"
            sx={{ tableLayout: 'fixed', minWidth: 1010, '& th, & td': { overflowWrap: 'anywhere' } }}>
            <colgroup>
              <col style={{ width: '12%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '23%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '14%' }} />
              <col />
              <col style={{ width: 116 }} />
            </colgroup>
            <TableHead><TableRow><TableCell>{text.status}</TableCell><TableCell>{text.order}</TableCell><TableCell>{text.style}</TableCell><TableCell>{text.due}</TableCell><TableCell align="right">{text.quantity}</TableCell><TableCell sx={{ minWidth: 150 }}>{text.progress}</TableCell><TableActionsHeader languageCode={languageCode}/></TableRow></TableHead>
            <TableBody>{groups.map(group => {
              const expanded = !collapsed.has(group.key);
              return <React.Fragment key={group.key}>
                <TableRow>
                  <TableCell colSpan={7} sx={{ bgcolor: 'action.hover' }}>
                    <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}>
                      <Button size="small" aria-expanded={expanded} sx={{
                        textTransform: 'none', fontWeight: 700, maxWidth: 'calc(100vw - 96px)',
                        textAlign: 'left', whiteSpace: 'normal', overflowWrap: 'anywhere',
                      }}
                        startIcon={<ExpandMoreIcon sx={{ transform: expanded ? 'none' : 'rotate(-90deg)' }} />}
                        onClick={() => setCollapsed(previous => {
                          const next = new Set(previous);
                          if (next.has(group.key)) next.delete(group.key);
                          else next.add(group.key);
                          return next;
                        })}>{summary(group)}</Button>
                      <Button size="small" variant="outlined" onClick={() => {
                        setCopyResult(null);
                        setReportKey(group.key);
                      }}>{text.report}</Button>
                    </Stack>
                  </TableCell>
                </TableRow>
                {expanded && group.orders.map((row) => {
              const hasMultipleStyles = row.styles.length > 1;
              const soleStyle = hasMultipleStyles ? null : row.styles[0];
              return <React.Fragment key={row.key}>
                <TableRow
                  hover
                  tabIndex={!hasMultipleStyles&&soleStyle?0:undefined} data-keyboard-context-menu={!hasMultipleStyles&&soleStyle?'true':undefined} aria-haspopup={!hasMultipleStyles&&soleStyle?'menu':undefined}
                  onContextMenu={!hasMultipleStyles && soleStyle ? (event) => handleRowContextMenu(event, soleStyle) : undefined}
                ><TableCell><ReportStatusChip status={row.status} languageCode={languageCode} /></TableCell>

                  <TableCell>{row.orderNumber}</TableCell>
                  <TableCell>
                    {hasMultipleStyles
                      ? <Stack spacing={0.25}>
                          <Typography variant="body2">{resolveStyleSummaryLabel(row.styles, languageCode)}</Typography>
                          <Typography variant="caption" color="text.secondary">{text.completedCount(row.completedStyleCount, row.styles.length)}</Typography>
                        </Stack>
                      : soleStyle?.styleName || soleStyle?.styleCode || '-'}
                  </TableCell>
                  <TableCell>{row.dueDate || '-'}</TableCell>
                  <TableCell align="right">{fmt(row.producedQuantity)}/{fmt(row.orderedQuantity)}</TableCell>
                  <TableCell sx={{ minWidth: 150 }}><ReportProgressCell percent={row.progressPercent} status={row.status} /></TableCell>

                  <TableActionsCell languageCode={languageCode} showOpen={false} align="right">{soleStyle&&<RecordMenuButton languageCode={languageCode} onOpenMenu={event=>handleRowContextMenu(event,soleStyle)}/>}<Tooltip title={text.schedule}><IconButton size="small" color="primary" aria-label={text.schedule} onClick={() => openDailyProducedCalendar(row)}><CalendarMonthIcon fontSize="small" /></IconButton></Tooltip></TableActionsCell>
                </TableRow>
              </React.Fragment>;
                })}
              </React.Fragment>;
            })}</TableBody>
          </Table>
        </TableContainer>}</ResultViewport>
    </PageContentStack>
    <Menu
      open={Boolean(contextMenuState)}
      onClose={handleContextMenuClose}
      anchorReference="anchorPosition"
      anchorPosition={
        contextMenuState
          ? { top: contextMenuState.mouseY, left: contextMenuState.mouseX }
          : undefined
      }
    >
      <MenuItem onClick={handleContextOpenQuantityReview} disabled={!contextMenuExternalId}>
        {languageCode === 'ko' ? '수량 확인' : languageCode === 'vi' ? 'Kiểm tra số lượng' : 'Quantity review'}
      </MenuItem>
    </Menu>
    <QuantityReviewDrawer
      externalId={activeQuantityReviewRow?.assignmentPlanExternalIds?.length === 1 ? activeQuantityReviewRow.assignmentPlanExternalIds[0] : null}
      orgId={activeOrgId}
      languageCode={languageCode}
      headerOrderNo={activeQuantityReviewRow?.orderNumber}
      headerStyleLabel={activeQuantityReviewRow?.styleName || activeQuantityReviewRow?.styleCode}
      headerQuantity={activeQuantityReviewRow?.assignedQuantity ?? activeQuantityReviewRow?.orderedQuantity}
      onClose={handleCloseQuantityReview}
    />
    <Dialog open={Boolean(report)} onClose={() => { if (!copying) setReportKey(null); }} fullWidth maxWidth="lg">
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {text.report}
        <Button disabled={copying} sx={{ ml: "auto", mr: 1 }} onClick={() => setReportKey(null)}>{text.close}</Button>
        <Button variant="outlined" size="small" startIcon={<ContentCopyIcon />} disabled={copying} onClick={() => copyReportImage(customerCaptureRef.current)}>
          {copying ? text.copying : text.copy}
        </Button>
      </DialogTitle>
      <DialogContent dividers>
        {copyResult && <ActionNotice eventKey={copyResult} severity={copyResult.severity}>{copyResult.message}</ActionNotice>}
        {report && <CustomerReportSheet captureRef={customerCaptureRef} report={report}
          generatedAt={data.generatedAt} text={text} languageCode={languageCode} />}
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(dailyProducedRow)} onClose={() => { if (!copying) setDailyProducedRow(null); }} fullWidth maxWidth="lg">
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
        <span>{text.schedule}: {dailyProducedRow?.orderNumber}</span>
        <Button variant="outlined" size="small" startIcon={<ContentCopyIcon />} disabled={copying} onClick={() => copyReportImage(scheduleCaptureRef.current)}>{copying ? text.copying : text.copy}</Button>
      </DialogTitle>
      <DialogContent dividers>
        {copyResult ? <ActionNotice eventKey={copyResult} severity={copyResult.severity} sx={{ mb: 2 }}>{copyResult.message}</ActionNotice> : null}
        <Box ref={scheduleCaptureRef} sx={{ bgcolor: '#fff', p: 1 }}>
        <Stack spacing={0.5} sx={{ mb: 2 }}>
          <Typography fontWeight={700}>{text.customer}: {rowCustomerLabel(dailyProducedRow, languageCode)}</Typography>
          <Typography fontWeight={700}>{dailyProducedRow?.orderNumber || '-'}</Typography>
          <Typography variant="body2" color="text.secondary">{dailyProducedRow?.styles ? resolveStyleSummaryLabel(dailyProducedRow.styles, languageCode) : dailyProducedRow?.styleName || dailyProducedRow?.styleCode || '-'}</Typography>
        </Stack>
        <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>{text.dailyProducedTitle}</Typography>

        {(dailyProducedRow?.dailyProducedQuantities || []).length === 0
          ? <Typography variant="body2" color="text.secondary">{text.noDailyProduced}</Typography>
          : (() => {
            const productionByDate = new Map(dailyProducedRow.dailyProducedQuantities.map((daily) => [daily.date, daily]));
            const calendarDays = buildProductionCalendarDays(dailyProducedRow.dailyProducedQuantities);
            const weekdayLabels = Array.from({ length: 7 }, (_, day) => new Date(Date.UTC(2026, 7, 23 + day)).toLocaleDateString(reportLocale(languageCode), { weekday: 'short', timeZone: 'UTC' }));
            return <Stack spacing={1.5}>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', '& > div': { width: '14.285714%', boxSizing: 'border-box' }, borderTop: '1px solid', borderLeft: '1px solid', borderColor: 'divider' }}>
                {weekdayLabels.map((label, index) => <Box key={`${label}-${index}`} sx={{ py: 0.75, textAlign: 'center', bgcolor: 'grey.50', borderRight: '1px solid', borderBottom: '1px solid', borderColor: 'divider' }}><Typography sx={{ fontSize: 'var(--ui-caption-font-size)' }} color={index === 0 ? 'error.main' : index === 6 ? 'primary.main' : 'text.secondary'}>{label}</Typography></Box>)}
                {calendarDays.map((date, index) => {
                  const production = date ? productionByDate.get(date) : null;
                  const styleBreakdown = production
                    ? (production.styles?.length
                      ? production.styles
                      : [{ label: dailyProducedRow?.styleName || dailyProducedRow?.styleCode || '-', quantity: production.quantity }])
                    : [];
                  const day = Number(date.slice(-2));
                  const showMonth = index === 0 || day === 1;
                  const dateLabel = new Date(`${date}T00:00:00Z`).toLocaleDateString(reportLocale(languageCode), showMonth ? { month: 'short', day: 'numeric', timeZone: 'UTC' } : { day: 'numeric', timeZone: 'UTC' });
                  return <Box key={date} sx={{ minHeight: 108, p: 0.75, borderRight: '1px solid', borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' }}>
                    <Typography sx={{ fontSize: 'var(--ui-caption-font-size)' }} color={index % 7 === 0 ? 'error.main' : index % 7 === 6 ? 'primary.main' : 'text.secondary'}>{dateLabel}</Typography>
                    {production ? <Box sx={{ mt: 0.5, px: 0.75, py: 0.6, borderRadius: 1, bgcolor: 'action.hover', minWidth: 0 }}>
                      <Typography align="right" sx={{ fontSize: '1rem', lineHeight: 1.2, fontWeight: 800, color: 'primary.dark', textAlign: 'right' }}>{fmt(production.quantity)}</Typography>
                      <Stack spacing={0.25} sx={{ mt: 0.5 }}>
                        {styleBreakdown.map((style, styleIndex) => <Stack key={`${style.label}-${styleIndex}`} direction="row" spacing={0.5} alignItems="baseline" justifyContent="flex-end" sx={{ minWidth: 0 }}>
                          <Typography noWrap title={style.label} sx={{ minWidth: 0, fontSize: 'var(--ui-caption-font-size)', lineHeight: 1.25, color: 'text.secondary' }}>
                            {style.label}
                          </Typography>
                          <Typography align="right" sx={{ flexShrink: 0, fontSize: 'var(--ui-caption-font-size)', lineHeight: 1.25, fontWeight: 700, color: 'text.secondary' }}>
                            {fmt(style.quantity)}
                          </Typography>
                        </Stack>)}
                      </Stack>
                    </Box> : null}
                  </Box>;
                })}
              </Box>
            </Stack>;
          })()}
        {(dailyProducedRow?.styles || []).some(row => row.priorQuantity > 0) && <Box sx={{ mt: 2 }}>
          <Typography variant="subtitle2">{languageCode === 'ko' ? '이전 완료 내역' : languageCode === 'vi' ? 'Sản lượng hoàn thành trước' : 'Previous completion'}</Typography>
          {(dailyProducedRow?.styles || []).flatMap(row => (row.priorCompletions || []).filter(entry => !entry.canceledAt).map(entry => <Typography key={entry.id} variant="body2">{row.styleName || row.styleCode} · {fmt(entry.quantity)} · {entry.completedPeriod}{entry.completedPeriod.length === 7 ? languageCode === 'ko' ? ' (일자 미상)' : languageCode === 'vi' ? ' (không rõ ngày)' : ' (day unknown)' : ''}</Typography>))}
        </Box>}
        <Box sx={{ mt: 3 }}>
          <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1 }}>{text.progress}</Typography>
          <TableContainer component={Paper} variant="outlined">
            <Table data-table-kind="review" data-table-layout="wide" size="small">
              <TableHead><TableRow><TableCell>{text.status}</TableCell><TableCell>{text.style}</TableCell><TableCell align="right">{text.quantity}</TableCell><TableCell sx={{ minWidth: 180 }}>{text.progress}</TableCell></TableRow></TableHead>
              <TableBody>
                <TableRow sx={{ bgcolor: 'action.hover' }}><TableCell><ReportStatusChip status={dailyProducedRow?.status} languageCode={languageCode} /></TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{text.orderTotal}</TableCell>
                  <TableCell align="right">{fmt(dailyProducedRow?.producedQuantity)}/{fmt(dailyProducedRow?.orderedQuantity)}</TableCell>
                  <TableCell><ReportProgressCell percent={dailyProducedRow?.progressPercent} /></TableCell>

                </TableRow>
                {(dailyProducedRow?.styles || []).map((styleRow) => <TableRow key={styleRow.styleId} tabIndex={0} data-keyboard-context-menu="true" aria-haspopup="menu" onContextMenu={(event) => handleRowContextMenu(event, styleRow)}><TableCell><ReportStatusChip status={styleRow.status} languageCode={languageCode} onClick={['ADMIN', 'OPERATOR', 'ACCOUNTANT'].includes(activeOrgRole) ? () => setPriorCompletionRow(styleRow) : undefined} /></TableCell>
                  <TableCell><RecordMenuButton languageCode={languageCode} onOpenMenu={event=>handleRowContextMenu(event,styleRow)}/>{styleRow.styleName || styleRow.styleCode || '-'}</TableCell>
                  <TableCell align="right">{fmt(styleRow.producedQuantity)}/{fmt(styleRow.orderedQuantity)}{styleRow.priorQuantity > 0 && <Typography variant="caption" display="block">{languageCode === 'ko' ? '이전 완료' : languageCode === 'vi' ? 'Hoàn thành trước' : 'Previous completion'} {fmt(styleRow.priorQuantity)}</Typography>}</TableCell>
                  <TableCell><ReportProgressCell percent={styleRow.progressPercent} status={styleRow.status} /></TableCell>

                </TableRow>)}
              </TableBody>
            </Table>
          </TableContainer>
        </Box>
        </Box>
      </DialogContent>
    </Dialog>
    {priorCompletionRow && <PriorCompletionDialog rows={dailyProducedRow?.styles || [priorCompletionRow]} selectedStyleId={priorCompletionRow.styleId} orgId={activeOrgId} languageCode={languageCode}
      onClose={() => setPriorCompletionRow(null)} onSaved={async () => { const refreshed = await load(); if (!refreshed) throw new Error('REPORT_REFRESH_FAILED'); emitWorkspaceDataChanged({ orgId: activeOrgId, topics: [WORKSPACE_DATA_TOPICS.ORDERS, WORKSPACE_DATA_TOPICS.ASSIGNMENT_BOARD] }); }} />}
  </AppPageContainer>;
};

export default CustomerProductionReport;
