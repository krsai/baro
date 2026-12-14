import {explainUserNotice} from '../../utils/userNotice';
import NumericTextField from '../../components/NumericTextField';
import {TableActionsHeader} from '../../components/TableActions';
import {rowActionsText} from '../../constants/rowActions.js';
import LocalizedDateField from '../../components/LocalizedDateField';
import TableStatusRow from '../../components/TableStatusRow';
import GlobalNotice from "../../components/AppNotice";
import {activateOnKeyboard} from '../../utils/keyboardPolicy.mjs';
import SearchPanel from '../../components/SearchPanel';
import SearchInput from '../../components/SearchInput';
import PageContentStack from '../../components/PageContentStack';
import QueryFeedback from '../../components/QueryFeedback';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {Box,Chip,CircularProgress,MenuItem,Paper,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,Typography} from '@mui/material';
import Alert from "../../components/AppNotice";
import AppPageContainer from '../../components/AppPageContainer';
import SaveButton from '../../components/SaveButton';
import { useAppActions } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { buildQueryString, requestJSON } from '../../utils/apiClient';
import { formatNumberWithCommas } from '../../utils/numberFormat';
import {
  emitWorkspaceDataChanged,
  WORKSPACE_DATA_TOPICS,
} from '../../utils/workspaceDataEvents';
import useWorkspaceRefreshOnEvent from '../../hooks/useWorkspaceRefreshOnEvent';
import { SIZE_CODES } from '../../constants/productAttributes';
import { todayDateKey } from '../../utils/dateKey.mjs';

const toPositiveIntOrNull = (value) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.trunc(parsed);
};

const toNonNegativeIntOrNull = (value) => {
  if (value === '' || value === null || value === undefined) return null;
  const parsed = Number(String(value).replace(/[^\d]/g, ''));
  if (!Number.isFinite(parsed)) return null;
  return Math.max(0, Math.round(parsed));
};

const formatInt = (value) =>
  formatNumberWithCommas(Number(value), {
    fallback: '0',
    maximumFractionDigits: 0,
  });

const normalizeComparableText = (value) => String(value || '').trim().toLowerCase();

const normalizeSizeKey = (value) => {
  const raw = String(value || '')
    .toUpperCase()
    .replace(/\s+/g, '');
  if (!raw) return '';
  if (raw === 'XXL' || raw === '2X') return '2XL';
  if (raw === 'XXXL' || raw === '3X') return '3XL';
  if (raw === 'XXXXL' || raw === '4X') return '4XL';
  if (raw === 'FREE' || raw === 'FREESIZE' || raw === 'ONESIZE' || raw === 'ONESZ' || raw === 'F') {
    return 'FREE';
  }
  return raw;
};

const normalizeSizeQuantities = (value) => {
  const next = {};
  if (!value || typeof value !== 'object') return next;
  Object.entries(value).forEach(([rawKey, rawValue]) => {
    const sizeKey = normalizeSizeKey(rawKey);
    if (!sizeKey) return;
    const quantity = Math.max(0, Math.round(Number(rawValue) || 0));
    if (quantity <= 0) return;
    next[sizeKey] = quantity;
  });
  return next;
};

const sumSizeQuantityMap = (sizeMap = {}) =>
  Object.values(sizeMap).reduce((sum, value) => sum + (Number(value) || 0), 0);

const resolveSortedSizeKeys = (keys = []) => {
  const normalizedSizeOrder = SIZE_CODES.map((code) => normalizeSizeKey(code)).filter(Boolean);
  const indexBySize = new Map(normalizedSizeOrder.map((code, index) => [code, index]));
  return Array.from(new Set(keys.map((key) => normalizeSizeKey(key)).filter(Boolean))).sort((a, b) => {
    const aIndex = indexBySize.has(a) ? indexBySize.get(a) : Number.MAX_SAFE_INTEGER;
    const bIndex = indexBySize.has(b) ? indexBySize.get(b) : Number.MAX_SAFE_INTEGER;
    if (aIndex !== bIndex) return aIndex - bIndex;
    return a.localeCompare(b);
  });
};

