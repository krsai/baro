import {explainUserNotice} from '../../../utils/userNotice';
import {TableActionsCell,TableActionsHeader} from '../../../components/TableActions';
import {RecordInteractionScope, RecordRow, RecordOpenButton, RecordText} from '../../../components/RecordInteraction';
import Dialog from '../../../components/AppDialog';
import TableStatusRow from '../../../components/TableStatusRow';
import useChangeDrivenEffect from '../../../hooks/useChangeDrivenEffect';
import AppNotice from '../../../components/AppNotice';

import SearchPanel from '../../../components/SearchPanel';
import StyleProductPicker from './StyleProductPicker';
import DeleteActionButton from '../../../components/DeleteActionButton';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import { waitForAtSyncJob } from '../../../utils/atSyncJob.mjs';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import {Paper,Button,Chip,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,Box,IconButton,DialogActions,DialogContent,DialogContentText,DialogTitle,Tooltip} from '@mui/material';
import { useAppActions } from '../../../context/AppContext';
import { useAuth } from '../../../context/AuthContext';
import { useLanguage } from '../../../context/LanguageContext';
import AppPageContainer from '../../../components/AppPageContainer';
import SearchInput from '../../../components/SearchInput';
import useWorkspaceRefreshOnEvent from '../../../hooks/useWorkspaceRefreshOnEvent';
import { getUiMessage } from '../../../constants/uiMessages';
import StyleDetail from './StyleDetail';
import {
  fetchStyles as fetchStylesFromApi,
  deleteStyle,
} from '../../../utils/styleApi';
import { buildQueryString, requestJSON } from '../../../utils/apiClient';
import { formatNumberWithCommas } from '../../../utils/numberFormat';
import { resolveCustomerDisplayName } from '../../../utils/appLanguage';
import { WORKSPACE_DATA_TOPICS } from '../../../utils/workspaceDataEvents';
import { runRefreshTasks } from '../../../utils/refreshTasks.mjs';
import {
  DEFAULT_TIME_REF_QUANTITY,
  calculateProcessDisplayAtTotalForOrderQuantity,
  calculateProcessTotalForOrderQuantity,
  hasCompleteDisplayableProcessAtTime,
  hasAnyProcessTime,
  normalizeProcesses,
  resolveProcessStTotalSecondsForOrderQuantity,
  resolveStyleAtPredictionReliability,
  resolveProcessStPerPieceSeconds,
} from '../../../utils/processTime';
import {
  calculateDivergencePercent,
  formatDivergencePercentLabel,
  resolveDivergenceColor,
  resolveDivergenceMeta,
} from '../../../utils/timeDivergence';
import { resolveReliabilityRiskColor } from '../../../utils/reliabilityColor';

const { useDeferredValue } = React;
const TIME_REFERENCE_QUANTITY_LABEL = formatNumberWithCommas(DEFAULT_TIME_REF_QUANTITY, {
  maximumFractionDigits: 0,
});
const formatTimeReferenceColumnLabel = (label) => `${label}(${TIME_REFERENCE_QUANTITY_LABEL})`;

const AT_RELIABILITY_CHIP_SX = {
  height: 18,
  '& .MuiChip-label': { px: 0.75, fontSize: '0.65rem', lineHeight: 1.1, fontWeight: 400 },
};
const ST_AT_GAP_CHIP_SX = {
  height: 18,
  '& .MuiChip-label': { px: 0.75, fontSize: '0.65rem', lineHeight: 1.1, fontWeight: 400 },
};
const formatAtReliabilityLabel = (reliability) => {
  if (reliability?.percent == null) return '—';
  const percent = Number(reliability?.percent);
  if (!Number.isFinite(percent)) return '0%';
  return `${Math.max(0, Math.min(100, Math.round(percent)))}%`;
};
const formatAtReliabilityBadgeLabel = (reliability, languageCode) => {
  const percent = formatAtReliabilityLabel(reliability);
  const partial = reliability?.percent != null && !reliability.complete;
  return `${percent}${partial ? (languageCode === 'ko' ? ' (일부)' : languageCode === 'vi' ? ' (một phần)' : ' (partial)') : ''}`;
};
const resolveStyleDeleteBlockedByWorkRecordsMessage = (languageCode) => {
  if (languageCode === 'en') {
    return 'Linked production, orders, assignments or source history prevent deletion.';
  }
  if (languageCode === 'vi') {
    return 'Không thể xóa style có hồ sơ sản xuất, đơn hàng, phân công hoặc dữ liệu nguồn liên kết.';
  }
  return '작업·주문·배정 등 연결된 이력이 있어 삭제할 수 없습니다.';
};
const resolveStAtGapPalette = resolveDivergenceColor;
const toTimestamp = (value) => {
  const timestamp = Date.parse(String(value || '').trim());
  return Number.isFinite(timestamp) ? timestamp : 0;
};
const compareStyleDefaultOrder = (left, right) => {
  const registrationDiff =
    toTimestamp(right?.registrationDate) - toTimestamp(left?.registrationDate);
  if (registrationDiff !== 0) return registrationDiff;

  const lifecycleDiff =
    toTimestamp(right?.updatedAt || right?.createdAt) -
    toTimestamp(left?.updatedAt || left?.createdAt);
  if (lifecycleDiff !== 0) return lifecycleDiff;

  const codeDiff = String(left?.styleCode || '').localeCompare(
    String(right?.styleCode || ''),
    undefined,
    { numeric: true, sensitivity: 'base' }
  );
  if (codeDiff !== 0) return codeDiff;

  return String(left?.name || '').localeCompare(String(right?.name || ''), undefined, {
    numeric: true,
    sensitivity: 'base',
  });
};

