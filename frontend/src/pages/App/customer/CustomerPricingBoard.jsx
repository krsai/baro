import {PageResultTable} from '../../../components/ResultViewport';
import {explainUserNotice} from '../../../utils/userNotice';
import NumericTextField from '../../../components/NumericTextField';
import Dialog from '../../../components/AppDialog';
import {keyboardAction} from '../../../utils/keyboardPolicy.mjs';
import SearchPanel from '../../../components/SearchPanel';
import PageContentStack from '../../../components/PageContentStack';
import {LABEL_PALETTE} from '../../../theme/labelPalette';
import {orderedSalesPriceBuckets} from '../../../utils/orderedSalesPriceBuckets.mjs';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {Box,Button,Chip,DialogActions,DialogContent,DialogContentText,DialogTitle,FormControl,IconButton,InputLabel,InputAdornment,MenuItem,Paper,Popover,Select,Skeleton,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,ToggleButton,ToggleButtonGroup,Typography} from '@mui/material';
import Alert from "../../../components/AppNotice";
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import AppPageContainer from '../../../components/AppPageContainer';
import SearchInput from '../../../components/SearchInput';
import TableStatusRow from '../../../components/TableStatusRow';
import {RecordInteractionScope, RecordRow, RecordText} from '../../../components/RecordInteraction';
import {TableActionsHeader, TableActionsCell} from '../../../components/TableActions';
import { getUiMessage } from '../../../constants/uiMessages';
import { useAppActions } from '../../../context/AppContext';
import { useAuth } from '../../../context/AuthContext';
import { useLanguage } from '../../../context/LanguageContext';
import { buildQueryString, requestJSON } from '../../../utils/apiClient';
import { resolveCustomerDisplayName } from '../../../utils/appLanguage';
import { formatNumberWithCommas } from '../../../utils/numberFormat';
import { CURRENCY_CODES, CURRENCY_SYMBOLS } from '../../../constants/currencies';
import useUnsavedChanges from '../../../hooks/useUnsavedChanges';
import useWorkspaceRefreshOnEvent from '../../../hooks/useWorkspaceRefreshOnEvent';
import {
  WORKSPACE_DATA_TOPICS,
  emitWorkspaceDataChanged,
} from '../../../utils/workspaceDataEvents';

// This board manages sales (revenue) prices only, where CMT vs. FP does not
// change how the customer is billed, so the pricing-basis toggle is removed
// from the UI and every read/write always uses this single fixed basis.
const SALES_PRICING_BASIS = 'MANUFACTURING_SERVICE_PRICE';

const SALES_BUCKET_PRESETS = Object.freeze([
  { id: '135', label: '1 · 3 · 5 방식', values: [1, 3, 5, 10, 30, 50, 100, 300, 500, 1000, 3000, 5000, 10000] },
  { id: '1257', label: '1 · 2 · 5 · 7 방식', values: [1, 2, 5, 7, 10, 20, 50, 70, 100, 200, 500, 700, 1000, 2000, 5000, 7000, 10000] },
]);
const DEFAULT_SALES_BUCKETS = SALES_BUCKET_PRESETS[0].values;

const normalizeBuckets = (values) =>
  [...new Set(values.map(Number).filter((value) => Number.isInteger(value) && value > 0))]
    .sort((left, right) => left - right);

const resolvePresetId = (presets, buckets) => {
  const signature = normalizeBuckets(buckets).join(',');
  return presets.find((preset) => preset.values.join(',') === signature)?.id || 'custom';
};

const TEXT = {
  ko: {
    title: '단가',
    preview: '가격 입력 준비중',
    noticeTitle: '매출 단가와 수량 버킷을 관리합니다.',
    noticeBody: '고객 기본 버킷 또는 스타일 예외 버킷을 정한 뒤, 통화별 단가를 입력하고 저장하세요.',
    customer: '고객사',
    selectCustomer: '고객사를 선택하세요',
    searchStyle: '스타일명 또는 코드 검색...',
    currency: '통화',
    defaultCurrency: '기본 통화',
    styleCurrency: '스타일 통화',
    useDefaultCurrency: '고객 기본 통화 사용',
    style: '스타일',
    styleCode: '스타일 코드',
    unitPrice: '한 벌 단가',
    noCustomer: '고객사를 선택하면 등록된 스타일의 단가표가 표시됩니다.',
    noStyles: '이 고객사에 연결된 스타일이 없습니다.',
    loadFailed: '단가 관리 화면에 필요한 정보를 불러오지 못했습니다.',
    save: '저장',
    styleCount: '{count}개 스타일',
    selectedCustomer: '선택 고객',
    bucketTarget: '적용 대상',
    customerDefault: '고객 기본값',
    useCustomerDefault: '고객 기본값 사용',
    useStyleBuckets: '이 스타일만 별도 설정',
    bucketPreset: '버킷 방식',
    customPreset: '직접 설정',
    quantity: '수량',
    addQuantity: '수량 추가',
    duplicateBucket: '이미 있는 수량입니다.',
    keepOneBucket: '버킷은 최소 하나가 필요합니다.',
    inheritedHint: '현재 고객 기본 버킷을 사용합니다. 별도 설정을 선택하면 이 스타일만 변경할 수 있습니다.',
    bucketSaved: '수량 버킷을 저장했습니다.',
    cancel: '취소',
    confirmBucketChange: '버킷 변경',
    addedBuckets: '추가',
    removedBuckets: '삭제',
    none: '없음',
    bucketChangeImpact: '기존 단가와 과거 급여는 유지됩니다. 신규 단가는 빈값이며, 신규 ST는 가장 가까운 하위 버킷 값이 복사되어 검토가 필요합니다.',
  },
  en: {
    title: 'Pricing',
    preview: 'Price entry pending',
    noticeTitle: 'Manage sales prices and quantity buckets.',
    noticeBody: 'Choose customer-default or style-specific buckets, then enter and save prices by currency.',
    customer: 'Customer',
    selectCustomer: 'Select a customer',
    searchStyle: 'Search style name or code...',
    currency: 'Currency',
    defaultCurrency: 'Default currency',
    styleCurrency: 'Style currency',
    useDefaultCurrency: 'Use customer default currency',
    style: 'Style',
    styleCode: 'Style Code',
    unitPrice: 'Unit Price',
    noCustomer: 'Select a customer to view the style price table.',
    noStyles: 'No styles are linked to this customer.',
    loadFailed: 'Failed to load data for the price management preview.',
    save: 'Save',
    styleCount: '{count} styles',
    selectedCustomer: 'Customer',
    bucketTarget: 'Target',
    customerDefault: 'Customer default',
    useCustomerDefault: 'Use customer default',
    useStyleBuckets: 'Custom for this style',
    bucketPreset: 'Bucket pattern',
    customPreset: 'Custom',
    quantity: 'Quantity',
    addQuantity: 'Add quantity',
    duplicateBucket: 'That quantity already exists.',
    keepOneBucket: 'At least one bucket is required.',
    inheritedHint: 'This style currently uses the customer default. Choose custom to edit only this style.',
    bucketSaved: 'Quantity buckets saved.',
    cancel: 'Cancel',
    confirmBucketChange: 'Change buckets',
    addedBuckets: 'Added',
    removedBuckets: 'Removed',
    none: 'none',
    bucketChangeImpact: 'Existing prices and historical payroll remain unchanged. New prices stay empty, and newly created ST values are copied from the nearest lower bucket and require review.',
  },
  vi: {
    title: 'Đơn giá',
    preview: 'Nhap gia dang cho',
    noticeTitle: 'Quản lý don gia ban va moc so luong.',
    noticeBody: 'Chon moc mac dinh cua khach hang hoac moc rieng cua style, sau do nhap va luu don gia theo tien te.',
    customer: 'Khách hàng',
    selectCustomer: 'Chon khach hang',
    searchStyle: 'Tim ten hoac ma style...',
    currency: 'Tien te',
    defaultCurrency: 'Tien te mac dinh',
    styleCurrency: 'Tien te style',
    useDefaultCurrency: 'Dung tien te mac dinh cua khach hang',
    style: 'Style',
    styleCode: 'Ma style',
    unitPrice: 'Đơn giá / chiec',
    noCustomer: 'Chon khach hang de xem bang don gia style.',
    noStyles: 'Không có style lien ket voi khach hang nay.',
    loadFailed: 'Không thể tai du lieu cho giao dien quan ly don gia.',
    save: 'Luu',
    styleCount: '{count} style',
    selectedCustomer: 'Khách hàng',
    bucketTarget: 'Doi tuong',
    customerDefault: 'Mặc định khach hang',
    useCustomerDefault: 'Dung mac dinh khach hang',
    useStyleBuckets: 'Dat rieng cho style nay',
    bucketPreset: 'Kieu moc',
    customPreset: 'Tu dat',
    quantity: 'Số lượng',
    addQuantity: 'Them so luong',
    duplicateBucket: 'Số lượng nay da ton tai.',
    keepOneBucket: 'Can it nhat mot moc.',
    inheritedHint: 'Style nay dang dung moc mac dinh cua khach hang. Chon dat rieng de sua.',
    bucketSaved: 'Đã lưu moc so luong.',
    cancel: 'Huy',
    confirmBucketChange: 'Doi moc',
    addedBuckets: 'Them',
    removedBuckets: 'Xóa',
    none: 'khong co',
    bucketChangeImpact: 'Đơn giá hien tai va bang luong cu duoc giu nguyen. Đơn giá moi de trong; ST moi duoc sao chep tu moc thap hon gan nhat va can kiem tra.',
  },
};