const QC_COPY = {
  ko: { title: '검수', description: '검수 이력을 날짜별로 추가하고 누적 상태를 확인합니다. 생산 완료는 작업기록의 공정별 수량으로 자동 판정됩니다.', factory: '공장', status: '상태', search: '검색', searchPlaceholder: '주문/스타일/색상', pending: '진행 중', completed: '제작 완료', all: '전체', qcProgress: '검수 진행', order: '주문', style: '스타일', styleColor: '스타일/색상', orderQuantity: '주문수량', producedQuantity: '작업기록 생산수량', passedTotal: '검수 누적', actions:rowActionsText.ko, inspectedOn: '검수일', passQuantity: '검수 통과 수량', add: '검수 추가', noHistory: '이력 없음', recent: '최근', history: '검수 이력', loadingHistory: '검수 이력을 불러오는 중입니다.', emptyHistory: '등록된 검수 이력이 없습니다.', detail: '상세', quantity: '수량', note: '비고', cancelled: '취소됨', active: '적용 중', cancel: '이력 취소', dateRequired: '검수 날짜를 입력하세요.', quantityRequired: '검수 통과 수량을 입력하세요.', detailRequired: '상세 검수 수량을 입력하세요.', added: '검수 이력을 추가했습니다.', cancelledSuccess: '검수 이력을 취소했습니다.', dataError: '검수 화면 데이터를 처리하지 못했습니다. 앞단 데이터를 확인해 주세요.', detailFallback: "선택한 배치의 색상·사이즈별 상세 자료가 준비되지 않아 상세 입력표를 표시할 수 없습니다. 주문 원문을 확인하거나 현재 창에서 합격 총수량으로 입력해 주세요.", autoTotal: '상세 입력 자동합계', over: '초과', under: '부족', completedHelp: "작업기록상 생산 완료는 검수 완료를 뜻하지 않습니다. 실제 검수 후 이 배치의 QC 합격 수량을 등록해 주세요.", loadingDetail: '주문 색상/사이즈 정보를 불러오는 중입니다.', colorGender: '색상/성별', total: '합계', unspecified: '미지정', gender: '성별', genderUnspecified: '성별 미지정', currentInput: '현재 입력합', difference: '차이', totalEntry: '총량 입력' },
  en: { title: 'QC Review', description: 'Add QC pass history by date and review cumulative status. Production completion is determined automatically from process work records.', factory: 'Factory', status: 'Status', search: 'Search', searchPlaceholder: 'Order / style / color', pending: 'In Progress', completed: 'Production Complete', all: 'All', qcProgress: 'QC In Progress', order: 'Order', style: 'Style', styleColor: 'Style / Color', orderQuantity: 'Order Qty', producedQuantity: 'Recorded Production', passedTotal: 'QC Passed', actions:rowActionsText.en, inspectedOn: 'Inspection Date', passQuantity: 'Passed Quantity', add: 'Add QC', noHistory: 'No history', recent: 'Latest', history: 'QC History', loadingHistory: 'Loading QC history.', emptyHistory: 'No QC history.', detail: 'Detail', quantity: 'Quantity', note: 'Note', cancelled: 'Cancelled', active: 'Active', cancel: 'Cancel History', dateRequired: 'Enter an inspection date.', quantityRequired: 'Enter the passed quantity.', detailRequired: 'Enter detailed QC quantities.', added: 'QC history added.', cancelledSuccess: 'QC history cancelled.', dataError: 'Could not process QC data. Check the upstream records.', detailFallback: "Color and size details for this batch are unavailable, so the detailed entry grid cannot be shown. Review the order source or enter the total passed quantity in this window.", autoTotal: 'Auto-total from details', over: 'Over', under: 'Short', completedHelp: "Production completion in work records does not mean QC is complete. Register the actual QC passed quantity for this batch after inspection.", loadingDetail: 'Loading order color and size details.', colorGender: 'Color / Gender', total: 'Total', unspecified: 'Unspecified', gender: 'Gender', genderUnspecified: 'Gender unspecified', currentInput: 'Current input', difference: 'Difference', totalEntry: 'Total entry' },
  vi: { title: 'Kiểm tra chất lượng', description: 'Thêm lịch sử đạt QC theo ngày và kiểm tra số lũy kế. Trạng thái hoàn thành sản xuất được xác định tự động từ ghi chép công đoạn.', factory: 'Nhà máy', status: 'Trạng thái', search: 'Tìm kiếm', searchPlaceholder: 'Đơn hàng / kiểu / màu', pending: 'Đang thực hiện', completed: 'Đã hoàn thành sản xuất', all: 'Tất cả', qcProgress: 'Đang kiểm tra QC', order: 'Đơn hàng', style: 'Kiểu', styleColor: 'Kiểu / Màu', orderQuantity: 'Số lượng đơn hàng', producedQuantity: 'Sản lượng đã ghi', passedTotal: 'QC đạt lũy kế', actions: rowActionsText.vi, inspectedOn: 'Ngày kiểm tra', passQuantity: 'Số lượng đạt', add: 'Thêm QC', noHistory: 'Chưa có lịch sử', recent: 'Gần nhất', history: 'Lịch sử QC', loadingHistory: 'Đang tải lịch sử QC.', emptyHistory: 'Chưa có lịch sử QC.', detail: 'Chi tiết', quantity: 'Số lượng', note: 'Ghi chú', cancelled: 'Đã hủy', active: 'Đang áp dụng', cancel: 'Hủy lịch sử', dateRequired: 'Hãy nhập ngày kiểm tra.', quantityRequired: 'Hãy nhập số lượng đạt.', detailRequired: 'Hãy nhập số lượng QC chi tiết.', added: 'Đã thêm lịch sử QC.', cancelledSuccess: 'Đã hủy lịch sử QC.', dataError: 'Không thể xử lý dữ liệu QC. Hãy kiểm tra dữ liệu nguồn.', detailFallback: "Chưa có dữ liệu màu và kích thước cho lô đã chọn nên chưa hiển thị được bảng nhập chi tiết. Kiểm tra đơn hàng gốc hoặc nhập tổng số lượng đạt trong cửa sổ này.", autoTotal: 'Tự động cộng chi tiết', over: 'Vượt', under: 'Thiếu', completedHelp: "Hoàn thành sản xuất trong nhật ký không có nghĩa đã hoàn thành QC. Sau kiểm tra, ghi số lượng QC đạt thực tế cho lô này.", loadingDetail: 'Đang tải màu và kích thước đơn hàng.', colorGender: 'Màu / Giới tính', total: 'Tổng', unspecified: 'Chưa chỉ định', gender: 'Giới tính', genderUnspecified: 'Chưa chỉ định giới tính', currentInput: 'Đã nhập', difference: 'Chênh lệch', totalEntry: 'Nhập tổng' },
};

const resolveStatusChip = (row, copy) => {
  if (row.isCompleted) {
    return { label: copy.completed, color: 'success', variant: 'filled' };
  }
  return { label: copy.qcProgress, color: 'warning', variant: 'outlined' };
};

const resolveDetailPassTotal = (detail) => {
  if (!detail || !Array.isArray(detail.variants) || !Array.isArray(detail.sizeKeys)) return 0;
  return detail.variants.reduce((rowSum, variant) => {
    const variantSum = detail.sizeKeys.reduce((sum, sizeKey) => {
      const value = toNonNegativeIntOrNull(variant?.passBySize?.[sizeKey]);
      return sum + (value || 0);
    }, 0);
    return rowSum + variantSum;
  }, 0);
};

const buildQcDetailFromOrders = ({ row, orders }) => {
  const targetWorkOrderId = toPositiveIntOrNull(row?.workOrderId);
  const targetStyleId = toPositiveIntOrNull(row?.styleId);
  const targetOrderNo = String(row?.orderNo || '').trim();

  const matchesStyle = (item) => {
    const itemStyleId = toPositiveIntOrNull(item?.styleId);
    return targetStyleId !== null && itemStyleId === targetStyleId;
  };

  const matchedOrder =
    targetWorkOrderId === null
      ? null
      : (Array.isArray(orders) ? orders : []).find(
          (order) => toPositiveIntOrNull(order?.dbId) === targetWorkOrderId
        ) || null;

  if (!matchedOrder) {
    return {
      matched: false,
      error: '주문 정보를 찾지 못했습니다.',
      orderNumber: targetOrderNo,
      sizeKeys: [],
      variants: [],
      orderedQuantity: 0,
    };
  }

  const matchedItems = (Array.isArray(matchedOrder?.items) ? matchedOrder.items : []).filter((item) =>
    matchesStyle(item)
  );
  if (matchedItems.length === 0) {
    return {
      matched: false,
      error: '주문에서 해당 스타일의 사이즈 정보를 찾지 못했습니다.',
      orderNumber: matchedOrder.orderNumber || targetOrderNo,
      sizeKeys: [],
      variants: [],
      orderedQuantity: 0,
    };
  }

  const variantMap = new Map();
  matchedItems.forEach((item, index) => {
    const colorName = String(item?.colorName || item?.colorCode || '').trim();
    const gender = String(item?.gender || '').trim().toUpperCase();
    const variantKey = `${normalizeComparableText(colorName)}::${gender || '-'}::${item?.colorId || 0}`;
    const sizeQuantities = normalizeSizeQuantities(item?.sizeQuantities);
    const safeSizeQuantities = { ...sizeQuantities };
    const totalQuantityFromSizes = sumSizeQuantityMap(safeSizeQuantities);
    const totalQuantityFromItem = Math.max(0, Math.round(Number(item?.totalQuantity) || 0));
    if (totalQuantityFromSizes <= 0 && totalQuantityFromItem > 0) {
      safeSizeQuantities.FREE = totalQuantityFromItem;
    }

    const current = variantMap.get(variantKey) || {
      key: `${variantKey}::${index}`,
      colorId: toPositiveIntOrNull(item?.colorId),
      colorName,
      gender: gender || '-',
      orderedBySize: {},
      passBySize: {},
    };
    Object.entries(safeSizeQuantities).forEach(([sizeKey, quantity]) => {
      current.orderedBySize[sizeKey] = (current.orderedBySize[sizeKey] || 0) + (Number(quantity) || 0);
    });
    variantMap.set(variantKey, current);
  });

  let variants = Array.from(variantMap.values()).map((variant) => {
    const orderedBySize = { ...variant.orderedBySize };
    const passBySize = Object.keys(orderedBySize).reduce((acc, sizeKey) => {
      acc[sizeKey] = '0';
      return acc;
    }, {});
    return {
      ...variant,
      orderedBySize,
      passBySize,
      orderedQuantity: sumSizeQuantityMap(orderedBySize),
    };
  });

  if (variants.length === 0) {
    return {
      matched: false,
      error: '주문에서 해당 스타일의 사이즈 정보를 찾지 못했습니다.',
      orderNumber: matchedOrder.orderNumber || targetOrderNo,
      sizeKeys: [],
      variants: [],
      orderedQuantity: 0,
    };
  }

  const orderedQuantity = variants.reduce((sum, variant) => sum + (Number(variant.orderedQuantity) || 0), 0);
  const resolvedSizeKeys = resolveSortedSizeKeys(
    variants.flatMap((variant) => Object.keys(variant.orderedBySize || {}))
  );
  const sizeKeys = resolvedSizeKeys.length > 0 ? resolvedSizeKeys : ['FREE'];

  variants = variants.map((variant) => {
    const passBySize = { ...variant.passBySize };
    sizeKeys.forEach((sizeKey) => {
      if (!Object.prototype.hasOwnProperty.call(passBySize, sizeKey)) {
        passBySize[sizeKey] = '0';
      }
    });
    return {
      ...variant,
      passBySize,
      orderedQuantity: sumSizeQuantityMap(variant.orderedBySize || {}),
    };
  });

  return {
    matched: true,
    error: '',
    orderId: matchedOrder.id || '',
    orderNumber: matchedOrder.orderNumber || targetOrderNo,
    styleId: targetStyleId,
    sizeKeys,
    variants,
    orderedQuantity,
  };
};