const toOrgId = (value) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};

const toPositiveInt = (value, fallback = 1) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const normalizeStyleSearchText = (value) => String(value ?? '').trim().toLowerCase();

const resolveSecondsUnitLabel = (languageCode) => {
  if (languageCode === 'en') return 'sec';
  if (languageCode === 'vi') return 'giây';
  return '초';
};

const formatLocalizedSeconds = (value, languageCode) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return '-';
  const rounded = Math.round(parsed);
  if (parsed > 0 && rounded === 0) return `<1${resolveSecondsUnitLabel(languageCode)}`;
  return `${formatNumberWithCommas(rounded)}${resolveSecondsUnitLabel(languageCode)}`;
};

const resolveStyleWorkspaceTabLabel = (languageCode, name) => {
  const resolvedName = String(name || '').trim() || '-';
  if (languageCode === 'ko') return `스타일: ${resolvedName}`;
  if (languageCode === 'vi') return `Style: ${resolvedName}`;
  return `Style: ${resolvedName}`;
};

const isAtSyncSuccessReason = (reason) => {
  const normalized = String(reason || 'done').trim().toLowerCase();
  return normalized === 'done' || normalized.startsWith('done+backfilled_');
};

const resolveAtSyncNonSuccessMessage = (languageCode, result) => {
  const monthKey =
    String(result?.trainingMonthKey || result?.diagnostics?.trainingMonthKey || '').trim() || '-';
  const reason = String(result?.reason || '').trim() || 'unknown';
  if (reason === 'no_completed_factory_months') return languageCode === 'ko'
    ? 'AT 학습에 사용할 월말까지 입력된 작업·출퇴근 기록이 없습니다.'
    : languageCode === 'vi' ? 'Chưa có tháng có dữ liệu công việc và chấm công đến cuối tháng để học AT.'
    : 'No completed factory months have both work and attendance entered through month-end.';
  if (languageCode === 'ko') {
    if (reason === 'no_fitted_metrics') {
      return `AT 갱신 미완료 (회귀식 생성 실패, 기준월 ${monthKey})`;
    }
    if (reason === 'no_initial_st_seeds') {
      return `AT 갱신 미완료 (초기 ST 시드 없음, 기준월 ${monthKey})`;
    }
    if (reason === 'no_metric_observations') {
      return `AT 갱신 미완료 (학습 관측치 없음, 기준월 ${monthKey})`;
    }
    return `AT 갱신 미완료 (${reason}, 기준월 ${monthKey})`;
  }
  if (languageCode === 'vi') {
    return `AT update incomplete (${reason}, thang ${monthKey})`;
  }
  return `AT update incomplete (${reason}, month ${monthKey})`;
};
const resolveAtSyncStatusTooltip = (languageCode, status, isLoading) => {
  const monthKey = status?.trainingMonthKey || '-';
  if (isLoading) {
    if (languageCode === 'en') return 'Checking whether AT needs an update.';
    if (languageCode === 'vi') return 'Dang kiem tra trang thai cap nhat AT.';
    return 'AT 갱신 필요 여부를 확인하는 중입니다.';
  }
  if (!status) {
    if (languageCode === 'en') return 'AT update status is not available.';
    if (languageCode === 'vi') return 'Chưa có trang thai cap nhat AT.';
    return 'AT 갱신 상태를 확인하지 못했습니다.';
  }
  if (status.needsUpdate) {
    if (languageCode === 'en') return `Refresh AT through ${monthKey}.`;
    if (languageCode === 'vi') return `Cập nhật AT den thang ${monthKey}.`;
    return `${monthKey} 기준 AT를 갱신합니다.`;
  }
  if (status.reason === 'no_source_work_logs') {
    if (languageCode === 'en') return `No work logs exist through ${monthKey}.`;
    if (languageCode === 'vi') return `Chưa có nhat ky san xuat den thang ${monthKey}.`;
    return `${monthKey}까지 갱신할 작업기록이 없습니다.`;
  }
  if (languageCode === 'en') return `AT is already up to date through ${monthKey}.`;
  if (languageCode === 'vi') return `AT da moi nhat den thang ${monthKey}.`;
  return `${monthKey} 기준 AT가 이미 최신입니다.`;
};