const getText = (languageCode) => TEXT[languageCode] || TEXT.en;
const formatMessage = (message, values = {}) =>
  Object.entries(values).reduce(
    (result, [key, value]) => result.replaceAll(`{${key}}`, String(value)),
    message
  );

const normalizePriceInput = (value) =>
  String(value ?? '')
    .replace(/[^\d.]/g, '')
    .replace(/(\..*)\./g, '$1');
const canonicalPrice = (value) => {
  const normalized = String(value ?? '').trim();
  if (!normalized) return '';
  const [integerPart, decimalPart = ''] = normalized.split('.');
  const integer = integerPart.replace(/^0+(?=\d)/, '') || '0';
  const decimal = decimalPart.replace(/0+$/, '');
  return decimal ? `${integer}.${decimal}` : integer;
};
const isValidPositivePrice = (value) => {
  const normalized = String(value ?? '').trim();
  return /^\d{1,14}(?:\.\d{1,4})?$/.test(normalized) &&
    canonicalPrice(normalized) !== '0';
};

const resolveNumberLocale = (languageCode) => languageCode === 'vi' ? 'vi-VN' : languageCode === 'ko' ? 'ko-KR' : 'en-US';
const formatPriceForDisplay = (value, currencyCode, languageCode) => {
  if (value === null || value === undefined || value === '') return '';
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return value;
  const usd = currencyCode === 'USD';
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: usd ? 2 : 0,
    maximumFractionDigits: usd ? 2 : 0,
  }).format(parsed);
};

const PricingRow = memo(function PricingRow({
  style,
  quantities,
  scopePrefix,
  draftPrices,
  focusedPriceKey,
  focusedPriceValue,
  currencyCode,
  languageCode,
  unitPriceLabel,
  disabled,
  onPriceChange,
  onPriceFocus,
  onPriceBlur,
}) {
  const requiredBuckets = orderedSalesPriceBuckets(style.orderQuantities, quantities);
  return (
    <TableRow hover>
      <TableCell
        sx={{
          position: 'sticky',
          left: 0,
          zIndex: 1,
          backgroundColor: 'background.paper',
          fontWeight: 700,
        }}
      >
        <Stack direction="row" spacing={0.75} alignItems="center">
          <span>{style.name || '-'}</span>
          <Chip size="small" label={currencyCode} variant="outlined" />
        </Stack>
      </TableCell>
      <TableCell
        sx={{
          position: 'sticky',
          left: 190,
          zIndex: 1,
          backgroundColor: 'background.paper',
          color: 'text.secondary',
        }}
      >
        {style.styleCode || style.code || '-'}
      </TableCell>
      {quantities.map((quantity) => {
        const key = `${scopePrefix}${style.id}:${quantity}`;
        const price = draftPrices[key] || '';
        const missingOrderedPrice = requiredBuckets.has(quantity) && !isValidPositivePrice(price);
        return (
          <TableCell key={key} align="center" data-required-price-missing={missingOrderedPrice || undefined} sx={{ px: 0.75, bgcolor: missingOrderedPrice ? LABEL_PALETTE.yellow.background : undefined }}>
            <NumericTextField
              value={
                focusedPriceKey === key
                  ? focusedPriceValue
                  : formatPriceForDisplay(price, currencyCode, languageCode)
              }
              onChange={(event) => onPriceChange(key, event.target.value)}
              onFocus={() => onPriceFocus(key, price, currencyCode)}
              onBlur={onPriceBlur}
              size="small"
              disabled={disabled}
              error={Boolean(price) && !isValidPositivePrice(price)}
              placeholder="-"
              inputProps={{
                inputMode: 'decimal',
                'aria-label': `${style.name || style.id} ${quantity} ${unitPriceLabel}`,
                style: { textAlign: 'right', fontVariantNumeric: 'tabular-nums' },
              }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    {CURRENCY_SYMBOLS[currencyCode] || currencyCode}
                  </InputAdornment>
                ),
              }}
              sx={{ width: 112, ...(missingOrderedPrice ? {'& .MuiOutlinedInput-root': {bgcolor: LABEL_PALETTE.yellow.background}} : {}) }}
            />
          </TableCell>
        );
      })}
      <TableCell />
    </TableRow>
  );
}, (previous, next) => {
  if (
    previous.style !== next.style ||
    previous.quantities !== next.quantities ||
    previous.scopePrefix !== next.scopePrefix ||
    previous.currencyCode !== next.currencyCode ||
    previous.languageCode !== next.languageCode ||
    previous.unitPriceLabel !== next.unitPriceLabel ||
    previous.disabled !== next.disabled
  ) return false;

  const rowPrefix = `${next.scopePrefix}${next.style.id}:`;
  if (
    previous.focusedPriceKey !== next.focusedPriceKey &&
    (previous.focusedPriceKey.startsWith(rowPrefix) || next.focusedPriceKey.startsWith(rowPrefix))
  ) return false;

  return next.quantities.every((quantity) => {
    const key = `${rowPrefix}${quantity}`;
    return previous.draftPrices[key] === next.draftPrices[key];
  });
});