const normalizeApiErrorMessage = (error) => {
  if (typeof error === 'string') return error.trim();
  if (typeof error?.message === 'string' && error.message.trim()) {
    return error.message.trim();
  }
  if (typeof error?.details?.error === 'string' && error.details.error.trim()) {
    return error.details.error.trim();
  }
  return '';
};

const isGenericServerErrorMessage = (message) =>
  !message ||
  /internal server error/i.test(message) ||
  /request failed\s*\(500\)/i.test(message);

const resolveQcReviewApiErrorMessage = ({
  error,
  stage,
  selectedFactoryId = null,
  row = null,
}) => {
  const rawMessage = normalizeApiErrorMessage(error);

  if (/organization not found/i.test(rawMessage)) {
    return '조직 정보를 찾을 수 없습니다. 다시 로그인한 뒤 시도해 주세요.';
  }
  if (/factory not found/i.test(rawMessage)) {
    return '선택한 공장을 찾을 수 없습니다. 공장 설정을 확인해 주세요.';
  }
  if (/line not found/i.test(rawMessage)) {
    return '선택한 공장의 생산 배정 정보를 찾을 수 없습니다. 배정 데이터를 확인해 주세요.';
  }
  if (/factoryId or factoryId is required/i.test(rawMessage)) {
    return '검수 대상을 불러오려면 공장 선택이 필요합니다.';
  }
  if (/assignment plan not found/i.test(rawMessage)) {
    return '해당 배치 계획을 찾을 수 없습니다. 배정 데이터를 새로고침해 주세요.';
  }
  if (/qc pass event not found/i.test(rawMessage)) {
    return '취소할 검수 이력을 찾을 수 없습니다. 화면을 새로고침해 주세요.';
  }
  if (/qc pass event already cancelled/i.test(rawMessage)) {
    return '이미 취소된 검수 이력입니다.';
  }
  if (/inspectedOn is required/i.test(rawMessage)) {
    return '검수 날짜를 입력해 주세요.';
  }
  if (/passedQuantity is required/i.test(rawMessage)) {
    if (stage === 'save') return '검수 통과 수량을 입력해 주세요.';
    return '검수 수량 정보가 필요합니다.';
  }
  if (/production batch data is missing linked work log rows/i.test(rawMessage)) {
    return '생산 배치 데이터를 읽지 못했습니다. 작업 기록 또는 배정 연결 데이터가 누락되었는지 확인해 주세요.';
  }
  if (/production batch data is missing linked order or style rows/i.test(rawMessage)) {
    return '생산 배치 데이터를 읽지 못했습니다. 주문 또는 스타일 데이터가 누락되었는지 확인해 주세요.';
  }
  if (/production batch data is missing linked line or factory rows/i.test(rawMessage)) {
    return '생산 배치 데이터를 읽지 못했습니다. 공장 연결 데이터가 누락되었는지 확인해 주세요.';
  }
  if (/production batch data is incomplete/i.test(rawMessage)) {
    return '생산 배치 원본 데이터가 불완전합니다. 배정 카드와 배치 계획 데이터를 확인해 주세요.';
  }
  if (/qc history data is incomplete/i.test(rawMessage)) {
    return '검수 이력 데이터가 불완전합니다. 배치 계획, 색상, 검수 이력 연결 상태를 확인해 주세요.';
  }
  if (/qc event could not be processed because linked batch or reference data is missing/i.test(rawMessage)) {
    return '검수 이력을 처리하지 못했습니다. 배치 계획 또는 참조 데이터가 누락되었는지 확인해 주세요.';
  }
  if (/linked data is out of date|referenced data is missing|stored data is invalid or incomplete/i.test(rawMessage)) {
    return '연결된 원본 데이터가 없거나 오래되었습니다. 배정, 주문, 스타일, 색상 데이터를 새로 확인해 주세요.';
  }
  if (rawMessage && !isGenericServerErrorMessage(rawMessage)) {
    return rawMessage;
  }

  if (stage === 'rows') {
    if (!selectedFactoryId) {
      return '검수 대상을 불러오려면 공장을 먼저 선택해 주세요.';
    }
    return '검수 대상 조회에 필요한 앞단 데이터가 부족합니다. 공장, 배정, 주문, 스타일, 작업 기록 연결 상태를 확인해 주세요.';
  }
  if (stage === 'detail') {
    return '상세 검수 데이터를 만들 수 없습니다. 주문서의 스타일, 색상, 사이즈 정보가 준비됐는지 확인해 주세요.';
  }
  if (stage === 'history') {
    return '검수 이력을 불러오지 못했습니다. 배치 계획과 검수 이력 연결 상태를 확인해 주세요.';
  }
  if (stage === 'save') {
    const batchLabel = String(row?.orderNo || row?.styleCode || '').trim() || '선택한 배치';
    return `${batchLabel} 검수 이력을 저장하지 못했습니다. 배치 계획 또는 참조 데이터 상태를 확인해 주세요.`;
  }
  if (stage === 'cancel') {
    return '검수 이력을 취소하지 못했습니다. 이미 취소됐거나 참조 데이터가 변경되었는지 확인해 주세요.';
  }
  return '검수 화면 데이터를 처리하지 못했습니다. 앞단 데이터를 확인해 주세요.';
};