const StyleBoard = ({ onOpenStyle, refreshKey = 0 } = {}) => {
  const location = useLocation();
  const { styleId } = useParams();
  if (styleId && !onOpenStyle) {
    return <StyleDetail />;
  }

  const { activeOrgId, activeOrgType, accessProfile } = useAuth();
  const isBrand = activeOrgType === 'BRAND';
  const { languageCode } = useLanguage();
  const { navigateToPath, showNotification } = useAppActions();
  const canViewProcessSummary = activeOrgType === 'MANUFACTURER';
  const isStyleRouteActive = location.pathname === '/style';
  const [historyStyle, setHistoryStyle] = useState(null);
  const [orderHistory, setOrderHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(false);
 const [noticeHistoryErrorCause,setNoticeHistoryErrorCause]=useState(null);
  useEffect(() => { setHistoryStyle(null); }, [activeOrgId]);
  useEffect(() => {
    if (!historyStyle) return undefined;
    const controller = new AbortController();
    setOrderHistory([]);
    (setNoticeHistoryErrorCause(null), setHistoryError(false));
    setHistoryLoading(true);
    requestJSON(isBrand ? `/brand-sewing/orders${buildQueryString({orgId: activeOrgId})}` : `/styles/${encodeURIComponent(historyStyle.id)}/order-history${buildQueryString({
      orgId: activeOrgId, ownerOrgId: toOrgId(historyStyle.ownerOrgId),
    })}`, { signal: controller.signal, skipCache: true, skipGlobalLoading: true })
      .then(data => { if (!controller.signal.aborted) setOrderHistory(isBrand ? data.filter(order => order.items?.some(item => item.linkVerified && item.productId === historyStyle.id)).map(order => ({...order, quantity: order.items.filter(item => item.linkVerified && item.productId === historyStyle.id).reduce((sum,item) => sum + Number(item.totalQuantity || 0), 0)})) : Array.isArray(data) ? data : []); })
      .catch((noticeFailure) => { if (!controller.signal.aborted) (setNoticeHistoryErrorCause(noticeFailure), setHistoryError(true)); })
      .finally(() => { if (!controller.signal.aborted) setHistoryLoading(false); });
    return () => controller.abort();
  }, [historyStyle, activeOrgId, isBrand]);
  const [searchTerm, setSearchTerm] = useState('');
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const [styles, setStyles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
 const [noticeLoadErrorCause,setNoticeLoadErrorCause]=useState(null);
  const [isAtSyncRunning, setAtSyncRunning] = useState(false);
  const [isAtResetRunning, setAtResetRunning] = useState(false);
  const [atSyncStatus, setAtSyncStatus] = useState(null);
  const atStatusSequence = useRef(0);
  const mountedRef = useRef(true);
  const currentOrgRef = useRef(activeOrgId);
  currentOrgRef.current = activeOrgId;
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);
  useEffect(() => { setAtSyncRunning(false); setAtSyncStatus(null); }, [activeOrgId]);
  const [isAtSyncStatusLoading, setAtSyncStatusLoading] = useState(false);
  const [isAtResetConfirmOpen, setAtResetConfirmOpen] = useState(false);
  const [isConfirmOpen, setConfirmOpen] = useState(false);
  const [styleToDelete, setStyleToDelete] = useState(null);
  const refreshStyles = useCallback(async ({
    forceRefresh = false,
    throwOnError = false,
    notifyOnError = true,
  } = {}) => {
    setLoading(true);
    (setNoticeLoadErrorCause(null), setLoadError(false));
    try {
      const items = isBrand
        ? (await requestJSON('/brand-sewing/styles' + buildQueryString({orgId: activeOrgId}), {skipCache: true})).map(product => ({...product, ownerOrgId: activeOrgId, ...product.fields, styleCode: product.fields.code, customer: accessProfile?.orgName || accessProfile?.organizationName || '', canDelete: false}))
        : await fetchStylesFromApi({ orgId: activeOrgId, listOnly: true, forceRefresh, skipCache: true });
      if (!mountedRef.current || currentOrgRef.current !== activeOrgId) return items;
      setStyles(items);
      return items;
    } catch (error) {
      if (!mountedRef.current || currentOrgRef.current !== activeOrgId || error?.status === 499) return [];
      (setNoticeLoadErrorCause(error), setLoadError(true));
      if (notifyOnError) {
        showNotification(
          explainUserNotice(error, error?.message ||
            getUiMessage('styleBoard.fetchError', '스타일 목록을 불러오지 못했습니다.', languageCode), languageCode),
          'error'
        );
      }
      if (throwOnError) throw error;
      return [];
    } finally {
      if (mountedRef.current && currentOrgRef.current === activeOrgId) setLoading(false);
    }
  }, [activeOrgId, languageCode, showNotification, isBrand, accessProfile]);

  useEffect(() => {
    refreshStyles();
  }, [refreshStyles, refreshKey]);

  const refreshAtSyncStatus = useCallback(async ({ throwOnError = false, fresh = false } = {}) => {
    const sequence = ++atStatusSequence.current;
    if (!activeOrgId || !canViewProcessSummary) {
      setAtSyncStatus(null);
      return null;
    }
    setAtSyncStatusLoading(true);
    try {
      const status = await requestJSON(
        `/at-sync/status${buildQueryString({ orgId: activeOrgId, mode: 'previous', fresh: fresh ? 1 : undefined })}`, {skipCache:true,skipGlobalLoading:true}
      );
      if (!mountedRef.current || currentOrgRef.current !== activeOrgId || sequence !== atStatusSequence.current) return null;
      setAtSyncStatus(status);
      return status;
    } catch (error) {
      if (mountedRef.current && currentOrgRef.current === activeOrgId && sequence === atStatusSequence.current) setAtSyncStatus(null);
      if (throwOnError) throw error;
      return null;
    } finally {
      if (mountedRef.current && currentOrgRef.current === activeOrgId && sequence === atStatusSequence.current) setAtSyncStatusLoading(false);
    }
  }, [activeOrgId, canViewProcessSummary]);

  useChangeDrivenEffect(() => {
    if (!isStyleRouteActive) return;
    refreshAtSyncStatus();

  }, [refreshAtSyncStatus],{active:isStyleRouteActive});

  useWorkspaceRefreshOnEvent({
    orgId: activeOrgId,
    topics: [WORKSPACE_DATA_TOPICS.STYLES, WORKSPACE_DATA_TOPICS.ASSIGNMENT_BOARD, WORKSPACE_DATA_TOPICS.ORDERS, WORKSPACE_DATA_TOPICS.PAYROLL_SOURCES],
    isActive: isStyleRouteActive,
    isBlocked: loading,
    onRefresh: () => Promise.all([refreshStyles({ forceRefresh: true, throwOnError: true }), refreshAtSyncStatus({ fresh: true, throwOnError: true })]),
  });

  const handleRowDoubleClick = (style) => {
    if (onOpenStyle) return onOpenStyle(style);
    const ownerOrgId = toOrgId(style?.ownerOrgId);
    const query = buildQueryString({ ownerOrgId });
    navigateToPath(`/style/${style.id}${query}`, {
      label: resolveStyleWorkspaceTabLabel(languageCode, style?.name || style?.id),
    });
  };

  const handleAddNewClick = () => {
    if (onOpenStyle) return onOpenStyle(null);
    navigateToPath('/style/new', {
      label: getUiMessage('styleBoard.addStyle', '스타일 추가', languageCode),
    });
  };

  const handleAtSyncClick = useCallback(async () => {
    if (!activeOrgId || isAtSyncRunning || atSyncStatus?.needsUpdate !== true) return;
    setAtSyncRunning(true);
    try {
      const job = await requestJSON(
        `/at-sync/run-now${buildQueryString({ orgId: activeOrgId })}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'previous', background: true }),
        }
      );
      const result = await waitForAtSyncJob(job,jobId=>requestJSON(`/at-sync/jobs/${jobId}${buildQueryString({orgId:activeOrgId})}`,{skipCache:true,skipGlobalLoading:true,requestTimeoutMs:15000}));
      if (!mountedRef.current || currentOrgRef.current !== activeOrgId) return;
      await refreshStyles({ forceRefresh: true });
      await refreshAtSyncStatus({ fresh: true });
      if (isAtSyncSuccessReason(result?.reason)) {
        showNotification(
          getUiMessage(
            'styleBoard.atSyncSuccess',
            `AT 갱신 완료 (${result?.updatedProcesses ?? 0}개 공정, 기준월 ${result?.trainingMonthKey || '-'})`,
            languageCode
          ),
          'success'
        );
      } else {
        showNotification(resolveAtSyncNonSuccessMessage(languageCode, result), 'warning');
      }
    } catch (error) {
      if (!mountedRef.current || currentOrgRef.current !== activeOrgId || error?.status === 499) return;
      showNotification(
        explainUserNotice(error, (String(error?.message || '').startsWith('AT_SYNC_') ? getUiMessage('styleBoard.atSyncError','AT 갱신에 실패했습니다. 다시 시도해 주세요.',languageCode) : error?.message) ||
          getUiMessage(
            'styleBoard.atSyncError',
            'AT 갱신에 실패했습니다.',
            languageCode
          ), languageCode),
        'error'
      );
    } finally {
      if (mountedRef.current && currentOrgRef.current === activeOrgId) setAtSyncRunning(false);
    }
  }, [
    activeOrgId,
    atSyncStatus?.needsUpdate,
    isAtSyncRunning,
    languageCode,
    refreshAtSyncStatus,
    refreshStyles,
    showNotification,
  ]);

  const handleAtResetClick = useCallback((event) => {
    if (!activeOrgId || isAtSyncRunning || isAtResetRunning) return;
    event?.currentTarget?.blur();
    setAtResetConfirmOpen(true);
  }, [activeOrgId, isAtResetRunning, isAtSyncRunning]);

  const handleAtResetConfirmClose = useCallback(() => {
    if (isAtResetRunning) return;
    setAtResetConfirmOpen(false);
  }, [isAtResetRunning]);

  const handleAtResetConfirm = useCallback(async () => {
    if (!activeOrgId || isAtResetRunning) return;
    setAtResetRunning(true);
    try {
      const result = await requestJSON(
        `/at-sync/reset${buildQueryString({ orgId: activeOrgId })}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        }
      );
      setAtSyncStatus(result?.status ?? null);
      const followUpRefresh = await runRefreshTasks([
        () => refreshStyles({ forceRefresh: true, throwOnError: true, notifyOnError: false }),
        () => refreshAtSyncStatus({ throwOnError: true, fresh: true }),
      ]);
      const followUpRefreshFailed =
        result?.statusRefreshFailed === true || followUpRefresh.failed;
      showNotification(
        getUiMessage(
          followUpRefreshFailed
            ? 'styleBoard.atResetSuccessStatusRefreshFailed'
            : 'styleBoard.atResetSuccess',
          '',
          languageCode,
          {
            processCount: result?.styleProcessAtParamsReset ?? 0,
            legacyCount: result?.styleProcessJsonAtParamsReset ?? 0,
            bucketCount: result?.trainingBucketsDeleted ?? 0,
          }
        ),
        followUpRefreshFailed ? 'warning' : 'success'
      );
    } catch (error) {
      showNotification(
        explainUserNotice(error, error?.message ||
          getUiMessage(
            'styleBoard.atResetError',
            'AT 추정 초기화에 실패했습니다.',
            languageCode
          ), languageCode),
        'error'
      );
    } finally {
      setAtResetRunning(false);
      setAtResetConfirmOpen(false);
    }
  }, [
    activeOrgId,
    isAtResetRunning,
    languageCode,
    refreshAtSyncStatus,
    refreshStyles,
    showNotification,
  ]);

  const handleDeleteClick = (style, event) => {
    event.stopPropagation();
    if (style?.canDelete === false || style?.hasWorkRecords) {
      showNotification(resolveStyleDeleteBlockedByWorkRecordsMessage(languageCode), 'warning');
      return;
    }
    setStyleToDelete(style);
    setConfirmOpen(true);
  };

  const handleConfirmClose = () => {
    setConfirmOpen(false);
    setStyleToDelete(null);
  };

  const handleDeleteConfirm = async () => {
    if (!styleToDelete) return;
    if (styleToDelete.canDelete === false || styleToDelete.hasWorkRecords) {
      showNotification(resolveStyleDeleteBlockedByWorkRecordsMessage(languageCode), 'warning');
      handleConfirmClose();
      return;
    }

    try {
      await deleteStyle(styleToDelete.id, {
        orgId: activeOrgId,
        ownerOrgId: toOrgId(styleToDelete?.ownerOrgId),
      });
      setStyles((prevStyles) => prevStyles.filter((s) => s.id !== styleToDelete.id));
      showNotification(
        getUiMessage('styleBoard.deleteSuccess', '스타일이 삭제되었습니다.', languageCode),
        'success'
      );
    } catch (error) {
      showNotification(
        explainUserNotice(error, error?.message ||
          getUiMessage('styleBoard.deleteError', '스타일 삭제에 실패했습니다.', languageCode), languageCode),
        'error'
      );
    } finally {
      handleConfirmClose();
    }
  };

  const filteredStyles = useMemo(() => {
    const lower = normalizeStyleSearchText(deferredSearchTerm);
    if (!lower) {
      return styles;
    }
    return styles.filter((style) =>
      [
        style.name,
        style.customer,
        style.customerNameKo,
        style.customerNameVi,
        style.styleCode,
        style.id,
      ].some((value) => normalizeStyleSearchText(value).includes(lower))
    );
  }, [deferredSearchTerm, styles]);

  const rows = useMemo(
    () =>
      [...filteredStyles].sort(compareStyleDefaultOrder).map((style) => {
        const processes = normalizeProcesses(style.processes);
        const totalPT =
          calculateProcessTotalForOrderQuantity(
            processes,
            'pt',
            DEFAULT_TIME_REF_QUANTITY
          ) / DEFAULT_TIME_REF_QUANTITY;
        const totalAtSeconds = calculateProcessDisplayAtTotalForOrderQuantity(
          processes,
          DEFAULT_TIME_REF_QUANTITY,
          style.timeBucketQuantities
        );
        const totalAT =
          totalAtSeconds == null ? null : totalAtSeconds / DEFAULT_TIME_REF_QUANTITY;
        const totalST =
          processes.reduce((sum, process) => {
            const stTotalSeconds = resolveProcessStTotalSecondsForOrderQuantity(
              process,
              DEFAULT_TIME_REF_QUANTITY
            );
            if (stTotalSeconds == null) return sum;
            return sum + stTotalSeconds;
          }, 0) / DEFAULT_TIME_REF_QUANTITY;
        const hasTotalST = processes.some(
          (process) =>
            resolveProcessStPerPieceSeconds(process, DEFAULT_TIME_REF_QUANTITY) != null
        );
        const hasTotalPT = hasAnyProcessTime(processes, 'pt');
        const hasTotalAT = hasCompleteDisplayableProcessAtTime(
          processes,
          DEFAULT_TIME_REF_QUANTITY,
          style.timeBucketQuantities
        );
        const styleAtReliability = resolveStyleAtPredictionReliability(processes);
        const stGapPercent =
          hasTotalAT && hasTotalST
            ? calculateDivergencePercent(totalST, totalAT)
            : null;
        return {
          ...style,
          totalPT,
          totalAT,
          totalST,
          hasTotalPT,
          hasTotalAT,
          hasTotalST,
          styleAtReliability,
          stGapPercent,
          stGapMeta: resolveDivergenceMeta(stGapPercent),
        };
      }),
    [canViewProcessSummary, filteredStyles]
  );

  const atSyncNeedsUpdate = atSyncStatus?.needsUpdate === true;
  const atSyncButtonDisabled =
    isAtSyncRunning || isAtSyncStatusLoading || !activeOrgId || !atSyncNeedsUpdate;
  const atSyncButtonTooltip = resolveAtSyncStatusTooltip(
    languageCode,
    atSyncStatus,
    isAtSyncStatusLoading
  );
  const hasResettableAtData = Number(atSyncStatus?.resettableItemCount || 0) > 0;
  const atResetButtonDisabled =
    isAtSyncRunning || isAtResetRunning || isAtSyncStatusLoading || !activeOrgId || !hasResettableAtData;
  const atResetButtonTooltip = !hasResettableAtData
    ? (languageCode === 'en'
        ? 'There is no learned AT data to clear.'
        : languageCode === 'vi'
          ? 'Không có dữ liệu AT đã học để xóa.'
          : '초기화할 AT 학습 데이터가 없습니다.')
    : languageCode === 'en'
      ? 'Clear learned AT values and training buckets so AT can be recalculated.'
      : languageCode === 'vi'
        ? 'Xóa gia tri AT da hoc va bucket hoc de tinh lai AT.'
        : '학습된 AT 값과 학습 버킷을 비워 AT를 다시 계산할 수 있게 합니다.';

  return (
    <AppPageContainer
      title={getUiMessage('menu.style', '스타일', languageCode)}
      titleActions={(
        <Box sx={{ display: 'flex', gap: 1 }}>
          {canViewProcessSummary && <StyleProductPicker orgId={activeOrgId} languageCode={languageCode} refreshKey={styles} isActive={isStyleRouteActive} onTaken={async () => refreshStyles({ forceRefresh: true })} />}
          {canViewProcessSummary ? (
            <Tooltip title={atSyncButtonTooltip}>
              <span>
                <Button
                  onClick={handleAtSyncClick}
                  variant="outlined"
                  color="primary"
                  disabled={atSyncButtonDisabled}
                >
                  {isAtSyncRunning
                    ? getUiMessage('styleBoard.atSyncRunning', 'AT 갱신 중...', languageCode)
                    : isAtSyncStatusLoading
                      ? getUiMessage('styleBoard.atSyncChecking', 'AT 확인 중...', languageCode)
                      : getUiMessage('styleBoard.atSync', 'AT 갱신', languageCode)}
                </Button>
              </span>
            </Tooltip>
          ) : null}
          {canViewProcessSummary ? (
            <Tooltip title={atResetButtonTooltip}>
              <span>
                <Button
                  onClick={handleAtResetClick}
                  variant="outlined"
                  color="warning"
                  disabled={atResetButtonDisabled}
                >
                  {isAtResetRunning
                    ? getUiMessage('styleBoard.atResetRunning', 'AT 초기화 중...', languageCode)
                    : getUiMessage('styleBoard.atReset', 'AT 초기화', languageCode)}
                </Button>
              </span>
            </Tooltip>
          ) : null}
          <Button onClick={handleAddNewClick} variant="contained" color="primary" disabled={isBrand && (loading || loadError)}>
            {getUiMessage('styleBoard.addStyle', '스타일 추가', languageCode)}
          </Button>
        </Box>
      )}
      toolbar={(
        <SearchPanel onReset={()=>setSearchTerm('')}
          search={(
            <SearchInput
              placeholder={getUiMessage(
                'styleBoard.searchPlaceholder',
                '스타일명 또는 고객사 검색...',
                languageCode
              )}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          )}
        />
      )}
    >
      {loadError && <AppNotice cause={noticeLoadErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>refreshStyles({forceRefresh:true})}>{languageCode === 'ko' ? '\uB2E4\uC2DC \uC870\uD68C' : languageCode === 'vi' ? 'T\u1EA3i l\u1EA1i' : 'Reload'}</Button>}>{getUiMessage('styleBoard.fetchError', '', languageCode)}</AppNotice>}
      <Paper variant="outlined" sx={{ width: '100%', overflow: 'hidden', borderRadius: 2 }}>
        <TableContainer>
          <Table data-table-kind="records"
            stickyHeader
            aria-label={getUiMessage('styleBoard.tableAriaLabel', 'Style list table', languageCode)}
            size="small"
            sx={{ tableLayout: 'fixed', minWidth: canViewProcessSummary ? 1080 : 600 }}
          >
            <TableHead>
              <TableRow>
                <TableCell sx={{ width: 140 }}>
                  {getUiMessage('styleBoard.customer', '고객사', languageCode)}
                </TableCell>
                <TableCell>
                  {getUiMessage('styleBoard.styleName', '스타일명', languageCode)}
                </TableCell>
                {canViewProcessSummary ? (
                  <TableCell sx={{ width: 110 }}>{formatTimeReferenceColumnLabel('PT')}</TableCell>
                ) : null}
                {canViewProcessSummary ? (
                  <TableCell sx={{ width: 160 }}>{formatTimeReferenceColumnLabel('ST')}</TableCell>
                ) : null}
                {canViewProcessSummary ? (
                  <TableCell sx={{ width: 160 }}>{formatTimeReferenceColumnLabel('AT')}</TableCell>
                ) : null}
                <TableActionsHeader languageCode={languageCode} align="right" sx={{ width: isBrand ? 96 : 128 }}>
                  {getUiMessage('styleBoard.action', '작업', languageCode)}
                </TableActionsHeader>
              </TableRow>
            </TableHead>
            <RecordInteractionScope>
              {!loadError && rows.length === 0 && (
                <TableStatusRow colSpan={canViewProcessSummary ? 6 : 3} languageCode={languageCode} state={loading?"loading":"empty"}/>
              )}
              {rows.map((style) => {
                const deleteBlocked = loading || style.canDelete !== true || Boolean(style.hasWorkRecords);
                const deleteTooltipTitle = deleteBlocked
                  ? resolveStyleDeleteBlockedByWorkRecordsMessage(languageCode)
                  : getUiMessage('common.delete', '삭제', languageCode);
                return (
                  <RecordRow openPresentation="page"
                    hover
                    key={style.id}
                      recordKey={style.id} onOpen={() => handleRowDoubleClick(style)}
                    sx={{ cursor: 'pointer' }}
                  >
                    <TableCell sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={resolveCustomerDisplayName({ name: style.customer, nameKo: style.customerNameKo, nameVi: style.customerNameVi }, languageCode) || ''}>
                      {resolveCustomerDisplayName({ name: style.customer, nameKo: style.customerNameKo, nameVi: style.customerNameVi }, languageCode) || '-'}
                    </TableCell>
                    <TableCell sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={style.name || ''}>
                      <RecordText >{style.name || '-'}</RecordText>
                    </TableCell>
                    {canViewProcessSummary ? (
                      <TableCell>
                        {style.hasTotalPT ? formatLocalizedSeconds(style.totalPT, languageCode) : '-'}
                      </TableCell>
                    ) : null}
                    {canViewProcessSummary ? (
                      <TableCell>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                          {style.hasTotalST ? formatLocalizedSeconds(style.totalST, languageCode) : '-'}
                          {style.hasTotalAT && style.hasTotalST && style.stGapPercent != null && (
                            <Tooltip
                              title={
                                style.stGapMeta?.needsReview
                                  ? `ST가 AT보다 ${formatDivergencePercentLabel(style.stGapPercent)} 차이나 ST 조정 검토가 필요합니다.`
                                  : `AT 대비 ST 차이율 ${formatDivergencePercentLabel(style.stGapPercent)}`
                              }
                            >
                              <Chip
                                size="small"
                                label={formatDivergencePercentLabel(style.stGapPercent)}
                                sx={{
                                  ...ST_AT_GAP_CHIP_SX,
                                  backgroundColor: resolveStAtGapPalette(style.stGapMeta).bg,
                                  color: resolveStAtGapPalette(style.stGapMeta).text,
                                }}
                              />
                            </Tooltip>
                          )}
                        </Box>
                      </TableCell>
                    ) : null}
                    {canViewProcessSummary ? (
                      <TableCell>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                          {style.hasTotalAT ? formatLocalizedSeconds(style.totalAT, languageCode) : '-'}
                          {style.styleAtReliability?.percent != null && (
                            <Chip
                              size="small"
                              label={formatAtReliabilityBadgeLabel(style.styleAtReliability, languageCode)}
                              title={languageCode === 'ko' ? `전체 수량 기록을 검증하며 표시 수량과 무관합니다. 신뢰도 = 100% − 검증 예상 상대오차.${style.styleAtReliability.percent == null ? ' 전체 예측 오차를 검증할 기록이 부족합니다.' : ` 합산 예상 절대오차 약 ${formatLocalizedSeconds(style.styleAtReliability.errorSeconds, languageCode)}.`} 적중 확률이나 통계적 신뢰구간이 아닙니다. 검증 공정 ${style.styleAtReliability.validatedProcessCount}/${style.styleAtReliability.processCount} · 시간 비중 ${style.styleAtReliability.coveragePercent}%.${style.styleAtReliability.complete ? '' : ' 검증 가능한 공정만의 값입니다.'}` : languageCode === 'vi' ? `Độ tin cậy = 100% − sai số tương đối dự kiến, không phải xác suất hay khoảng tin cậy. Sai số tuyệt đối ${style.styleAtReliability.percent == null ? '—' : formatLocalizedSeconds(style.styleAtReliability.errorSeconds, languageCode)}. Công đoạn kiểm định ${style.styleAtReliability.validatedProcessCount}/${style.styleAtReliability.processCount}; tỷ trọng thời gian ${style.styleAtReliability.coveragePercent}%.` : `Overall reliability across all quantities, independent of display quantity = 100% − expected relative validation error; not a probability or confidence interval. Summed expected absolute error: ${style.styleAtReliability.percent == null ? 'unavailable' : formatLocalizedSeconds(style.styleAtReliability.errorSeconds, languageCode)}. Validated processes ${style.styleAtReliability.validatedProcessCount}/${style.styleAtReliability.processCount}; time coverage ${style.styleAtReliability.coveragePercent}%.`}
                              sx={{
                                ...AT_RELIABILITY_CHIP_SX,
                                backgroundColor: style.styleAtReliability.percent == null ? 'grey.200' : resolveReliabilityRiskColor(style.styleAtReliability.percent).bg,
                                color: style.styleAtReliability.percent == null ? 'text.secondary' : resolveReliabilityRiskColor(style.styleAtReliability.percent).text,
                              }}
                            />
                          )}
                        </Box>
                      </TableCell>
                    ) : null}
                    <TableActionsCell languageCode={languageCode} align="right" onDoubleClick={event => event.stopPropagation()}>
                      <Box sx={{display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 1, whiteSpace: 'nowrap'}}>
                      <Tooltip title={getUiMessage('styleBoard.orderHistory', '주문 내역', languageCode)}>
                        <IconButton size="small" color="primary" aria-label={getUiMessage('styleBoard.orderHistory', '주문 내역', languageCode)} onClick={event => { event.stopPropagation(); setHistoryStyle(style); }}>
                          <ReceiptLongOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      {!isBrand && <Tooltip title={deleteTooltipTitle}>
                        <span
                          onClick={(event) => event.stopPropagation()}
                          onDoubleClick={(event) => event.stopPropagation()}
                          style={{ display: 'inline-flex' }}
                        >
                          <DeleteActionButton
                            aria-label="delete"
                            size="small"
                            disabled={deleteBlocked}
                            onClick={(event) => handleDeleteClick(style, event)}
                           />
                        </span>
                      </Tooltip>}
                      </Box>
                    </TableActionsCell>
                  </RecordRow>
                );
              })}
            </RecordInteractionScope>
          </Table>
        </TableContainer>
      </Paper>
      <Dialog open={Boolean(historyStyle)} onClose={() => setHistoryStyle(null)} fullWidth maxWidth="sm" aria-labelledby="style-order-history-title">
        <DialogTitle id="style-order-history-title">{getUiMessage('styleBoard.orderHistory', '주문 내역', languageCode)}</DialogTitle>
        <DialogContent dividers>
          <Box sx={{ mb: 2 }}>{historyStyle?.name} · {historyStyle?.styleCode}</Box>
          {historyLoading || historyError ? (
            <Box role={historyError ? 'alert' : 'status'} sx={{ color: historyError ? 'error.main' : 'text.secondary' }}>
              {explainUserNotice(noticeHistoryErrorCause, getUiMessage(historyError ? 'styleBoard.orderHistoryError' : 'styleBoard.orderHistoryLoading', '', languageCode), languageCode, {requireReason:true})}
            </Box>
          ) : (
            <TableContainer>
              <Table data-table-kind="summary" size="small">
                <TableHead><TableRow>
                  {['orderHistoryNumber', 'orderHistoryDate', 'orderHistoryDue', 'orderHistoryQuantity'].map(key => (
                    <TableCell key={key} align={key === 'orderHistoryQuantity' ? 'right' : 'left'} sx={{ whiteSpace: 'nowrap' }}>{getUiMessage(`styleBoard.${key}`, '', languageCode)}</TableCell>
                  ))}
                </TableRow></TableHead>
                <TableBody>
                  {orderHistory.map(order => <TableRow key={order.id}>
                    <TableCell>{order.orderNumber || '-'}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{order.createdAt ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(order.createdAt)) : '-'}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{order.dueDate || '-'}</TableCell>
                    <TableCell align="right">{formatNumberWithCommas(order.quantity)}</TableCell>
                  </TableRow>)}
                  {orderHistory.length === 0 && <TableStatusRow colSpan={4} languageCode={languageCode} state="empty"/>}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </DialogContent>
        <DialogActions><Button onClick={() => setHistoryStyle(null)}>{getUiMessage('common.close', '닫기', languageCode)}</Button></DialogActions>
      </Dialog>
      <Dialog open={isAtResetConfirmOpen} onClose={handleAtResetConfirmClose}>
        <DialogTitle>
          {getUiMessage('styleBoard.atResetDialogTitle', 'AT 추정 초기화 확인', languageCode)}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {getUiMessage(
              'styleBoard.atResetDialogDescription',
              '학습된 AT 값과 AT 학습 버킷을 비웁니다. 작업기록과 출퇴근 원본 데이터는 삭제하지 않습니다. 초기화 후 AT 갱신을 다시 실행할 수 있습니다.',
              languageCode
            )}
          </DialogContentText>
        </DialogContent>
        <DialogActions>

          <Button onClick={handleAtResetConfirm} color="warning" disabled={isAtResetRunning}>
            {isAtResetRunning
              ? getUiMessage('styleBoard.atResetRunning', 'AT 초기화 중...', languageCode)
              : getUiMessage('styleBoard.atReset', 'AT 초기화', languageCode)}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={isConfirmOpen} onClose={handleConfirmClose}>
        <DialogTitle>
          {getUiMessage('styleBoard.deleteDialogTitle', '스타일 삭제 확인', languageCode)}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {getUiMessage(
              'styleBoard.deleteDialogDescription',
              `정말로 '${styleToDelete?.name || ''}' 스타일을 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.`,
              languageCode,
              { name: styleToDelete?.name || '-' }
            )}
          </DialogContentText>
        </DialogContent>
        <DialogActions>

          <Button onClick={handleDeleteConfirm} color="error">
            {getUiMessage('common.delete', '삭제', languageCode)}
          </Button>
        </DialogActions>
      </Dialog>
    </AppPageContainer>
  );
};

export default StyleBoard;

