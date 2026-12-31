import useSourceLoader from '../../../hooks/useSourceLoader';
import {PageResultTable} from '../../../components/ResultViewport';
import OrderInstructions from '../../../components/OrderInstructions';
import OrderQuantityStyles,{quantityInputProps} from '../../../components/OrderQuantityStyles';
import useListColumns from '../../../components/useListColumns';
import {localWarning} from '../../../utils/warningDetails.mjs';
import {explainUserNotice} from '../../../utils/userNotice';
import {formatNumericValue} from '../../../utils/numericPresentation.mjs';
import NumericTextField from '../../../components/NumericTextField';
import OrderProductionDialog from '../../../components/OrderProductionDialog';
import OrderInvoicesDialog from '../../../components/OrderInvoicesDialog';
import OrderInvoiceAction from '../../../components/OrderInvoiceAction';
import {initialChoice} from '../../../utils/initialChoice.mjs';
import {TableActionsCell,TableActionsHeader} from '../../../components/TableActions';
import {getStyleGroupPastelStyle} from '../../../utils/orderItemPresentation';
import {orderShipmentText} from '../../../constants/orderShipments';
import {canAccessPath} from '../../../utils/accessControl';
import {getRowActionsLabel} from '../../../constants/rowActions';
import ManagementTargetSettingsButton from '../../../components/ManagementTargetSettingsButton';
import OrderWorkflowInformationButton from '../../../components/OrderWorkflowInformationButton';
import {RecordInteractionScope, RecordRow, RecordOpenButton, RecordText} from '../../../components/RecordInteraction';
import LocalizedDateField from '../../../components/LocalizedDateField';
import Dialog from '../../../components/AppDialog';

import {keyboardAction} from '../../../utils/keyboardPolicy.mjs';
import Autocomplete from '../../../components/SearchableSelect';
import RecordDetails from '../../../components/RecordDetails';
import {DndContext, PointerSensor, KeyboardSensor, useSensor, useSensors, closestCenter} from '@dnd-kit/core';
import {OrderColorDragHandle, OrderColorDropRow, OrderItemsTableContainer} from '../../../components/OrderColorDrag';
import {reorderOrderColorItems} from '../../../utils/orderColorOrder.mjs';
import DateRangeSelector from '../../../components/DateRangeSelector';
import { orderListPeriod } from '../../../utils/orderListPeriod.mjs';
import SearchPanel from '../../../components/SearchPanel';
import { usePageDialogs } from '../../../components/PageDialogProvider';
import { getOrderWorkflowLabel, orderWorkflowOptions, ORDER_WORKFLOW_TONES } from '../../../constants/orderWorkflow.mjs';
import StatusLabel from '../../../components/StatusLabel';
import { orderWorkflowInformation } from '../../../constants/orderWorkflowInformation.mjs';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLocation, useParams } from 'react-router-dom';
import {Box,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,Paper,Button,TextField,Select,MenuItem,InputLabel,FormControl,Typography,IconButton,Stack,CircularProgress,Tooltip,ToggleButton,ToggleButtonGroup,DialogTitle,DialogContent,DialogActions,Chip,GlobalStyles} from '@mui/material';
import Alert from "../../../components/AppNotice";
import { alpha } from '@mui/material/styles';
import AddIcon from '@mui/icons-material/Add';
import KeyboardArrowRightIcon from '@mui/icons-material/KeyboardArrowRight';
import AppPageContainer from '../../../components/AppPageContainer';
import DeleteActionButton from '../../../components/DeleteActionButton';
import SaveButton from '../../../components/SaveButton';
import SearchInput from '../../../components/SearchInput';
import SearchableSelect from '../../../components/SearchableSelect';
import useUnsavedChanges from '../../../hooks/useUnsavedChanges';
import useWorkspaceRefreshOnEvent from '../../../hooks/useWorkspaceRefreshOnEvent';
import { createAutocompleteFilterOptions, matchesAutocompleteSearch } from '../../../utils/autocompleteSearch';
import TableStatusRow from '../../../components/TableStatusRow';
import { getUiMessage } from '../../../constants/uiMessages';
import { useAppActions } from '../../../context/AppContext';
import { useAuth } from '../../../context/AuthContext';
import { useLanguage } from '../../../context/LanguageContext';
import { fetchStyles as fetchStylesFromApi } from '../../../utils/styleApi';
import { createColorAttribute, fetchAttributes } from '../../../utils/attributeApi';
import {
  SIZE_CODES,
  GENDER_CODES,
  DEFAULT_SIZE_SET_CODE,
  getDefaultSizeSetCodeForCustomer,
  getGenderLabel,
  getSizeSetDefaultGender,
  getSizeSetGenderCodes,
  getSizeSetOptions,
  getSizeSetSizeCodes,
  inferSizeSetCodeFromSizeQuantities,
  normalizeGenderCode,
  normalizeSizeSetCode,
  usesGenderForSizeSet,
} from '../../../constants/productAttributes';
import { collectAttributeTextCandidates, resolveLocalizedAttributeName, resolveCustomerDisplayName } from '../../../utils/appLanguage';
import {
  ORDER_STATUS_TEXT,
} from '../../../constants/orderStatus';
import {
  getOrderPartyRoleLabel,
  getOrderPartyRoleLabelWithType,
  getOrderPartyText,
  ORDER_PARTY_ROLE_KEYS,
} from '../../../constants/orderPartyRole';
import { buildQueryString, requestJSON } from '../../../utils/apiClient';
import { formatQuantityReview } from '../../../utils/orderQuantityReview.mjs';
import {
  fetchOrders as fetchOrdersFromApi,
  createOrder as createOrderToApi,
  updateOrder as updateOrderToApi,
  deleteOrder as deleteOrderToApi,
} from '../../../utils/orderApi';
import {
  emitOrderDeleted,
} from '../../../utils/orderSyncEvents';
import {
  emitWorkspaceDataChanged,
  WORKSPACE_DATA_TOPICS,
} from '../../../utils/workspaceDataEvents';
const { useDeferredValue } = React;

const createId = (prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const ORDER_FILTER_ALL = 'ALL';
const ORDER_FILTER_EXCLUDE_CLOSED = 'EXCLUDE_CLOSED';
const ORDER_FILTER_UNFINISHED = 'PRODUCTION_INCOMPLETE';
const ORDER_FILTER_INITIAL_ORDER = [ORDER_FILTER_UNFINISHED, ORDER_FILTER_EXCLUDE_CLOSED, ORDER_FILTER_ALL];
const ORDER_DETAIL_VIEW_MODES = {
  VERTICAL: 'vertical',
  HORIZONTAL: 'horizontal',
};
const GENDER_OPTIONS = GENDER_CODES;
const ORDER_DETAIL_HORIZONTAL_GROUP_DIVIDER = '1px solid #dbe3ec';
const ORDER_DETAIL_HORIZONTAL_STYLE_COLUMN_WIDTH = 220;
const ORDER_DETAIL_HORIZONTAL_COLOR_COLUMN_WIDTH = 160;
const DEFAULT_SIZE_COLUMNS = SIZE_CODES;
const getOrderDetailSizeColumnWidth = (sizeColumns = DEFAULT_SIZE_COLUMNS) =>
  `${(38 / Math.max(1, sizeColumns.length)).toFixed(3)}%`;
const getSizeColumnHeaderLabel = (sizeCode) =>
  String(sizeCode || '').toUpperCase() === 'FREE' ? 'F' : sizeCode;
const GENDER_OPTION_LABELS = {
  M: '남성',
  W: '여성',
  U: '공용',
};
const ORDER_LIST_COLUMN_WIDTHS = {
  progress: '7%',
  productionProgress: '15%',
  orderNumber: '9%',
  buyer: '12%',
  seller: '12%',
  style: '14%',
  totalQuantity: '8%',
  orderValue: '12%',
  dueDate: '10%',
  lock: '5%',
  actions: '280px',
};
const ORDER_LIST_TEXT_ELLIPSIS_SX = {
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
};
const formatOrderValue = (value, currencyCode = 'USD') => {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '-';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currencyCode || 'USD',
      currencyDisplay: 'narrowSymbol',
    }).format(amount);
  } catch {
    return `${currencyCode || ''} ${amount.toLocaleString('en-US', { maximumFractionDigits: 4 })}`.trim();
  }
};

const formatOrderValueStyle = (line) => {
  const styleName = String(line?.styleName || '').trim();
  return styleName || '-';
};

const ISSUED_ORDER_VALUE_TEXT={ko:'발행 청구서에 저장된 주문 전체 기준 금액과 단가입니다.',en:'Full order basis and prices saved in the issued invoice.',vi:'Giá trị cơ sở toàn đơn hàng và đơn giá đã lưu trong hóa đơn phát hành.'};
const getOrderValueDetailText = (languageCode) => ({
  title: languageCode === 'vi' ? 'Chi tiết giá trị đơn hàng' : languageCode === 'en' ? 'Order value details' : '수주 금액 계산',
  description: languageCode === 'vi'
    ? 'Số lượng được cộng theo từng style, sau đó áp dụng đơn giá của mức số lượng tương ứng trong bảng giá hiện tại.'
    : languageCode === 'en'
      ? 'Quantities are grouped by style, then priced with the matching quantity tier from the current price list.'
      : '스타일별 수량을 합산한 뒤 현재 단가표의 해당 수량 구간 단가를 적용합니다.',
  currentPriceNotice: languageCode === 'vi'
    ? 'Đây là bảng giá hiện tại, không phải ảnh chụp của hóa đơn đã phát hành.'
    : languageCode === 'en'
      ? 'This uses the current price list, not a snapshot from an issued invoice.'
      : '현재 단가표 기준이며, 발행된 청구서의 저장 단가가 아닙니다.',
  style: languageCode === 'vi' ? 'Style' : languageCode === 'en' ? 'Style' : '스타일',
  quantity: languageCode === 'vi' ? 'Số lượng' : languageCode === 'en' ? 'Quantity' : '수량',
  tier: languageCode === 'vi' ? 'Mức số lượng' : languageCode === 'en' ? 'Quantity tier' : '수량 구간',
  unitPrice: languageCode === 'vi' ? 'Đơn giá' : languageCode === 'en' ? 'Unit price' : '단가',
  amount: languageCode === 'vi' ? 'Thành tiền' : languageCode === 'en' ? 'Amount' : '금액',
  total: languageCode === 'vi' ? 'Tổng cộng' : languageCode === 'en' ? 'Total' : '합계',
  basis: languageCode === 'vi' ? 'Cơ sở giá' : languageCode === 'en' ? 'Pricing basis' : '가격 기준',
  missing: languageCode === 'vi' ? 'Thiếu đơn giá' : languageCode === 'en' ? 'Missing price' : '단가 누락',
  close: languageCode === 'vi' ? 'Đóng' : languageCode === 'en' ? 'Close' : '닫기',
  multipleScopes: languageCode === 'vi'
    ? 'Có nhiều phạm vi giá. Hệ thống ưu tiên CMT, sau đó ưu tiên USD.'
    : languageCode === 'en'
      ? 'Multiple price scopes exist. CMT is preferred, then USD.'
      : '단가 범위가 여러 개이면 CMT를 먼저, 같은 기준에서는 USD를 먼저 표시합니다.',
});

const GENDER_SORT_ORDER = {
  M: 0,
  W: 1,
  U: 2,
};
const buildOrderTabLabel = (order, baseLabel = 'Order') => {
  const orderNumber = String(order?.orderNumber || order?.id || '').trim();
  return orderNumber ? `${baseLabel}: ${orderNumber}` : baseLabel;
};
const ORDER_MODIFICATION_LOCK_MESSAGE =
  '잠긴 주문은 수정하거나 삭제할 수 없습니다.';
const toOrgId = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};
const hasRelationshipPair = (pairs, buyerOrgId, sellerOrgId) => {
  const buyerIdNum = toOrgId(buyerOrgId);
  const sellerIdNum = toOrgId(sellerOrgId);
  if (!buyerIdNum || !sellerIdNum) return false;
  return (Array.isArray(pairs) ? pairs : []).some(
    (pair) =>
      Number(pair?.brandOrgId) === buyerIdNum &&
      Number(pair?.manufacturerOrgId) === sellerIdNum
  );
};
const getStyleGroupKey = (item, deferredMergeRowIdSet = null) => {
  const rowId = String(item?.id || '').trim();
  if (
    rowId &&
    deferredMergeRowIdSet?.has(rowId) &&
    shouldKeepDeferredRowSeparated(item)
  ) {
    return `item:${rowId}`;
  }
  if (item?.styleId) return `style:${item.styleId}`;
  if (item?.styleName) return `style-name:${item.styleName}`;
  if (item?.styleCode) return `style-code:${item.styleCode}`;
  return `item:${rowId}`;
};
const getStyleIdentity = (item) => item?.styleId || item?.styleName || item?.styleCode || '';
const normalizeColorCode = (value) => String(value ?? '').trim().toUpperCase();
const normalizeColorNameKey = (value) => String(value ?? '').trim().toLowerCase();
const toPositiveColorId = (value) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};
const getItemColorIdentity = (item) => {
  const colorId = toPositiveColorId(item?.colorId);
  if (colorId) return `id:${colorId}`;
  const colorCode = normalizeColorCode(item?.colorCode || item?.colorId || item?.color || '');
  return colorCode ? `code:${colorCode}` : '';
};
const buildColorMergedRows = (rows = [], getColorMergeKey = getItemColorIdentity) => {
  const safeRows = Array.isArray(rows) ? rows : [];
  return safeRows.map((row, index) => {
    const colorIdentity = getColorMergeKey(row?.item);
    const itemId = String(row?.item?.id || '').trim();
    if (!colorIdentity) {
      return {
        ...row,
        isColorFirstRow: true,
        colorRowSpan: 1,
        colorRowItemIds: itemId ? [itemId] : [],
      };
    }

    const previousColorIdentity = getColorMergeKey(safeRows[index - 1]?.item);
    if (previousColorIdentity === colorIdentity) {
      return {
        ...row,
        isColorFirstRow: false,
        colorRowSpan: 0,
        colorRowItemIds: [],
      };
    }

    const colorRowItemIds = itemId ? [itemId] : [];
    let colorRowSpan = 1;
    for (let nextIndex = index + 1; nextIndex < safeRows.length; nextIndex += 1) {
      if (getColorMergeKey(safeRows[nextIndex]?.item) !== colorIdentity) break;
      colorRowSpan += 1;
      const nextItemId = String(safeRows[nextIndex]?.item?.id || '').trim();
      if (nextItemId) {
        colorRowItemIds.push(nextItemId);
      }
    }

    return {
      ...row,
      isColorFirstRow: true,
      colorRowSpan,
      colorRowItemIds,
    };
  });
};
const normalizeBoardKey = (value) => String(value ?? '').trim();
const getStyleColorGenderKey = (styleIdentity, colorIdentity, gender) => {
  const normalizedGender = normalizeGenderCode(gender, '');
  const normalizedColorIdentity = String(colorIdentity || '').trim();
  if (!styleIdentity || !normalizedColorIdentity || !normalizedGender) return '';
  return `${styleIdentity}::${normalizedColorIdentity}::${normalizedGender}`;
};
const getItemColorCode = (item) =>
  normalizeColorCode(item?.colorCode || item?.colorId || item?.color || '');
const hasDuplicateStyleColorGender = (items = []) => {
  const seen = new Set();
  for (const item of items) {
    const key = getStyleColorGenderKey(
      getStyleIdentity(item),
      getItemColorIdentity(item),
      item?.gender
    );
    if (!key) continue;
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
};
const normalizeLocalizedColorOption = (item = {}) => {
  const normalized = {
    id: item?.id ?? null,
    code: normalizeColorCode(item?.code),
    name: String(item?.nameEn || item?.name || item?.nameKo || item?.nameVi || item?.code || '').trim(),
    nameKo: String(item?.nameKo || '').trim(),
    nameEn: String(item?.nameEn || item?.name || '').trim(),
    nameVi: String(item?.nameVi || '').trim(),
  };

  return {
    ...normalized,
    displayName: String(item?.displayName || resolveLocalizedAttributeName(normalized) || normalized.code).trim(),
    searchText: String(
      item?.searchText || collectAttributeTextCandidates(normalized).join(' ')
    ).trim(),
  };
};

const mergeColorOption = (items = [], nextItem) => {
  const normalizedNextItem = normalizeLocalizedColorOption(nextItem);
  if (!normalizedNextItem.code) return items;

  const nextId = toPositiveColorId(normalizedNextItem.id);
  let replaced = false;
  const merged = (Array.isArray(items) ? items : []).map((item) => {
    const normalizedItem = normalizeLocalizedColorOption(item);
    const sameId = nextId && toPositiveColorId(normalizedItem.id) === nextId;
    const sameCode = normalizedItem.code && normalizedItem.code === normalizedNextItem.code;
    if (!sameId && !sameCode) return normalizedItem;
    replaced = true;
    return normalizedNextItem;
  });
  return replaced ? merged : [...merged, normalizedNextItem];
};
const normalizeTargetItemIds = (itemIdOrIds) => {
  const itemIds = Array.isArray(itemIdOrIds) ? itemIdOrIds : [itemIdOrIds];
  return Array.from(
    new Set(
      itemIds
        .map((itemId) => String(itemId || '').trim())
        .filter(Boolean)
    )
  );
};
const hasSameItemOrder = (currentItems = [], nextItems = []) =>
  currentItems.length === nextItems.length &&
  currentItems.every((item, index) => String(item?.id || '') === String(nextItems[index]?.id || ''));
const setInputElementInMap = (mapRef, key, node) => {
  if (!key) return;
  if (node) {
    mapRef.current.set(key, node);
    return;
  }
  mapRef.current.delete(key);
};
const focusInputElementInMap = (mapRef, key, maxRetries = 6) => {
  if (!key) return;
  const tryFocus = (remainingRetries) => {
    requestAnimationFrame(() => {
      const node = mapRef.current.get(key);
      const isDisabled =
        !node ||
        node.disabled ||
        node.getAttribute?.('disabled') != null ||
        node.getAttribute?.('aria-disabled') === 'true';
      if (isDisabled) {
        if (remainingRetries > 0) {
          tryFocus(remainingRetries - 1);
        }
        return;
      }
      if (typeof node.focus === 'function') {
        node.focus();
      }
      if (typeof node.select === 'function') {
        node.select();
      }
    });
  };
  tryFocus(maxRetries);
};
const normalizeTextKey = (value) => String(value || '').trim().toLowerCase();
const filterColorOptions = createAutocompleteFilterOptions({
  getOptionLabel: (option) =>
    option?.searchText || option?.displayName || option?.name || option?.code || '',
});
const hasDuplicateOrderNumberByCustomer = ({
  orders = [],
  currentOrderId = '',
  orderNumber = '',
  buyerOrgId = null,
  sellerOrgId = null,
  buyerOrgName = '',
  sellerOrgName = '',
}) => {
  const targetOrderNumber = String(orderNumber || '').trim();
  if (!targetOrderNumber) return false;

  const targetBuyerId = toOrgId(buyerOrgId);
  const targetSellerId = toOrgId(sellerOrgId);

  return (Array.isArray(orders) ? orders : []).some((order) => {
    if (!order) return false;
    if (currentOrderId && String(order.id || '') === String(currentOrderId)) return false;
    if (String(order.orderNumber || '').trim() !== targetOrderNumber) return false;

    const orderBuyerId = toOrgId(order.buyerOrgId ?? order.customerId);
    const orderSellerId = toOrgId(order.sellerOrgId);
    if (targetBuyerId && targetSellerId && orderBuyerId && orderSellerId) {
      return targetBuyerId === orderBuyerId && targetSellerId === orderSellerId;
    }

    return false;
  });
};
const resolveOrderSaveErrorMessage = (error, options = {}) => {
  const {
    modificationLockedMessage = ORDER_MODIFICATION_LOCK_MESSAGE,
    duplicateOrderNumberMessage = '같은 고객사에는 동일한 주문번호를 사용할 수 없습니다.',
    fallbackMessage = '주문 저장 중 오류가 발생했습니다.',
  } = options;
  const message = String(error?.message || '').trim();
  if (message.startsWith('ORDER_ASSIGNMENT_REVIEW:')) {
    const labels = {
      ko: '기존 배정과 맞지 않아 저장하지 못했습니다. 배정 수량·스타일·성별 구성과 고객/공장을 확인한 뒤 배정을 먼저 정리해 주세요. 기존 생산 실적은 변경되지 않았습니다.',
      en: 'The changes conflict with existing assignments. Review assigned quantities, styles, gender composition and buyer/seller before saving. Production records have not changed.',
      vi: 'Thay đổi không khớp với phân công hiện tại. Kiểm tra số lượng, mã hàng, giới tính và bên mua/bán trước khi lưu. Dữ liệu sản xuất không thay đổi.',
    };
    return labels[options.languageCode] || labels.en;
  }
  if (message.includes('order modification is locked')) {
    return modificationLockedMessage;
  }
  if (message === 'order number already exists for this customer') {
    return duplicateOrderNumberMessage;
  }
  return message || fallbackMessage;
};
// Mirrors extractWorkLogImportIssueRows (frontend/src/pages/App/work/workLogImport.js) -
// backend returns { ok:false, error, issues:[{ styleId, styleCode, styleName, code, message }] }
// for both PUT /orders/:orderId (partial style removal) and DELETE /orders/:orderId
// (whole order) when a style with linked work records would be dropped.
const extractOrderSaveIssueRows = (error) => {
  const issues = Array.isArray(error?.details?.issues) ? error.details.issues : [];
  return issues.map((issue, index) => ({
    key: `${issue?.styleCode || issue?.styleId || 'style'}-${index}`,
    location: issue?.styleName || issue?.styleCode || (issue?.styleId ? `style ${issue.styleId}` : '-'),
    detail: issue?.message || issue?.code || '',
  }));
};
const getGenderOrder = (gender) =>
  Number.isFinite(GENDER_SORT_ORDER[gender]) ? GENDER_SORT_ORDER[gender] : 99;
const resolveSizeColumns = (sizeSetCodeOrColumns = DEFAULT_SIZE_SET_CODE) =>
  Array.isArray(sizeSetCodeOrColumns)
    ? sizeSetCodeOrColumns
    : getSizeSetSizeCodes(sizeSetCodeOrColumns);
const normalizeSizeKey = (value, sizeSetCodeOrColumns = DEFAULT_SIZE_SET_CODE) => {
  const raw = String(value || '')
    .toUpperCase()
    .replace(/\s+/g, '');
  if (!raw) return '';
  const sizeColumns = resolveSizeColumns(sizeSetCodeOrColumns).map((size) =>
    String(size || '').toUpperCase()
  );
  if (sizeColumns.includes(raw)) return raw;
  if ((raw === 'XXL' || raw === '2X') && sizeColumns.includes('2XL')) return '2XL';
  if ((raw === 'XXXL' || raw === '3X') && sizeColumns.includes('3XL')) return '3XL';
  if ((raw === 'XXXXL' || raw === '4X') && sizeColumns.includes('4XL')) return '4XL';
  if (
    (raw === 'FREE' || raw === 'FREESIZE' || raw === 'ONESIZE' || raw === 'ONESZ' || raw === 'F') &&
    sizeColumns.includes('FREE')
  ) return 'FREE';
  return '';
};
const toNumericInputString = (value) => String(value ?? '').replace(/[^\d]/g, '');
const isPositiveQuantityValue = (value) => (Number(value) || 0) > 0;
const getQuantityTextColor = (value) =>
  isPositiveQuantityValue(value) ? 'text.primary' : 'text.disabled';
const getDisplayQuantityInputValue = (value) => {
  const normalized = toNumericInputString(value);
  return isPositiveQuantityValue(normalized) ? normalized : '';
};
const formatQuantityDisplay = (value) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return '-';
  return parsed.toLocaleString('en-US');
};
const createSizeQuantities = (sizeSetCodeOrColumns = DEFAULT_SIZE_SET_CODE) =>
  resolveSizeColumns(sizeSetCodeOrColumns).reduce((acc, size) => {
    acc[size] = '';
    return acc;
  }, {});