const resolveQcReviewEmptyMessage = ({
  loadError,
  selectedFactoryId,
  rowCount,
  visibleRowCount,
  statusFilter,
  searchText,
}) => {
  if (loadError) return loadError;
  if (!selectedFactoryId) return '공장을 먼저 선택해 주세요.';
  if (rowCount === 0) {
    return '선택한 공장에 배정된 생산 배치가 없습니다. 먼저 배정 진행에서 배치를 만들고 작업 기록을 입력해 주세요.';
  }
  if (String(searchText || '').trim()) {
    return '검색 조건에 맞는 검수 대상이 없습니다.';
  }
  if (visibleRowCount === 0 && statusFilter === 'pending') {
    return '진행 중 상태에 맞는 검수 대상이 없습니다. 제작 완료 배치를 보려면 상태를 "제작 완료" 또는 "전체"로 바꿔 주세요.';
  }
  if (visibleRowCount === 0 && statusFilter === 'completed') {
    return '제작 완료 상태의 검수 대상이 없습니다. 먼저 배정 화면 상세에서 제작 완료를 확정해 주세요.';
  }
  return '표시할 검수 대상이 없습니다.';
};

const QcReview = () => {
  const { activeOrgId, activeFactoryId } = useAuth();
  const { showNotification } = useAppActions();
  const { languageCode } = useLanguage();
  const copy = QC_COPY[languageCode] || QC_COPY.en;
  const todayKey = useMemo(() => todayDateKey(), []);

  const [queryError, setQueryError] = useState(false);
 const [noticeQueryErrorCause,setNoticeQueryErrorCause]=useState(null);
  const [queryRetry, setQueryRetry] = useState(0);
  const [factories, setFactories] = useState([]);
  const [selectedFactoryId, setSelectedFactoryId] = useState(toPositiveIntOrNull(activeFactoryId));
  const [rows, setRows] = useState([]);
  useUnsavedChanges(rows.some(row => String(row.qcPassQuantity ?? '').trim() !== ''));
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(false);
  const [savingQcPlanId, setSavingQcPlanId] = useState(null);
  const [cancellingEventId, setCancellingEventId] = useState(null);
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState('pending');
  const [expandedRowId, setExpandedRowId] = useState(null);
  const [qcDetailByPlanId, setQcDetailByPlanId] = useState({});
  const [qcHistoryByPlanId, setQcHistoryByPlanId] = useState({});
  const [qcHistoryLoadingByPlanId, setQcHistoryLoadingByPlanId] = useState({});
  const [ordersCache, setOrdersCache] = useState({ loaded: false, rows: [] });
  const orderLoadPromiseRef = useRef(null);

  const loadFactories = useCallback(async () => {
    const query = buildQueryString({ orgId: activeOrgId });
    try {
    const response = await requestJSON(`/factories${query}`, { skipGlobalLoading: true });
    const safeRows = Array.isArray(response) ? response : [];
    setFactories(safeRows);
    if (!toPositiveIntOrNull(selectedFactoryId) && safeRows.length > 0) {
      setSelectedFactoryId(toPositiveIntOrNull(safeRows[0]?.id));
    }
    } catch (error) { (setNoticeQueryErrorCause(error), setQueryError(true)); }
  }, [activeOrgId, selectedFactoryId, queryRetry]);

  const loadRows = useCallback(
    async ({ forceRefresh = false } = {}) => {
      const factoryId = toPositiveIntOrNull(selectedFactoryId);
      if (!factoryId) {
        if (!forceRefresh) setRows([]);
        setLoadError('');
        return;
      }

      setLoading(true);
      setLoadError('');
      try {
        const plans = await requestJSON(
          '/assignment-plans' +
            buildQueryString({
              orgId: activeOrgId,
              factoryId,
            }),
          { skipGlobalLoading: true, forceRefresh }
        );
        const safePlans = Array.isArray(plans) ? plans : [];
        const ids = safePlans.map((plan) => String(plan?.id || '').trim()).filter(Boolean);
        const progressRows =
          ids.length > 0
            ? await requestJSON(
                '/assignment-plan-progress' +
                  buildQueryString({
                    orgId: activeOrgId,
                    ids: ids.join(','),
                  }),
                { skipGlobalLoading: true, forceRefresh }
              )
            : [];
        const progressById = new Map(
          (Array.isArray(progressRows) ? progressRows : [])
            .map((progressRow) => [String(progressRow?.id || '').trim(), progressRow])
            .filter((entry) => entry[0])
        );

        setRows((prevRows) => {
          const draftById = new Map(
            (Array.isArray(prevRows) ? prevRows : [])
              .map((row) => [
                String(row?.id || '').trim(),
                {
                  qcPassQuantity: String(row?.qcPassQuantity || ''),
                  inspectionDate: String(row?.inspectionDate || '').trim() || todayKey,
                },
              ])
              .filter((entry) => entry[0])
          );
          return safePlans.map((plan) => {
            const id = String(plan?.id || '').trim();
            const progress = progressById.get(id) || {};
            const plannedQuantity = toNonNegativeIntOrNull(progress?.plannedQuantity ?? plan?.quantity) ?? 0;
            const producedQuantity = toNonNegativeIntOrNull(progress?.producedQuantity) ?? 0;
            const finalQuantity = toNonNegativeIntOrNull(progress?.finalQuantity ?? plan?.finalQuantity);
            const isCompleted = Boolean(progress?.isCompleted ?? plan?.isCompleted);
            const completedAt = progress?.completedAt || plan?.completedAt || null;
            const draft = draftById.get(id) || null;
            const qcPassedTotal =
              toNonNegativeIntOrNull(progress?.qcPassedTotal ?? plan?.qcPassedTotal) ?? 0;
            const latestQcDate =
              String(progress?.latestQcDate || plan?.latestQcDate || '').trim() || null;

            return {
              id,
              dbId: toPositiveIntOrNull(plan?.dbId),
              workOrderId: toPositiveIntOrNull(plan?.workOrderId),
              cardId: String(plan?.cardId || '').trim(),
              originOrderId: String(plan?.originOrderId || '').trim(),
              orderNo: String(plan?.orderNo || progress?.orderNo || '').trim(),
              styleId: String(plan?.styleId || '').trim(),
              styleCode: String(plan?.styleCode || plan?.styleId || '').trim(),
              styleLabel: String(plan?.label || progress?.label || '').trim(),
              colorName: String(plan?.colorName || progress?.colorName || '').trim(),
              plannedQuantity,
              producedQuantity,
              finalQuantity,
              qcPassedTotal,
              latestQcDate,
              isCompleted,
              completedAt,
              qcPassQuantity: draft?.qcPassQuantity ?? '',
              inspectionDate: draft?.inspectionDate ?? todayKey,
            };
          });
        });

        const idSet = new Set(ids);
        setQcDetailByPlanId((prev) => {
          const next = {};
          Object.entries(prev || {}).forEach(([planId, detail]) => {
            if (idSet.has(planId)) next[planId] = detail;
          });
          return next;
        });
        setQcHistoryByPlanId((prev) => {
          const next = {};
          Object.entries(prev || {}).forEach(([planId, detail]) => {
            if (idSet.has(planId)) next[planId] = detail;
          });
          return next;
        });
        setQcHistoryLoadingByPlanId((prev) => {
          const next = {};
          Object.entries(prev || {}).forEach(([planId, value]) => {
            if (idSet.has(planId)) next[planId] = value;
          });
          return next;
        });
        if (expandedRowId && !idSet.has(expandedRowId)) {
          setExpandedRowId(null);
        }
        setLoadError('');
      } catch (error) {
        if (!forceRefresh) setRows([]);
        setLoadError(
          explainUserNotice(error, resolveQcReviewApiErrorMessage({
            error,
            stage: 'rows',
            selectedFactoryId: factoryId,
          }), languageCode)
        );
        return false;
      } finally {
        setLoading(false);
      }
    },
    [activeOrgId, expandedRowId, selectedFactoryId, todayKey]
  );

  const ensureOrdersLoaded = useCallback(async () => {
    if (ordersCache.loaded && Array.isArray(ordersCache.rows)) return ordersCache.rows;
    if (orderLoadPromiseRef.current) return orderLoadPromiseRef.current;

    const requestPromise = requestJSON(`/orders${buildQueryString({ orgId: activeOrgId })}`, {
      skipGlobalLoading: true,
    })
      .then((response) => {
        const safeRows = Array.isArray(response) ? response : [];
        setOrdersCache({ loaded: true, rows: safeRows });
        return safeRows;
      })
      .catch((error) => {
        setOrdersCache({ loaded: false, rows: [] });
        throw error;
      })
      .finally(() => {
        orderLoadPromiseRef.current = null;
      });

    orderLoadPromiseRef.current = requestPromise;
    return requestPromise;
  }, [activeOrgId, ordersCache.loaded, ordersCache.rows]);

  const loadQcDetail = useCallback(
    async (row, { forceRefresh = false } = {}) => {
      const planId = String(row?.id || '').trim();
      if (!planId) return;
      const existing = qcDetailByPlanId[planId];
      if (existing?.loading) return;
      if (!forceRefresh && existing?.matched) return;

      setQcDetailByPlanId((prev) => ({
        ...prev,
        [planId]: {
          loading: true,
          matched: false,
          error: '',
          sizeKeys: [],
          variants: [],
          orderedQuantity: 0,
        },
      }));

      try {
        const orders = await ensureOrdersLoaded();
        const detail = buildQcDetailFromOrders({ row, orders });
        const normalizedDetail = { ...detail, loading: false };
        setQcDetailByPlanId((prev) => ({
          ...prev,
          [planId]: normalizedDetail,
        }));
      } catch (error) {
        setQcDetailByPlanId((prev) => ({
          ...prev,
          [planId]: {
            loading: false,
            matched: false,
            error: resolveQcReviewApiErrorMessage({
              error,
              stage: 'detail',
              row,
            }),
            sizeKeys: [],
            variants: [],
            orderedQuantity: 0,
          },
        }));
      }
    },
    [ensureOrdersLoaded, qcDetailByPlanId]
  );

  const loadQcHistory = useCallback(
    async (planId, { forceRefresh = false } = {}) => {
      const normalizedPlanId = String(planId || '').trim();
      if (!normalizedPlanId) return;
      if (qcHistoryLoadingByPlanId[normalizedPlanId]) return;
      if (!forceRefresh && qcHistoryByPlanId[normalizedPlanId]) return;

      setQcHistoryLoadingByPlanId((prev) => ({
        ...prev,
        [normalizedPlanId]: true,
      }));

      try {
        const response = await requestJSON(
          `/assignment-plans/${encodeURIComponent(normalizedPlanId)}/qc-history` +
            buildQueryString({ orgId: activeOrgId }),
          {
            skipGlobalLoading: true,
            forceRefresh,
          }
        );
        const safeHistory = Array.isArray(response?.history) ? response.history : [];
        setQcHistoryByPlanId((prev) => ({
          ...prev,
          [normalizedPlanId]: {
            history: safeHistory,
            qcPassedTotal: toNonNegativeIntOrNull(response?.plan?.qcPassedTotal) ?? 0,
            latestQcDate: String(response?.plan?.latestQcDate || '').trim() || null,
          },
        }));
      } catch (error) {
        setQcHistoryByPlanId((prev) => ({
          ...prev,
          [normalizedPlanId]: {
            history: [],
            error: resolveQcReviewApiErrorMessage({
              error,
              stage: 'history',
            }),
          },
        }));
      } finally {
        setQcHistoryLoadingByPlanId((prev) => ({
          ...prev,
          [normalizedPlanId]: false,
        }));
      }
    },
    [activeOrgId, qcHistoryByPlanId, qcHistoryLoadingByPlanId]
  );

  useEffect(() => {
    loadFactories();
  }, [loadFactories]);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

  useEffect(() => {
    setOrdersCache({ loaded: false, rows: [] });
    orderLoadPromiseRef.current = null;
    setQcDetailByPlanId({});
    setQcHistoryByPlanId({});
    setQcHistoryLoadingByPlanId({});
    setExpandedRowId(null);
    setLoadError('');
  }, [activeOrgId]);

  useWorkspaceRefreshOnEvent({
    orgId: activeOrgId,
    topics: [WORKSPACE_DATA_TOPICS.ASSIGNMENT_BOARD],
    isBlocked: Boolean(savingQcPlanId) || Boolean(expandedRowId),
    onRefresh: () => loadRows({ forceRefresh: true }),
  });

  const resetDetailPassInputs = useCallback((planId) => {
    const normalizedPlanId = String(planId || '').trim();
    if (!normalizedPlanId) return;
    setQcDetailByPlanId((prev) => {
      const current = prev?.[normalizedPlanId];
      if (!current || !Array.isArray(current.variants)) return prev;
      return {
        ...prev,
        [normalizedPlanId]: {
          ...current,
          variants: current.variants.map((variant) => ({
            ...variant,
            passBySize: Object.keys(variant?.passBySize || {}).reduce((acc, sizeKey) => {
              acc[sizeKey] = '0';
              return acc;
            }, {}),
          })),
        },
      };
    });
  }, []);

  const handleAddQcEvent = useCallback(
    async (row) => {
      const inspectedOn = String(row?.inspectionDate || '').trim();
      if (!inspectedOn) {
        showNotification(copy.dateRequired, 'error');
        return;
      }

      const detail = qcDetailByPlanId[row.id] || null;
      const hasMatrix = Boolean(detail?.matched && detail?.sizeKeys?.length && detail?.variants?.length);
      const entries = hasMatrix
        ? (detail?.variants || []).flatMap((variant) =>
            (detail?.sizeKeys || [])
              .map((sizeKey) => {
                const passedQuantity = toNonNegativeIntOrNull(variant?.passBySize?.[sizeKey]);
                if (passedQuantity === null || passedQuantity <= 0) return null;
                return {
                  passedQuantity,
                  colorId: toPositiveIntOrNull(variant?.colorId),
                  sizeKey,
                };
              })
              .filter(Boolean)
          )
        : [];
      const passedQuantity = toNonNegativeIntOrNull(row?.qcPassQuantity);

      if (!hasMatrix && passedQuantity === null) {
        showNotification(copy.quantityRequired, 'error');
        return;
      }
      if (hasMatrix && entries.length === 0) {
        showNotification(copy.detailRequired, 'error');
        return;
      }

      setSavingQcPlanId(row.id);
      try {
        await requestJSON(`/qc-pass-events${buildQueryString({ orgId: activeOrgId })}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            assignmentPlanId: row.id,
            inspectedOn,
            ...(hasMatrix ? { entries } : { passedQuantity }),
          }),
        });
        emitWorkspaceDataChanged({
          topics: [WORKSPACE_DATA_TOPICS.ASSIGNMENT_BOARD],
          orgId: activeOrgId,
          assignmentIds: [row.id],
          source: 'qc-review',
        });
        setRows((prevRows) =>
          prevRows.map((item) =>
            item.id === row.id
              ? {
                  ...item,
                  qcPassQuantity: '',
                }
              : item
          )
        );
        resetDetailPassInputs(row.id);
        await Promise.all([
          loadRows({ forceRefresh: true }),
          loadQcHistory(row.id, { forceRefresh: true }),
        ]);
        showNotification(copy.added, 'success');
      } catch (error) {
        showNotification(
          explainUserNotice(error, languageCode === 'ko' ? resolveQcReviewApiErrorMessage({
            error,
            stage: 'save',
            row,
          }) : copy.dataError, languageCode),
          'error'
        );
      } finally {
        setSavingQcPlanId(null);
      }
    },
    [activeOrgId, copy, languageCode, loadQcHistory, loadRows, qcDetailByPlanId, resetDetailPassInputs, showNotification]
  );

  const handleCancelQcEvent = useCallback(
    async (planId, eventId) => {
      const normalizedEventId = toPositiveIntOrNull(eventId);
      if (normalizedEventId === null) return;
      setCancellingEventId(normalizedEventId);
      try {
        await requestJSON(
          `/qc-pass-events/${encodeURIComponent(String(normalizedEventId))}/cancel` +
            buildQueryString({ orgId: activeOrgId }),
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
          }
        );
        emitWorkspaceDataChanged({
          topics: [WORKSPACE_DATA_TOPICS.ASSIGNMENT_BOARD],
          orgId: activeOrgId,
          assignmentIds: [planId],
          source: 'qc-review',
        });
        await Promise.all([
          loadRows({ forceRefresh: true }),
          loadQcHistory(planId, { forceRefresh: true }),
        ]);
        showNotification(copy.cancelledSuccess, 'success');
      } catch (error) {
        showNotification(
          explainUserNotice(error, languageCode === 'ko' ? resolveQcReviewApiErrorMessage({
            error,
            stage: 'cancel',
          }) : copy.dataError, languageCode),
          'error'
        );
      } finally {
        setCancellingEventId(null);
      }
    },
    [activeOrgId, copy, languageCode, loadQcHistory, loadRows, showNotification]
  );

  const handleToggleExpand = useCallback(
    async (row) => {
      const rowId = String(row?.id || '').trim();
      if (!rowId) return;
      if (expandedRowId === rowId) {
        setExpandedRowId(null);
        return;
      }
      setExpandedRowId(rowId);
      await Promise.all([loadQcDetail(row), loadQcHistory(rowId)]);
    },
    [expandedRowId, loadQcDetail, loadQcHistory]
  );

  const handleVariantPassChange = useCallback((planId, variantKey, sizeKey, rawValue) => {
    const nextValue = String(rawValue || '').replace(/[^\d]/g, '');
    let nextTotal = null;
    setQcDetailByPlanId((prev) => {
      const current = prev?.[planId];
      if (!current || !Array.isArray(current.variants)) return prev;
      const nextVariants = current.variants.map((variant) => {
        if (variant.key !== variantKey) return variant;
        return {
          ...variant,
          passBySize: {
            ...variant.passBySize,
            [sizeKey]: nextValue,
          },
        };
      });
      const nextDetail = {
        ...current,
        variants: nextVariants,
      };
      nextTotal = resolveDetailPassTotal(nextDetail);
      return {
        ...prev,
        [planId]: nextDetail,
      };
    });
    if (nextTotal !== null) {
      setRows((prevRows) =>
        prevRows.map((row) =>
          row.id === planId
            ? {
                ...row,
                qcPassQuantity: String(nextTotal),
              }
            : row
        )
      );
    }
  }, []);

  const visibleRows = useMemo(() => {
    const keyword = String(searchText || '').trim().toLowerCase();
    return rows.filter((row) => {
      if (statusFilter === 'pending' && row.isCompleted) return false;
      if (statusFilter === 'completed' && !row.isCompleted) return false;
      if (!keyword) return true;
      const haystack = [row.orderNo, row.styleCode, row.styleLabel, row.colorName]
        .join(' ')
        .toLowerCase();
      return haystack.includes(keyword);
    });
  }, [rows, searchText, statusFilter]);

  const emptyStateMessage = useMemo(
    () =>
      resolveQcReviewEmptyMessage({
        loadError,
        selectedFactoryId,
        rowCount: Array.isArray(rows) ? rows.length : 0,
        visibleRowCount: Array.isArray(visibleRows) ? visibleRows.length : 0,
        statusFilter,
        searchText,
      }),
    [loadError, rows, searchText, selectedFactoryId, statusFilter, visibleRows]
  );

  return (
    <AppPageContainer
      title={copy.title} description={copy.description}
    >
      <PageContentStack>
        <SearchPanel search={<SearchInput
                size="small"

                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
                placeholder={copy.searchPlaceholder}

              />} filters={<><TextField
                select
                size="small"
                label={copy.factory}
                value={selectedFactoryId || ''}
                onChange={(event) => {
                  setSelectedFactoryId(toPositiveIntOrNull(event.target.value));
                }}
                sx={{ minWidth: { xs: '100%', sm: 220 } }}
              >
                {(Array.isArray(factories) ? factories : []).map((factory) => (
                  <MenuItem key={factory.id} value={factory.id}>
                    {factory.name || `${copy.factory} ${factory.id}`}
                  </MenuItem>
                ))}
              </TextField>
<TextField
                select
                size="small"
                label={copy.status}
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                sx={{ minWidth: { xs: '100%', sm: 140 } }}
              >
                <MenuItem value="pending">{copy.pending}</MenuItem>
                <MenuItem value="completed">{copy.completed}</MenuItem>
                <MenuItem value="all">{copy.all}</MenuItem>
              </TextField></>} onReset={()=>{setSearchText('');setStatusFilter('pending');}} />


        {!loading && loadError ? <QueryFeedback error={loadError} onRetry={() => loadRows({ forceRefresh: true })} /> : null}
        {!loading && !loadError && !queryError && visibleRows.length === 0 ? (
          <Alert severity="info">{languageCode === 'ko' ? emptyStateMessage : copy.noHistory}</Alert>
        ) : null}

        <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
          <TableContainer sx={{ maxHeight: 'calc(100vh - 300px)' }}>
            <Table data-table-kind="matrix" stickyHeader size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{copy.status}</TableCell>
                  <TableCell>{copy.order}</TableCell>
                  <TableCell>{copy.styleColor}</TableCell>
                  <TableCell align="right">{copy.orderQuantity}</TableCell>
                  <TableCell align="right">{copy.producedQuantity}</TableCell>
                  <TableCell align="right">{copy.passedTotal}</TableCell>
                  <TableActionsHeader languageCode={languageCode} align="right">{copy.actions}</TableActionsHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {!loading && !loadError && !queryError && visibleRows.length === 0 ? (
                  <TableStatusRow colSpan={7} languageCode={languageCode} message={<Typography variant="body2" color="text.secondary">
                        {languageCode === 'ko' ? emptyStateMessage : copy.noHistory}
                      </Typography>}/>
                ) : (
                  visibleRows.map((row) => {
                    const detail = qcDetailByPlanId[row.id] || null;
                    const historyState = qcHistoryByPlanId[row.id] || null;
                    const history = Array.isArray(historyState?.history) ? historyState.history : [];
                    const historyLoading = Boolean(qcHistoryLoadingByPlanId[row.id]);
                    const hasMatrix = Boolean(detail?.matched && detail?.sizeKeys?.length && detail?.variants?.length);
                    const baselineQuantity =
                      hasMatrix && Number(detail?.orderedQuantity) > 0
                        ? Number(detail?.orderedQuantity)
                        : Number(row.plannedQuantity || 0);
                    const parsedQcPassQuantityRaw = toNonNegativeIntOrNull(row.qcPassQuantity);
                    const parsedQcPassQuantity = parsedQcPassQuantityRaw ?? 0;
                    const quantityDelta = parsedQcPassQuantity - baselineQuantity;
                    const hasOverflow = quantityDelta > 0;
                    const hasShortage = quantityDelta < 0;
                    const isSavingQc = savingQcPlanId === row.id;
                    const statusChip = resolveStatusChip(row, copy);
                    const isExpanded = expandedRowId === row.id;
                    const qcPassedTotal =
                      toNonNegativeIntOrNull(historyState?.qcPassedTotal) ??
                      toNonNegativeIntOrNull(row.qcPassedTotal) ??
                      0;
                    const latestQcDate =
                      String(historyState?.latestQcDate || row.latestQcDate || '').trim() || null;

                    return (
                      <React.Fragment key={row.id}>
                        <TableRow data-record-interaction="expand"
                          hover
                          tabIndex={0} onKeyDown={activateOnKeyboard} aria-expanded={isExpanded}
                          onClick={() => handleToggleExpand(row)}
                          sx={{
                            cursor: 'pointer',
                            backgroundColor: isExpanded ? 'rgba(2, 136, 209, 0.04)' : undefined,
                          }}
                        >
                          <TableCell sx={{ minWidth: 110 }}>
                            <Chip
                              size="small"
                              label={statusChip.label}
                              color={statusChip.color}
                              variant={statusChip.variant}
                            />
                          </TableCell>
                          <TableCell sx={{ minWidth: 140 }}>
                            <Typography variant="body2" sx={{ fontWeight: 700 }}>
                              {row.orderNo || '-'}
                            </Typography>
                          </TableCell>
                          <TableCell sx={{ minWidth: 220 }}>
                            <Typography variant="body2" sx={{ fontWeight: 700 }}>
                              {row.styleCode || row.styleLabel || '-'}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {[row.styleLabel, row.colorName].filter(Boolean).join(' / ') || '-'}
                            </Typography>
                          </TableCell>
                          <TableCell align="right">{formatInt(baselineQuantity)}</TableCell>
                          <TableCell align="right">{formatInt(row.producedQuantity)}</TableCell>
                          <TableCell align="right" sx={{ minWidth: 140 }}>
                            <Typography variant="body2" sx={{ fontWeight: 700 }}>
                              {formatInt(qcPassedTotal)}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {latestQcDate ? `${copy.recent} ${latestQcDate}` : copy.noHistory}
                            </Typography>
                          </TableCell>
                          <TableCell align="right" sx={{ minWidth: 320 }}>
                            <Stack
                              direction="column"
                              spacing={0.75}
                              alignItems="flex-end"
                              onClick={(event) => event.stopPropagation()}
                            >
                              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={0.75}>
                                <LocalizedDateField
                                  size="small"
                                  type="date"
                                  label={copy.inspectedOn}
                                  value={row.inspectionDate}
                                  onChange={(event) => {
                                    const nextValue = String(event.target.value || '').trim() || todayKey;
                                    setRows((prevRows) =>
                                      prevRows.map((item) =>
                                        item.id === row.id
                                          ? {
                                              ...item,
                                              inspectionDate: nextValue,
                                            }
                                          : item
                                      )
                                    );
                                  }}
                                  InputLabelProps={{ shrink: true }}
                                  sx={{ minWidth: 148 }}
                                />
                                <NumericTextField
                                  size="small"
                                  label={copy.passQuantity}
                                  value={row.qcPassQuantity}
                                  onChange={(event) => {
                                    if (hasMatrix) return;
                                    const nextValue = String(event.target.value || '').replace(/[^\d]/g, '');
                                    setRows((prevRows) =>
                                      prevRows.map((item) =>
                                        item.id === row.id
                                          ? {
                                              ...item,
                                              qcPassQuantity: nextValue,
                                            }
                                          : item
                                      )
                                    );
                                  }}
                                  disabled={hasMatrix}
                                  inputProps={{ inputMode: 'numeric', style: { textAlign: 'right' } }}
                                  helperText={
                                    hasMatrix
                                      ? copy.autoTotal
                                      : hasOverflow
                                        ? `${copy.over} +${formatInt(quantityDelta)}`
                                        : hasShortage
                                          ? `${copy.under} ${formatInt(quantityDelta)}`
                                          : ' '
                                  }
                                  FormHelperTextProps={{
                                    sx: {
                                      color: hasOverflow
                                        ? 'warning.main'
                                        : hasShortage
                                          ? 'error.main'
                                          : 'text.secondary',
                                    },
                                  }}
                                  sx={{ minWidth: 148 }}
                                />
                                <SaveButton
                                  onClick={() => handleAddQcEvent(row)}
                                  disabled={isSavingQc}
                                  loading={isSavingQc}
                                  sx={{
                                    minWidth: 92,
                                    height: 40,
                                  }}
                                >
                                  {copy.add}
                                </SaveButton>
                              </Stack>
                              {row.isCompleted ? (
                                <GlobalNotice severity="warning">
                                  {copy.completedHelp}
                                </GlobalNotice>
                              ) : null}
                            </Stack>
                          </TableCell>
                        </TableRow>
                        {isExpanded ? (
                          <TableRow>
                            <TableCell colSpan={8} sx={{ bgcolor: 'grey.50', py: 1.5 }}>
                              <Stack spacing={1.5}>
                                {detail?.loading ? (
                                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 1 }}>
                                    <CircularProgress size={18} />
                                    <Typography variant="body2" color="text.secondary">
                                      {copy.loadingDetail}
                                    </Typography>
                                  </Box>
                                ) : detail?.matched ? (
                                  <Stack spacing={1.25}>
                                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                      {copy.order} {detail.orderNumber || row.orderNo || '-'} · {copy.style} {row.styleCode || row.styleId || '-'}
                                    </Typography>
                                    <Table data-table-kind="entry" size="small" sx={{ bgcolor: 'white' }}>
                                      <TableHead>
                                        <TableRow>
                                          <TableCell sx={{ minWidth: 160 }}>{copy.colorGender}</TableCell>
                                          {(detail.sizeKeys || []).map((sizeKey) => (
                                            <TableCell key={`${row.id}:${sizeKey}`} align="right" sx={{ minWidth: 78 }}>
                                              {sizeKey === 'FREE' ? 'F' : sizeKey}
                                            </TableCell>
                                          ))}
                                          <TableCell align="right" sx={{ minWidth: 92 }}>
                                            {copy.total}
                                          </TableCell>
                                        </TableRow>
                                      </TableHead>
                                      <TableBody>
                                        {(detail.variants || []).map((variant) => {
                                          const variantPassTotal = (detail.sizeKeys || []).reduce((sum, sizeKey) => {
                                            const value = toNonNegativeIntOrNull(variant?.passBySize?.[sizeKey]);
                                            return sum + (value || 0);
                                          }, 0);
                                          const variantOrderTotal = sumSizeQuantityMap(variant?.orderedBySize || {});
                                          return (
                                            <TableRow key={`${row.id}:${variant.key}`}>
                                              <TableCell>
                                                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                                  {variant.colorName || copy.unspecified}
                                                </Typography>
                                                <Typography variant="caption" color="text.secondary">
                                                  {variant.gender && variant.gender !== '-'
                                                    ? `${copy.gender} ${variant.gender}`
                                                    : copy.genderUnspecified}{' '}
                                                  · {copy.order} {formatInt(variantOrderTotal)}
                                                </Typography>
                                              </TableCell>
                                              {(detail.sizeKeys || []).map((sizeKey) => (
                                                <TableCell key={`${row.id}:${variant.key}:${sizeKey}`} align="right">
                                                  <NumericTextField
                                                    size="small"
                                                    value={variant?.passBySize?.[sizeKey] ?? ''}
                                                    onClick={(event) => event.stopPropagation()}
                                                    onChange={(event) =>
                                                      handleVariantPassChange(row.id, variant.key, sizeKey, event.target.value)
                                                    }
                                                    inputProps={{
                                                      inputMode: 'numeric',
                                                      style: { textAlign: 'right', padding: '6px 8px', width: 54 },
                                                    }}
                                                  />
                                                </TableCell>
                                              ))}
                                              <TableCell align="right" sx={{ fontWeight: 700 }}>
                                                {formatInt(variantPassTotal)}
                                              </TableCell>
                                            </TableRow>
                                          );
                                        })}
                                      </TableBody>
                                    </Table>
                                    <Typography
                                      variant="caption"
                                      color={quantityDelta === 0 ? 'text.secondary' : quantityDelta > 0 ? 'warning.main' : 'error.main'}
                                      sx={{ px: 0.5 }}
                                    >
                                      {copy.orderQuantity} {formatInt(baselineQuantity)} / {copy.currentInput} {formatInt(parsedQcPassQuantity)} / {copy.difference}{' '}
                                      {quantityDelta > 0 ? `+${formatInt(quantityDelta)}` : formatInt(quantityDelta)}
                                    </Typography>
                                  </Stack>
                                ) : (
                                  <Alert severity="warning" sx={{ mx: 1 }}>
                                    {languageCode === 'ko' ? (detail?.error || copy.detailFallback) : copy.detailFallback}
                                  </Alert>
                                )}

                                <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: 'white' }}>
                                  <Stack spacing={1}>
                                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                                      {copy.history}
                                    </Typography>
                                    {historyLoading ? (
                                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                                        <CircularProgress size={18} />
                                        <Typography variant="body2" color="text.secondary">
                                          {copy.loadingHistory}
                                        </Typography>
                                      </Box>
                                    ) : historyState?.error ? (
                                      <Alert severity="warning">{languageCode === 'ko' ? historyState.error : copy.dataError}</Alert>
                                    ) : history.length === 0 ? (
                                      <Typography variant="body2" color="text.secondary">
                                        {copy.emptyHistory}
                                      </Typography>
                                    ) : (
                                      <Table data-table-kind="review" size="small">
                                        <TableHead>
                                          <TableRow><TableCell>{copy.status}</TableCell>
                                            <TableCell>{copy.inspectedOn}</TableCell>
                                            <TableCell>{copy.detail}</TableCell>
                                            <TableCell align="right">{copy.quantity}</TableCell>
                                            <TableCell>{copy.note}</TableCell>

                                            <TableActionsHeader languageCode={languageCode} align="right">{copy.actions}</TableActionsHeader>
                                          </TableRow>
                                        </TableHead>
                                        <TableBody>
                                          {history.map((eventRow) => {
                                            const isCancelled = Boolean(eventRow?.cancelledAt);
                                            return (
                                              <TableRow key={`${row.id}:history:${eventRow.id}`} data-cancelled={isCancelled}><TableCell>
                                                  <Chip
                                                    size="small"
                                                    label={isCancelled ? copy.cancelled : copy.active}
                                                    color={isCancelled ? 'default' : 'success'}
                                                    variant={isCancelled ? 'outlined' : 'filled'}
                                                  />
                                                </TableCell>
                                                <TableCell>{eventRow.inspectedOn || '-'}</TableCell>
                                                <TableCell>
                                                  {[eventRow.colorName, eventRow.sizeKey].filter(Boolean).join(' / ') || copy.totalEntry}
                                                </TableCell>
                                                <TableCell align="right">{formatInt(eventRow.passedQuantity)}</TableCell>
                                                <TableCell>{eventRow.note || '-'}</TableCell>

                                                <TableCell align="right">
                                                  {!isCancelled ? (
                                                    <SaveButton
                                                      onClick={(event) => {
                                                        event.stopPropagation();
                                                        handleCancelQcEvent(row.id, eventRow.id);
                                                      }}
                                                      disabled={cancellingEventId === eventRow.id}
                                                      loading={cancellingEventId === eventRow.id}
                                                      sx={{
                                                        minWidth: 84,
                                                        bgcolor: 'grey.700',
                                                        '&:hover': { bgcolor: 'grey.800' },
                                                      }}
                                                    >
                                                      {copy.cancel}
                                                    </SaveButton>
                                                  ) : (
                                                    <Typography variant="caption" color="text.secondary">
                                                      {eventRow.cancelledAt ? eventRow.cancelledAt.slice(0, 10) : '-'}
                                                    </Typography>
                                                  )}
                                                </TableCell>
                                              </TableRow>
                                            );
                                          })}
                                        </TableBody>
                                      </Table>
                                    )}
                                  </Stack>
                                </Paper>
                              </Stack>
                            </TableCell>
                          </TableRow>
                        ) : null}
                      </React.Fragment>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      </PageContentStack>
      <QueryFeedback errorCause={noticeQueryErrorCause} error={queryError} onRetry={() => { (setNoticeQueryErrorCause(null), setQueryError(false)); setQueryRetry(value => value + 1); loadRows({ forceRefresh: true }); }} />
    </AppPageContainer>
  );
};

export default QcReview;