const CustomerPricingBoard = () => {
  const { activeOrgId } = useAuth();
  const { languageCode } = useLanguage();
  const { showNotification } = useAppActions();
  const text = useMemo(() => ({
    ...getText(languageCode),
    title: getUiMessage('customerPricingBoard.title', 'Pricing', languageCode),
    save: getUiMessage('customerPricingBoard.save', 'Save', languageCode),
  }), [languageCode]);

  const [customers, setCustomers] = useState([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerLoadError, setCustomerLoadError] = useState(false);
 const [noticeCustomerLoadErrorCause,setNoticeCustomerLoadErrorCause]=useState(null);
  const [customerReloadKey, setCustomerReloadKey] = useState(0);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [styles, setStyles] = useState([]);
  const [currencyCode, setCurrencyCode] = useState('USD');
  const [styleCurrencyOverrides, setStyleCurrencyOverrides] = useState({});
  const [savingCurrency, setSavingCurrency] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [draftPrices, setDraftPrices] = useState({});
  const [savedPrices, setSavedPrices] = useState({});
  const [focusedPriceKey, setFocusedPriceKey] = useState('');
  const [focusedPriceValue, setFocusedPriceValue] = useState('');
  const [bucketTarget, setBucketTarget] = useState('customer');
  const [customerBuckets, setCustomerBuckets] = useState({});
  const [savedCustomerBuckets, setSavedCustomerBuckets] = useState({});
  const [savedCustomerBucketVersionIds, setSavedCustomerBucketVersionIds] = useState({});
  const [styleBucketModes, setStyleBucketModes] = useState({});
  const [styleBuckets, setStyleBuckets] = useState({});
  const [savedStyleBuckets, setSavedStyleBuckets] = useState({});
  const [savedStyleBucketVersionIds, setSavedStyleBucketVersionIds] = useState({});
  const [newSalesBucket, setNewSalesBucket] = useState('');
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [loadingStyles, setLoadingStyles] = useState(false);
  const [savingBuckets, setSavingBuckets] = useState(false);
  const [loadingPrices, setLoadingPrices] = useState(false);
  const [savingPrices, setSavingPrices] = useState(false);
  const [priceReloadKey, setPriceReloadKey] = useState(0);
  const [orderRefresh, setOrderRefresh] = useState(null);
  const [bucketConfirmation, setBucketConfirmation] = useState(null);
  const [noticeAnchorEl, setNoticeAnchorEl] = useState(null);
  const bucketConfirmationResolver = useRef(null);

  const requestBucketConfirmation = useCallback((details) => {
    setBucketConfirmation(details);
    return new Promise((resolve) => {
      bucketConfirmationResolver.current = resolve;
    });
  }, []);

  const closeBucketConfirmation = useCallback((confirmed) => {
    bucketConfirmationResolver.current?.(confirmed);
    bucketConfirmationResolver.current = null;
    setBucketConfirmation(null);
  }, []);

  const customerQuery = useMemo(() => buildQueryString({ orgId: activeOrgId, quotation: '1' }), [activeOrgId]);
  const selectedCustomer = useMemo(
    () => customers.find((customer) => String(customer?.id) === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  useWorkspaceRefreshOnEvent({orgId: activeOrgId, topics: [WORKSPACE_DATA_TOPICS.ORDERS],
    onRefresh: () => setOrderRefresh({customerId: selectedCustomerId, query: customerQuery})});
  useEffect(() => { setOrderRefresh(null); }, [selectedCustomerId, customerQuery]);
  useEffect(() => {
    if (!selectedCustomerId || orderRefresh?.customerId !== selectedCustomerId || orderRefresh.query !== customerQuery) return;
    let active = true;
    requestJSON(`/customers/${selectedCustomerId}/quantity-buckets${customerQuery}`, {skipCache: true, skipGlobalLoading: true})
      .then(payload => {
        if (!active) return;
        const byId = new Map((payload.styles || []).map(style => [String(style.id), style.orderQuantities || []]));
        // An order refresh only changes the highlighting evidence, never unsaved prices/buckets.
        setStyles(previous => previous.map(style => ({...style, orderQuantities: byId.get(String(style.id)) || []})));
      }).catch(error => {if (active) showNotification(explainUserNotice(error, error?.message || text.loadFailed, languageCode), 'error');});
    return () => {active = false;};
  }, [selectedCustomerId, customerQuery, orderRefresh, showNotification]);

  useEffect(() => {
    let active = true;
    const loadCustomers = async () => {
      if (!activeOrgId) {
        setCustomers([]);
        return;
      }
      setLoadingCustomers(true);
      (setNoticeCustomerLoadErrorCause(null), setCustomerLoadError(false));
      try {
        const rows = await requestJSON(`/customers${customerQuery}`, {
          skipGlobalLoading: true,
        });
        if (!active) return;
        const nextCustomers = Array.isArray(rows) ? rows : [];
        setCustomers(nextCustomers);

        const params = new URLSearchParams(window.location.search);
        const requestedCustomerId = String(params.get('customerId') || '');
        const hasRequestedCustomer = nextCustomers.some(
          (customer) => String(customer?.id) === requestedCustomerId
        );
        setSelectedCustomerId(
          hasRequestedCustomer ? requestedCustomerId : ''
        );
      } catch (error) {
        if (active) { (setNoticeCustomerLoadErrorCause(error), setCustomerLoadError(true)); showNotification(explainUserNotice(error, error?.message || text.loadFailed, languageCode), 'error'); }
      } finally {
        if (active) setLoadingCustomers(false);
      }
    };
    loadCustomers();
    return () => {
      active = false;
    };
  }, [activeOrgId, customerQuery, customerReloadKey, showNotification]);

  useEffect(() => {
    let active = true;
    const loadBuckets = async () => {
      if (!selectedCustomerId) {
        setStyles([]);
        return;
      }
      setLoadingStyles(true);
      try {
        const [payload, currencyPayload] = await Promise.all([
          requestJSON(`/customers/${selectedCustomerId}/quantity-buckets${customerQuery}`, {
            skipCache: true,
            skipGlobalLoading: true,
          }),
          requestJSON(`/customers/${selectedCustomerId}/sales-currencies${customerQuery}`, {
            skipGlobalLoading: true,
          }),
        ]);
        if (!active) return;
        const customerKey = String(selectedCustomerId);
        const defaultQuantities = Array.isArray(payload?.defaultVersion?.quantities)
          ? normalizeBuckets(payload.defaultVersion.quantities)
          : DEFAULT_SALES_BUCKETS;
        setCustomerBuckets((previous) => ({
          ...previous,
          [customerKey]: defaultQuantities,
        }));
        setSavedCustomerBuckets((previous) => ({
          ...previous,
          [customerKey]: defaultQuantities,
        }));
        setSavedCustomerBucketVersionIds((previous) => ({
          ...previous,
          [customerKey]: Number(payload?.defaultVersion?.id) || null,
        }));
        const nextModes = {};
        const nextBuckets = {};
        const nextVersionIds = {};
        const payloadStyles = Array.isArray(payload?.styles) ? payload.styles : [];
        setStyles(payloadStyles.map((style) => ({
          id: style.id,
          name: style.name || '',
          styleCode: style.code || '',
          code: style.code || '',
          orderQuantities: style.orderQuantities || [],
        })));
        payloadStyles.forEach((style) => {
          const key = `${customerKey}:${style.id}`;
          nextModes[key] = style.source === 'STYLE_OVERRIDE' ? 'custom' : 'customer';
          if (Array.isArray(style?.version?.quantities)) {
            nextBuckets[key] = normalizeBuckets(style.version.quantities);
          }
          nextVersionIds[key] = Number(style?.version?.id) || null;
        });
        setStyleBucketModes((previous) => ({ ...previous, ...nextModes }));
        setStyleBuckets((previous) => ({ ...previous, ...nextBuckets }));
        setSavedStyleBuckets((previous) => ({ ...previous, ...nextBuckets }));
        setSavedStyleBucketVersionIds((previous) => ({ ...previous, ...nextVersionIds }));
        setCurrencyCode(currencyPayload?.defaultCurrencyCode || 'USD');
        setStyleCurrencyOverrides(
          Object.fromEntries(
            (Array.isArray(currencyPayload?.styleOverrides) ? currencyPayload.styleOverrides : [])
              .map((override) => [String(override.styleId), override.currencyCode])
          )
        );
      } catch (error) {
        if (active) showNotification(explainUserNotice(error, error?.message || text.loadFailed, languageCode), 'error');
      } finally {
        if (active) setLoadingStyles(false);
      }
    };
    loadBuckets();
    return () => {
      active = false;
    };
  }, [customerQuery, selectedCustomerId, showNotification]);

  useEffect(() => {
    let active = true;
    const loadPrices = async () => {
      if (!selectedCustomerId) return;
      setLoadingPrices(true);
      try {
        const readPrices = (currencyCode, batch = false) => requestJSON(
          `/customers/${selectedCustomerId}/sales-prices${buildQueryString({
            orgId: activeOrgId, pricingBasis: SALES_PRICING_BASIS, currencyCode,
            quotationCurrencies: batch ? '1' : undefined,
          })}`,
          { skipGlobalLoading: true }
        );
        const first = await readPrices(CURRENCY_CODES[0], true);
        if (!active) return;
        // Older servers return only the requested currency during rolling deployment.
        const payloads = first.byCurrency
          ? first.byCurrency.map(payload => ({code: payload.currencyCode, payload}))
          : await Promise.all(CURRENCY_CODES.map(async (code, index) => ({
              code, payload: index === 0 ? first : await readPrices(code),
            })));
        if (!active) return;
        const loadedPrices = {};
        payloads.forEach(({ code, payload }) => {
          (Array.isArray(payload?.styles) ? payload.styles : []).forEach((style) => {
            (Array.isArray(style?.prices) ? style.prices : []).forEach((price) => {
              loadedPrices[
                `${selectedCustomerId}:${SALES_PRICING_BASIS}:${code}:${style.styleId}:${price.bucketQuantity}`
              ] = String(price.unitPrice ?? '');
            });
          });
        });
        const scopePrefix = `${selectedCustomerId}:${SALES_PRICING_BASIS}:`;
        setDraftPrices((previous) => {
          const next = Object.fromEntries(
            Object.entries(previous).filter(([key]) => !key.startsWith(scopePrefix))
          );
          return { ...next, ...loadedPrices };
        });
        setSavedPrices((previous) => {
          const next = Object.fromEntries(
            Object.entries(previous).filter(([key]) => !key.startsWith(scopePrefix))
          );
          return { ...next, ...loadedPrices };
        });
      } catch (error) {
        if (active) showNotification(explainUserNotice(error, error?.message || text.loadFailed, languageCode), 'error');
      } finally {
        if (active) setLoadingPrices(false);
      }
    };
    loadPrices();
    return () => {
      active = false;
    };
  }, [
    activeOrgId,
    priceReloadKey,
    selectedCustomerId,
    showNotification,
  ]);

  const filteredStyles = useMemo(() => {
    const needle = searchTerm.trim().toLowerCase();
    if (!needle) return styles;
    return styles.filter((style) =>
      [style?.name, style?.styleCode, style?.code]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle)
    );
  }, [searchTerm, styles]);

  const customerBucketKey = selectedCustomerId || 'none';
  const selectedStyleId = bucketTarget.startsWith('style:')
    ? bucketTarget.slice('style:'.length)
    : '';
  const styleBucketKey = `${customerBucketKey}:${selectedStyleId}`;
  const selectedStyleUsesCustomBuckets =
    selectedStyleId && styleBucketModes[styleBucketKey] === 'custom';
  const resolvedCustomerBuckets = customerBuckets[customerBucketKey] || DEFAULT_SALES_BUCKETS;
  const activeSalesBuckets = selectedStyleUsesCustomBuckets
    ? styleBuckets[styleBucketKey] || resolvedCustomerBuckets
    : resolvedCustomerBuckets;
  const displayedStyles = selectedStyleId
    ? filteredStyles.filter((style) => String(style.id) === selectedStyleId)
    : filteredStyles.filter(
        (style) => styleBucketModes[`${customerBucketKey}:${style.id}`] !== 'custom'
      );
  const canEditSalesBuckets = !selectedStyleId || selectedStyleUsesCustomBuckets;
  const hiddenCustomStyleCount = selectedStyleId
    ? 0
    : filteredStyles.length - displayedStyles.length;
  const resolveStyleCurrencyCode = useCallback(
    (styleId) => styleCurrencyOverrides[String(styleId)] || currencyCode,
    [currencyCode, styleCurrencyOverrides]
  );

  const saveCurrencySetting = useCallback(async ({ styleId = null, nextCurrencyCode }) => {
    if (!selectedCustomerId) return;
    setSavingCurrency(true);
    try {
      await requestJSON(`/customers/${selectedCustomerId}/sales-currencies${customerQuery}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ styleId, currencyCode: nextCurrencyCode || null }),
        skipGlobalLoading: true,
      });
      if (styleId == null) setCurrencyCode(nextCurrencyCode);
      else setStyleCurrencyOverrides((previous) => {
        const next = { ...previous };
        if (nextCurrencyCode) next[String(styleId)] = nextCurrencyCode;
        else delete next[String(styleId)];
        return next;
      });
      emitWorkspaceDataChanged({
        topics: [WORKSPACE_DATA_TOPICS.SALES_PRICES],
        orgId: activeOrgId,
        source: 'customer-sales-currency',
      });
    } catch (error) {
      showNotification(explainUserNotice(error, error?.message || text.loadFailed, languageCode), 'error');
    } finally {
      setSavingCurrency(false);
    }
  }, [activeOrgId, customerQuery, selectedCustomerId, showNotification, text.loadFailed]);

  const updateActiveSalesBuckets = useCallback(
    (nextBuckets) => {
      const normalized = normalizeBuckets(nextBuckets);
      if (!normalized.length) {
        showNotification(text.keepOneBucket, 'warning');
        return;
      }
      if (selectedStyleId) {
        setStyleBuckets((previous) => ({ ...previous, [styleBucketKey]: normalized }));
      } else {
        setCustomerBuckets((previous) => ({ ...previous, [customerBucketKey]: normalized }));
      }
    },
    [customerBucketKey, selectedStyleId, showNotification, styleBucketKey, text.keepOneBucket]
  );

  const addSalesBucket = useCallback(
    () => {
      const quantity = Number(newSalesBucket);
      if (!Number.isInteger(quantity) || quantity <= 0) return;
      if (activeSalesBuckets.includes(quantity)) {
        showNotification(text.duplicateBucket, 'warning');
        return;
      }
      updateActiveSalesBuckets([...activeSalesBuckets, quantity]);
      setNewSalesBucket('');
    },
    [
      activeSalesBuckets,
      newSalesBucket,
      showNotification,
      text.duplicateBucket,
      updateActiveSalesBuckets,
    ]
  );

  // Saves the currently active bucket target's quantities (customer default or the
  // selected style). Called from handleSaveAll only when there is an actual bucket
  // change to apply; returns false when the save didn't happen (cancelled/failed) so
  // the caller can skip the follow-up price save.
  const saveActiveBuckets = useCallback(async () => {
    if (!selectedCustomerId) return false;
    const previousBuckets = selectedStyleId
      ? savedStyleBuckets[styleBucketKey] || resolvedCustomerBuckets
      : savedCustomerBuckets[customerBucketKey] || DEFAULT_SALES_BUCKETS;
    const expectedVersionId = selectedStyleId
      ? savedStyleBucketVersionIds[styleBucketKey]
      : savedCustomerBucketVersionIds[customerBucketKey];
    if (!expectedVersionId) {
      showNotification(text.loadFailed, 'error');
      return false;
    }
    const added = activeSalesBuckets.filter((quantity) => !previousBuckets.includes(quantity));
    const removed = previousBuckets.filter((quantity) => !activeSalesBuckets.includes(quantity));
    if (added.length === 0 && removed.length === 0) return true;
    const targetLabel = selectedStyleId
      ? styles.find((style) => String(style.id) === selectedStyleId)?.name || selectedStyleId
      : selectedCustomer?.name || selectedCustomer?.companyName || selectedCustomerId;
    const confirmation = languageCode === 'ko'
      ? `${targetLabel} 버킷을 변경합니다.\n\n추가: ${added.join(', ') || '없음'}\n삭제: ${removed.join(', ') || '없음'}\n\n기존 단가와 과거 급여 자료는 유지됩니다. 새 버킷의 단가는 비어 있고, ST는 바로 아래 구간 값으로 복사되어 빨간색 검토 대상으로 표시됩니다. 계속할까요?`
      : `Change buckets for ${targetLabel}?\n\nAdded: ${added.join(', ') || 'none'}\nRemoved: ${removed.join(', ') || 'none'}\n\nExisting prices and historical payroll remain unchanged. New prices stay empty and new ST values require review.`;
    const confirmed = await requestBucketConfirmation({ targetLabel, added, removed, confirmation });
    if (!confirmed) return false;
    setSavingBuckets(true);
    try {
      const result = await requestJSON(
        `/customers/${selectedCustomerId}/quantity-buckets${customerQuery}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            quantities: activeSalesBuckets,
            expectedVersionId,
            ...(selectedStyleId ? { styleId: Number(selectedStyleId) } : {}),
            useCustomerDefault: Boolean(selectedStyleId && !selectedStyleUsesCustomBuckets),
          }),
          skipGlobalLoading: true,
        }
      );
      if (selectedStyleId) {
        setSavedStyleBuckets((previous) => ({
          ...previous,
          [styleBucketKey]: [...activeSalesBuckets],
        }));
        setSavedStyleBucketVersionIds((previous) => ({
          ...previous,
          [styleBucketKey]: Number(result?.versionId) || expectedVersionId,
        }));
      } else {
        setSavedCustomerBuckets((previous) => ({
          ...previous,
          [customerBucketKey]: [...activeSalesBuckets],
        }));
        setSavedCustomerBucketVersionIds((previous) => ({
          ...previous,
          [customerBucketKey]: Number(result?.versionId) || expectedVersionId,
        }));
      }
      setPriceReloadKey((value) => value + 1);
      emitWorkspaceDataChanged({
        topics: [WORKSPACE_DATA_TOPICS.SALES_PRICES],
        orgId: activeOrgId,
        source: 'customer-pricing-buckets',
      });
      const summary = languageCode === 'ko'
        ? `영향 스타일 ${result?.affectedStyleCount || 0}개 · 유지 단가 ${result?.copiedPriceCount || 0}개 · 검토할 신규 ST ${result?.unreviewedStandardCount || 0}개`
        : `${result?.affectedStyleCount || 0} affected styles · ${result?.copiedPriceCount || 0} retained prices · ${result?.unreviewedStandardCount || 0} ST values to review`;
      showNotification(`${text.bucketSaved} ${summary}`, 'success');
      return true;
    } catch (error) {
      showNotification(explainUserNotice(error, error?.message || text.loadFailed, languageCode), 'error');
      return false;
    } finally {
      setSavingBuckets(false);
    }
  }, [
    activeOrgId,
    activeSalesBuckets,
    customerBucketKey,
    customerQuery,
    languageCode,
    resolvedCustomerBuckets,
    requestBucketConfirmation,
    savedCustomerBuckets,
    savedCustomerBucketVersionIds,
    savedStyleBuckets,
    savedStyleBucketVersionIds,
    selectedCustomerId,
    selectedCustomer,
    selectedStyleId,
    selectedStyleUsesCustomBuckets,
    showNotification,
    styleBucketKey,
    styles,
    text.bucketSaved,
    text.loadFailed,
  ]);

  const handlePriceChange = useCallback(
    (key, value) => {
      const normalized = normalizePriceInput(value);
      setFocusedPriceValue(normalized);
      setDraftPrices((previous) => ({ ...previous, [key]: normalized }));
    },
    []
  );
  const handlePriceFocus = useCallback((key, price, currencyCode) => {
    // Formatting on focus must not change the saved value or mark the cell dirty.
    setFocusedPriceValue(price !== '' && currencyCode === 'USD' && Number.isFinite(Number(price))
      ? Number(price).toFixed(2)
      : price);
    setFocusedPriceKey(key);
  }, []);
  const handlePriceBlur = useCallback(() => setFocusedPriceKey(''), []);
  const dirtyPriceChanges = useMemo(
    () => displayedStyles.flatMap((style) =>
      activeSalesBuckets.flatMap((bucketQuantity) => {
        const effectiveCurrencyCode = resolveStyleCurrencyCode(style.id);
        const key =
          `${selectedCustomerId}:${SALES_PRICING_BASIS}:${effectiveCurrencyCode}:${style.id}:${bucketQuantity}`;
        const draft = draftPrices[key] || '';
        const saved = savedPrices[key] || '';
        if (canonicalPrice(draft) === canonicalPrice(saved)) return [];
        return [{
          key,
          styleId: Number(style.id),
          styleName: style.name || style.styleCode || String(style.id),
          currencyCode: effectiveCurrencyCode,
          bucketQuantity,
          unitPrice: draft || null,
        }];
      })
    ),
    [
      activeSalesBuckets,
      displayedStyles,
      draftPrices,
      savedPrices,
      selectedCustomerId,
      resolveStyleCurrencyCode,
    ]
  );
  const invalidPriceChanges = useMemo(
    () => dirtyPriceChanges.filter(
      (change) => change.unitPrice !== null && !isValidPositivePrice(change.unitPrice)
    ),
    [dirtyPriceChanges]
  );
  const bucketChangeSummary = useMemo(() => {
    const previousBuckets = selectedStyleId
      ? savedStyleBuckets[styleBucketKey] || resolvedCustomerBuckets
      : savedCustomerBuckets[customerBucketKey] || DEFAULT_SALES_BUCKETS;
    const added = activeSalesBuckets.filter((quantity) => !previousBuckets.includes(quantity));
    const removed = previousBuckets.filter((quantity) => !activeSalesBuckets.includes(quantity));
    return { added, removed, hasChanges: added.length > 0 || removed.length > 0 };
  }, [
    activeSalesBuckets,
    customerBucketKey,
    resolvedCustomerBuckets,
    savedCustomerBuckets,
    savedStyleBuckets,
    selectedStyleId,
    styleBucketKey,
  ]);
  useUnsavedChanges(dirtyPriceChanges.length > 0 || bucketChangeSummary.hasChanges);

  const savePrices = useCallback(async () => {
    if (!selectedCustomerId || dirtyPriceChanges.length === 0) return true;
    setSavingPrices(true);
    try {
      const changesByCurrency = dirtyPriceChanges.reduce((map, change) => {
        const bucket = map.get(change.currencyCode) || [];
        bucket.push(change);
        map.set(change.currencyCode, bucket);
        return map;
      }, new Map());
      await Promise.all(Array.from(changesByCurrency.entries()).map(([code, changes]) =>
        requestJSON(`/customers/${selectedCustomerId}/sales-prices${customerQuery}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pricingBasis: SALES_PRICING_BASIS,
            currencyCode: code,
            prices: changes.map(({ styleId, bucketQuantity, unitPrice }) => ({
              styleId, bucketQuantity, unitPrice,
            })),
          }),
          skipGlobalLoading: true,
        })
      ));
      setPriceReloadKey((value) => value + 1);
      emitWorkspaceDataChanged({
        topics: [WORKSPACE_DATA_TOPICS.SALES_PRICES],
        orgId: activeOrgId,
        source: 'customer-sales-prices',
      });
      showNotification(
        languageCode === 'ko'
          ? '매출 단가를 저장했습니다.'
          : languageCode === 'vi'
            ? 'Đã lưu don gia ban.'
            : 'Sales prices saved.',
        'success'
      );
      return true;
    } catch (error) {
      showNotification(explainUserNotice(error, error?.message || text.loadFailed, languageCode), 'error');
      return false;
    } finally {
      setSavingPrices(false);
    }
  }, [
    activeOrgId,
    customerQuery,
    dirtyPriceChanges,
    languageCode,
    selectedCustomerId,
    showNotification,
    text.loadFailed,
  ]);

  const handleSaveAll = useCallback(async () => {
    if (!selectedCustomerId) return;
    if (invalidPriceChanges.length > 0) {
      const invalid = invalidPriceChanges[0];
      showNotification(
        `${invalid.styleName} / ${invalid.bucketQuantity}: ` +
          'price must be greater than 0 with at most 14 integer digits and 4 decimals.',
        'error'
      );
      return;
    }
    if (bucketChangeSummary.hasChanges) {
      const bucketsSaved = await saveActiveBuckets();
      if (!bucketsSaved) return;
    }
    if (dirtyPriceChanges.length > 0) {
      await savePrices();
    }
  }, [
    bucketChangeSummary.hasChanges,
    dirtyPriceChanges.length,
    invalidPriceChanges,
    saveActiveBuckets,
    savePrices,
    selectedCustomerId,
    showNotification,
  ]);

  const customerLabel = selectedCustomer
    ? resolveCustomerDisplayName(selectedCustomer, languageCode) || selectedCustomer.code || '-'
    : '-';

  const hasNothingToSave = !bucketChangeSummary.hasChanges && dirtyPriceChanges.length === 0;
  const visibleCustomers = customers.filter(customer =>
    [customer.code, customer.name, customer.nameKo, customer.nameVi].filter(Boolean).join(' ')
      .toLocaleLowerCase().includes(customerSearch.trim().toLocaleLowerCase()));
  const customerListLabel = languageCode === 'ko' ? '고객 목록' : languageCode === 'vi' ? 'Danh sách khách hàng' : 'Customers';
  const codeLabel = languageCode === 'ko' ? '고객 코드' : languageCode === 'vi' ? 'Mã khách hàng' : 'Customer code';
  const missingLabel = languageCode === 'ko' ? '공임 미등록 스타일' : languageCode === 'vi' ? 'Style chưa có đơn giá' : 'Styles missing prices';
  const changeCustomer = (id) => {
    if (savingPrices || savingBuckets || savingCurrency || loadingPrices || loadingStyles) return;
    if (!hasNothingToSave) {
      showNotification(languageCode === 'ko' ? '변경한 공임과 수량 구간을 먼저 저장해 주세요.' : languageCode === 'vi' ? 'Vui lòng lưu đơn giá và mốc số lượng trước.' : 'Save changed prices and quantity buckets first.', 'warning');
      return;
    }
    setSelectedCustomerId(id);
    setSearchTerm('');
    setBucketTarget('customer');
    setStyles([]);
    setFocusedPriceKey('');
  };

  if (!selectedCustomerId) return <AppPageContainer title={text.title} toolbar={
    <SearchPanel search={<SearchInput value={customerSearch} onChange={event => setCustomerSearch(event.target.value)} placeholder={customerListLabel} />} onReset={() => setCustomerSearch('')} />
  }>
    <PageResultTable component={Paper} variant="outlined"><Table size="small" data-table-kind="records">
      <TableHead><TableRow><TableCell>{codeLabel}</TableCell><TableCell>{text.customer}</TableCell><TableCell align="right">{missingLabel}</TableCell><TableActionsHeader languageCode={languageCode}/></TableRow></TableHead>
      <RecordInteractionScope>
        {loadingCustomers || customerLoadError ? <TableStatusRow errorCause={noticeCustomerLoadErrorCause} colSpan={4} loading={loadingCustomers} error={customerLoadError} onRetry={() => setCustomerReloadKey(value => value + 1)} languageCode={languageCode}/> : visibleCustomers.map(customer =>
          <RecordRow key={customer.id} recordKey={customer.id} openPresentation="inline" onOpen={() => changeCustomer(String(customer.id))}>
            <TableCell>{customer.code || '-'}</TableCell><TableCell><RecordText>{resolveCustomerDisplayName(customer, languageCode) || customer.code || '-'}</RecordText></TableCell>
            <TableCell align="right">{Number(customer.missingSalesPriceStyleCount) || 0}</TableCell><TableActionsCell languageCode={languageCode}/>
          </RecordRow>
        )}
        {!loadingCustomers && !customerLoadError && visibleCustomers.length === 0 && <TableStatusRow colSpan={4} languageCode={languageCode}/>}
      </RecordInteractionScope>
    </Table></PageResultTable>
  </AppPageContainer>;

  return (
    <AppPageContainer
      title={(
        <Stack direction="row" spacing={0.25} alignItems="center" component="span">
          <span>{text.title}</span>
          <IconButton
            size="small"
            onClick={(event) => setNoticeAnchorEl(event.currentTarget)}
            aria-label={text.noticeTitle}
            sx={{ color: 'text.secondary' }}
          >
            <InfoOutlinedIcon fontSize="small" />
          </IconButton>
        </Stack>
      )}
      titleActions={
        <Stack direction="row" spacing={1} alignItems="center">
          <Button onClick={() => changeCustomer('')} disabled={savingPrices || savingBuckets || savingCurrency || loadingPrices || loadingStyles}>{customerListLabel}</Button>
          <Button
            variant="contained"
            onClick={handleSaveAll}
            disabled={
              loadingPrices ||
              savingPrices ||
              savingBuckets ||
              !selectedCustomerId ||
              hasNothingToSave ||
              invalidPriceChanges.length > 0
            }
          >
            {text.save}
          </Button>
        </Stack>
      }
      toolbar={
        <SearchPanel onReset={()=>setSearchTerm('')}
          search={(
            <SearchInput
              placeholder={text.searchStyle}
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
            />
          )}
          controls={
            <Stack
              direction={{ xs: 'column', lg: 'row' }}
              spacing={1.25}
              alignItems={{ lg: 'center' }}
              sx={{ width: 'auto', flexWrap: { lg: 'wrap' } }}
            >
              <FormControl size="small" sx={{ minWidth: 110 }}>
                <InputLabel>{text.defaultCurrency}</InputLabel>
                <Select
                  value={currencyCode}
                  label={text.defaultCurrency}
                  onChange={(event) => saveCurrencySetting({
                    nextCurrencyCode: event.target.value,
                  })}
                  disabled={savingCurrency || dirtyPriceChanges.length > 0}
                >
                  {CURRENCY_CODES.map((code) => <MenuItem key={code} value={code}>{code}</MenuItem>)}
                </Select>
              </FormControl>
            </Stack>
          }
        />
      }
    >
      <PageContentStack>
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={1}
          justifyContent="space-between"
          alignItems={{ md: 'center' }}
          useFlexGap
          flexWrap="wrap"
        >
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            <Chip label={`${text.selectedCustomer}: ${customerLabel}`} />
            <Chip
              label={formatMessage(text.styleCount, { count: styles.length })}
              variant="outlined"
            />
            <Chip label={`${text.defaultCurrency}: ${currencyCode}`} variant="outlined" />
          </Stack>
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center">
            <FormControl size="small" sx={{ minWidth: 220 }}>
              <InputLabel>{text.bucketTarget}</InputLabel>
              <Select
                value={bucketTarget}
                label={text.bucketTarget}
                onChange={(event) => {
                  setBucketTarget(event.target.value);
                  setNewSalesBucket('');
                }}
              >
                <MenuItem value="customer">{text.customerDefault}</MenuItem>
                {styles.map((style) => (
                  <MenuItem key={style.id} value={`style:${style.id}`}>
                    {style.name || style.styleCode || style.id}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl
              size="small"
              sx={{ minWidth: 170 }}
              disabled={!canEditSalesBuckets}
            >
              <InputLabel>{text.bucketPreset}</InputLabel>
              <Select
                value={resolvePresetId(SALES_BUCKET_PRESETS, activeSalesBuckets)}
                label={text.bucketPreset}
                onChange={(event) => {
                  const preset = SALES_BUCKET_PRESETS.find(
                    (candidate) => candidate.id === event.target.value
                  );
                  if (preset) updateActiveSalesBuckets(preset.values);
                }}
              >
                {SALES_BUCKET_PRESETS.map((preset) => (
                  <MenuItem key={preset.id} value={preset.id}>
                    {preset.label}
                  </MenuItem>
                ))}
                <MenuItem value="custom" disabled>{text.customPreset}</MenuItem>
              </Select>
            </FormControl>
          </Stack>
        </Stack>
        {hiddenCustomStyleCount > 0 && (
          <Alert severity="warning">
            {hiddenCustomStyleCount} style(s) use custom buckets and are not shown in the
            customer-default table. Select each style in the bucket target to edit its prices.
          </Alert>
        )}

        <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
          {loadingCustomers || loadingStyles ? (
            <Stack spacing={1} sx={{ p: 2 }}>
              {Array.from({ length: 5 }, (_value, index) => (
                <Skeleton key={index} height={44} variant="rounded" />
              ))}
            </Stack>
          ) : (
            <TableContainer>
              <Table data-table-kind="entry" data-table-layout="wide" size="small" sx={{ minWidth: 1450 }}>
                <TableHead>
                  {selectedStyleId && (
                    <TableRow>
                      <TableCell
                        colSpan={activeSalesBuckets.length + 3}
                        sx={{ py: 1.25, backgroundColor: 'grey.50' }}
                      >
                        <Stack
                          direction={{ xs: 'column', lg: 'row' }}
                          spacing={1}
                          alignItems={{ lg: 'center' }}
                        >
                          <ToggleButtonGroup data-focus-next="group"
                            size="small"
                            exclusive
                            value={selectedStyleUsesCustomBuckets ? 'custom' : 'customer'}
                            onChange={(_event, value) => {
                              if (!value) return;
                              if (value === 'custom') {
                                setStyleBuckets((previous) => ({
                                  ...previous,
                                  [styleBucketKey]: [...resolvedCustomerBuckets],
                                }));
                              }
                              setStyleBucketModes((previous) => ({
                                ...previous,
                                [styleBucketKey]: value,
                              }));
                            }}
                          >
                            <ToggleButton value="customer">
                              {text.useCustomerDefault}
                            </ToggleButton>
                            <ToggleButton value="custom">
                              {text.useStyleBuckets}
                            </ToggleButton>
                          </ToggleButtonGroup>

                          <FormControl size="small" sx={{ minWidth: 190 }}>
                            <InputLabel>{text.styleCurrency}</InputLabel>
                            <Select
                              value={styleCurrencyOverrides[String(selectedStyleId)] || ''}
                              label={text.styleCurrency}
                              disabled={savingCurrency || dirtyPriceChanges.length > 0}
                              onChange={(event) => saveCurrencySetting({
                                styleId: Number(selectedStyleId),
                                nextCurrencyCode: event.target.value,
                              })}
                            >
                              <MenuItem value="">{text.useDefaultCurrency} ({currencyCode})</MenuItem>
                              {CURRENCY_CODES.map((code) => <MenuItem key={code} value={code}>{code}</MenuItem>)}
                            </Select>
                          </FormControl>


                        </Stack>
                      </TableCell>
                    </TableRow>
                  )}
                  <TableRow>
                    <TableCell sx={{ minWidth: 190, fontWeight: 800, position: 'sticky', left: 0, zIndex: 4 }}>
                      {text.style}
                    </TableCell>
                    <TableCell sx={{ minWidth: 120, fontWeight: 800, position: 'sticky', left: 190, zIndex: 4 }}>
                      {text.styleCode}
                    </TableCell>
                    {activeSalesBuckets.map((quantity) => (
                      <TableCell key={quantity} align="center" sx={{ minWidth: 92, fontWeight: 800 }}>
                        <Chip
                          size="small"
                          label={`${formatNumberWithCommas(quantity, { locale: resolveNumberLocale(languageCode) })}~`}
                          color={selectedStyleUsesCustomBuckets ? 'primary' : 'default'}
                          onDelete={
                            canEditSalesBuckets
                              ? () => updateActiveSalesBuckets(
                                  activeSalesBuckets.filter(
                                    (candidate) => candidate !== quantity
                                  )
                                )
                              : undefined
                          }
                        />
                      </TableCell>
                    ))}
                    <TableCell align="center" sx={{ minWidth: 155, px: 0.75 }}>
                      <Stack direction="row" spacing={0.5} alignItems="center">
                        <NumericTextField
                          size="small"
                          value={newSalesBucket}
                          onChange={(event) =>
                            setNewSalesBucket(event.target.value.replace(/\D/g, ''))
                          }
                          onKeyDown={(event) => {
                            if (keyboardAction(event,'lookup') === 'confirm') { event.preventDefault(); addSalesBucket(); }
                          }}
                          placeholder={text.quantity}
                          disabled={!canEditSalesBuckets}
                          inputProps={{
                            inputMode: 'numeric',
                            min: 1,
                            'aria-label': text.addQuantity,
                            style: { textAlign: 'right' },
                          }}
                          sx={{ width: 88 }}
                        />
                        <Button
                          size="small"
                          variant="outlined"
                          aria-label={text.addQuantity}
                          onClick={addSalesBucket}
                          disabled={!canEditSalesBuckets || !newSalesBucket}
                          sx={{ minWidth: 36, px: 0.75 }}
                        >
                          <AddOutlinedIcon fontSize="small" />
                        </Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {!selectedCustomer && (
                    <TableStatusRow colSpan={activeSalesBuckets.length + 3} message={text.noCustomer} />
                  )}
                  {selectedCustomer && filteredStyles.length === 0 && (
                    <TableStatusRow colSpan={activeSalesBuckets.length + 3} message={text.noStyles} />
                  )}
                  {displayedStyles.map((style) => (
                    <PricingRow
                      key={style.id}
                      style={style}
                      quantities={activeSalesBuckets}
                      scopePrefix={`${selectedCustomerId}:${SALES_PRICING_BASIS}:${resolveStyleCurrencyCode(style.id)}:`}
                      draftPrices={draftPrices}
                      focusedPriceKey={focusedPriceKey}
                      focusedPriceValue={focusedPriceValue}
                      currencyCode={resolveStyleCurrencyCode(style.id)}
                      languageCode={languageCode}
                      unitPriceLabel={text.unitPrice}
                      disabled={loadingPrices || savingPrices}
                      onPriceChange={handlePriceChange}
                      onPriceFocus={handlePriceFocus}
                      onPriceBlur={handlePriceBlur}
                    />
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Paper>
      </PageContentStack>
      <Dialog
        open={Boolean(bucketConfirmation)}
        onClose={() => closeBucketConfirmation(false)}
        aria-labelledby="bucket-change-dialog-title"
      >
        <DialogTitle id="bucket-change-dialog-title">
          {text.confirmBucketChange || 'Change buckets'}
        </DialogTitle>
        <DialogContent>
          <DialogContentText component="div">
            <Stack spacing={1}>
              <Typography>{bucketConfirmation?.targetLabel}</Typography>
              <Typography>
                {text.addedBuckets}: {bucketConfirmation?.added?.join(', ') || text.none}
              </Typography>
              <Typography>
                {text.removedBuckets}: {bucketConfirmation?.removed?.join(', ') || text.none}
              </Typography>
              <Typography>{text.bucketChangeImpact}</Typography>
            </Stack>
          </DialogContentText>
        </DialogContent>
        <DialogActions>

          <Button variant="contained" onClick={() => closeBucketConfirmation(true)}>
            {text.confirmBucketChange || 'Change buckets'}
          </Button>
        </DialogActions>
      </Dialog>
      <Popover
        open={Boolean(noticeAnchorEl)}
        anchorEl={noticeAnchorEl}
        onClose={() => setNoticeAnchorEl(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      >
        <Box sx={{ p: 2, maxWidth: 320 }}>
          <Typography variant="body2" sx={{ fontWeight: 800, mb: 0.5 }}>
            {text.noticeTitle}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {text.noticeBody}
          </Typography>
        </Box>
      </Popover>
    </AppPageContainer>
  );
};

export default function ScopedCustomerPricingBoard() {
  const {activeOrgId} = useAuth();
  return <CustomerPricingBoard key={activeOrgId || "none"}/>;
}