const normalizeSizeQuantities = (value = {}, sizeSetCodeOrColumns = DEFAULT_SIZE_SET_CODE) => {
  const base = createSizeQuantities(sizeSetCodeOrColumns);
  resolveSizeColumns(sizeSetCodeOrColumns).forEach((size) => {
    base[size] = toNumericInputString(value?.[size] ?? '');
  });
  return base;
};
const hasAnySizeQuantity = (sizeQuantities = {}, sizeSetCodeOrColumns = DEFAULT_SIZE_SET_CODE) =>
  resolveSizeColumns(sizeSetCodeOrColumns).some((size) => Number(sizeQuantities?.[size]) > 0);
const hasQuantityOutsideSizeSet = (sizeQuantities = {}, sizeSetCodeOrColumns = DEFAULT_SIZE_SET_CODE) => {
  if (!sizeQuantities || typeof sizeQuantities !== 'object') return false;
  return Object.entries(sizeQuantities).some(
    ([key, value]) => Number(value) > 0 && !normalizeSizeKey(key, sizeSetCodeOrColumns)
  );
};
function shouldKeepDeferredRowSeparated(item) {
  const styleIdentity = getStyleIdentity(item);
  return !styleIdentity;
}
const sumSizeQuantities = (sizeQuantities = {}, sizeSetCodeOrColumns = DEFAULT_SIZE_SET_CODE) =>
  resolveSizeColumns(sizeSetCodeOrColumns).reduce(
    (sum, size) => sum + (Number(sizeQuantities?.[size]) || 0),
    0
  );
const buildSizeQuantitiesFromLegacyRows = (rows = [], sizeSetCodeOrColumns = DEFAULT_SIZE_SET_CODE) =>
  rows.reduce((acc, row) => {
    const sizeKey = normalizeSizeKey(row?.sizeId || row?.sizeName || row?.size, sizeSetCodeOrColumns);
    if (!sizeKey) return acc;
    acc[sizeKey] = String((Number(acc[sizeKey]) || 0) + (Number(row?.quantity) || 0));
    return acc;
  }, createSizeQuantities(sizeSetCodeOrColumns));

const normalizeQuantityRow = (row) => ({
  id: row?.id || createId('qty'),
  colorId: row?.colorId ?? null,
  colorCode: normalizeColorCode(row?.colorCode || row?.color || ''),
  colorName: String(row?.colorName || row?.color || '').trim(),
  gender: normalizeGenderCode(row?.gender || row?.colorId, ''),
  sizeId: row?.sizeId || '',
  quantity: row?.quantity ?? '',
});

const resolveOrderSizeSetCodeFromItems = (items = [], fallback = DEFAULT_SIZE_SET_CODE) => {
  const explicit = (Array.isArray(items) ? items : [])
    .map((item) => normalizeSizeSetCode(item?.sizeSetCode, ''))
    .find(Boolean);
  if (explicit) return explicit;
  const inferred = (Array.isArray(items) ? items : [])
    .map((item) => inferSizeSetCodeFromSizeQuantities(item?.sizeQuantities, ''))
    .find(Boolean);
  return inferred || fallback;
};

const resolveItemSizeSetCode = (item = {}, fallback = DEFAULT_SIZE_SET_CODE) =>
  normalizeSizeSetCode(
    item?.sizeSetCode ||
      inferSizeSetCodeFromSizeQuantities(item?.sizeQuantities, '') ||
      fallback
  );

const createOrderItem = (sizeSetCode = DEFAULT_SIZE_SET_CODE) => ({
  id: createId('item'),
  styleId: '',
  styleName: '',
  styleCode: '',
  colorId: null,
  colorCode: '',
  colorName: '',
  gender: getSizeSetDefaultGender(sizeSetCode),
  sizeSetCode: normalizeSizeSetCode(sizeSetCode),
  sizeQuantities: createSizeQuantities(sizeSetCode),
});

const normalizeOrderItem = (item, fallbackSizeSetCode = DEFAULT_SIZE_SET_CODE) => {
  const sizeSetCode = resolveItemSizeSetCode(item, fallbackSizeSetCode);
  const normalizedGender = normalizeGenderCode(item?.gender, '');
  const legacyRows =
    Array.isArray(item?.quantities) && item.quantities.length > 0
      ? item.quantities.map(normalizeQuantityRow)
      : [];
  const colorCodeFromItem = normalizeColorCode(item?.colorCode || item?.color || '');
  let colorCode = colorCodeFromItem;
  let colorName = String(item?.colorName || '').trim();
  let colorId = Number.isFinite(Number(item?.colorId)) && Number(item?.colorId) > 0
    ? Number(item.colorId)
    : null;
  let gender = normalizedGender;

  if ((!colorCode || !colorName || !colorId || !gender) && legacyRows.length > 0) {
    legacyRows.forEach((row) => {
      if (!gender) {
        gender = normalizeGenderCode(row?.gender || row?.colorId, '');
      }
      if (!colorCode) {
        const nextCode = normalizeColorCode(row?.colorCode || row?.color || '');
        const nextColorId = normalizeColorCode(row?.colorId);
        colorCode = nextCode || (nextColorId && !GENDER_OPTIONS.includes(nextColorId) ? nextColorId : '');
      }
      if (!colorName) {
        colorName = String(row?.colorName || row?.color || '').trim();
      }
      if (!colorId) {
        const parsedColorId = Number(row?.colorId);
        if (Number.isFinite(parsedColorId) && parsedColorId > 0) {
          colorId = parsedColorId;
        }
      }
    });
  }

  const sizeQuantities =
    item?.sizeQuantities && typeof item.sizeQuantities === 'object'
      ? normalizeSizeQuantities(item.sizeQuantities, sizeSetCode)
      : buildSizeQuantitiesFromLegacyRows(legacyRows, sizeSetCode);
  const resolvedGender = usesGenderForSizeSet(sizeSetCode)
    ? gender || getSizeSetDefaultGender(sizeSetCode) || ''
    : getSizeSetDefaultGender(sizeSetCode) || 'U';

  return {
    id: item?.id || createId('item'),
    styleId: item?.styleId || '',
    styleName: item?.styleName || '',
    styleCode: item?.styleCode || '',
    colorId,
    colorCode,
    colorName,
    gender: resolvedGender,
    sizeSetCode,
    sizeQuantities,
    totalQuantity: Number(item?.totalQuantity) > 0
      ? Number(item.totalQuantity)
      : sumSizeQuantities(sizeQuantities, sizeSetCode),
  };
};

const buildInitialFormData = () => ({
  orderNumber: '',
  buyerOrgId: '',
  buyerOrgName: '',
  sellerOrgId: '',
  sellerOrgName: '',
  customerId: '',
  customerName: '',
  sizeSetCode: DEFAULT_SIZE_SET_CODE,
  dueDate: '',
  items: [createOrderItem()],
});

const normalizeOrderForm = (order) => {
  const base = buildInitialFormData();
  if (!order) return base;
  const { status: _legacyStatus, workflowStatus: _workflowStatus, ...editableOrder } = order;
  const items = Array.isArray(order.items) && order.items.length > 0 ? order.items : base.items;
  const fallbackSizeSetCode = getDefaultSizeSetCodeForCustomer(
    {
      name: order.buyerOrgName || order.customerName || order.customer,
      nameKo: order.buyerOrgNameKo,
      nameVi: order.buyerOrgNameVi,
    },
    DEFAULT_SIZE_SET_CODE
  );
  const sizeSetCode = resolveOrderSizeSetCodeFromItems(items, fallbackSizeSetCode);
  return {
    ...base,
    ...editableOrder,
    buyerOrgId: order.buyerOrgId || order.customerId || base.buyerOrgId,
    buyerOrgName:
      order.buyerOrgName || order.customerName || order.customer || base.buyerOrgName,
    sellerOrgId: order.sellerOrgId || base.sellerOrgId,
    sellerOrgName: order.sellerOrgName || base.sellerOrgName,
    customerId: order.customerId || order.buyerOrgId || base.customerId,
    customerName:
      order.customerName || order.buyerOrgName || order.customer || base.customerName,
    sizeSetCode,
    items: items.map((item) => normalizeOrderItem(item, sizeSetCode)),
  };
};
const toStableJsonText = (value) => {
  if (Array.isArray(value)) {
    return `[${value.map((item) => toStableJsonText(item)).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${toStableJsonText(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
};
const toComparableOrderSnapshot = (source, fixedSellerOrg = null) => {
  const resolvedSellerOrgId = toOrgId(fixedSellerOrg?.id ?? source?.sellerOrgId);
  const resolvedSellerOrgName = String(fixedSellerOrg?.name || source?.sellerOrgName || '').trim();
  const orderSizeSetCode = normalizeSizeSetCode(source?.sizeSetCode || DEFAULT_SIZE_SET_CODE);
  const normalizedItems = (Array.isArray(source?.items) ? source.items : []).map((item) => {
    const itemSizeSetCode = resolveItemSizeSetCode(item, orderSizeSetCode);
    const itemSizeColumns = resolveSizeColumns(itemSizeSetCode);
    const normalizedSizeQuantities = normalizeSizeQuantities(item?.sizeQuantities, itemSizeSetCode);
    const sizeQuantities = itemSizeColumns.reduce((acc, size) => {
      const quantity = Number(normalizedSizeQuantities?.[size]) || 0;
      if (quantity > 0) {
        acc[size] = quantity;
      }
      return acc;
    }, {});
    return {
      styleId: String(item?.styleId || '').trim(),
      // Linked entity labels can refresh without an order edit.
      styleName: item?.styleId ? '' : String(item?.styleName || '').trim(),
      styleCode: item?.styleId ? '' : String(item?.styleCode || '').trim(),
      colorId: toPositiveColorId(item?.colorId),
      colorCode: toPositiveColorId(item?.colorId) ? '' : getItemColorCode(item),
      colorName: toPositiveColorId(item?.colorId) ? '' : String(item?.colorName || '').trim(),
      gender: normalizeGenderCode(item?.gender, '') || '',
      sizeSetCode: itemSizeSetCode,
      sizeQuantities,
    };
  });

  return {
    orderNumber: String(source?.orderNumber || '').trim(),
    buyerOrgId: toOrgId(source?.buyerOrgId),
    buyerOrgName: toOrgId(source?.buyerOrgId) ? '' : String(source?.buyerOrgName || source?.customerName || '').trim(),
    sellerOrgId: resolvedSellerOrgId,
    sellerOrgName: resolvedSellerOrgId ? '' : resolvedSellerOrgName,
    dueDate: String(source?.dueDate || '').trim(),
    sizeSetCode: orderSizeSetCode,
    items: normalizedItems,
  };
};

const getStyleSummaryKey = (item) => {
  const styleId = String(item?.styleId || '').trim();
  if (styleId) return `id:${styleId}`;

  const styleCode = String(item?.styleCode || '').trim().toUpperCase();
  if (styleCode) return `code:${styleCode}`;

  const styleName = String(item?.styleName || '').trim().toLowerCase();
  if (styleName) return `name:${styleName}`;

  return '';
};

const getStyleDisplayNames = (items = []) => {
  const seen = new Set();
  const names = [];

  (Array.isArray(items) ? items : []).forEach((item) => {
    const displayName = String(item?.styleName || item?.styleCode || '').trim();
    if (!displayName) return;

    const dedupeKey = getStyleSummaryKey(item) || `name:${displayName.toLowerCase()}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    names.push(displayName);
  });

  return names;
};

const formatStyleSummary = (names, languageCode) => {
  if (names.length === 0) return '-';
  if (names.length === 1) return names[0];
  if (languageCode === 'vi') {
    return `${names[0]} + ${names.length - 1} style`;
  }
  if (languageCode === 'en') {
    return `${names[0]} + ${names.length - 1} styles`;
  }
  return `${names[0]} 외 ${names.length - 1}개`;
};

// Keep current group/row callbacks after edits and drag operations, while
// letting unchanged quantity inputs skip the expensive MUI render.
const QuantityField = React.memo(function QuantityField({value,horizontal,events,inputRefKey,inputRefs,last}){
  return <NumericTextField data-order-quantity InputProps={quantityInputProps}
    value={value} onChange={event=>events.current.change(event.target.value)}
    onKeyDown={last?event=>events.current.keyDown(event):undefined}
    inputRef={inputRefs?node=>setInputElementInMap(inputRefs,inputRefKey,node):undefined}
    size="small" type="text" placeholder="-" fullWidth
    sx={{minWidth:0,'& .MuiInputBase-input':{
      textAlign:'right',px:horizontal?0.6:0.75,py:horizontal?0.45:0.625,
      fontSize:'var(--ui-body-font-size)',color:getQuantityTextColor(value),
    }}}
    inputProps={{inputMode:'numeric',pattern:'[0-9]*',style:{textAlign:'right'}}}
  />;
});
function OrderQuantity({change,keyDown,...props}){
  const events=useRef({change,keyDown});
  React.useLayoutEffect(()=>{events.current={change,keyDown};},[change,keyDown]);
  return <QuantityField {...props} last={Boolean(keyDown)} events={events}/>;
}

const OrderList = () => {
  const pageDialogs = usePageDialogs();
  const location = useLocation();
  const { orderId } = useParams();
  const isDetailMode = Boolean(orderId);
  const isNewOrder = orderId === 'new';
  const isOrderListRouteActive = location.pathname === '/order';
  const isOrderDetailRouteActive = location.pathname.startsWith('/order/');
  const { showNotification, navigateToPath } = useAppActions();
  const authState = useAuth();
  const { activeOrgId, activeProfile } = authState;
  const canManageInvoiceTargets = authState.activeOrgType === 'MANUFACTURER' && activeProfile?.orgRole === 'ADMIN';
  const { languageCode } = useLanguage();
  const orderValueDetailText = useMemo(() => getOrderValueDetailText(languageCode), [languageCode]);
  const orderPageText = useMemo(
    () => ({
      listTitle: getUiMessage('menu.order', 'Orders', languageCode),
      newOrderTab:
        languageCode === 'vi'
          ? 'Đơn hàng moi'
          : languageCode === 'en'
            ? 'New Order'
            : '신규 주문',
      addOrder:
        languageCode === 'vi'
          ? 'Them don hang'
          : languageCode === 'en'
            ? 'Add Order'
            : '주문 추가',
      deleteOrder:
        languageCode === 'vi'
          ? 'Xóa don hang'
          : languageCode === 'en'
            ? 'Delete Order'
            : '주문 삭제',
      previousMonth:
        languageCode === 'vi'
          ? 'Thang truoc'
          : languageCode === 'en'
            ? 'Previous month'
            : '이전 달',
      nextMonth:
        languageCode === 'vi'
          ? 'Thang sau'
          : languageCode === 'en'
            ? 'Next month'
            : '다음 달',
      orderNumber:
        languageCode === 'vi'
          ? 'So don'
          : languageCode === 'en'
            ? 'Order No.'
            : '주문번호',
      styleColumn:
        languageCode === 'vi'
          ? 'Style'
          : languageCode === 'en'
            ? 'Style'
            : '스타일',
      totalQuantity:
        languageCode === 'vi'
          ? 'Tong so luong'
          : languageCode === 'en'
            ? 'Total Qty'
            : '합계 수량',
      productionProgress:
        languageCode === 'vi'
          ? 'Tiến độ sản xuất'
          : languageCode === 'en'
            ? 'Production'
            : '생산 진행률',
      orderValue:
        languageCode === 'vi'
          ? 'Giá trị đơn hàng'
          : languageCode === 'en'
            ? 'Order Value'
            : '수주 금액',
      missingSalesPrice:
        languageCode === 'vi'
          ? 'Thiếu đơn giá'
          : languageCode === 'en'
            ? 'Missing price'
            : '단가 누락',
      dueDate:
        languageCode === 'vi'
          ? 'Han giao'
          : languageCode === 'en'
            ? 'Due Date'
            : '납기일',
      actions: getRowActionsLabel(languageCode),
      loadingOrders:
        languageCode === 'vi'
          ? 'Đang tải danh sach don hang...'
          : languageCode === 'en'
            ? 'Loading orders...'
            : '주문 목록을 불러오는 중입니다.',
      emptyOrders:
        languageCode === 'vi'
          ? 'Không có don hang phu hop bo loc hien tai.'
          : languageCode === 'en'
            ? 'No orders match the current filters.'
            : '조건에 맞는 주문이 없습니다.',
      styleSection:
        languageCode === 'vi'
          ? 'Cau hinh style'
          : languageCode === 'en'
            ? 'Style Setup'
            : '스타일 구성',
      sizeSet:
        languageCode === 'vi'
          ? 'Bo size'
          : languageCode === 'en'
            ? 'Size set'
            : '사이즈 세트',
      sizeSetSingleGroup:
        languageCode === 'vi'
          ? 'Size'
          : languageCode === 'en'
            ? 'Size'
            : '사이즈',
      sizeSetChangedDroppedWarning:
        languageCode === 'vi'
          ? 'Mot so so luong size khong thuoc bo size moi da bi loai bo.'
          : languageCode === 'en'
            ? 'Some quantities outside the selected size set were removed.'
            : '선택한 사이즈 세트에 없는 기존 수량은 제외되었습니다.',
      detailViewModeVertical:
        languageCode === 'vi'
          ? 'Doc'
          : languageCode === 'en'
            ? 'Vertical'
            : '세로',
      detailViewModeHorizontal:
        languageCode === 'vi'
          ? 'Ngang'
          : languageCode === 'en'
            ? 'Horizontal'
            : '가로',
      styleAdd: getUiMessage('styleBoard.addStyle', 'Add Style', languageCode),
      detailStyleNameCode:
        languageCode === 'vi'
          ? 'Style'
          : languageCode === 'en'
            ? 'Style'
            : '스타일',
      detailStyleCode:
        languageCode === 'vi'
          ? 'Ma style'
          : languageCode === 'en'
            ? 'Style Code'
            : '스타일 코드',
      detailStyleCodeAuto:
        languageCode === 'vi'
          ? 'Ma style (Tu dong)'
          : languageCode === 'en'
            ? 'Style Code (Auto)'
            : '스타일 코드 (자동입력)',
      autoInput:
        languageCode === 'vi'
          ? 'Tu dong'
          : languageCode === 'en'
            ? 'Auto-filled'
            : '자동 입력',
      color:
        languageCode === 'vi'
          ? 'Mau'
          : languageCode === 'en'
            ? 'Color'
            : '색상',
      gender:
        languageCode === 'vi'
          ? 'Giới tính'
          : languageCode === 'en'
            ? 'Gender'
            : '성별',
      total:
        languageCode === 'vi'
          ? 'Tong'
          : languageCode === 'en'
            ? 'Total'
            : '합계',
      styleSubtotal:
        languageCode === 'vi'
          ? 'Tong style'
          : languageCode === 'en'
            ? 'Style Subtotal'
            : '스타일 소계',
      styleSearchPlaceholder:
        languageCode === 'vi'
          ? 'Tim ten style'
          : languageCode === 'en'
            ? 'Search style name'
            : '스타일명 검색',
      noRegisteredStyles:
        languageCode === 'vi'
          ? 'Chưa có style nao.'
          : languageCode === 'en'
            ? 'No registered styles.'
            : '등록된 스타일이 없습니다.',
      colorCreateHint:
        languageCode === 'vi'
          ? 'Ban co the them mau moi voi ten da nhap.'
          : languageCode === 'en'
            ? 'You can add a new color with this name.'
            : '입력한 이름으로 새 색상을 추가할 수 있습니다.',
      noRegisteredColors:
        languageCode === 'vi'
          ? 'Không tìm thấy mau da dang ky.'
          : languageCode === 'en'
            ? 'No registered colors found.'
            : '등록된 색상을 찾을 수 없습니다.',
      colorSearchOrCreate:
        languageCode === 'vi'
          ? 'Tim hoac them mau'
          : languageCode === 'en'
            ? 'Search or add color'
            : '색상 검색 또는 추가',
      colorSearch:
        languageCode === 'vi'
          ? 'Tim mau'
          : languageCode === 'en'
            ? 'Search color'
            : '색상 검색',
      noSelectableGender:
        languageCode === 'vi'
          ? 'Không có gioi tinh co the chon.'
          : languageCode === 'en'
            ? 'No selectable gender.'
            : '선택 가능한 성별이 없습니다.',
      selectGender:
        languageCode === 'vi'
          ? 'Chon gioi tinh'
          : languageCode === 'en'
            ? 'Select gender'
            : '성별 선택',
      orderTotalQuantity:
        languageCode === 'vi'
          ? 'Tong so luong don'
          : languageCode === 'en'
            ? 'Order Total Qty'
            : '주문 합계 수량',
      addNewColorPrefix:
        languageCode === 'vi'
          ? 'Them mau moi:'
          : languageCode === 'en'
            ? 'Add new color:'
            : '새 색상 추가:',
      manager:
        languageCode === 'vi'
          ? 'Quản lý'
          : languageCode === 'en'
            ? 'Manager'
            : '관리자',
      stylesLoadError:
        languageCode === 'vi'
          ? 'Không thể tai danh sach style.'
          : languageCode === 'en'
            ? 'Failed to load styles.'
            : '스타일 목록을 불러오지 못했습니다.',
      ordersLoadError:
        languageCode === 'vi'
          ? 'Không thể tai danh sach don hang.'
          : languageCode === 'en'
            ? 'Failed to load orders.'
            : '주문 목록을 불러오지 못했습니다.',
      partiesLoadError:
        languageCode === 'vi'
          ? 'Không thể tai thong tin doi tac don hang.'
          : languageCode === 'en'
            ? 'Failed to load order partner information.'
            : '주문 파트너 정보를 불러오지 못했습니다.',
      orderNotFound:
        languageCode === 'vi'
          ? 'Không tìm thấy thong tin don hang.'
          : languageCode === 'en'
            ? 'Order information was not found.'
            : '주문 정보를 찾을 수 없습니다.',
      lockSaveFirstWarning:
        languageCode === 'vi'
          ? 'Hay luu thay doi truoc khi khoa don hang.'
          : languageCode === 'en'
            ? 'Save your changes before locking the order.'
            : "변경 사항을 먼저 저장한 뒤 잠가 주세요.",
      lockChangeNotAllowed:
        languageCode === 'vi'
          ? 'Không thể doi trang thai khoa o day voi don da co hop dong phan cong.'
          : languageCode === 'en'
            ? 'You cannot change lock status here for orders with assignment contracts.'
            : '배정 계약이 있는 주문은 여기서 잠금 상태를 바꿀 수 없습니다.',
      lockEnabledSuccess:
        languageCode === 'vi'
          ? 'Da khoa sua don hang.'
          : languageCode === 'en'
            ? 'Order edit lock enabled.'
            : '주문 수정이 잠겼습니다.',
      lockDisabledSuccess:
        languageCode === 'vi'
          ? 'Da mo khoa sua don hang.'
          : languageCode === 'en'
            ? 'Order edit lock disabled.'
            : '주문 수정 잠금이 해제되었습니다.',
      zeroedStylesPrefix:
        languageCode === 'vi'
          ? 'Cac style sau da bi xoa khoi don hang nhung van con nhat ky lam viec, nen duoc giu lai voi so luong 0:'
          : languageCode === 'en'
            ? 'These styles were removed from the order but already have work records, so they were kept as zero-quantity assignments:'
            : '아래 스타일은 주문에서 빠졌지만 이미 작업기록이 있어서 수량 0으로 남았습니다:',
      zeroedStylesGeneric:
        languageCode === 'vi'
          ? 'Mot style bi xoa khoi don hang da duoc giu lai voi so luong 0 vi da co nhat ky lam viec.'
          : languageCode === 'en'
            ? 'A style removed from the order was kept as a zero-quantity assignment because it already has work records.'
            : '주문에서 빠진 스타일 하나가 이미 작업기록이 있어서 수량 0으로 남았습니다.',
      lockColumn:
        languageCode === 'vi'
          ? 'Khoa'
          : languageCode === 'en'
            ? 'Lock'
            : '잠금',
      deleteTargetOrder:
        languageCode === 'vi'
          ? 'Don'
          : languageCode === 'en'
            ? 'Order'
            : '주문',
      deleteTargetFallback:
        languageCode === 'vi'
          ? 'Don da chon'
          : languageCode === 'en'
            ? 'this order'
            : '해당 주문',
      deleteProductionBlocked:
        languageCode === 'vi'
          ? 'Không thể xóa đơn hàng đã có lịch sử sản xuất.'
          : languageCode === 'en'
            ? 'Orders with production records cannot be deleted.'
            : '제작 기록이 있는 주문은 삭제할 수 없습니다.',
      deleteAssignmentBlocked:
        languageCode === 'vi'
          ? 'Không thể xóa đơn hàng đã có phân công sản xuất.'
          : languageCode === 'en'
            ? 'Orders with production assignments cannot be deleted.'
            : '생산 배정이 있는 주문은 삭제할 수 없습니다.',
      deleteConfirm:
        languageCode === 'vi'
          ? 'Ban co muon xoa khong?'
          : languageCode === 'en'
            ? 'Do you want to delete it?'
            : '삭제하시겠습니까?',
      deleteSuccess:
        languageCode === 'vi'
          ? 'Đã xóa don hang.'
          : languageCode === 'en'
            ? 'Order deleted.'
            : '주문이 삭제되었습니다.',
      deleteError:
        languageCode === 'vi'
          ? 'Da xay ra loi khi xoa don hang.'
          : languageCode === 'en'
            ? 'An error occurred while deleting the order.'
            : '주문 삭제 중 오류가 발생했습니다.',
      duplicateStyleColorGender:
        languageCode === 'vi'
          ? 'Không thể chon trung cung to hop style/mau/gioi tinh.'
          : languageCode === 'en'
            ? 'You cannot select duplicate style/color/gender combinations.'
            : '같은 스타일/색상/성별 조합은 중복 선택할 수 없습니다.',
      colorCreatedSuccess:
        languageCode === 'vi'
          ? 'Da them mau moi.'
          : languageCode === 'en'
            ? 'Added a new color.'
            : '새 색상을 추가했습니다.',
      colorCreateError:
        languageCode === 'vi'
          ? 'Da xay ra loi khi them mau.'
          : languageCode === 'en'
            ? 'An error occurred while adding a color.'
            : '색상 추가 중 오류가 발생했습니다.',
      validationOrderNumberRequired:
        languageCode === 'vi'
          ? 'Hay nhap so don hang.'
          : languageCode === 'en'
            ? 'Please enter an order number.'
            : '주문번호를 입력해 주세요.',
      validationDuplicateOrderNumber:
        languageCode === 'vi'
          ? 'Không thể dung trung so don hang cho cung khach hang.'
          : languageCode === 'en'
            ? 'The same customer cannot use duplicate order numbers.'
            : '같은 고객사에는 동일한 주문번호를 사용할 수 없습니다.',
      validationDueDateRequired:
        languageCode === 'vi'
          ? 'Hay nhap han giao.'
          : languageCode === 'en'
            ? 'Please enter a due date.'
            : '납기일을 입력해 주세요.',
      validationAddStyle:
        languageCode === 'vi'
          ? 'Hay them style.'
          : languageCode === 'en'
            ? 'Please add a style.'
            : '스타일을 추가해 주세요.',
      validationSelectAllStyles:
        languageCode === 'vi'
          ? 'Hay chon tat ca style.'
          : languageCode === 'en'
            ? 'Please select all styles.'
            : '모든 스타일을 선택해 주세요.',
      validationSelectAllColors:
        languageCode === 'vi'
          ? 'Hay chon mau cho tat ca style.'
          : languageCode === 'en'
            ? 'Please select a color for every style.'
            : '모든 스타일에 색상을 선택해 주세요.',
      validationSelectAllGenderCodes:
        languageCode === 'vi'
          ? 'Hay chon ma gioi tinh (M/W/U) cho tat ca style.'
          : languageCode === 'en'
            ? 'Please select a gender code (M/W/U) for every style.'
            : '모든 스타일의 성별 코드(M/W/U)를 선택해 주세요.',
      validationEnterSizeQty:
        languageCode === 'vi'
          ? 'Hay nhap so luong size cho tung style.'
          : languageCode === 'en'
            ? 'Please enter size quantities for each style.'
            : '스타일별 사이즈 수량을 입력해 주세요.',
      validationDuplicateOnce:
        languageCode === 'vi'
          ? 'Moi to hop style/mau/gioi tinh chi duoc nhap mot lan.'
          : languageCode === 'en'
            ? 'Each style/color/gender combination can be entered only once.'
            : '같은 스타일/색상/성별 조합은 한 번만 입력할 수 있습니다.',
      noChanges:
        languageCode === 'vi'
          ? 'Không có thay doi.'
          : languageCode === 'en'
            ? 'No changes to save.'
            : '변경된 내용이 없습니다.',
      orderToEditNotFound:
        languageCode === 'vi'
          ? 'Không tìm thấy don hang de chinh sua.'
          : languageCode === 'en'
            ? 'Order to edit was not found.'
            : '수정할 주문 정보를 찾을 수 없습니다.',
      orderSaved:
        languageCode === 'vi'
          ? 'Đã lưu thong tin don hang.'
          : languageCode === 'en'
            ? 'Order information saved.'
            : '주문 정보가 저장되었습니다.',
      saveErrorFallback:
        languageCode === 'vi'
          ? 'Da xay ra loi khi luu don hang.'
          : languageCode === 'en'
            ? 'An error occurred while saving the order.'
            : '주문 저장 중 오류가 발생했습니다.',
      saveIssueDialogToast:
        languageCode === 'vi'
          ? 'Không thể luu vi co kieu dang da co lich su ghi nhan cong viec. Xem chi tiet.'
          : languageCode === 'en'
            ? 'Save failed because some styles already have work records. Check the details.'
            : '작업기록이 있는 스타일이 있어 저장하지 못했습니다. 상세 내용을 확인해 주세요.',
      saveIssueDialogTitle:
        languageCode === 'vi'
          ? 'Loi luu don hang'
          : languageCode === 'en'
            ? 'Order save errors'
            : '주문 저장 오류',
      saveIssueDialogDescription:
        languageCode === 'vi'
          ? 'Cac kieu dang duoi day da co lich su ghi nhan cong viec nen khong the xoa khoi don hang. Hay giu lai cac kieu dang nay roi luu lai.'
          : languageCode === 'en'
            ? 'The styles below already have work records and cannot be removed from this order. Keep them on the order and save again.'
            : '아래 스타일은 이미 작업기록이 있어 주문에서 제거할 수 없습니다. 해당 스타일을 유지한 뒤 다시 저장해 주세요.',
      saveIssueLocation:
        languageCode === 'vi'
          ? 'Kieu dang'
          : languageCode === 'en'
            ? 'Style'
            : '스타일',
      saveIssueReason:
        languageCode === 'vi'
          ? 'Ly do'
          : languageCode === 'en'
            ? 'Reason'
            : '사유',
      dialogClose:
        languageCode === 'vi'
          ? 'Dong'
          : languageCode === 'en'
            ? 'Close'
            : '닫기',
      lockToggleErrorFallback:
        languageCode === 'vi'
          ? 'Da xay ra loi khi thay doi trang thai khoa don hang.'
          : languageCode === 'en'
            ? 'An error occurred while changing order lock status.'
            : '주문 잠금 상태를 변경하는 중 오류가 발생했습니다.',
      lockSaveErrorFallback:
        languageCode === 'vi'
          ? 'Da xay ra loi khi luu don hang.'
          : languageCode === 'en'
            ? 'An error occurred while saving the order.'
            : '주문 저장 중 오류가 발생했습니다.',
      modificationLocked:
        languageCode === 'vi'
          ? 'Đơn hàng da khoa khong the sua hoac xoa.'
          : languageCode === 'en'
            ? 'Locked orders cannot be edited or deleted.'
            : '잠긴 주문은 수정하거나 삭제할 수 없습니다.',
      modificationLockedNotice:
        languageCode === 'vi'
          ? 'Đơn hàng dang bi khoa.'
          : languageCode === 'en'
            ? 'This order is locked.'
            : '주문이 잠겨 있습니다.',
    }),
    [languageCode]
  );
  const orderPartyText = useMemo(
    () => ({
      buyer: getOrderPartyRoleLabel(ORDER_PARTY_ROLE_KEYS.BUYER, 'Buyer', languageCode),
      seller: getOrderPartyRoleLabel(ORDER_PARTY_ROLE_KEYS.SELLER, 'Seller', languageCode),
      buyerWithType: getOrderPartyRoleLabelWithType(
        ORDER_PARTY_ROLE_KEYS.BUYER,
        'Buyer (Brand)',
        languageCode
      ),
      sellerWithType: getOrderPartyRoleLabelWithType(
        ORDER_PARTY_ROLE_KEYS.SELLER,
        'Seller (Manufacturer)',
        languageCode
      ),
      searchPlaceholder: getOrderPartyText(
        'searchPlaceholder',
        'Search order no., buyer, seller, style..',
        languageCode
      ),
      loadingPlaceholder: getOrderPartyText('loadingPlaceholder', 'Loading...', languageCode),
      selectBuyer: getOrderPartyText('selectBuyer', 'Select a buyer.', languageCode),
      selectSeller: getOrderPartyText('selectSeller', 'Select a seller.', languageCode),
      selectBuyerFirst: getOrderPartyText(
        'selectBuyerFirst',
        'Select a buyer first.',
        languageCode
      ),
      linkedPairOnly: getOrderPartyText(
        'linkedPairOnly',
        'Only linked buyer/seller pairs can be selected.',
        languageCode
      ),
    }),
    [languageCode]
  );
  const canCreateColorAttribute =
    activeProfile?.entryType === 'SYSTEM' && activeProfile?.systemRole === 'SYSTEM_ADMIN';
  const [queryFailed, setQueryFailed] = useState(false);
  const [orders, setOrders] = useState([]);
  const [productionControl,setProductionControl]=useState(null);
  const productionScope=JSON.stringify([activeOrgId,activeProfile?.employeeId,activeProfile?.id,activeProfile?.orgRole]);
  useEffect(()=>setProductionControl(null),[productionScope]);
  const [invoiceOrderId,setInvoiceOrderId]=useState(null);
  useEffect(()=>setInvoiceOrderId(null),[activeOrgId]);
  const [styles, setStyles] = useState([]);
  const [colorOptions, setColorOptions] = useState([]);
  const [buyerOptions, setBuyerOptions] = useState([]);
  const [sellerOptions, setSellerOptions] = useState([]);
  const [relationshipPairs, setRelationshipPairs] = useState([]);
  const [currentOrgOption, setCurrentOrgOption] = useState(null);
  const [partyRoleHint, setPartyRoleHint] = useState('');
  const [loadingParties, setLoadingParties] = useState(false);
  const [creatingColorItemId, setCreatingColorItemId] = useState('');

  const [searchTerm, setSearchTerm] = useState('');
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const [period, setPeriod] = useState(orderListPeriod);
  const [progressFilter, setProgressFilter] = useState(() => initialChoice(ORDER_FILTER_INITIAL_ORDER));
  const productionIncomplete = !isDetailMode && progressFilter === ORDER_FILTER_UNFINISHED;
  const showCompletionDates = !isDetailMode && !productionIncomplete && !['RECEIVED', 'ASSIGNED'].includes(progressFilter);
  const excludeClosed = !isDetailMode && (productionIncomplete || progressFilter === ORDER_FILTER_EXCLUDE_CLOSED);
  const [loadedExcludeClosed, setLoadedExcludeClosed] = useState(null);
  const [formData, setFormData] = useState(buildInitialFormData);
  const orderDragSensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:6}}),useSensor(KeyboardSensor));
  const [detailViewMode, setDetailViewMode] = useState(ORDER_DETAIL_VIEW_MODES.HORIZONTAL);
  const [collapsedHorizontalGenders, setCollapsedHorizontalGenders] = useState(() => new Set());
  const [deferredMergeRowIds, setDeferredMergeRowIds] = useState(() => new Set());
  const pendingStyleAdvanceFocusItemIdRef = useRef('');
  const [ordersLoaded, setOrdersLoaded] = useState(false);
  const [loadedOrderScope,setLoadedOrderScope]=useState(null);
  const orderLoadRevisionRef=useRef(0);
  const from=showCompletionDates && period.from?.isValid()?period.from.format('YYYY-MM-DD'):undefined;
  const to=showCompletionDates && period.to?.isValid()?period.to.format('YYYY-MM-DD'):undefined;
  const requestedOrderScope=String(activeOrgId)+':'+(isNewOrder?'numberKeys':isDetailMode?orderId:['list',productionIncomplete,from,to].join(':'));
  const detailInitKeyRef = useRef(null);
  const styleAddButtonRef = useRef(null);
  const styleInputRefs = useRef(new Map());
  const colorInputRefs = useRef(new Map());
  const genderInputRefs = useRef(new Map());
  const sizeInputRefs = useRef(new Map());
  const fixedSellerOrg = useMemo(() => {
    if (partyRoleHint !== 'MANUFACTURER') return null;
    const currentOrgId = toOrgId(currentOrgOption?.id);
    if (!currentOrgId) return null;
    return {
      id: currentOrgId,
      name: currentOrgOption?.name || '',
      nameKo: currentOrgOption?.nameKo || '',
      nameVi: currentOrgOption?.nameVi || '',
    };
  }, [partyRoleHint, currentOrgOption]);
  const isSellerLocked = Boolean(fixedSellerOrg);

  const refreshStyles = useSourceLoader(async (orgId = null, { forceRefresh = false } = {}) => {
    try {
      const items = await fetchStylesFromApi({ orgId, compact: true, forceRefresh });
      setStyles(items);
    } catch (error) {
      if (!forceRefresh) setStyles([]);
      showNotification(explainUserNotice(error, error?.message || orderPageText.stylesLoadError, languageCode), 'error');
      return false;
    }
  }, [showNotification]);

  useEffect(() => {
    if (!isDetailMode) return;
    refreshStyles(activeOrgId);
  }, [activeOrgId, refreshStyles, isDetailMode]);

  useEffect(() => {
    if (!isDetailMode) return;
    let cancelled = false;

    const loadColors = async () => {
      try {
        const data = await fetchAttributes({
          orgId: activeOrgId,
          includeColors: true,
          includeCategories: false,
          includeRoles: false,
          includeProcesses: false,
        });
        if (cancelled) return;
        setColorOptions(Array.isArray(data?.colors) ? data.colors : []);
      } catch (_error) {
        if (!cancelled) setColorOptions([]);
      }
    };

    loadColors();
    return () => {
      cancelled = true;
    };
  }, [activeOrgId, isDetailMode]);

  const loadOrdersFromDb = useSourceLoader(async ({ forceRefresh = false, cancelledRef = null } = {}) => {
    const revision=++orderLoadRevisionRef.current;
    if (!cancelledRef?.current && revision===orderLoadRevisionRef.current) {
      setOrdersLoaded(false);
    }
    setQueryFailed(false);
    try {
      const items = await fetchOrdersFromApi({ orgId: activeOrgId, forceRefresh, excludeClosed, productionIncomplete, from,to,projection:isNewOrder?'numberKeys':isDetailMode?null:'list', orderId:isDetailMode&&!isNewOrder?orderId:null });
      if (!cancelledRef?.current && revision===orderLoadRevisionRef.current) {
        setOrders(Array.isArray(items) ? items : []);
        setLoadedExcludeClosed(excludeClosed);
        setLoadedOrderScope(requestedOrderScope);
      }
    } catch (error) {
      if (!cancelledRef?.current && revision===orderLoadRevisionRef.current) {
        setQueryFailed(true);
        if (!forceRefresh) setOrders([]);
        showNotification(explainUserNotice(error, error?.message || orderPageText.ordersLoadError, languageCode), 'error');
        return false;
      }
    } finally {
      if (!cancelledRef?.current && revision===orderLoadRevisionRef.current) {
        setOrdersLoaded(true);
      }
    }
  }, [activeOrgId, showNotification, excludeClosed, isDetailMode, isNewOrder, orderId, requestedOrderScope, productionIncomplete, from, to]);

  useEffect(() => {
    const cancelledRef = { current: false };
    loadOrdersFromDb({ cancelledRef });
    return () => {
      cancelledRef.current = true;
    };
  }, [activeOrgId, loadOrdersFromDb]);

  useWorkspaceRefreshOnEvent({
    orgId: activeOrgId,
    topics: isDetailMode ? [] : [WORKSPACE_DATA_TOPICS.ORDERS, WORKSPACE_DATA_TOPICS.SALES_PRICES, WORKSPACE_DATA_TOPICS.ASSIGNMENT_BOARD, WORKSPACE_DATA_TOPICS.ISSUED_INVOICES,'bank-ledger'],
    isActive: isOrderListRouteActive,
    onRefresh: () => loadOrdersFromDb({ forceRefresh: true }),
    shouldHandle: (detail) =>
      String(detail?.source || '').trim() !== orderDataChangedEventSourceRef.current,
  });

  useWorkspaceRefreshOnEvent({
    orgId: activeOrgId,
    topics: isDetailMode ? [WORKSPACE_DATA_TOPICS.STYLES] : [],
    isActive: isOrderDetailRouteActive,
    onRefresh: () => refreshStyles(activeOrgId, { forceRefresh: true }),
  });


  useEffect(() => {
    if (!isDetailMode) return;
    let cancelled = false;

    const fetchOrderParties = async () => {
      if (!cancelled) {
        setLoadingParties(true);
      }
      try {
        const query = buildQueryString({ orgId: activeOrgId });
        const data = await requestJSON('/order-parties' + query);
        if (cancelled) return;
        setBuyerOptions(Array.isArray(data?.buyerOrgOptions) ? data.buyerOrgOptions : []);
        setSellerOptions(Array.isArray(data?.sellerOrgOptions) ? data.sellerOrgOptions : []);
        setRelationshipPairs(
          Array.isArray(data?.relationshipPairs) ? data.relationshipPairs : []
        );
        setCurrentOrgOption(data?.currentOrg || null);
        setPartyRoleHint(data?.roleHint || '');
      } catch (error) {
        if (cancelled) return;
        setBuyerOptions([]);
        setSellerOptions([]);
        setRelationshipPairs([]);
        setCurrentOrgOption(null);
        setPartyRoleHint('');
        showNotification(explainUserNotice(error, error?.message || orderPageText.partiesLoadError, languageCode), 'error');
      } finally {
        if (!cancelled) {
          setLoadingParties(false);
        }
      }
    };

    fetchOrderParties();
    return () => {
      cancelled = true;
    };
  }, [activeOrgId, showNotification, isDetailMode]);

  useEffect(() => {
    if (!isDetailMode) {
      detailInitKeyRef.current = null;
      return;
    }

    const initKey = isNewOrder ? 'new' : orderId || '';
    if (!isNewOrder && (!ordersLoaded || loadedExcludeClosed !== excludeClosed || loadedOrderScope!==requestedOrderScope)) {
      return;
    }
    if (detailInitKeyRef.current === initKey) {
      return;
    }
    detailInitKeyRef.current = initKey;

    if (isNewOrder) {
      setFormData(buildInitialFormData());
      return;
    }

    const targetOrder = orders.find((order) => order.id === orderId);
    if (!targetOrder) {
      showNotification(orderPageText.orderNotFound, 'error');
      navigateToPath('/order', { label: orderPageText.listTitle });
      return;
    }
    setFormData(normalizeOrderForm(targetOrder));
  }, [
    isDetailMode,
    isNewOrder,
    navigateToPath,
    orderId,
    orders,
    ordersLoaded,
    loadedExcludeClosed,
    loadedOrderScope,
    requestedOrderScope,
    excludeClosed,
    showNotification,
  ]);

  useEffect(() => {
    if (buyerOptions.length === 0 && sellerOptions.length === 0) return;

    setFormData((prev) => {
      const next = { ...prev };
      let changed = false;

      const selectedBuyer =
        buyerOptions.find((option) => Number(option.id) === Number(prev.buyerOrgId)) || null;
      const fallbackBuyer =
        selectedBuyer ||
        (!prev.buyerOrgId && buyerOptions.length === 1 ? buyerOptions[0] : null);
      if (fallbackBuyer) {
        const fallbackSizeSetCode = getDefaultSizeSetCodeForCustomer(
          fallbackBuyer,
          DEFAULT_SIZE_SET_CODE
        );
        if (Number(next.buyerOrgId) !== Number(fallbackBuyer.id)) {
          next.buyerOrgId = fallbackBuyer.id;
          changed = true;
        }
        if (next.buyerOrgName !== fallbackBuyer.name) {
          next.buyerOrgName = fallbackBuyer.name;
          changed = true;
        }
        if (Number(next.customerId) !== Number(fallbackBuyer.id)) {
          next.customerId = fallbackBuyer.id;
          changed = true;
        }
        if (next.customerName !== fallbackBuyer.name) {
          next.customerName = fallbackBuyer.name;
          changed = true;
        }
        const hasEnteredQuantities = (Array.isArray(next.items) ? next.items : []).some((item) =>
          hasAnySizeQuantity(
            item?.sizeQuantities,
            resolveItemSizeSetCode(item, next.sizeSetCode || DEFAULT_SIZE_SET_CODE)
          )
        );
        const shouldApplyBuyerDefaultSizeSet =
          !next.sizeSetCode ||
          (next.sizeSetCode === DEFAULT_SIZE_SET_CODE &&
            fallbackSizeSetCode !== DEFAULT_SIZE_SET_CODE &&
            !hasEnteredQuantities);
        if (shouldApplyBuyerDefaultSizeSet) {
          next.sizeSetCode = fallbackSizeSetCode;
          next.items = (Array.isArray(next.items) ? next.items : []).map((item) => ({
            ...item,
            sizeSetCode: fallbackSizeSetCode,
            gender: getSizeSetDefaultGender(fallbackSizeSetCode) || item.gender || '',
            sizeQuantities: normalizeSizeQuantities(item.sizeQuantities, fallbackSizeSetCode),
          }));
          changed = true;
        }
      }

      const selectedSeller =
        sellerOptions.find((option) => Number(option.id) === Number(prev.sellerOrgId)) || null;
      const fallbackSeller =
        fixedSellerOrg ||
        selectedSeller ||
        (!prev.sellerOrgId && sellerOptions.length === 1 ? sellerOptions[0] : null);
      if (fallbackSeller) {
        if (Number(next.sellerOrgId) !== Number(fallbackSeller.id)) {
          next.sellerOrgId = fallbackSeller.id;
          changed = true;
        }
        if (next.sellerOrgName !== fallbackSeller.name) {
          next.sellerOrgName = fallbackSeller.name;
          changed = true;
        }
      }

      return changed ? next : prev;
    });
  }, [buyerOptions, sellerOptions, fixedSellerOrg, orderId]);

  // Compute searchable text once per list revision and language. Detail
  // pages (including the new-order number projection) never use this index.
  const orderSearch = useMemo(() => {
    const index = new Map();
    if (!isDetailMode) for (const order of orders) {
      const names = getStyleDisplayNames(order.items);
      const summary = formatStyleSummary(names, languageCode);
      const fields = [order.orderNumber, order.managementNumber, order.buyerOrgName || order.customerName || order.customer,
        order.sellerOrgName, summary, names.join(' ')].map(value => String(value || '').toLowerCase());
      index.set(order, {summary, fields});
    }
    return index;
  }, [isDetailMode, orders, languageCode]);
  const periodOrders = useMemo(() => isDetailMode ? [] : orders.filter(order =>
    productionIncomplete ? !order.productionFinished && order.workflowStatus !== 'COMPLETED' :
      progressFilter === ORDER_FILTER_ALL || (progressFilter === ORDER_FILTER_EXCLUDE_CLOSED
        ? order.workflowStatus !== 'COMPLETED'
        : order.workflowStatus === progressFilter)
  ), [orders, isDetailMode, progressFilter, productionIncomplete]);
  const filteredOrders = useMemo(() => {
    if (!deferredSearchTerm) return periodOrders;
    const term = deferredSearchTerm.toLowerCase();
    return periodOrders.filter(order => orderSearch.get(order).fields.some(field => field.includes(term)));
  }, [deferredSearchTerm, periodOrders, orderSearch]);

  const styleOptions = useMemo(
    () =>
      styles
        .map((style) => ({
          id: style.id,
          name: style.name || '',
          code: style.styleCode || '',
          customer: style.customer || '',
          customerOrgId: style.customerOrgId,
        }))
        .sort((a, b) => {
          const labelA = String(a.name || a.code || '').trim();
          const labelB = String(b.name || b.code || '').trim();
          const byLabel = labelA.localeCompare(
            labelB,
            languageCode === 'ko' ? 'ko' : undefined,
            { numeric: true, sensitivity: 'base' }
          );
          if (byLabel !== 0) return byLabel;
          return a.code.localeCompare(
            b.code,
            undefined,
            { numeric: true, sensitivity: 'base' }
          );
        }),
    [languageCode, styles]
  );
  const selectedBuyerOrgId = Number(formData.buyerOrgId);
  const hasSelectedBuyer = Number.isSafeInteger(selectedBuyerOrgId) && selectedBuyerOrgId > 0;
  const selectedBuyerName = formData.buyerOrgName || formData.customerName || '';

  const availableStyleOptions = useMemo(() => {
    if (!Number.isSafeInteger(selectedBuyerOrgId) || selectedBuyerOrgId <= 0) return [];
    return styleOptions.filter((style) => Number(style.customerOrgId) === selectedBuyerOrgId);
  }, [styleOptions, selectedBuyerOrgId]);
  const normalizedColorOptions = useMemo(
    () =>
      colorOptions
        .map((item) => normalizeLocalizedColorOption(item))
        .filter((item) => item.code)
        .sort((a, b) =>
          String(a.displayName || a.name || a.code).localeCompare(
            String(b.displayName || b.name || b.code),
            languageCode === 'ko' ? 'ko' : undefined
          )
        ),
    [colorOptions, languageCode]
  );
  const colorOptionById = useMemo(
    () =>
      new Map(
        normalizedColorOptions
          .map((item) => [toPositiveColorId(item.id), item])
          .filter(([id]) => Boolean(id))
      ),
    [normalizedColorOptions]
  );
  const colorOptionByCode = useMemo(
    () =>
      new Map(
        normalizedColorOptions.map((item) => [
          item.code,
          { ...item },
        ])
      ),
    [normalizedColorOptions]
  );
  const colorOptionByNameKey = useMemo(
    () =>
      normalizedColorOptions.reduce((map, item) => {
        collectAttributeTextCandidates(item).forEach((candidate) => {
          map.set(normalizeColorNameKey(candidate), item);
        });
        return map;
      }, new Map()),
    [normalizedColorOptions]
  );
  const genderSelectOptions = useMemo(
    () =>
      GENDER_OPTIONS.map((code) => ({
        code,
        label: getGenderLabel(code, GENDER_OPTION_LABELS[code] || code, languageCode),
      })),
    [languageCode]
  );
  const sizeSetOptions = useMemo(() => getSizeSetOptions(languageCode), [languageCode]);
  const currentSizeSetCode = normalizeSizeSetCode(formData.sizeSetCode || DEFAULT_SIZE_SET_CODE);
  const currentSizeColumns = useMemo(
    () => getSizeSetSizeCodes(currentSizeSetCode),
    [currentSizeSetCode]
  );
  const currentHorizontalGenderCodes = useMemo(
    () => getSizeSetGenderCodes(currentSizeSetCode),
    [currentSizeSetCode]
  );
  const currentSizeSetUsesGender = usesGenderForSizeSet(currentSizeSetCode);
  const visibleHorizontalQuantityColumnCount = currentHorizontalGenderCodes.reduce(
    (count, genderCode) => count + (collapsedHorizontalGenders.has(genderCode) ? 1 : currentSizeColumns.length),
    0
  );
  const toggleHorizontalGender = useCallback((genderCode) => {
    const update = () => setCollapsedHorizontalGenders((current) => {
        const next = new Set(current);
        if (next.has(genderCode)) next.delete(genderCode);
        else next.add(genderCode);
        return next;
      });
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (!reduceMotion && typeof document.startViewTransition === 'function') {
      document.startViewTransition(() => flushSync(update));
      return;
    }
    update();
  }, []);
  const currentSizeColumnWidth = getOrderDetailSizeColumnWidth(currentSizeColumns);
  const currentLastSizeColumn = currentSizeColumns[currentSizeColumns.length - 1] || '';
  const orderProgressFilterOptions = ORDER_FILTER_INITIAL_ORDER.map(value => ({
    value,
    label: value === ORDER_FILTER_UNFINISHED
      ? ({ ko: '생산 미완료', vi: 'Chưa sản xuất xong', en: 'Production unfinished' }[languageCode] || 'Production unfinished')
      : value === ORDER_FILTER_ALL
      ? ORDER_STATUS_TEXT.filterAllLabel
      : ({ ko: '완료 제외', vi: 'Chưa hoàn thành', en: 'Incomplete' }[languageCode] || 'Incomplete'),
  })).concat(orderWorkflowOptions(languageCode));
  const genderOptionByCode = useMemo(
    () => new Map(genderSelectOptions.map((item) => [item.code, item])),
    [genderSelectOptions]
  );
  const getResolvedColorOption = useCallback((item) => {
    const colorId = toPositiveColorId(item?.colorId);
    if (colorId) {
      return colorOptionById.get(colorId) || null;
    }
    const colorCode = getItemColorCode(item);
    return colorOptionByCode.get(colorCode) || null;
  }, [colorOptionByCode, colorOptionById]);
  const getResolvedColorLabel = useCallback((item) => {
    const colorOption = getResolvedColorOption(item);
    return String(
      colorOption?.displayName ||
        colorOption?.name ||
        colorOption?.code ||
        item?.colorName ||
        item?.colorCode ||
        item?.color ||
        ''
    ).trim();
  }, [getResolvedColorOption]);
  const getResolvedColorGroupKey = useCallback((item) => {
    const labelKey = normalizeColorNameKey(getResolvedColorLabel(item));
    if (labelKey) return `label:${labelKey}`;
    return getItemColorIdentity(item);
  }, [getResolvedColorLabel]);
  const getSelectedColorOption = (item) => getResolvedColorOption(item);
  const getSelectedGenderOption = (item) =>
    genderOptionByCode.get(normalizeGenderCode(item?.gender, '')) || null;
  // The buyer is selected separately. Search the matching styles by code and name.
  const filterStyleAutocompleteOptions = (options, params) => {
    const inputValue = params?.inputValue ?? '';
    return (Array.isArray(options) ? options : []).filter((option) =>
      matchesAutocompleteSearch(
        { name: option?.name, code: option?.code },
        inputValue,
        (candidate) => candidate?.name || ''
      )
    );
  };
  const filterColorAutocompleteOptions = (options, params) => {
    const filtered = filterColorOptions(options, params);
    const inputValue = String(params?.inputValue || '').trim();
    if (!inputValue || !canCreateColorAttribute) return filtered;
    const normalizedInputName = normalizeColorNameKey(inputValue);
    const normalizedInputCode = normalizeColorCode(inputValue);
    if (
      colorOptionByNameKey.has(normalizedInputName) ||
      colorOptionByCode.has(normalizedInputCode)
    ) {
      return filtered;
    }
    return [
      ...filtered,
      {
        id: null,
        code: '',
        name: inputValue,
        inputValue,
        isCreateOption: true,
      },
    ];
  };
  const buyerValue = useMemo(() => {
    if (formData.buyerOrgId) {
      return (
        buyerOptions.find((option) => Number(option.id) === Number(formData.buyerOrgId)) ||
        null
      );
    }
    return null;
  }, [buyerOptions, formData.buyerOrgId, formData.buyerOrgName]);

  const sellerValue = useMemo(() => {
    if (fixedSellerOrg) {
      return (
        sellerOptions.find((option) => Number(option.id) === Number(fixedSellerOrg.id)) ||
        fixedSellerOrg
      );
    }
    if (formData.sellerOrgId) {
      return (
        sellerOptions.find((option) => Number(option.id) === Number(formData.sellerOrgId)) ||
        null
      );
    }
    return null;
  }, [sellerOptions, formData.sellerOrgId, formData.sellerOrgName, fixedSellerOrg]);

  const buildSortedStyleItemGroups = useCallback((items = [], deferredMergeRowIdSet = null) => {
    const preserveSourceOrder = Boolean(deferredMergeRowIdSet?.size);
    const groupMap = new Map();
    const createGroup = (groupKey, item) => ({
      key: groupKey,
      styleId: item?.styleId || '',
      styleName: item?.styleName || '',
      styleCode: item?.styleCode || '',
      rows: [],
    });
    const applyGroupMetadata = (group, item) => {
      if (!group.styleId && item?.styleId) group.styleId = item.styleId;
      if (!group.styleName && item?.styleName) group.styleName = item.styleName;
      if (!group.styleCode && item?.styleCode) group.styleCode = item.styleCode;
    };

    if (preserveSourceOrder) {
      const sourceOrderGroups = [];
      (Array.isArray(items) ? items : []).forEach((item, sourceIndex) => {
        const groupKey = getStyleGroupKey(item, deferredMergeRowIdSet);
        let targetGroup = sourceOrderGroups[sourceOrderGroups.length - 1];
        if (!targetGroup || targetGroup.key !== groupKey) {
          targetGroup = createGroup(groupKey, item);
          sourceOrderGroups.push(targetGroup);
        }
        applyGroupMetadata(targetGroup, item);
        targetGroup.rows.push({ item, sourceIndex });
      });

      let nextSourceDisplayNo = 1;
      return sourceOrderGroups.map((group) => {
        const rows = buildColorMergedRows(
          group.rows.map((row) => ({
            ...row,
            displayNo: nextSourceDisplayNo++,
          })),
          getResolvedColorGroupKey
        );

        return {
          ...group,
          rows,
          rowItemIds: rows.map((row) => row.item.id),
        };
      });
    }

    (Array.isArray(items) ? items : []).forEach((item, sourceIndex) => {
      const groupKey = getStyleGroupKey(item, deferredMergeRowIdSet);
      if (!groupMap.has(groupKey)) {
        groupMap.set(groupKey, createGroup(groupKey, item));
      }
      const targetGroup = groupMap.get(groupKey);
      applyGroupMetadata(targetGroup, item);
      targetGroup.rows.push({ item, sourceIndex });
    });

    const sortedGroups = Array.from(groupMap.values());

    let nextDisplayNo = 1;
    return sortedGroups.map((group) => {
      const colorRanks = new Map();
      group.rows.forEach((row, index) => {
        const key = getResolvedColorGroupKey(row.item);
        if (!colorRanks.has(key)) colorRanks.set(key, index);
      });
      const rows = buildColorMergedRows([...group.rows]
        .sort((a, b) => {
          const colorKeyA = getResolvedColorGroupKey(a.item);
          const colorKeyB = getResolvedColorGroupKey(b.item);
          const firstA = colorRanks.get(colorKeyA);
          const firstB = colorRanks.get(colorKeyB);
          if (firstA !== firstB) return firstA - firstB;
          const genderDiff = getGenderOrder(a.item.gender) - getGenderOrder(b.item.gender);
          if (genderDiff !== 0) return genderDiff;
          return a.sourceIndex - b.sourceIndex;
        })
        .map((row) => ({
          ...row,
          displayNo: nextDisplayNo++,
        })), getResolvedColorGroupKey);

      return {
        ...group,
        rows,
        rowItemIds: rows.map((row) => row.item.id),
      };
    });
  }, [
    getResolvedColorGroupKey,
    getResolvedColorLabel,
    languageCode,
  ]);
  const groupedStyleItems = useMemo(
    () => buildSortedStyleItemGroups(formData.items, deferredMergeRowIds),
    [buildSortedStyleItemGroups, deferredMergeRowIds, formData.items]
  );
  const horizontalStyleColorRows = useMemo(() => {
    let nextDisplayNo = 1;
    return groupedStyleItems.map((group) => {
      const colorGroupRows = [];
      let currentColorGroup = null;

      (Array.isArray(group.rows) ? group.rows : []).forEach((row) => {
        if (row?.isColorFirstRow || !currentColorGroup) {
          const rowItemIds =
            Array.isArray(row?.colorRowItemIds) && row.colorRowItemIds.length > 0
              ? row.colorRowItemIds.map((itemId) => String(itemId || '').trim()).filter(Boolean)
              : [String(row?.item?.id || '').trim()].filter(Boolean);
          const stableColorRowKeyBase = rowItemIds[0]
            ? rowItemIds[0]
            : `${group.styleId || group.styleName || group.styleCode || 'group'}-${nextDisplayNo}`;
          currentColorGroup = {
            key: `color-row:${stableColorRowKeyBase}`,
            displayNo: nextDisplayNo++,
            colorDisplayName: getResolvedColorLabel(row?.item) || '-',
            rows: [],
            rowItemIds,
          };
          colorGroupRows.push(currentColorGroup);
        }
        currentColorGroup.rows.push(row);
      });

      const normalizedColorGroupRows = colorGroupRows.map((colorGroup) => {
        const itemByGender = currentHorizontalGenderCodes.reduce((acc, genderCode) => {
          acc[genderCode] = null;
          return acc;
        }, {});
        (Array.isArray(colorGroup.rows) ? colorGroup.rows : []).forEach((row) => {
          const normalizedGender = normalizeGenderCode(row?.item?.gender, '');
          // An unassigned draft is not a row for the last visible gender.
          // Assign its gender only when the user enters a quantity in that column.
          if (!currentHorizontalGenderCodes.includes(normalizedGender)) return;
          const genderCode = normalizedGender;
          if (!itemByGender[genderCode]) {
            itemByGender[genderCode] = row.item;
          }
        });

        const sizeByGender = currentHorizontalGenderCodes.reduce((acc, genderCode) => {
          const normalizedSizeQuantities = normalizeSizeQuantities(
            itemByGender[genderCode]?.sizeQuantities,
            currentSizeSetCode
          );
          acc[genderCode] = currentSizeColumns.reduce((sizeAcc, size) => {
            sizeAcc[size] = Number(normalizedSizeQuantities[size]) || 0;
            return sizeAcc;
          }, {});
          return acc;
        }, {});

        const totalQuantity = currentHorizontalGenderCodes.reduce((sum, genderCode) => {
          return (
            sum +
            currentSizeColumns.reduce(
              (sizeSum, size) => sizeSum + (Number(sizeByGender[genderCode]?.[size]) || 0),
              0
            )
          );
        }, 0);

        return {
          ...colorGroup,
          referenceItem:
            (Array.isArray(colorGroup.rows) ? colorGroup.rows[0]?.item : null) || null,
          itemByGender,
          sizeByGender,
          totalQuantity,
        };
      });

      const styleSubtotalQuantity = normalizedColorGroupRows.reduce(
        (sum, colorGroupRow) => sum + (Number(colorGroupRow?.totalQuantity) || 0),
        0
      );

      return {
        ...group,
        colorRows: normalizedColorGroupRows,
        styleSubtotalQuantity,
      };
    });
  }, [
    currentHorizontalGenderCodes,
    currentSizeColumns,
    currentSizeSetCode,
    getResolvedColorLabel,
    groupedStyleItems,
  ]);

  useEffect(() => {
    const currentRowIdSet = new Set(
      (Array.isArray(formData.items) ? formData.items : [])
        .map((item) => String(item?.id || '').trim())
        .filter(Boolean)
    );
    setDeferredMergeRowIds((prev) => {
      let changed = false;
      const next = new Set();
      prev.forEach((rowId) => {
        if (currentRowIdSet.has(rowId)) {
          next.add(rowId);
          return;
        }
        changed = true;
      });
      return changed ? next : prev;
    });
  }, [formData.items]);
  const currentDetailOrder = useMemo(() => {
    if (isNewOrder || loadedOrderScope!==requestedOrderScope) return null;
    return orders.find((order) => order.id === orderId) || null;
  }, [isNewOrder, orderId, orders,loadedOrderScope,requestedOrderScope]);
  const [isSavingOrder, setIsSavingOrder] = useState(false);
  const [orderChangedElsewhere, setOrderChangedElsewhere] = useState(false);
  const [reloadingOrder, setReloadingOrder] = useState(false);
  const [saveIssueRows, setSaveIssueRows] = useState([]);
  const [saveIssueDialogOpen, setSaveIssueDialogOpen] = useState(false);

  const [orderValueDetailId, setOrderValueDetailId] = useState(null);
  const orderValueDetail = useMemo(
    () => orders.find((order) => order.id === orderValueDetailId) || null,
    [orderValueDetailId, orders]
  );
  const orderDataChangedEventSourceRef = useRef(createId('order-data'));
  const emitOrderDataChanged = useCallback((id) => {
    emitWorkspaceDataChanged({
      topics: [WORKSPACE_DATA_TOPICS.ORDERS, 'order-records', WORKSPACE_DATA_TOPICS.ASSIGNMENT_BOARD, WORKSPACE_DATA_TOPICS.INVOICE_DRAFTS, 'order-shipments'],
      orgId: activeOrgId,
      orderIds: [id],
      source: orderDataChangedEventSourceRef.current,
    });
  }, [activeOrgId]);
  const mergeOrderIntoState = useCallback((nextOrder) => {
    if (!nextOrder?.id) return;
    setOrders((prev) => {
      let found = false;
      const nextOrders = prev.map((order) => {
        if (order.id !== nextOrder.id) return order;
        found = true;
        return { ...order, ...nextOrder };
      });
      return found ? nextOrders : prev;
    });
  }, []);
  useEffect(() => {
    if (!isDetailMode || isNewOrder || !currentDetailOrder?.id) return;
    navigateToPath(`/order/${currentDetailOrder.id}`, {
      label: buildOrderTabLabel(currentDetailOrder, orderPageText.listTitle),
    });
  }, [
    currentDetailOrder?.id,
    currentDetailOrder?.orderNumber,
    isDetailMode,
    isNewOrder,
    navigateToPath,
    orderPageText.listTitle,
  ]);
  const hasFormChanges = useMemo(() => {
    if (isNewOrder) {
      const baselineSnapshot = toComparableOrderSnapshot(buildInitialFormData(), fixedSellerOrg);
      const currentSnapshot = toComparableOrderSnapshot(formData, fixedSellerOrg);
      return toStableJsonText(currentSnapshot) !== toStableJsonText(baselineSnapshot);
    }
    if (!currentDetailOrder) return false;

    const baselineSnapshot = toComparableOrderSnapshot(
      normalizeOrderForm(currentDetailOrder),
      fixedSellerOrg
    );
    const currentSnapshot = toComparableOrderSnapshot(formData, fixedSellerOrg);
    return toStableJsonText(currentSnapshot) !== toStableJsonText(baselineSnapshot);
  }, [currentDetailOrder, fixedSellerOrg, formData, isNewOrder]);
  const instructionScope=JSON.stringify([activeOrgId,activeProfile?.employeeId,orderId]);
  const [instructionState,setInstructionState]=useState({scope:instructionScope,files:[],uploading:false});
  const instructionFiles=instructionState.scope===instructionScope?instructionState.files:[];
  const uploadingInstructions=instructionState.scope===instructionScope&&instructionState.uploading;
  const updateInstructions=(key,value)=>setInstructionState(previous=>{
    const state=previous.scope===instructionScope?previous:{scope:instructionScope,files:[],uploading:false};
    return {...state,[key]:typeof value==='function'?value(state[key]):value};
  });
  const hasUnsavedChanges = useMemo(() => {
    if (!isDetailMode) return false;
    return hasFormChanges||uploadingInstructions||instructionFiles.length>0;
  }, [hasFormChanges, isDetailMode, uploadingInstructions, instructionFiles.length]);
  useUnsavedChanges(hasUnsavedChanges);
  const orderDraftInUse = useRef(false);
  orderDraftInUse.current = hasUnsavedChanges || isSavingOrder;
  const orderRefreshText = ({
    ko: ['다른 화면에서 이 주문이 변경되었습니다. 입력 내용을 확인한 뒤 최신 주문을 불러와 주세요.', '최신 주문 불러오기', '저장하지 않은 입력을 버리고 최신 주문을 불러오시겠습니까?'],
    en: ['This order changed in another screen. Review your draft, then load the latest order.', 'Load latest order', 'Discard unsaved edits and load the latest order?'],
    vi: ['Đơn hàng đã thay đổi ở màn hình khác. Hãy kiểm tra bản nháp rồi tải đơn hàng mới nhất.', 'Tải đơn hàng mới nhất', 'Bỏ thay đổi chưa lưu và tải đơn hàng mới nhất?'],
  })[languageCode] || ['This order changed in another screen.', 'Load latest order', 'Discard unsaved edits?'];
  const warnOrderChanged = () => {
    setOrderChangedElsewhere(true);
    showNotification(orderRefreshText[0], 'warning', {source: `order-changed:${orderId}`});
  };
  const refreshOrderDetail = async (discardConfirmed = false) => {
    const latest = await fetchOrdersFromApi({orgId:activeOrgId,forceRefresh:true,orderId});
    const target = latest.find(order => order.id === orderId);
    if(!discardConfirmed && orderDraftInUse.current){
      if(!target || target.updatedAt !== currentDetailOrder?.updatedAt) warnOrderChanged();
      return;
    }
    setOrders(latest);
    if(target){setFormData(normalizeOrderForm(target));if(discardConfirmed)updateInstructions('files',[]);}
    else {
      showNotification(orderPageText.orderNotFound, 'warning');
      navigateToPath('/order', {closeTabId:`/order/${orderId}`,label:orderPageText.listTitle,skipUnsavedChangesCheck:true});
    }
    setOrderChangedElsewhere(false);
  };
  useWorkspaceRefreshOnEvent({
    orgId:activeOrgId,
    topics:isDetailMode&&!isNewOrder?['order-records']:[],
    isActive:isOrderDetailRouteActive,
    isBlocked:hasUnsavedChanges||isSavingOrder||reloadingOrder,
    shouldHandle:event=>event.source!==orderDataChangedEventSourceRef.current&&(!event.orderIds?.length||event.orderIds.includes(orderId)),
    onBlocked:warnOrderChanged,
    onRefresh:()=>refreshOrderDetail(),
  });
  const reloadLatestOrder = async () => {
    if(hasUnsavedChanges&&!await pageDialogs.confirm(orderRefreshText[2]))return;
    setReloadingOrder(true);
    try { await refreshOrderDetail(true); }
    catch(error) {showNotification(explainUserNotice(error, error?.message||orderPageText.ordersLoadError, languageCode),'error');}
    finally {setReloadingOrder(false);}
  };
  const hasChangesForForm = (candidateFormData) => {
    if (isNewOrder) {
      const baselineSnapshot = toComparableOrderSnapshot(buildInitialFormData(), fixedSellerOrg);
      const currentSnapshot = toComparableOrderSnapshot(candidateFormData, fixedSellerOrg);
      return toStableJsonText(currentSnapshot) !== toStableJsonText(baselineSnapshot);
    }
    if (!currentDetailOrder) return false;

    const baselineSnapshot = toComparableOrderSnapshot(
      normalizeOrderForm(currentDetailOrder),
      fixedSellerOrg
    );
    const currentSnapshot = toComparableOrderSnapshot(candidateFormData, fixedSellerOrg);
    return toStableJsonText(currentSnapshot) !== toStableJsonText(baselineSnapshot);
  };

  const isCurrentOrderModificationLocked = Boolean(
    !isNewOrder && currentDetailOrder?.isModificationLocked
  );
  const handleAdd = () => {
    navigateToPath('/order/new', { label: orderPageText.newOrderTab });
  };

  const handleEdit = (order) => {
    if (!order?.id) return;
    navigateToPath(`/order/${order.id}`, {
      label: buildOrderTabLabel(order, orderPageText.listTitle),
    });
  };

  const handleDeleteOrder = async (order) => {
    if (!order?.id) return;
    if (order.hasProductionRecords || order.hasAssignments) {
      showNotification(order.hasProductionRecords ? orderPageText.deleteProductionBlocked : orderPageText.deleteAssignmentBlocked, 'warning');
      return;
    }
    if (order?.isModificationLocked) {
      showNotification(orderPageText.modificationLocked, 'warning');
      return;
    }

    const orderLabel = order.orderNumber
      ? `${orderPageText.deleteTargetOrder} ${order.orderNumber}`
      : orderPageText.deleteTargetFallback;
    if (!await pageDialogs.confirm(`${orderLabel} ${orderPageText.deleteConfirm}`)) {
      return;
    }

    try {
      await deleteOrderToApi(order.id, { orgId: activeOrgId });
      setOrders((prev) => prev.filter((target) => target.id !== order.id));
      emitOrderDeleted({
        orgId: activeOrgId,
        orderId: order.id,
        source: orderDataChangedEventSourceRef.current,
      });
      emitOrderDataChanged(order.id);
      showNotification(orderPageText.deleteSuccess, 'success');
    } catch (error) {
      const issueRows = extractOrderSaveIssueRows(error);
      if (issueRows.length > 0) {
        setSaveIssueRows(issueRows);
        setSaveIssueDialogOpen(true);
        showNotification(explainUserNotice(error, orderPageText.saveIssueDialogToast, languageCode), 'error');
      } else {
        showNotification(explainUserNotice(error, resolveOrderSaveErrorMessage(error, {
          languageCode,
          fallbackMessage: orderPageText.deleteError,
        }), languageCode), 'error');
      }
    }
  };

  const closeDetailAndGoList = () => {
    if (isNewOrder) {
      navigateToPath('/order', {
        label: orderPageText.listTitle,
        closeTabId: '/order/new',
        skipUnsavedChangesCheck: true,
      });
      return;
    }
    if (orderId) {
      navigateToPath('/order', {
        label: orderPageText.listTitle,
        closeTabId: `/order/${orderId}`,
        skipUnsavedChangesCheck: true,
      });
      return;
    }
    navigateToPath('/order', { label: orderPageText.listTitle, skipUnsavedChangesCheck: true });
  };

  const handleBuyerChange = (_event, customer) => {
    setFormData((prev) => {
      const nextBuyerOrgId = customer?.id || '';
      const nextBuyerOrgName = customer?.name || '';
      if (
        nextBuyerOrgId === prev.buyerOrgId &&
        nextBuyerOrgName === prev.buyerOrgName
      ) {
        return prev;
      }
      const nextSizeSetCode = getDefaultSizeSetCodeForCustomer(customer, DEFAULT_SIZE_SET_CODE);
      return {
        ...prev,
        buyerOrgId: nextBuyerOrgId,
        buyerOrgName: nextBuyerOrgName,
        buyerOrgNameKo: customer?.nameKo || '',
        buyerOrgNameVi: customer?.nameVi || '',
        customerId: nextBuyerOrgId,
        customerName: nextBuyerOrgName,
        sizeSetCode: nextSizeSetCode,
        items: prev.items.map((item) => ({
          ...item,
          styleId: '',
          styleName: '',
          styleCode: '',
          colorId: null,
          colorCode: '',
          colorName: '',
          gender: getSizeSetDefaultGender(nextSizeSetCode),
          sizeSetCode: nextSizeSetCode,
          sizeQuantities: createSizeQuantities(nextSizeSetCode),
        })),
      };
    });
  };
  const handleSellerChange = (_event, seller) => {
    if (isSellerLocked) return;
    setFormData((prev) => ({
      ...prev,
      sellerOrgId: seller?.id || '',
      sellerOrgName: seller?.name || '',
    }));
  };

  const handleInputChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleOrderSizeSetChange = (event) => {
    const nextSizeSetCode = normalizeSizeSetCode(event.target.value, DEFAULT_SIZE_SET_CODE);
    if (currentSizeSetCode === nextSizeSetCode) return;
    const shouldWarnDroppedQuantities = (Array.isArray(formData.items) ? formData.items : []).some(
      (item) => hasQuantityOutsideSizeSet(item?.sizeQuantities, nextSizeSetCode)
    );
    setFormData((prev) => {
      const currentCode = normalizeSizeSetCode(prev.sizeSetCode || DEFAULT_SIZE_SET_CODE);
      if (currentCode === nextSizeSetCode) return prev;
      const defaultGender = getSizeSetDefaultGender(nextSizeSetCode);
      return {
        ...prev,
        sizeSetCode: nextSizeSetCode,
        items: (Array.isArray(prev.items) ? prev.items : []).map((item) => ({
          ...item,
          gender: defaultGender || normalizeGenderCode(item?.gender, '') || '',
          sizeSetCode: nextSizeSetCode,
          sizeQuantities: normalizeSizeQuantities(item?.sizeQuantities, nextSizeSetCode),
        })),
      };
    });
    if (shouldWarnDroppedQuantities) {
      showNotification(orderPageText.sizeSetChangedDroppedWarning, 'warning');
    }
  };

  const handleDetailViewModeChange = (_event, nextMode) => {
    if (!nextMode) return;
    setDetailViewMode(nextMode);
    setDeferredMergeRowIds((prev) => (prev.size ? new Set() : prev));
  };

  const handleAddItem = () => {
    if (isCurrentOrderModificationLocked) {
      showNotification(orderPageText.modificationLockedNotice, 'warning');
      return;
    }
    const nextItem = createOrderItem(currentSizeSetCode);
    setFormData((prev) => ({ ...prev, items: [...prev.items, nextItem] }));
    focusStyleInput(nextItem.id);
  };

  const handleRemoveItem = (itemIdOrIds) => {
    const targetIds = normalizeTargetItemIds(itemIdOrIds);
    const targetIdSet = new Set(targetIds);
    if (!targetIdSet.size) return;
    setFormData((prev) => {
      const nextItems = (Array.isArray(prev.items) ? prev.items : []).filter(
        (item) => !targetIdSet.has(String(item?.id || '').trim())
      );
      return { ...prev, items: nextItems.length ? nextItems : [createOrderItem(prev.sizeSetCode)] };
    });
  };

  const focusColorInput = (itemId) => {
    focusInputElementInMap(colorInputRefs, itemId);
  };
  const focusStyleInput = (itemId) => {
    focusInputElementInMap(styleInputRefs, itemId);
  };
  const focusGenderInput = (itemId) => {
    focusInputElementInMap(genderInputRefs, itemId);
  };
  const focusFirstSizeInput = (itemId) => {
    focusInputElementInMap(sizeInputRefs, `${itemId}::${currentSizeColumns[0] || ''}`);
  };
  const deferRowMergeUntilBlur = useCallback((itemIdOrIds) => {
    const targetIds = normalizeTargetItemIds(itemIdOrIds);
    if (!targetIds.length) return;
    setDeferredMergeRowIds((prev) => {
      const next = new Set(prev);
      let changed = false;
      targetIds.forEach((targetId) => {
        if (next.has(targetId)) return;
        next.add(targetId);
        changed = true;
      });
      return changed ? next : prev;
    });
  }, []);
  const sortStyleItemsForDisplay = useCallback(() => {
    setDeferredMergeRowIds((prev) => (prev.size ? new Set() : prev));
    setFormData((prev) => {
      const sortedItems = buildSortedStyleItemGroups(prev.items, null)
        .flatMap((group) => group.rows.map((row) => row.item));
      if (hasSameItemOrder(prev.items, sortedItems)) return prev;
      return {
        ...prev,
        items: sortedItems,
      };
    });
  }, [buildSortedStyleItemGroups]);
  const handleItemRowFocusCapture = useCallback((itemIdOrIds) => {
    deferRowMergeUntilBlur(itemIdOrIds);
  }, [deferRowMergeUntilBlur]);
  const handleItemRowBlurCapture = useCallback((itemIdOrIds, event) => {
    const targetIds = normalizeTargetItemIds(itemIdOrIds);
    if (!targetIds.length) return;
    const rowElement = event.currentTarget;
    window.requestAnimationFrame(() => {
      const activeElement = document.activeElement;
      if (rowElement && activeElement && rowElement.contains(activeElement)) return;
      if (activeElement?.closest?.('.MuiAutocomplete-popper, [data-lookup-dialog]')) return;
      if (activeElement?.closest?.('[role="listbox"]')) return;
      if (activeElement?.closest?.('[data-order-style-item-row="true"]')) return;
      sortStyleItemsForDisplay();
    });
  }, [sortStyleItemsForDisplay]);
  const handleOrderDragEnd = ({active,over}) => {
    if (isCurrentOrderModificationLocked || isSavingOrder || !over) return;
    const from=active.data.current,to=over.data.current;
    if (!from || !to) return;
    if (from.kind !== 'style' && from.styleKey !== to.styleKey) return;
    const sourceGroup=groupedStyleItems.find(group=>group.key===from.styleKey);
    const targetGroup=groupedStyleItems.find(group=>group.key===to.styleKey);
    if (!sourceGroup || !targetGroup) return;
    const styleMove=from.kind==='style';
    if (styleMove && sourceGroup.key===targetGroup.key) return;
    const groupIds=styleMove ? groupedStyleItems.flatMap(group=>group.rowItemIds) : sourceGroup.rowItemIds;
    setDeferredMergeRowIds(new Set());
    setFormData(previous=>({...previous,items:reorderOrderColorItems(previous.items,groupIds,styleMove?sourceGroup.rowItemIds:from.ids,styleMove?targetGroup.rowItemIds:to.ids)}));
  };
  const orderDragLabel=languageCode==='ko' ? {style:'스타일 순서 변경',color:'색상 순서 변경'} : languageCode==='vi' ? {style:'Đổi thứ tự mẫu',color:'Đổi thứ tự màu'} : {style:'Reorder style',color:'Reorder color'};
  const shouldAdvanceAfterAutocompleteSelection = (_event, reason) =>
    reason === 'selectOption';

  const handleStyleChange = (itemIdOrIds, style, options = {}) => {
    if (!hasSelectedBuyer) {
      showNotification(orderPartyText.selectBuyerFirst, 'warning');
      return;
    }

    const targetIds = normalizeTargetItemIds(itemIdOrIds);
    const targetIdSet = new Set(targetIds);
    if (!targetIdSet.size) return;

    const nextStyleId = style?.id || '';
    const nextStyleName = style?.name || '';
    const nextStyleCode = style?.code || '';
    const nextStyleIdentity = nextStyleId || nextStyleName || nextStyleCode;

    const previewItems = formData.items.map((item) =>
      targetIdSet.has(String(item.id || '').trim())
        ? (() => {
            const styleChanged = getStyleIdentity(item) !== nextStyleIdentity;
            return {
              ...item,
              styleId: nextStyleId,
              styleName: nextStyleName,
              styleCode: nextStyleCode,
              colorId: styleChanged ? null : item.colorId,
              colorCode: styleChanged ? '' : getItemColorCode(item),
              colorName: styleChanged ? '' : String(item.colorName || '').trim(),
              gender: styleChanged
                ? getSizeSetDefaultGender(currentSizeSetCode)
                : normalizeGenderCode(item.gender, ''),
              sizeSetCode: currentSizeSetCode,
              sizeQuantities: styleChanged
                ? createSizeQuantities(currentSizeSetCode)
                : normalizeSizeQuantities(item.sizeQuantities, currentSizeSetCode),
            };
          })()
        : item
    );

    if (hasDuplicateStyleColorGender(previewItems)) {
      showNotification(orderPageText.duplicateStyleColorGender, 'warning');
      return;
    }

    setFormData((prev) => ({
      ...prev,
      items: previewItems,
    }));
    setDeferredMergeRowIds((prev) => (prev.size ? new Set() : prev));
    if (options.focusNext && options.focusItemId) {
      focusColorInput(options.focusItemId);
    }
  };

  const applyColorSelection = (itemIdOrIds, selectedColor, options = {}) => {
    const targetIds = normalizeTargetItemIds(itemIdOrIds);
    const targetIdSet = new Set(targetIds);
    if (!targetIdSet.size) return false;

    const nextColorId = toPositiveColorId(selectedColor?.id);
    const nextColorCode = normalizeColorCode(selectedColor?.code);
    const nextColorName = String(
      selectedColor?.displayName || selectedColor?.name || selectedColor?.code || ''
    ).trim();
    const previewItems = formData.items.map((item) =>
      targetIdSet.has(String(item.id || '').trim())
        ? {
            ...item,
            colorId: nextColorId,
            colorCode: nextColorCode,
            colorName: nextColorName,
          }
        : item
    );
    if (hasDuplicateStyleColorGender(previewItems)) {
      showNotification(orderPageText.duplicateStyleColorGender, 'warning');
      return false;
    }
    setFormData((prev) => ({
      ...prev,
      items: previewItems,
    }));
    deferRowMergeUntilBlur(targetIds);
    if (options.focusNext) {
      const focusItemId = options.focusItemId || targetIds[0];
      const targetItem =
        previewItems.find((item) => String(item.id || '').trim() === focusItemId) || null;
      const targetGender = normalizeGenderCode(targetItem?.gender, '');
      if (!currentSizeSetUsesGender || GENDER_OPTIONS.includes(targetGender)) {
        focusFirstSizeInput(focusItemId);
      } else {
        focusGenderInput(focusItemId);
      }
    }
    return true;
  };

  const handleCreateColorOption = async (itemIdOrIds, rawName, options = {}) => {
    const targetIds = normalizeTargetItemIds(itemIdOrIds);
    if (!targetIds.length) return;

    const colorName = String(rawName || '').trim();
    if (!colorName) {
      return;
    }
    if (!canCreateColorAttribute) {
      return;
    }

    const existingColor =
      colorOptionByNameKey.get(normalizeColorNameKey(colorName)) || null;
    if (existingColor) {
      applyColorSelection(targetIds, existingColor, options);
      return;
    }

    if (creatingColorItemId) {
      return;
    }

    setCreatingColorItemId(targetIds[0]);
    try {
      const createPayload =
        languageCode === 'ko'
          ? { nameKo: colorName }
          : languageCode === 'en'
            ? { nameEn: colorName }
            : { nameVi: colorName };
      const createdColor = await createColorAttribute(
        createPayload,
        { orgId: activeOrgId }
      );
      const normalizedCreatedColor = normalizeLocalizedColorOption(createdColor);
      setColorOptions((prev) => mergeColorOption(prev, normalizedCreatedColor));
      const applied = applyColorSelection(targetIds, normalizedCreatedColor, options);
      if (applied) {
        showNotification(orderPageText.colorCreatedSuccess, 'success');
      }
    } catch (error) {
      showNotification(explainUserNotice(error, error?.message || orderPageText.colorCreateError, languageCode), 'error');
    } finally {
      setCreatingColorItemId('');
    }
  };

  const handleColorChange = async (itemIdOrIds, value, options = {}) => {
    if (!value) {
      applyColorSelection(itemIdOrIds, null, options);
      return;
    }
    if (typeof value === 'string') {
      await handleCreateColorOption(itemIdOrIds, value, options);
      return;
    }
    if (value?.isCreateOption) {
      await handleCreateColorOption(
        itemIdOrIds,
        value.inputValue || value.name || '',
        options
      );
      return;
    }
    applyColorSelection(itemIdOrIds, value, options);
  };

  const handleGenderChange = (itemId, value, options = {}) => {
    const nextGender =
      typeof value === 'string' ? value : value?.code || value?.value || '';
    if (!GENDER_OPTIONS.includes(nextGender)) return;
    const previewItems = formData.items.map((item) =>
      item.id === itemId
        ? {
            ...item,
            gender: nextGender,
          }
        : item
    );
    if (hasDuplicateStyleColorGender(previewItems)) {
      showNotification(orderPageText.duplicateStyleColorGender, 'warning');
      return;
    }

    setFormData((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === itemId
          ? {
              ...item,
              gender: nextGender,
            }
          : item
      ),
    }));
    if (options.focusNext) {
      const targetItem = previewItems.find((item) => item.id === itemId) || null;
      const targetColorCode = getItemColorCode(targetItem);
      if (targetColorCode) {
        focusFirstSizeInput(itemId);
      } else {
        focusColorInput(itemId);
      }
    }
  };

  const handleSizeQuantityChange = (itemId, sizeKey, value) => {
    const normalizedSize = normalizeSizeKey(sizeKey, currentSizeSetCode);
    if (!normalizedSize) return;
    const normalizedValue = toNumericInputString(value);
    setFormData((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === itemId
          ? {
              ...item,
              gender: getSizeSetDefaultGender(currentSizeSetCode) || item.gender,
              sizeSetCode: currentSizeSetCode,
              sizeQuantities: {
                ...normalizeSizeQuantities(item.sizeQuantities, currentSizeSetCode),
                [normalizedSize]: normalizedValue,
              },
            }
          : item
      ),
    }));
  };
  const handleHorizontalSizeQuantityChange = (group, colorRow, genderCode, sizeKey, value) => {
    const normalizedGender = normalizeGenderCode(genderCode, '');
    const normalizedSize = normalizeSizeKey(sizeKey, currentSizeSetCode);
    if (!normalizedGender || !normalizedSize) return;
    const normalizedValue = toNumericInputString(value);

    const targetItemId = String(colorRow?.itemByGender?.[normalizedGender]?.id || '').trim();
    if (targetItemId) {
      setFormData((prev) => {
        const previewItems = (Array.isArray(prev.items) ? prev.items : []).map((item) => {
          const currentItemId = String(item?.id || '').trim();
          if (currentItemId !== targetItemId) return item;
          return {
            ...item,
            sizeSetCode: currentSizeSetCode,
            sizeQuantities: {
              ...normalizeSizeQuantities(item?.sizeQuantities, currentSizeSetCode),
              [normalizedSize]: normalizedValue,
            },
          };
        });
        return {
          ...prev,
          items: previewItems,
        };
      });
      return;
    }

    if (!normalizedValue) return;

    // A new visual row may refer to a style/color already elsewhere on screen.
    // Explain a conflicting gender instead of silently discarding every keypress.
    const reference = colorRow?.referenceItem || colorRow?.rows?.[0]?.item;
    const requestedKey = getStyleColorGenderKey(
      group?.styleId || reference?.styleId,
      getItemColorIdentity(reference),
      normalizedGender
    );
    if (requestedKey && formData.items.some(item =>
      getStyleColorGenderKey(getStyleIdentity(item), getItemColorIdentity(item), item.gender) === requestedKey
    )) {
      showNotification(orderPageText.duplicateStyleColorGender, 'warning');
      return;
    }

    const reusableZeroQuantityRow = (Array.isArray(colorRow?.rows) ? colorRow.rows : []).find(
      (row) =>
        !normalizeGenderCode(row?.item?.gender, '') &&
        !hasAnySizeQuantity(
          normalizeSizeQuantities(row?.item?.sizeQuantities, currentSizeSetCode),
          currentSizeSetCode
        )
    );
    const reusableZeroQuantityRowId = String(reusableZeroQuantityRow?.item?.id || '').trim();
    if (reusableZeroQuantityRowId) {
      setFormData((prev) => {
        const previewItems = (Array.isArray(prev.items) ? prev.items : []).map((item) => {
          const currentItemId = String(item?.id || '').trim();
          if (currentItemId !== reusableZeroQuantityRowId) return item;
          return {
            ...item,
            gender: normalizedGender,
            sizeSetCode: currentSizeSetCode,
            sizeQuantities: {
              ...normalizeSizeQuantities(item?.sizeQuantities, currentSizeSetCode),
              [normalizedSize]: normalizedValue,
            },
          };
        });
        if (hasDuplicateStyleColorGender(previewItems)) {
          return prev;
        }
        return {
          ...prev,
          items: previewItems,
        };
      });
      return;
    }

    const referenceItem = colorRow?.referenceItem || null;
    const nextStyleId = String(group?.styleId || referenceItem?.styleId || '').trim();
    const nextStyleName = String(group?.styleName || referenceItem?.styleName || '').trim();
    const nextStyleCode = String(group?.styleCode || referenceItem?.styleCode || '').trim();
    const nextStyleIdentity = nextStyleId || nextStyleName || nextStyleCode;
    if (!nextStyleIdentity) return;

    const colorId = toPositiveColorId(referenceItem?.colorId);
    const colorCode = normalizeColorCode(referenceItem?.colorCode || referenceItem?.color || '');
    const rawColorName = String(referenceItem?.colorName || '').trim();
    const fallbackColorName = String(colorRow?.colorDisplayName || '').trim();
    const colorName = rawColorName || (fallbackColorName === '-' ? '' : fallbackColorName);
    if (!colorId && !colorCode && !colorName) return;

    const sizeQuantities = createSizeQuantities(currentSizeSetCode);
    sizeQuantities[normalizedSize] = normalizedValue;
    const nextItem = {
      id: createId('item'),
      styleId: nextStyleId,
      styleName: nextStyleName,
      styleCode: nextStyleCode,
      colorId,
      colorCode,
      colorName,
      gender: normalizedGender,
      sizeSetCode: currentSizeSetCode,
      sizeQuantities,
    };
    const referenceItemId = String(referenceItem?.id || '').trim();
    const nextColorIdentity = getItemColorIdentity(nextItem);

    setFormData((prev) => {
      const currentItems = Array.isArray(prev.items) ? prev.items : [];
      const nextItems = [...currentItems];
      let insertIndex = -1;

      for (let index = 0; index < nextItems.length; index += 1) {
        const candidate = nextItems[index];
        const sameStyle = getStyleIdentity(candidate) === nextStyleIdentity;
        const sameColor = getItemColorIdentity(candidate) === nextColorIdentity;
        if (sameStyle && sameColor) {
          insertIndex = index + 1;
        }
      }

      if (insertIndex < 0 && referenceItemId) {
        const referenceIndex = nextItems.findIndex(
          (item) => String(item?.id || '').trim() === referenceItemId
        );
        if (referenceIndex >= 0) {
          insertIndex = referenceIndex + 1;
        }
      }
      if (insertIndex < 0) {
        insertIndex = nextItems.length;
      }

      nextItems.splice(insertIndex, 0, nextItem);
      if (hasDuplicateStyleColorGender(nextItems)) {
        return prev;
      }
      return {
        ...prev,
        items: nextItems,
      };
    });
  };
  const getHorizontalSizeInputValue = (colorRow, genderCode, sizeKey) => {
    const targetItem = colorRow?.itemByGender?.[genderCode] || null;
    const normalizedSize = normalizeSizeKey(sizeKey, currentSizeSetCode);
    if (!targetItem || !normalizedSize) return '';
    const normalizedSizeQuantities = normalizeSizeQuantities(
      targetItem.sizeQuantities,
      currentSizeSetCode
    );
    return getDisplayQuantityInputValue(normalizedSizeQuantities[normalizedSize]);
  };
  const handleLastSizeInputKeyDown = (event) => {
    if (keyboardAction(event,'lookup') !== 'next-field') return;
    if (!styleAddButtonRef.current) return;
    event.preventDefault();
    styleAddButtonRef.current.focus();
  };

  const getItemTotal = (item) =>
    sumSizeQuantities(item?.sizeQuantities, resolveItemSizeSetCode(item, currentSizeSetCode));

  const getOrderTotal = () =>
    formData.items.reduce((sum, item) => sum + getItemTotal(item), 0);
  const buildSanitizedOrderItems = useCallback((items = []) => {
    return (Array.isArray(items) ? items : [])
      .map((item) => {
        const itemSizeSetCode = resolveItemSizeSetCode(item, currentSizeSetCode);
        const itemSizeColumns = resolveSizeColumns(itemSizeSetCode);
        const normalizedSizeQuantities = normalizeSizeQuantities(
          item.sizeQuantities,
          itemSizeSetCode
        );
        const numericSizeQuantities = itemSizeColumns.reduce((acc, size) => {
          acc[size] = Number(normalizedSizeQuantities[size]) || 0;
          return acc;
        }, {});
        const totalQuantity = sumSizeQuantities(numericSizeQuantities, itemSizeSetCode);
        const safeColorCode = getItemColorCode(item);
        const colorOption = colorOptionByCode.get(safeColorCode) || null;
        const safeColorName = String(item.colorName || colorOption?.name || safeColorCode).trim();
        const safeColorId =
          Number.isFinite(Number(item.colorId)) && Number(item.colorId) > 0
            ? Number(item.colorId)
            : Number.isFinite(Number(colorOption?.id)) && Number(colorOption?.id) > 0
              ? Number(colorOption.id)
              : null;
        return {
          ...item,
          colorId: safeColorId,
          colorCode: safeColorCode,
          colorName: safeColorName,
          gender: usesGenderForSizeSet(itemSizeSetCode)
            ? GENDER_OPTIONS.includes(item.gender)
              ? item.gender
              : getSizeSetDefaultGender(itemSizeSetCode) || ''
            : getSizeSetDefaultGender(itemSizeSetCode) || 'U',
          sizeSetCode: itemSizeSetCode,
          sizeQuantities: numericSizeQuantities,
          totalQuantity,
        };
      })
      .filter((item) => item.totalQuantity > 0);
  }, [colorOptionByCode, currentSizeSetCode]);

  const validateOrder = () => {
    const resolvedSellerOrgId = toOrgId(fixedSellerOrg?.id ?? formData.sellerOrgId);
    const resolvedSellerOrgName = fixedSellerOrg?.name || formData.sellerOrgName;
    const partyValidationMessage = (() => {
      if (!formData.orderNumber.trim()) {
        return '';
      }
      if (!formData.buyerOrgName || !toOrgId(formData.buyerOrgId)) {
        return orderPartyText.selectBuyer;
      }
      if (!resolvedSellerOrgName || !resolvedSellerOrgId) {
        return orderPartyText.selectSeller;
      }
      if (!hasRelationshipPair(relationshipPairs, formData.buyerOrgId, resolvedSellerOrgId)) {
        return orderPartyText.linkedPairOnly;
      }
      return '';
    })();
    if (partyValidationMessage) {
      return partyValidationMessage;
    }
    if (!formData.orderNumber.trim()) {
      return orderPageText.validationOrderNumberRequired;
    }
    if (!formData.buyerOrgName || !toOrgId(formData.buyerOrgId)) {
      return orderPartyText.selectBuyer;
    }
    if (!resolvedSellerOrgName || !resolvedSellerOrgId) {
      return orderPartyText.selectSeller;
    }
    if (!hasRelationshipPair(relationshipPairs, formData.buyerOrgId, resolvedSellerOrgId)) {
      return orderPartyText.linkedPairOnly;
    }
    if (
      hasDuplicateOrderNumberByCustomer({
        orders,
        currentOrderId: isNewOrder ? '' : orderId || '',
        orderNumber: formData.orderNumber,
        buyerOrgId: formData.buyerOrgId,
        buyerOrgName: formData.buyerOrgName || formData.customerName,
        sellerOrgId: resolvedSellerOrgId,
        sellerOrgName: resolvedSellerOrgName,
      })
    ) {
      return orderPageText.validationDuplicateOrderNumber;
    }
    const sanitizedItems = buildSanitizedOrderItems(formData.items);
    if (!formData.items.length) {
      return orderPageText.validationAddStyle;
    }
    if (!sanitizedItems.length) {
      return orderPageText.validationEnterSizeQty;
    }
    for (const item of sanitizedItems) {
      if (!item.styleId) {
        return orderPageText.validationSelectAllStyles;
      }
      if (!getItemColorCode(item)) {
        return orderPageText.validationSelectAllColors;
      }
      if (!GENDER_OPTIONS.includes(item.gender)) {
        return orderPageText.validationSelectAllGenderCodes;
      }
      const totalQuantity = sumSizeQuantities(
        item.sizeQuantities,
        resolveItemSizeSetCode(item, currentSizeSetCode)
      );
      if (totalQuantity <= 0) {
        return orderPageText.validationEnterSizeQty;
      }
    }
    if (hasDuplicateStyleColorGender(sanitizedItems)) {
      return orderPageText.validationDuplicateOnce;
    }
    return null;
  };

  const handleSave = async () => {
    if (isSavingOrder || orderChangedElsewhere || reloadingOrder) return;
    if (isCurrentOrderModificationLocked) {
      showNotification(orderPageText.modificationLocked, 'warning');
      return;
    }
    if(uploadingInstructions)return;
    if (!hasUnsavedChanges) {
      showNotification(orderPageText.noChanges, 'info');
      return;
    }

    const errorMessage = validateOrder();
    if (errorMessage) {
      showNotification(errorMessage, 'error');
      return;
    }

    const sanitizedItems = buildSanitizedOrderItems(formData.items);

    const totalQuantity = sanitizedItems.reduce((sum, item) => sum + item.totalQuantity, 0);

    const payload = {
      ...formData,
      ...(instructionFiles.length?{instructionIds:instructionFiles.map(f=>f.id)}:{}),
      buyerOrgId: toOrgId(formData.buyerOrgId),
      buyerOrgName: formData.buyerOrgName,
      sellerOrgId: toOrgId(fixedSellerOrg?.id ?? formData.sellerOrgId),
      sellerOrgName: fixedSellerOrg?.name || formData.sellerOrgName,
      customerId: toOrgId(formData.buyerOrgId),
      customerName: formData.buyerOrgName,
      customer: formData.buyerOrgName,
      items: sanitizedItems,
      totalQuantity,
      updatedAt: new Date().toISOString(),
    };

    setIsSavingOrder(true);
    try {
      let createdOrder = null;
      if (!isNewOrder) {
        const existingOrder = orders.find((order) => order.id === orderId);
        if (!existingOrder) {
          showNotification(orderPageText.orderToEditNotFound, 'error');
          return;
        }
        payload.id = existingOrder.id;
        payload.expectedUpdatedAt = existingOrder.updatedAt;
        payload.createdAt = existingOrder.createdAt || payload.updatedAt;
        // Assignment card/plan sync (create/update/removal-with-guard) now
        // happens atomically inside PUT /orders/:orderId on the backend -
        // there is no separate board reconciliation call here anymore. The
        // old code re-fetched the board and pushed a second, independently
        // failable PUT /assignment-board-state, and swallowed that failure
        // silently, which let an order save "succeed" while board state
        // quietly diverged. See catch block below for how a blocked
        // removal (backend 409 with `issues`) now surfaces instead.
        const updated = await updateOrderToApi(existingOrder.id, payload, { orgId: activeOrgId });
        setOrders((prev) =>
          prev.map((order) => (order.id === existingOrder.id ? { ...order, ...updated } : order))
        );
        setFormData(normalizeOrderForm(updated));
      } else {
        payload.id = createId('order');
        payload.createdAt = payload.updatedAt;
        const created = await createOrderToApi(payload, { orgId: activeOrgId });
        createdOrder = created;
        setOrders((prev) => [created, ...prev]);
      }

      updateInstructions('files',[]);
      emitOrderDataChanged(createdOrder?.id || orderId);
      showNotification(orderPageText.orderSaved, 'success');
      if (isNewOrder && createdOrder?.id) {
        navigateToPath(`/order/${createdOrder.id}`, {
          label: buildOrderTabLabel(createdOrder, orderPageText.listTitle),
          closeTabId: '/order/new',
          skipUnsavedChangesCheck: true,
        });
      }
    } catch (error) {
      if(String(error?.message||'').startsWith('STALE_EDIT:')){
        warnOrderChanged();
        return;
      }
      const issueRows = extractOrderSaveIssueRows(error);
      if (issueRows.length > 0) {
        setSaveIssueRows(issueRows);
        setSaveIssueDialogOpen(true);
        showNotification(explainUserNotice(error, orderPageText.saveIssueDialogToast, languageCode), 'error');
      } else {
        showNotification(
          explainUserNotice(error, resolveOrderSaveErrorMessage(error, {
            languageCode,
            modificationLockedMessage: orderPageText.modificationLocked,
            duplicateOrderNumberMessage: orderPageText.validationDuplicateOrderNumber,
            fallbackMessage: orderPageText.saveErrorFallback,
          }), languageCode),
          'error'
        );
      }
    } finally {
      setIsSavingOrder(false);
    }
  };

  const listColumns = useListColumns(!isDetailMode && 'orders', {
    progress: 96, orderNumber: 120, buyer: 160, seller: 160, style: 180,
    totalQuantity: 96, orderValue: 144, dueDate: 120, productionProgress: 156,
  }, 'orderNumber', languageCode);

  if (!isDetailMode) {
    const canOpenInvoices = canAccessPath('/invoices',authState);
    return (
      <>
      {canManageInvoiceTargets && productionControl?.scope===productionScope && <OrderProductionDialog
        key={productionScope+':'+productionControl.order.dbId} order={productionControl.order} orgId={activeOrgId}
        languageCode={languageCode} onClose={()=>setProductionControl(null)}
        onSaved={()=>{
          setProductionControl(null);
          emitOrderDataChanged(productionControl.order.id);
          loadOrdersFromDb({forceRefresh:true});
          showNotification(({ko:'생산 상태를 변경했습니다.',en:'Production status updated.',vi:'Đã cập nhật trạng thái sản xuất.'})[languageCode],'success');
        }}/>}
      {invoiceOrderId&&canAccessPath('/invoices',authState)&&<OrderInvoicesDialog key={activeOrgId+':'+invoiceOrderId} orgId={activeOrgId} orderId={invoiceOrderId} languageCode={languageCode} canCreate={orders.some(order=>order.id===invoiceOrderId&&Number(order.sellerOrgId)===Number(activeOrgId)&&!order.invoiceManagementExcluded)} onCreate={path=>{setInvoiceOrderId(null);navigateToPath(path);}} onClose={()=>setInvoiceOrderId(null)}/>}
      <AppPageContainer
        title={orderPageText.listTitle}
        context={<OrderWorkflowInformationButton languageCode={languageCode} />}
        titleActions={(
          <Stack direction="row" spacing={1} alignItems="center">
          {canManageInvoiceTargets && <ManagementTargetSettingsButton key={activeOrgId} orgId={activeOrgId} languageCode={languageCode} kinds={['INVOICE','SHIPPING']} />}
          <Button variant="contained" startIcon={<AddIcon />} onClick={handleAdd}>
            {orderPageText.addOrder}
          </Button>
          </Stack>
        )}
        toolbar={(
          <SearchPanel
            onReset={() => {
              setSearchTerm('');
              setProgressFilter(initialChoice(ORDER_FILTER_INITIAL_ORDER));
              setPeriod(orderListPeriod());
            }}
            dates={showCompletionDates && (
              <DateRangeSelector
                languageCode={languageCode}
                startLabel={{ ko: '생산 완료일 시작', en: 'Completed from', vi: 'Hoàn thành từ' }[languageCode]}
                endLabel={{ ko: '생산 완료일 종료', en: 'Completed through', vi: 'Hoàn thành đến' }[languageCode]}
                startValue={period.from}
                endValue={period.to}
                onStartChange={from => setPeriod(current => ({ ...current, from }))}
                onEndChange={to => setPeriod(current => ({ ...current, to }))}
              />
            )}

            search={(
              <SearchInput
                value={searchTerm}
                placeholder={orderPartyText.searchPlaceholder}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            )}
            filters={(
              <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                <FormControl size="small" sx={{ width: { xs: '100%', sm: 180 }, flexShrink: 0 }}>
                  <InputLabel id="order-progress-filter-label">{ORDER_STATUS_TEXT.fieldLabel}</InputLabel>
                  <Select
                    labelId="order-progress-filter-label"
                    value={progressFilter}
                    label={ORDER_STATUS_TEXT.fieldLabel}
                    onChange={(event) => setProgressFilter(event.target.value)}
                  >
                    {orderProgressFilterOptions.map((option) => (
                      <MenuItem key={option.value} value={option.value}>
                        {option.label}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Stack>
            )}
          />
        )}
      >
        <Paper variant="outlined" sx={{ width: '100%', overflow: 'hidden' }}>
          <PageResultTable sx={{ width: '100%', overflowX: 'auto' }}>
            <Table data-table-kind="records" data-table-layout="fixed" stickyHeader size="small" sx={{ tableLayout: 'fixed', minWidth: listColumns.customized ? listColumns.width + 280 : 980, width: '100%' }}>
              <TableHead sx={{ backgroundColor: '#f5f5f5' }}>
                <TableRow>
                  {listColumns.cells({
                    progress: <TableCell sx={{ fontWeight: 'bold', width: ORDER_LIST_COLUMN_WIDTHS.progress }}>
                      {orderWorkflowInformation[languageCode]?.title || orderWorkflowInformation.en.title}
                    </TableCell>,
                    orderNumber: <TableCell
                      sx={{ fontWeight: 'bold', width: ORDER_LIST_COLUMN_WIDTHS.orderNumber }}
                    >
                      {orderPageText.orderNumber}
                    </TableCell>,
                    buyer: <TableCell sx={{ fontWeight: 'bold', width: ORDER_LIST_COLUMN_WIDTHS.buyer }}>
                      {orderPartyText.buyerWithType}
                    </TableCell>,
                    seller: <TableCell sx={{ fontWeight: 'bold', width: ORDER_LIST_COLUMN_WIDTHS.seller }}>
                      {orderPartyText.sellerWithType}
                    </TableCell>,
                    style: <TableCell sx={{ fontWeight: 'bold', width: ORDER_LIST_COLUMN_WIDTHS.style }}>
                      {orderPageText.styleColumn}
                    </TableCell>,
                    totalQuantity: <TableCell
                      sx={{
                        fontWeight: 'bold',
                        width: ORDER_LIST_COLUMN_WIDTHS.totalQuantity,
                        textAlign: 'right',
                      }}
                    >
                      {orderPageText.totalQuantity}
                    </TableCell>,
                    orderValue: <TableCell sx={{ fontWeight: 'bold', width: ORDER_LIST_COLUMN_WIDTHS.orderValue, textAlign: 'right' }}>
                      {orderPageText.orderValue}
                    </TableCell>,
                    dueDate: <TableCell sx={{ fontWeight: 'bold', width: ORDER_LIST_COLUMN_WIDTHS.dueDate }}>
                      {orderPageText.dueDate}
                    </TableCell>,
                    productionProgress: <TableCell sx={{ fontWeight: 'bold', width: ORDER_LIST_COLUMN_WIDTHS.productionProgress, textAlign: 'right' }}>
                      {orderPageText.productionProgress}
                    </TableCell>,
                  }, true)}
                  <TableActionsHeader languageCode={languageCode}
                    headerAction={listColumns.editor({
                      ...orderPageText, progress: (orderWorkflowInformation[languageCode] || orderWorkflowInformation.en).title,
                      buyer: orderPartyText.buyerWithType, seller: orderPartyText.sellerWithType, style: orderPageText.styleColumn,
                    })}
                    sx={{
                      fontWeight: 'bold',
                      width: ORDER_LIST_COLUMN_WIDTHS.actions,
                      textAlign: 'right',
                    }}
                  >
                    {orderPageText.actions}
                  </TableActionsHeader>
                </TableRow>
              </TableHead>
              <RecordInteractionScope>
                {!ordersLoaded ? (
                  <TableStatusRow colSpan={listColumns.count + 1} state="loading" />
                ) : queryFailed || filteredOrders.length === 0 ? (
                  <TableStatusRow colSpan={listColumns.count + 1} state={queryFailed ? 'error' : 'empty'} onRetry={() => loadOrdersFromDb({ forceRefresh: true })} />
                ) : (
                  filteredOrders.map((order) => {
                    const deletable = !order?.isModificationLocked && !order.hasProductionRecords && !order.hasAssignments;
                    const deleteDisabledReason = order.hasProductionRecords
                      ? orderPageText.deleteProductionBlocked
                      : order.hasAssignments ? orderPageText.deleteAssignmentBlocked : orderPageText.modificationLocked;
                    const canControlProduction=canManageInvoiceTargets && Number(order.sellerOrgId)===Number(activeOrgId) && !!order.dbId;
                    const progressStageLabel = getOrderWorkflowLabel(order.workflowStatus, languageCode);
                    const progressContent = <Box component="span" sx={{display:'inline-flex',justifyContent:'flex-end',alignItems:'baseline',columnGap:0.75,flexWrap:'wrap',verticalAlign:'middle'}}>
                      <Box component="span" sx={{whiteSpace:'nowrap',fontWeight:600}}>{order.productionProgressPercent == null
                        ? '—'
                        : `${formatNumericValue(Number(order.productionProgressPercent).toFixed(1))}%`}</Box>
                      <Typography component="span" variant="caption" color="text.secondary" sx={{whiteSpace:'nowrap'}}>
                        {order.producedQuantity == null
                          ? '—'
                          : `${Number(order.producedQuantity).toLocaleString('en-US')} / ${Number(order.totalQuantity || 0).toLocaleString('en-US')}`}
                      </Typography>
                    </Box>;
                    return (
                      <RecordRow openPresentation="page"
                        key={order.id}
                        hover
                          recordKey={order.id} onOpen={() => handleEdit(order)}
                        sx={{ cursor: 'pointer' }}
                      >
                        {listColumns.cells({
                          progress: <TableCell sx={ORDER_LIST_TEXT_ELLIPSIS_SX}>
                            <StatusLabel label={progressStageLabel} tone={ORDER_WORKFLOW_TONES[order.workflowStatus]} />
                            {order.invoiceManagementExcluded && order.workflowStatus === 'COMPLETED' && (
                              <Typography variant="caption" display="block" color="text.secondary" sx={{ whiteSpace: 'normal' }}>
                                {{ ko: '청구 제외', vi: 'Không lập hóa đơn', en: 'Billing excluded' }[languageCode] || 'Billing excluded'}
                              </Typography>
                            )}
                          </TableCell>,
                          orderNumber: <TableCell sx={ORDER_LIST_TEXT_ELLIPSIS_SX}><RecordText >{order.orderNumber}</RecordText>{order.managementNumber&&<Typography component="div" variant="caption" color="text.secondary">{order.managementNumber}</Typography>}</TableCell>,
                          buyer: <TableCell sx={ORDER_LIST_TEXT_ELLIPSIS_SX}>
                            {resolveCustomerDisplayName(
                              { name: order.buyerOrgName || order.customerName || order.customer, nameKo: order.buyerOrgNameKo, nameVi: order.buyerOrgNameVi },
                              languageCode
                            ) || '-'}
                          </TableCell>,
                          seller: <TableCell sx={ORDER_LIST_TEXT_ELLIPSIS_SX}>
                            {order.sellerOrgName || '-'}
                          </TableCell>,
                          style: <TableCell sx={ORDER_LIST_TEXT_ELLIPSIS_SX}>
                            {orderSearch.get(order).summary}
                          </TableCell>,
                          totalQuantity: <TableCell
                            sx={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}
                          >
                            {order.totalQuantity != null ? order.totalQuantity.toLocaleString('en-US') : '-'}
                          </TableCell>,
                          orderValue: <TableCell sx={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                            {order.currentOrderValue?.status === 'AVAILABLE' ? (
                              <Button
                                variant="text"
                                size="small"
                                onClick={(event) => { event.stopPropagation(); setOrderValueDetailId(order.id); }}
                                onDoubleClick={(event) => event.stopPropagation()}
                                sx={{ minWidth: 0, p: 0.25, fontWeight: 700, whiteSpace: 'nowrap' }}
                              >
                                {formatOrderValue(order.currentOrderValue.amount, order.currentOrderValue.currencyCode)}
                              </Button>
                            ) : (
                              <Chip
                                size="small"
                                color="warning"
                                variant="outlined"
                                label={orderPageText.missingSalesPrice}
                                onClick={(event) => { event.stopPropagation(); setOrderValueDetailId(order.id); }}
                                onDoubleClick={(event) => event.stopPropagation()}
                              />
                            )}
                          </TableCell>,
                          dueDate: <TableCell sx={ORDER_LIST_TEXT_ELLIPSIS_SX}>
                            {order.dueDate || '-'}
                          </TableCell>,
                          productionProgress: <TableCell sx={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                            {canControlProduction ? (
                              <Box component="button" type="button"
                                title={`${languageCode==='ko'?'생산 관리':languageCode==='vi'?'Quản lý sản xuất':'Production'} · ${order.orderNumber}`}
                                aria-haspopup="dialog"
                                sx={{cursor:'pointer',background:'none',border:0,p:0,font:'inherit',color:'primary.main',textAlign:'right','&:hover':{textDecoration:'underline'}}}
                                onDoubleClick={event=>event.stopPropagation()}
                                onClick={event=>{event.stopPropagation();setProductionControl({scope:productionScope,order});}}>
                                {progressContent}
                              </Box>
                            ) : <span>{progressContent}</span>}
                          </TableCell>,
                        })}
                        <TableActionsCell languageCode={languageCode} data-table-actions sx={{ textAlign: 'right',whiteSpace:'nowrap' }}>
                          {authState.activeOrgType==='MANUFACTURER'&&['ADMIN','OPERATOR','ACCOUNTANT'].includes(activeProfile?.orgRole)&&Number(order.sellerOrgId)===Number(activeOrgId)&&<Tooltip title={(orderShipmentText[languageCode]||orderShipmentText.en).title}><span><IconButton size="small" aria-label={(orderShipmentText[languageCode]||orderShipmentText.en).title} disabled={Boolean(order.shippingManagementExcluded)} sx={{'&.Mui-disabled':{filter:'grayscale(1)',opacity:0.38}}} onClick={event=>{event.stopPropagation();navigateToPath('/shipment-management?orderId='+order.dbId);}}><span aria-hidden="true">📦</span></IconButton></span></Tooltip>}
                          <OrderInvoiceAction order={order} orgId={activeOrgId} canAccess={canOpenInvoices} languageCode={languageCode} onView={id=>setInvoiceOrderId(id)} onCreate={navigateToPath}/>
                          <DeleteActionButton
                            disabled={!deletable}
                            title={deletable ? orderPageText.deleteOrder : deleteDisabledReason}
                            stopPropagation
                            onClick={() => {
                              handleDeleteOrder(order);
                            }}
                          />
                        </TableActionsCell>
                      </RecordRow>
                    );
                  })
                )}
              </RecordInteractionScope>
            </Table>
          </PageResultTable>
        </Paper>
      </AppPageContainer>
      <Dialog open={Boolean(orderValueDetail)} onClose={() => setOrderValueDetailId(null)} maxWidth="md" fullWidth>
        <DialogTitle>
          {orderValueDetailText.title}
          {orderValueDetail?.orderNumber ? ` · ${orderValueDetail.orderNumber}` : ''}
        </DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {orderValueDetail?.currentOrderValue?.source==='ISSUED_INVOICE'
              ? `${ISSUED_ORDER_VALUE_TEXT[languageCode]||ISSUED_ORDER_VALUE_TEXT.en}${orderValueDetail.currentOrderValue.invoiceNumber?` (${orderValueDetail.currentOrderValue.invoiceNumber})`:''}`
              :orderValueDetailText.description}
          </Typography>
          {orderValueDetail?.currentOrderValue?.source!=='ISSUED_INVOICE'&&<Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 2 }}>
            {orderValueDetailText.currentPriceNotice}
          </Typography>}
          {orderValueDetail?.currentOrderValue?.pricingBasis && (
            <Stack direction="row" spacing={1} sx={{ mb: 2, alignItems: 'center', flexWrap: 'wrap' }}>
              <Chip
                size="small"
                label={`${orderValueDetailText.basis}: ${orderValueDetail.currentOrderValue.pricingBasis === 'MANUFACTURING_SERVICE_PRICE' ? 'CMT' : 'FP'}`}
              />
              {orderValueDetail.currentOrderValue.currencyCode && (
                <Chip size="small" variant="outlined" label={orderValueDetail.currentOrderValue.currencyCode} />
              )}
            </Stack>
          )}
          {orderValueDetail?.currentOrderValue?.hasMultipleScopes && (
            <Alert severity="info" sx={{ mb: 2 }}>{orderValueDetailText.multipleScopes}</Alert>
          )}
          <TableContainer>
            <Table data-table-kind="summary" size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{orderValueDetailText.style}</TableCell>
                  <TableCell align="right">{orderValueDetailText.quantity}</TableCell>
                  <TableCell align="right">{orderValueDetailText.tier}</TableCell>
                  <TableCell align="right">{orderValueDetailText.unitPrice}</TableCell>
                  <TableCell align="right">{orderValueDetailText.amount}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(orderValueDetail?.currentOrderValue?.lines || []).map((line) => (
                  <TableRow key={line.key||line.styleId}>
                    <TableCell>
                      {formatOrderValueStyle(line)}
                    </TableCell>
                    <TableCell align="right">{Number(line.quantity || 0).toLocaleString('en-US')}</TableCell>
                    <TableCell align="right">{line.bucketQuantity == null ? '-' : Number(line.bucketQuantity).toLocaleString('en-US')}</TableCell>
                    <TableCell align="right">
                      {line.unitPrice == null
                        ? <Chip size="small" color="warning" variant="outlined" label={orderValueDetailText.missing} />
                        : formatOrderValue(line.unitPrice, orderValueDetail.currentOrderValue.currencyCode)}
                    </TableCell>
                    <TableCell align="right">
                      {line.amount == null ? '-' : formatOrderValue(line.amount, orderValueDetail.currentOrderValue.currencyCode)}
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell sx={{ fontWeight: 700 }}>{orderValueDetailText.total}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>
                    {(orderValueDetail?.currentOrderValue?.lines || [])
                      .reduce((sum, line) => sum + Number(line.quantity || 0), 0)
                      .toLocaleString('en-US')}
                  </TableCell>
                  <TableCell colSpan={2} />
                  <TableCell align="right" sx={{ fontWeight: 700 }}>
                    {orderValueDetail?.currentOrderValue?.status === 'AVAILABLE'
                      ? formatOrderValue(orderValueDetail.currentOrderValue.amount, orderValueDetail.currentOrderValue.currencyCode)
                      : orderValueDetailText.missing}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </TableContainer>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOrderValueDetailId(null)}>{orderValueDetailText.close}</Button>
        </DialogActions>
      </Dialog>
      <Dialog open={saveIssueDialogOpen} onClose={() => setSaveIssueDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>
          {orderPageText.saveIssueDialogTitle}
          {saveIssueRows.length > 0 && (
            <Chip size="small" color="error" label={saveIssueRows.length} sx={{ ml: 1 }} />
          )}
        </DialogTitle>
        <DialogContent dividers>

          <TableContainer sx={{ maxHeight: 420 }}>
            <Table data-table-kind="summary" size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{orderPageText.saveIssueLocation}</TableCell>
                  <TableCell>{orderPageText.saveIssueReason}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {saveIssueRows.map((issue) => (
                  <TableRow key={issue.key}>
                    <TableCell sx={{ whiteSpace: 'nowrap', verticalAlign: 'top' }}>{issue.location}</TableCell>
                    <TableCell>{issue.detail}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSaveIssueDialogOpen(false)}>{orderPageText.dialogClose}</Button>
        </DialogActions>
      </Dialog>
      </>
    );
  }

  if(!isNewOrder&&(!ordersLoaded||loadedOrderScope!==requestedOrderScope))return <AppPageContainer title={orderPageText.listTitle}>{queryFailed?<Alert severity="error" action={<Button onClick={()=>loadOrdersFromDb({forceRefresh:true})}>{(orderShipmentText[languageCode]||orderShipmentText.en).retry}</Button>}>{orderPageText.ordersLoadError}</Alert>:<CircularProgress/>}</AppPageContainer>;
  return (
    <>
    <GlobalStyles styles={{
      '::view-transition-old(order-gender-table), ::view-transition-new(order-gender-table)': {
        animationDuration: '280ms',
        animationTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      '@media (prefers-reduced-motion: reduce)': {
        '::view-transition-old(order-gender-table), ::view-transition-new(order-gender-table)': {
          animationDuration: '0ms',
        },
      },
    }} />
    <AppPageContainer
      title={
        isNewOrder
          ? getUiMessage('orderDetail.newTitle', 'New Order', languageCode)
          : getUiMessage('orderDetail.editTitle', 'Edit Order', languageCode)
      }
      titleActions={(
        <Stack
          direction="row"
          spacing={1}
          sx={{ alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap' }}
        >

          {!isNewOrder&&currentDetailOrder&&authState.activeOrgType==='MANUFACTURER'&&['ADMIN','OPERATOR','ACCOUNTANT'].includes(activeProfile?.orgRole)&&Number(currentDetailOrder.sellerOrgId)===Number(activeOrgId)&&<Button variant="outlined" disabled={isSavingOrder||hasFormChanges} onClick={()=>navigateToPath('/order/'+currentDetailOrder.dbId+'/shipment-status')}>{(orderShipmentText[languageCode]||orderShipmentText.en).summary}</Button>}
          {!isNewOrder && currentDetailOrder && Number(currentDetailOrder.sellerOrgId)===Number(activeOrgId) && canAccessPath('/invoices',authState) && <Button variant="outlined" disabled={isSavingOrder||orderChangedElsewhere||reloadingOrder||hasFormChanges} onClick={()=>navigateToPath('/invoices/new/order/'+encodeURIComponent(currentDetailOrder.id))}>{languageCode==='ko'?'청구서 작성':languageCode==='vi'?'Lập hóa đơn':'Create invoice'}</Button>}
          {orderChangedElsewhere&&<Button onClick={reloadLatestOrder} disabled={isSavingOrder||reloadingOrder}>{orderRefreshText[1]}</Button>}
          <SaveButton
            onClick={handleSave}
            disabled={
              isSavingOrder || orderChangedElsewhere || reloadingOrder || uploadingInstructions || !hasUnsavedChanges || isCurrentOrderModificationLocked
            }
            loading={isSavingOrder}
          />
        </Stack>
      )}
    >
      <OrderInstructions key={instructionScope} orgId={activeOrgId} order={currentDetailOrder?.dbId} revision={currentDetailOrder?.updatedAt}
        languageCode={languageCode} disabled={isCurrentOrderModificationLocked||isSavingOrder||orderChangedElsewhere||reloadingOrder}
        uploading={uploadingInstructions} setUploading={value=>updateInstructions('uploading',value)}
        files={instructionFiles} setFiles={value=>updateInstructions('files',value)}
        form={formData} setForm={setFormData} buyers={buyerOptions} selectBuyer={handleBuyerChange}
        options={{styles:availableStyleOptions,colors:normalizedColorOptions,sizes:currentSizeColumns,genders:currentHorizontalGenderCodes,create:()=>createOrderItem(currentSizeSetCode)}}/>
      <Box
        sx={{
          display: 'none',
          justifyContent: 'space-between',
          alignItems: { xs: 'stretch', md: 'center' },
          flexDirection: { xs: 'column', md: 'row' },
          gap: 2,
          mb: 2,
        }}
      >
        <Box
          sx={{
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            flexWrap: 'wrap',
          }}
        >
          <Typography variant="h6" sx={{ mr: 0.5 }}>
            {isNewOrder
              ? getUiMessage('orderDetail.newTitle', 'New Order', languageCode)
              : getUiMessage('orderDetail.editTitle', 'Edit Order', languageCode)}
          </Typography>
        </Box>
        <Stack spacing={0.75} alignItems={{ xs: 'stretch', md: 'flex-end' }}>
          <Stack
            direction="row"
            spacing={1}
            alignItems="center"
            justifyContent={{ xs: 'flex-end', md: 'flex-end' }}
          >
            {!isNewOrder && <Button onClick={async () => {
              try {
                const result = await requestJSON(`/orders/${encodeURIComponent(orderId)}/quantity-changes${buildQueryString({ orgId: activeOrgId })}`, { skipCache: true });
                await pageDialogs.alert(result.rows.length ? result.rows.map(row => formatQuantityReview(row, languageCode)).join('\n\n')
                  : languageCode === 'ko' ? '감량 이력이 없습니다.' : languageCode === 'vi' ? 'Chưa có lịch sử giảm.' : 'No reduction history.');
              } catch (error) { showNotification(explainUserNotice(error, error.message, languageCode), 'error'); }
            }}>{languageCode === 'ko' ? '감량 이력' : languageCode === 'vi' ? 'Lịch sử giảm' : 'Reduction history'}</Button>}

            <SaveButton
              onClick={handleSave}
              disabled={
                isSavingOrder || orderChangedElsewhere || reloadingOrder || uploadingInstructions || !hasUnsavedChanges || isCurrentOrderModificationLocked
              }
              loading={isSavingOrder}
            />
          </Stack>
        </Stack>
      </Box>

      {!loadingParties && (buyerOptions.length === 0 || sellerOptions.length === 0) && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {localWarning('parties',languageCode)} {[buyerOptions.length===0?localWarning('buyer',languageCode):'',sellerOptions.length===0?localWarning('seller',languageCode):''].filter(Boolean).join(' / ')}
        </Alert>
      )}

      <Box sx={{ minWidth: 0 }}>
        <Box sx={{ minWidth: 0 }}>
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              gridTemplateColumns: {
                xs: '1fr',
                md: 'repeat(2, minmax(0, 1fr))',
                lg: 'minmax(160px, 0.85fr) minmax(220px, 1.15fr) minmax(220px, 1.15fr) minmax(150px, 0.75fr) minmax(180px, 0.9fr) auto',
              },
              alignItems: 'start',
            }}
          >
            <TextField
              name="orderNumber"
              helperText={currentDetailOrder?.managementNumber}
              label={orderPageText.orderNumber}
              value={formData.orderNumber}
              onChange={handleInputChange}
              fullWidth
            />
            <Box sx={{ minWidth: 0 }}>
              <Autocomplete
                options={buyerOptions}
                languageCode={languageCode}
                renderLookupDetails={(option) => (
                  <RecordDetails fields={[
                    { key: 'code', label: languageCode === 'ko' ? '코드' : languageCode === 'vi' ? 'Mã' : 'Code', value: option.code },
                    { key: 'name', label: orderPartyText.buyerWithType, value: resolveCustomerDisplayName(option, languageCode) || option.name },
                  ]} />
                )}
                value={buyerValue}
                onChange={handleBuyerChange}
                getOptionLabel={(option) => resolveCustomerDisplayName(option, languageCode) || option?.name || ''}
                isOptionEqualToValue={(option, value) => option?.id === value?.id}
                loading={loadingParties}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    {...{
                      label: orderPartyText.buyerWithType,
                      placeholder: loadingParties
                        ? orderPartyText.loadingPlaceholder
                        : orderPartyText.selectBuyer,
                    }}
                    fullWidth
                  />
                )}
              />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Autocomplete
                options={sellerOptions}
                value={sellerValue}
                onChange={handleSellerChange}
                disabled={loadingParties || isSellerLocked}
                getOptionLabel={(option) => resolveCustomerDisplayName(option, languageCode) || option?.name || ''}
                isOptionEqualToValue={(option, value) => option?.id === value?.id}
                loading={loadingParties}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    {...{
                      label: orderPartyText.sellerWithType,
                      placeholder: loadingParties
                        ? orderPartyText.loadingPlaceholder
                        : orderPartyText.selectSeller,
                    }}
                    fullWidth
                  />
                )}
              />
            </Box>
            <LocalizedDateField
              name="dueDate"
              label={orderPageText.dueDate}
              type="date"
              value={formData.dueDate}
              onChange={handleInputChange}
              fullWidth
              InputLabelProps={{ shrink: true }}
            />
            <FormControl fullWidth>
              <InputLabel id="order-size-set-label">{orderPageText.sizeSet}</InputLabel>
              <Select
                labelId="order-size-set-label"
                value={currentSizeSetCode}
                label={orderPageText.sizeSet}
                onChange={handleOrderSizeSetChange}
              >
                {sizeSetOptions.map((option) => (
                  <MenuItem key={option.code} value={option.code}>
                    {option.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: { xs: 'flex-start', md: 'flex-end' },
                gridColumn: { xs: '1', md: 'span 2', lg: '6' },
              }}
            >
              <ToggleButtonGroup data-focus-next="group"
                size="small"
                exclusive
                value={detailViewMode}
                onChange={handleDetailViewModeChange}
                aria-label="order-detail-view-mode"
              >
                <ToggleButton value={ORDER_DETAIL_VIEW_MODES.HORIZONTAL}>
                  {orderPageText.detailViewModeHorizontal}
                </ToggleButton>
                <ToggleButton value={ORDER_DETAIL_VIEW_MODES.VERTICAL}>
                  {orderPageText.detailViewModeVertical}
                </ToggleButton>
              </ToggleButtonGroup>
            </Box>
          </Box>

          <Box sx={{ mt: 'var(--ui-section-gap, 20px)' }} />

          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>
              {orderPageText.styleSection}
            </Typography>
            <Stack direction="row" spacing={1} justifyContent="flex-end">
              <Button
                ref={styleAddButtonRef}
                variant="outlined"
                startIcon={<AddIcon />}
                onClick={handleAddItem}
              >
                {orderPageText.styleAdd}
              </Button>
            </Stack>
          </Box>

          <Box
            component="fieldset"
            disabled={isCurrentOrderModificationLocked}
            sx={{ border: 0, m: 0, p: 0, minWidth: 0 }}
          >

          <DndContext sensors={orderDragSensors} collisionDetection={closestCenter} onDragEnd={handleOrderDragEnd}>
          <Paper variant="outlined" sx={{ mb: 2 }}>
            <OrderQuantityStyles/>
            <OrderItemsTableContainer doubleHeader={detailViewMode === ORDER_DETAIL_VIEW_MODES.HORIZONTAL}
              sx={{
                width: '100%',
                overflowX:
                  detailViewMode === ORDER_DETAIL_VIEW_MODES.HORIZONTAL ? 'auto' : 'hidden',
              }}
            >
              {detailViewMode === ORDER_DETAIL_VIEW_MODES.VERTICAL ? (
                <Table data-table-kind="matrix" data-table-layout="wide"
                size="small"
                sx={{
                  width: '100%',
                  tableLayout: 'fixed',
                }}
              >
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 'bold', width: currentSizeSetUsesGender ? '33%' : '38%' }}>{orderPageText.detailStyleNameCode}</TableCell>
                  <TableCell sx={{ fontWeight: 'bold', width: '10%' }}>{orderPageText.color}</TableCell>
                  {currentSizeSetUsesGender && (
                    <TableCell sx={{ fontWeight: 'bold', width: '7%' }}>{orderPageText.gender}</TableCell>
                  )}
                  {currentSizeColumns.map((size) => (
                    <TableCell
                      key={size}
                      sx={{
                        fontWeight: 'bold',
                        width: currentSizeColumnWidth,
                        textAlign: 'center',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {getSizeColumnHeaderLabel(size)}
                    </TableCell>
                  ))}
                  <TableCell sx={{ fontWeight: 'bold', width: '8%', textAlign: 'right' }}>{orderPageText.total}</TableCell>
                  <TableCell sx={{ fontWeight: 'bold', width: '8%', textAlign: 'right' }}>{orderPageText.styleSubtotal}</TableCell>
                  <TableActionsHeader languageCode={languageCode} sx={{ fontWeight: 'bold', width: '4%', textAlign: 'right' }}>{getRowActionsLabel(languageCode)}</TableActionsHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {groupedStyleItems.map((group, groupIndex) => {
                  const groupPastelStyle = getStyleGroupPastelStyle(groupIndex);
                  const groupSubtotalQuantity = (Array.isArray(group.rows) ? group.rows : []).reduce(
                    (sum, row) => sum + getItemTotal(row?.item),
                    0
                  );
                  return group.rows.map(({ item, isColorFirstRow, colorRowSpan, colorRowItemIds }, rowIndex) => {
                    const itemTotal = getItemTotal(item);
                    const groupStyleOption =
                      availableStyleOptions.find((option) => option.id === group.styleId) ||
                      (group.styleName
                        ? {
                            id: group.styleId || `group-${group.key}`,
                            name: group.styleName,
                            code: group.styleCode || '',
                            customer: selectedBuyerName,
                          }
                        : null);
                    const itemSizeSetCode = resolveItemSizeSetCode(item, currentSizeSetCode);
                    const normalizedSizeQuantities = normalizeSizeQuantities(
                      item.sizeQuantities,
                      itemSizeSetCode
                    );
                    const isFirstRow = rowIndex === 0;
                    const rowStyleIdentity = getStyleIdentity(item);
                    const rowColorGroupKey = getResolvedColorGroupKey(item);
                    const selectedColorOption = getSelectedColorOption(item);
                    const selectedGenderOption = getSelectedGenderOption(item);
                    const colorTargetIds =
                      Array.isArray(colorRowItemIds) && colorRowItemIds.length > 0
                        ? colorRowItemIds
                        : [item.id];
                    const disabledGenderSet = new Set(
                      formData.items
                        .filter(
                          (other) =>
                            other.id !== item.id &&
                            getStyleIdentity(other) === rowStyleIdentity &&
                            getResolvedColorGroupKey(other) === rowColorGroupKey
                        )
                        .map((other) => normalizeGenderCode(other.gender, ''))
                        .filter(Boolean)
                    );

                    return (
                      <OrderColorDropRow dragId={`vertical:${item.id}`} dragData={{styleKey:group.key,ids:colorRowItemIds.length ? colorRowItemIds : group.rows.find(row => row.isColorFirstRow && getResolvedColorGroupKey(row.item) === getResolvedColorGroupKey(item))?.colorRowItemIds || [item.id]}} dragDisabled={isCurrentOrderModificationLocked || isSavingOrder}
                        key={item.id}
                        data-order-style-item-row="true"
                        onFocusCapture={event => {if (!event.target.closest('[data-order-color-drag]')) handleItemRowFocusCapture(item.id);}}
                        onBlurCapture={(event) => handleItemRowBlurCapture(item.id, event)}
                        sx={{
                          '--table-row-background': groupPastelStyle.background,
                          '& > td': {
                            backgroundColor: groupPastelStyle.background,
                            borderBottomColor: groupPastelStyle.border,
                          },
                          '& > td:first-of-type': {
                            borderLeft: `4px solid ${groupPastelStyle.accent}`,
                          },
                        }}
                      >
                        {isFirstRow && (
                          <TableCell
                            rowSpan={group.rows.length}
                            sx={{
                              verticalAlign: 'top',
                              pt: 1,
                              backgroundColor: `${groupPastelStyle.background} !important`,
                              borderBottomColor: `${groupPastelStyle.border} !important`,
                            }}
                          >
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0, '& > .MuiAutocomplete-root': { flex: 1, minWidth: 0 } }}>
                              <OrderColorDragHandle id={`style:${group.key}`} data={{kind:'style',styleKey:group.key}} disabled={isCurrentOrderModificationLocked || isSavingOrder} label={orderDragLabel.style}/>
                              <SearchableSelect
                                options={availableStyleOptions}
                                filterOptions={filterStyleAutocompleteOptions}
                                value={groupStyleOption}
                                disabled={!hasSelectedBuyer}
                                onChange={(event, newValue, reason) => {
                                  const focusItemId = group.rows[0]?.item?.id || '';
                                  const shouldFocusNext =
                                    shouldAdvanceAfterAutocompleteSelection(event, reason) ||
                                    pendingStyleAdvanceFocusItemIdRef.current === focusItemId;
                                  handleStyleChange(group.rowItemIds, newValue, {
                                    focusNext: shouldFocusNext,
                                    focusItemId,
                                  });
                                  if (pendingStyleAdvanceFocusItemIdRef.current === focusItemId) {
                                    pendingStyleAdvanceFocusItemIdRef.current = '';
                                  }
                                }}
                                getOptionLabel={(option) => option?.name || ''}
                                isOptionEqualToValue={(option, value) => option?.id === value?.id}
                                autoHighlight
                                textFieldProps={{
                                  size: 'small',
                                  placeholder: orderPageText.styleSearchPlaceholder,
                                  inputProps: {
                                    onKeyDown: (event) => {
                                      if (
                                        event.nativeEvent?.isComposing ||
                                        event.ctrlKey ||
                                        event.altKey ||
                                        event.metaKey
                                      ) {
                                        return;
                                      }
                                      if (
                                        ['confirm','next-field'].includes(keyboardAction(event,'lookup'))
                                      ) {
                                        const focusItemId = group.rows[0]?.item?.id || '';
                                        pendingStyleAdvanceFocusItemIdRef.current = focusItemId;
                                        window.requestAnimationFrame(() => {
                                          if (
                                            pendingStyleAdvanceFocusItemIdRef.current === focusItemId
                                          ) {
                                            pendingStyleAdvanceFocusItemIdRef.current = '';
                                          }
                                        });
                                      }
                                    },
                                  },
                                  inputRef: (node) =>
                                    setInputElementInMap(
                                      styleInputRefs,
                                      group.rows[0]?.item?.id || '',
                                      node
                                    ),
                                }}
                                noOptionsText={
                                  hasSelectedBuyer
                                    ? orderPageText.noRegisteredStyles
                                    : orderPartyText.selectBuyerFirst
                                }
                              />
                            </Box>
                          </TableCell>
                        )}
                        {isColorFirstRow && (
                          <TableCell
                            rowSpan={colorRowSpan || 1}
                            sx={{
                              verticalAlign: 'top',
                              pt: 1,
                              backgroundColor: `${groupPastelStyle.background} !important`,
                              borderBottomColor: `${groupPastelStyle.border} !important`,
                            }}
                          >
                            <FormControl fullWidth size="small" sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.5, '& > .MuiAutocomplete-root': { flex: 1, minWidth: 0 } }}>
                              <OrderColorDragHandle id={`color:${item.id}`} data={{kind:'color',styleKey:group.key,ids:colorRowItemIds}} disabled={isCurrentOrderModificationLocked || isSavingOrder} label={orderDragLabel.color}/>
                              <SearchableSelect
                                options={normalizedColorOptions}
                                value={selectedColorOption}
                                disabled={!rowStyleIdentity || creatingColorItemId === item.id}
                                loading={creatingColorItemId === item.id}
                                onChange={(event, newValue, reason) => {
                                  void handleColorChange(colorTargetIds, newValue, {
                                    focusNext: shouldAdvanceAfterAutocompleteSelection(event, reason),
                                    focusItemId: item.id,
                                  });
                                }}
                                filterOptions={filterColorAutocompleteOptions}
                                getOptionLabel={(option) => {
                                  if (typeof option === 'string') return option;
                                  if (option?.isCreateOption) {
                                    return option.inputValue || option.name || '';
                                  }
                                  return option?.displayName || option?.name || option?.code || '';
                                }}
                                isOptionEqualToValue={(option, value) => {
                                  const optionId = toPositiveColorId(option?.id);
                                  const valueId = toPositiveColorId(value?.id);
                                  if (optionId && valueId) {
                                    return optionId === valueId;
                                  }
                                  return normalizeColorCode(option?.code) === normalizeColorCode(value?.code);
                                }}
                                renderOption={(props, option) => (
                                  <li {...props}>
                                    {option?.isCreateOption
                                      ? `${orderPageText.addNewColorPrefix} ${option.inputValue || option.name || ''}`
                                      : option?.displayName || option?.name || option?.code || ''}
                                  </li>
                                )}
                                autoHighlight
                                selectOnFocus
                                clearOnBlur
                                handleHomeEndKeys
                                noOptionsText={
                                  canCreateColorAttribute
                                    ? orderPageText.colorCreateHint
                                    : orderPageText.noRegisteredColors
                                }
                                textFieldProps={{
                                  size: 'small',
                                  placeholder: canCreateColorAttribute
                                    ? orderPageText.colorSearchOrCreate
                                    : orderPageText.colorSearch,
                                  inputRef: (node) =>
                                    setInputElementInMap(colorInputRefs, item.id, node),
                                }}
                              />
                            </FormControl>
                          </TableCell>
                        )}
                        {currentSizeSetUsesGender && (
                          <TableCell>
                            <FormControl fullWidth size="small">
                              <SearchableSelect
                                options={genderSelectOptions}
                                value={selectedGenderOption}
                                onChange={(event, newValue, reason) =>
                                  handleGenderChange(item.id, newValue, {
                                    focusNext: shouldAdvanceAfterAutocompleteSelection(event, reason),
                                  })
                                }
                                getOptionLabel={(option) => option?.label || option?.code || ''}
                                isOptionEqualToValue={(option, value) => option?.code === value?.code}
                                getOptionDisabled={(option) =>
                                  Boolean(rowStyleIdentity) &&
                                  Boolean(rowColorGroupKey) &&
                                  disabledGenderSet.has(option?.code)
                                }
                                autoHighlight
                                disabled={!rowStyleIdentity}
                                noOptionsText={orderPageText.noSelectableGender}
                                textFieldProps={{
                                  size: 'small',
                                  placeholder: orderPageText.selectGender,
                                  inputRef: (node) =>
                                    setInputElementInMap(genderInputRefs, item.id, node),
                                }}
                              />
                            </FormControl>
                          </TableCell>
                        )}
                        {currentSizeColumns.map((size) => {
                          const sizeValue = getDisplayQuantityInputValue(
                            normalizedSizeQuantities[size]
                          );
                          return (
                            <TableCell key={`${item.id}-${size}`} sx={{ textAlign: 'center', px: 0.25 }}>
                              <OrderQuantity value={sizeValue}
                                change={value=>handleSizeQuantityChange(item.id,size,value)}
                                keyDown={size===currentLastSizeColumn?handleLastSizeInputKeyDown:undefined}
                                inputRefs={sizeInputRefs} inputRefKey={`${item.id}::${size}`}
                              />
                            </TableCell>
                          );
                        })}
                        <TableCell
                          sx={{
                            textAlign: 'right',
                            fontWeight: 600,
                            color: getQuantityTextColor(itemTotal),
                          }}
                        >
                          {formatQuantityDisplay(itemTotal)}
                        </TableCell>
                        <TableCell
                          sx={{
                            textAlign: 'right',
                            fontWeight: isFirstRow ? 700 : 400,
                            fontVariantNumeric: 'tabular-nums',
                            color: isFirstRow
                              ? getQuantityTextColor(groupSubtotalQuantity)
                              : 'text.secondary',
                          }}
                        >
                          {isFirstRow ? formatQuantityDisplay(groupSubtotalQuantity) : ''}
                        </TableCell>
                        <TableActionsCell languageCode={languageCode} sx={{ textAlign: 'right' }}>
                          <DeleteActionButton size="small" onClick={() => handleRemoveItem(item.id)} />
                        </TableActionsCell>
                      </OrderColorDropRow>
                    );
                  });
                })}
              </TableBody>
            </Table>
              ) : (
                <Table data-table-kind="matrix" data-table-layout="wide"
                  size="small"
                  sx={{
                    viewTransitionName: 'order-gender-table',
                    minWidth: currentSizeSetUsesGender
                      ? Math.max(924, 564 + visibleHorizontalQuantityColumnCount * 72)
                      : Math.max(1124, 564 + currentSizeColumns.length * 72),
                    tableLayout: 'fixed',
                  }}
                >
                  <TableHead>
                    <TableRow>
                      <TableCell
                        rowSpan={2}
                        sx={{
                          fontWeight: 'bold',
                          width: ORDER_DETAIL_HORIZONTAL_STYLE_COLUMN_WIDTH,
                          minWidth: ORDER_DETAIL_HORIZONTAL_STYLE_COLUMN_WIDTH,
                        }}
                      >
                        {orderPageText.detailStyleNameCode}
                      </TableCell>
                      <TableCell
                        rowSpan={2}
                        sx={{
                          fontWeight: 'bold',
                          width: ORDER_DETAIL_HORIZONTAL_COLOR_COLUMN_WIDTH,
                          minWidth: ORDER_DETAIL_HORIZONTAL_COLOR_COLUMN_WIDTH,
                        }}
                      >
                        {orderPageText.color}
                      </TableCell>
                      {currentSizeSetUsesGender ? currentHorizontalGenderCodes.map((genderCode, genderIndex) => (
                        <TableCell
                          key={`horizontal-group-${genderCode}`}
                          colSpan={collapsedHorizontalGenders.has(genderCode) ? 1 : currentSizeColumns.length}
                          sx={{
                            fontWeight: 'bold',
                            textAlign: 'center',
                            whiteSpace: 'nowrap',
                            borderLeft:
                              genderIndex > 0 ? ORDER_DETAIL_HORIZONTAL_GROUP_DIVIDER : undefined,
                          }}
                        >
                          <Stack direction="row" spacing={0.5} alignItems="center" justifyContent="center">
                            <Tooltip title={collapsedHorizontalGenders.has(genderCode)
                              ? (languageCode === 'ko' ? '성별 수량 펼치기' : languageCode === 'vi' ? 'Mở rộng số lượng theo giới tính' : 'Expand gender quantities')
                              : (languageCode === 'ko' ? '성별 수량 접기' : languageCode === 'vi' ? 'Thu gọn số lượng theo giới tính' : 'Collapse gender quantities')}>
                              <IconButton
                                size="small"
                                aria-label={`${getGenderLabel(genderCode, GENDER_OPTION_LABELS[genderCode] || genderCode, languageCode)} ${collapsedHorizontalGenders.has(genderCode) ? 'expand' : 'collapse'}`}
                                aria-expanded={!collapsedHorizontalGenders.has(genderCode)}
                                onClick={() => toggleHorizontalGender(genderCode)}
                              >
                                <KeyboardArrowRightIcon
                                  fontSize="small"
                                  sx={{
                                    transform: collapsedHorizontalGenders.has(genderCode) ? 'rotate(0deg)' : 'rotate(90deg)',
                                    transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                                  }}
                                />
                              </IconButton>
                            </Tooltip>
                            <span>{getGenderLabel(
                              genderCode,
                              GENDER_OPTION_LABELS[genderCode] || genderCode,
                              languageCode
                            )}</span>
                          </Stack>
                        </TableCell>
                      )) : (
                        <TableCell
                          colSpan={currentSizeColumns.length}
                          sx={{
                            fontWeight: 'bold',
                            textAlign: 'center',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {orderPageText.sizeSetSingleGroup}
                        </TableCell>
                      )}
                      <TableCell
                        rowSpan={2}
                        sx={{ fontWeight: 'bold', width: 96, textAlign: 'right' }}
                      >
                        {orderPageText.total}
                      </TableCell>
                      <TableCell
                        rowSpan={2}
                        sx={{ fontWeight: 'bold', width: 112, textAlign: 'right' }}
                      >
                        {orderPageText.styleSubtotal}
                      </TableCell>
                      <TableActionsHeader languageCode={languageCode}
                        rowSpan={2}
                        sx={{ fontWeight: 'bold', width: 64, textAlign: 'right' }}
                      >
                        {getRowActionsLabel(languageCode)}
                      </TableActionsHeader>
                    </TableRow>
                    <TableRow>
                      {currentHorizontalGenderCodes.map((genderCode, genderIndex) =>
                        collapsedHorizontalGenders.has(genderCode) ? (
                          <TableCell
                            key={`horizontal-${genderCode}-collapsed`}
                            sx={{ fontWeight: 'bold', textAlign: 'center', whiteSpace: 'nowrap', minWidth: 72,
                              borderLeft: currentSizeSetUsesGender && genderIndex > 0 ? ORDER_DETAIL_HORIZONTAL_GROUP_DIVIDER : undefined }}
                          >
                            {orderPageText.total}
                          </TableCell>
                        ) : currentSizeColumns.map((size, sizeIndex) => (
                          <TableCell
                            key={`horizontal-${genderCode}-${size}`}
                            sx={{
                              fontWeight: 'bold',
                              textAlign: 'center',
                              whiteSpace: 'nowrap',
                              minWidth: 72,
                              borderLeft:
                                currentSizeSetUsesGender && genderIndex > 0 && sizeIndex === 0
                                  ? ORDER_DETAIL_HORIZONTAL_GROUP_DIVIDER
                                  : undefined,
                            }}
                          >
                            {getSizeColumnHeaderLabel(size)}
                          </TableCell>
                        ))
                      )}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {horizontalStyleColorRows.map((group, groupIndex) => {
                      const groupPastelStyle = getStyleGroupPastelStyle(groupIndex);
                      return group.colorRows.map((colorRow, rowIndex) => {
                        const isFirstColorRow = rowIndex === 0;
                        const groupStyleOption =
                          availableStyleOptions.find((option) => option.id === group.styleId) ||
                          (group.styleName
                            ? {
                                id: group.styleId || `group-${group.key}`,
                                name: group.styleName,
                                code: group.styleCode || '',
                                customer: selectedBuyerName,
                              }
                            : null);
                        const colorReferenceItem =
                          colorRow.referenceItem ||
                          (Array.isArray(colorRow.rows) ? colorRow.rows[0]?.item : null) ||
                          null;
                        const rowStyleIdentity =
                          getStyleIdentity(colorReferenceItem) ||
                          group.styleId ||
                          group.styleName ||
                          group.styleCode ||
                          '';
                        const colorTargetIds =
                          Array.isArray(colorRow.rowItemIds) && colorRow.rowItemIds.length > 0
                            ? colorRow.rowItemIds
                            : [String(colorReferenceItem?.id || '').trim()].filter(Boolean);
                        const colorInputTargetId = colorTargetIds[0] || '';
                        const selectedColorOption = getSelectedColorOption(colorReferenceItem);

                        return (
                          <OrderColorDropRow dragId={colorRow.key} dragData={{styleKey:group.key,ids:colorTargetIds}} dragDisabled={isCurrentOrderModificationLocked || isSavingOrder}
                            key={colorRow.key}
                            data-order-style-item-row="true"
                            onFocusCapture={event => {if (!event.target.closest('[data-order-color-drag]')) handleItemRowFocusCapture(colorTargetIds);}}
                            onBlurCapture={(event) =>
                              handleItemRowBlurCapture(colorTargetIds, event)
                            }
                            sx={{
                              '--table-row-background': groupPastelStyle.background,
                              '& > td': {
                                backgroundColor: groupPastelStyle.background,
                                borderBottomColor: groupPastelStyle.border,
                              },
                              '& > td:first-of-type': {
                                borderLeft: `4px solid ${groupPastelStyle.accent}`,
                              },
                            }}
                          >
                            {isFirstColorRow && (
                              <TableCell
                                rowSpan={group.colorRows.length}
                                sx={{
                                  verticalAlign: 'top',
                                  pt: 1,
                                  width: ORDER_DETAIL_HORIZONTAL_STYLE_COLUMN_WIDTH,
                                  minWidth: ORDER_DETAIL_HORIZONTAL_STYLE_COLUMN_WIDTH,
                                  backgroundColor: `${groupPastelStyle.background} !important`,
                                  borderBottomColor: `${groupPastelStyle.border} !important`,
                                }}
                              >
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0, '& > .MuiAutocomplete-root': { flex: 1, minWidth: 0 } }}>
                                  <OrderColorDragHandle id={`style:${group.key}`} data={{kind:'style',styleKey:group.key}} disabled={isCurrentOrderModificationLocked || isSavingOrder} label={orderDragLabel.style}/>
                                  <SearchableSelect
                                    options={availableStyleOptions}
                                    filterOptions={filterStyleAutocompleteOptions}
                                    value={groupStyleOption}
                                    disabled={!hasSelectedBuyer}
                                    onChange={(event, newValue, reason) => {
                                      const shouldFocusNext =
                                        shouldAdvanceAfterAutocompleteSelection(event, reason) ||
                                        pendingStyleAdvanceFocusItemIdRef.current ===
                                          colorInputTargetId;
                                      handleStyleChange(group.rowItemIds, newValue, {
                                        focusNext:
                                          shouldFocusNext,
                                        focusItemId: colorInputTargetId,
                                      });
                                      if (
                                        pendingStyleAdvanceFocusItemIdRef.current ===
                                        colorInputTargetId
                                      ) {
                                        pendingStyleAdvanceFocusItemIdRef.current = '';
                                      }
                                    }}
                                    getOptionLabel={(option) => option?.name || ''}
                                    isOptionEqualToValue={(option, value) => option?.id === value?.id}
                                    autoHighlight
                                    textFieldProps={{
                                      size: 'small',
                                      placeholder: orderPageText.styleSearchPlaceholder,
                                      inputProps: {
                                        onKeyDown: (event) => {
                                          if (
                                            event.nativeEvent?.isComposing ||
                                            event.ctrlKey ||
                                            event.altKey ||
                                            event.metaKey
                                          ) {
                                            return;
                                          }
                                          if (
                                            ['confirm','next-field'].includes(keyboardAction(event,'lookup'))
                                          ) {
                                            pendingStyleAdvanceFocusItemIdRef.current =
                                              colorInputTargetId;
                                            window.requestAnimationFrame(() => {
                                              if (
                                                pendingStyleAdvanceFocusItemIdRef.current ===
                                                colorInputTargetId
                                              ) {
                                                pendingStyleAdvanceFocusItemIdRef.current = '';
                                              }
                                            });
                                          }
                                        },
                                      },
                                      inputRef: (node) =>
                                        setInputElementInMap(
                                          styleInputRefs,
                                          colorInputTargetId || group.rowItemIds?.[0] || '',
                                          node
                                        ),
                                    }}
                                    noOptionsText={
                                      hasSelectedBuyer
                                        ? orderPageText.noRegisteredStyles
                                        : orderPartyText.selectBuyerFirst
                                    }
                                  />
                                </Box>
                              </TableCell>
                            )}
                            <TableCell
                              sx={{
                                width: ORDER_DETAIL_HORIZONTAL_COLOR_COLUMN_WIDTH,
                                minWidth: ORDER_DETAIL_HORIZONTAL_COLOR_COLUMN_WIDTH,
                              }}
                            >
                              <FormControl fullWidth size="small" sx={{ flexDirection: 'row', alignItems: 'center', gap: 0.5, '& > .MuiAutocomplete-root': { flex: 1, minWidth: 0 } }}>
                                <OrderColorDragHandle id={`color:${colorRow.key}`} data={{kind:'color',styleKey:group.key,ids:colorTargetIds}} disabled={isCurrentOrderModificationLocked || isSavingOrder} label={orderDragLabel.color}/>
                                <SearchableSelect
                                  options={normalizedColorOptions}
                                  value={selectedColorOption}
                                  disabled={!rowStyleIdentity || creatingColorItemId === colorInputTargetId}
                                  loading={creatingColorItemId === colorInputTargetId}
                                  onChange={(event, newValue, reason) => {
                                    void handleColorChange(colorTargetIds, newValue, {
                                      focusNext: shouldAdvanceAfterAutocompleteSelection(event, reason),
                                      focusItemId: colorInputTargetId,
                                    });
                                  }}
                                  filterOptions={filterColorAutocompleteOptions}
                                  getOptionLabel={(option) => {
                                    if (typeof option === 'string') return option;
                                    if (option?.isCreateOption) {
                                      return option.inputValue || option.name || '';
                                    }
                                    return option?.displayName || option?.name || option?.code || '';
                                  }}
                                  isOptionEqualToValue={(option, value) => {
                                    const optionId = toPositiveColorId(option?.id);
                                    const valueId = toPositiveColorId(value?.id);
                                    if (optionId && valueId) {
                                      return optionId === valueId;
                                    }
                                    return normalizeColorCode(option?.code) === normalizeColorCode(value?.code);
                                  }}
                                  renderOption={(props, option) => (
                                    <li {...props}>
                                      {option?.isCreateOption
                                        ? `${orderPageText.addNewColorPrefix} ${option.inputValue || option.name || ''}`
                                        : option?.displayName || option?.name || option?.code || ''}
                                    </li>
                                  )}
                                  autoHighlight
                                  selectOnFocus
                                  clearOnBlur
                                  handleHomeEndKeys
                                  noOptionsText={
                                    canCreateColorAttribute
                                      ? orderPageText.colorCreateHint
                                      : orderPageText.noRegisteredColors
                                  }
                                  textFieldProps={{
                                    size: 'small',
                                    placeholder: canCreateColorAttribute
                                      ? orderPageText.colorSearchOrCreate
                                      : orderPageText.colorSearch,
                                    inputRef: (node) =>
                                      setInputElementInMap(
                                        colorInputRefs,
                                        colorInputTargetId,
                                        node
                                      ),
                                  }}
                                />
                              </FormControl>
                            </TableCell>
                            {currentHorizontalGenderCodes.map((genderCode, genderIndex) =>
                              collapsedHorizontalGenders.has(genderCode) ? (
                                <TableCell
                                  key={`${colorRow.key}-${genderCode}-collapsed`}
                                  sx={{ textAlign: 'right', fontWeight: 600, fontVariantNumeric: 'tabular-nums',
                                    borderLeft: currentSizeSetUsesGender && genderIndex > 0 ? ORDER_DETAIL_HORIZONTAL_GROUP_DIVIDER : undefined }}
                                >
                                  {formatQuantityDisplay(currentSizeColumns.reduce(
                                    (sum, size) => sum + (Number(colorRow.sizeByGender?.[genderCode]?.[size]) || 0), 0
                                  ))}
                                </TableCell>
                              ) : currentSizeColumns.map((size, sizeIndex) => {
                                const horizontalSizeValue = getHorizontalSizeInputValue(
                                  colorRow,
                                  genderCode,
                                  size
                                );
                                return (
                                  <TableCell
                                    key={`${colorRow.key}-${genderCode}-${size}`}
                                    sx={{
                                      textAlign: 'right',
                                      whiteSpace: 'nowrap',
                                      fontVariantNumeric: 'tabular-nums',
                                      px: 0.35,
                                      borderLeft:
                                        currentSizeSetUsesGender && genderIndex > 0 && sizeIndex === 0
                                          ? ORDER_DETAIL_HORIZONTAL_GROUP_DIVIDER
                                          : undefined,
                                    }}
                                  >
                                    <OrderQuantity horizontal value={horizontalSizeValue}
                                      change={value=>handleHorizontalSizeQuantityChange(group,colorRow,genderCode,size,value)}
                                    />
                                  </TableCell>
                                );
                              })
                            )}
                            <TableCell
                              sx={{
                                textAlign: 'right',
                                fontWeight: 600,
                                fontVariantNumeric: 'tabular-nums',
                                color: getQuantityTextColor(colorRow.totalQuantity),
                              }}
                            >
                              {formatQuantityDisplay(colorRow.totalQuantity)}
                            </TableCell>
                            <TableCell
                              sx={{
                                textAlign: 'right',
                                fontWeight: isFirstColorRow ? 700 : 400,
                                fontVariantNumeric: 'tabular-nums',
                                color: isFirstColorRow
                                  ? getQuantityTextColor(group.styleSubtotalQuantity)
                                  : 'text.secondary',
                              }}
                            >
                              {isFirstColorRow
                                ? formatQuantityDisplay(group.styleSubtotalQuantity)
                                : ''}
                            </TableCell>
                            <TableActionsCell languageCode={languageCode} sx={{ textAlign: 'right' }}>
                              <DeleteActionButton
                                size="small"
                                onClick={() => handleRemoveItem(colorTargetIds)}
                                disabled={!colorTargetIds.length}
                               />
                            </TableActionsCell>
                          </OrderColorDropRow>
                        );
                      });
                    })}
                  </TableBody>
                </Table>
              )}
          </OrderItemsTableContainer>
        </Paper>
          </DndContext>

        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>
            {orderPageText.orderTotalQuantity}: {formatQuantityDisplay(getOrderTotal())}
          </Typography>
        </Box>
          </Box>
        </Box>
      </Box>
    </AppPageContainer>
    <Dialog open={saveIssueDialogOpen} onClose={() => setSaveIssueDialogOpen(false)} maxWidth="md" fullWidth>
      <DialogTitle>
        {orderPageText.saveIssueDialogTitle}
        {saveIssueRows.length > 0 && (
          <Chip size="small" color="error" label={saveIssueRows.length} sx={{ ml: 1 }} />
        )}
      </DialogTitle>
      <DialogContent dividers>

        <TableContainer sx={{ maxHeight: 420 }}>
          <Table data-table-kind="summary" size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{orderPageText.saveIssueLocation}</TableCell>
                <TableCell>{orderPageText.saveIssueReason}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {saveIssueRows.map((issue) => (
                <TableRow key={issue.key}>
                  <TableCell sx={{ whiteSpace: 'nowrap', verticalAlign: 'top' }}>{issue.location}</TableCell>
                  <TableCell>{issue.detail}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setSaveIssueDialogOpen(false)}>{orderPageText.dialogClose}</Button>
      </DialogActions>
    </Dialog>
    </>
  );
};

export default OrderList;
