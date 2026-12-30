import WorkRecordKindSelect from './WorkRecordKindSelect';
import WorkRecordCreateActions from './WorkRecordCreateActions';
import ResultViewport from '../../../components/ResultViewport';
import {explainUserNotice} from '../../../utils/userNotice';
import {formatNumericValue} from '../../../utils/numericPresentation.mjs';
import {deletionErrorMessage} from '../../../constants/deletionPolicy';
import {TableActionsCell,TableActionsHeader} from '../../../components/TableActions';
import {RecordInteractionScope, RecordRow, RecordOpenButton, RecordText} from '../../../components/RecordInteraction';
import Dialog from '../../../components/AppDialog';

import SearchPanel from '../../../components/SearchPanel';
import useWorkspaceRefreshOnEvent from '../../../hooks/useWorkspaceRefreshOnEvent';
import DeleteActionButton from '../../../components/DeleteActionButton';
import { usePageDialogs } from '../../../components/PageDialogProvider';
import QueryFeedback from '../../../components/QueryFeedback';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {Box,Button,Chip,DialogActions,DialogContent,DialogTitle,FormControl,InputLabel,MenuItem,Paper,Select,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,Tooltip,Typography} from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import DownloadIcon from '@mui/icons-material/Download';
import dayjs from 'dayjs';
import 'dayjs/locale/en';
import 'dayjs/locale/ko';
import 'dayjs/locale/vi';
import AppPageContainer from '../../../components/AppPageContainer';
import DateRangeSelector from '../../../components/DateRangeSelector';
import PageSectionHeader from '../../../components/PageSectionHeader';
import PageActions from '../../../components/PageActions';
import SearchInput from '../../../components/SearchInput';
import TableStatusRow from '../../../components/TableStatusRow';
import { getUiMessage } from '../../../constants/uiMessages';
import { useAppActions } from '../../../context/AppContext';
import { useAuth } from '../../../context/AuthContext';
import { useLanguage } from '../../../context/LanguageContext';
import { buildQueryString, requestJSON } from '../../../utils/apiClient';
import { formatCurrency } from '../../../utils/currencyFormat';
import {
  DEFAULT_FACTORY_MANAGEMENT_START_DATE_KEY,
  isDateBeforeFactoryManagementStart,
  resolveScopedFactoryManagementStartDateKey,
} from '../../../utils/factoryManagementStart';
import { deleteWorkLog, loadWorkLogs } from './workLogStorage';
import { downloadWorkLogs, resolveWorkLogExportRange, loadMonthlyWorkLogDetails } from './workLogExport';
import QuantityImportReviewTable from './QuantityImportReviewTable';
import {
  extractWorkLogImportIssueRows,
  downloadWorkLogImportIssues,
  formatWorkLogImportError,
  importWorkLogRows,
  parseWorkLogImportWorkbook,
} from './workLogImport';

const TEXT = {
  export: { ko: '월별 상세 엑셀', en: 'Monthly Details Excel', vi: 'Excel Chi Tiết Hằng Tháng' },
  exportError: { ko: '작업 기록을 다운로드하지 못했습니다. 다시 시도해 주세요.', en: 'Could Not Download Work Records. Please Try Again.', vi: 'Không Thể Tải Nhật Ký Công Việc. Vui Lòng Thử Lại.' },
  import: { ko: '파일 업로드', en: 'Import File', vi: 'Nhap tep' },
  importSuccess: {
    ko: '엑셀 작업기록을 저장했습니다.',
    en: 'Excel work logs imported.',
    vi: 'Da nhap ghi chep tu Excel.',
  },
  importError: {
    ko: '엑셀 작업기록 업로드에 실패했습니다.',
    en: 'Failed to import Excel work logs.',
    vi: 'Không thể nhap ghi chep Excel.',
  },
  importDataErrorToast: {
    ko: '데이터 오류로 저장하지 못했습니다. 상세 내용을 확인해 주세요.',
    en: 'Import failed due to data errors. Check the details.',
    vi: 'Nhap that bai do loi du lieu. Vui lòng kiem tra chi tiet.',
  },
  importIssueDialogTitle: {
    ko: '작업기록 파일 업로드 오류',
    en: 'Work-log import errors',
    vi: 'Loi nhap tep ghi chep',
  },
  importIssueDialogDescription: {
    ko: '아래 행을 엑셀 파일에서 수정한 뒤 다시 업로드해 주세요.',
    en: 'Fix the rows below in the Excel file, then import again.',
    vi: 'Sua cac dong ben duoi trong tep Excel roi nhap lai.',
  },
  importIssueLocation: { ko: '위치', en: 'Location', vi: 'Vi tri' },
  importIssueReason: { ko: '오류 사유', en: 'Reason', vi: 'Ly do' },
  downloadErrors: { ko: '오류 다운로드', en: 'Download Errors', vi: 'Tải Lỗi Xuống' },
  downloadError: { ko: '오류 파일을 다운로드하지 못했습니다.', en: 'Failed To Download The Error File.', vi: 'Không Thể Tải Tệp Lỗi Xuống.' },
  close: { ko: '닫기', en: 'Close', vi: 'Dong' },
  add: { ko: '기록 추가', en: 'Add Log', vi: 'Them ghi chep' },
  searchPlaceholder: {
    ko: '날짜, 공장 검색',
    en: 'Search date or factory',
    vi: 'Tìm ngày hoặc nhà máy',
  },
  kind: { ko: '구분', en: 'Type', vi: 'Loại' },
  EMPLOYEE: { ko: '자체 작업', en: 'In-house', vi: 'Nội bộ' },
  OUTSOURCING: { ko: '외주 작업', en: 'Outsourced', vi: 'Gia công' },
  workDate: { ko: '작업일자', en: 'Work Date', vi: 'Ngay lam viec' },
  factory: { ko: '공장', en: 'Factory', vi: 'Nhà máy' },
  selectFactory: { ko: '공장 선택', en: 'Select factory', vi: 'Chon nha may' },
  workers: { ko: '작업자', en: 'Workers', vi: 'Cong nhan' },
  partnerCount: { ko: '업체 수', en: 'Vendors', vi: 'So doi tac' },
  items: { ko: '기록 건수', en: 'Entries', vi: 'So dong' },
  averageCtPerWorker: {
    ko: '1인 일 평균 CT',
    en: 'Avg CT / Worker / Day',
    vi: 'CT trung binh / nguoi / ngay',
  },
  averageUnitPrice: {
    ko: '평균 단가',
    en: 'Avg Unit Price',
    vi: 'Don gia trung binh',
  },
  currencyUnit: { ko: '동', en: 'VND', vi: 'đồng' },
  loading: {
    ko: '기록을 불러오는 중입니다.',
    en: 'Loading logs...',
    vi: 'Đang tải ghi chep...',
  },
  empty: {
    ko: '해당 기간에 기록이 없습니다.',
    en: 'No logs found for this period.',
    vi: 'Không có ghi chep trong giai doan nay.',
  },
  fetchError: {
    ko: '기록을 불러오지 못했습니다.',
    en: 'Failed to load logs.',
    vi: 'Không thể tai ghi chep.',
  },
  deleteConfirm: {
    ko: '이 기록을 삭제하시겠습니까?',
    en: 'Delete this log?',
    vi: 'Ban co muon xoa ghi chep nay khong?',
  },
  deleteSuccess: { ko: '기록을 삭제했습니다.', en: 'Log deleted.', vi: 'Đã xóa ghi chep.' },
  deleteError: {
    ko: '기록 삭제에 실패했습니다.',
    en: 'Failed to delete the log.',
    vi: 'Không thể xoa ghi chep.',
  },
  prevMonth: { ko: '이전 달', en: 'Previous month', vi: 'Thang truoc' },
  nextMonth: { ko: '다음 달', en: 'Next month', vi: 'Thang sau' },
  workMonth: { ko: '작업 월', en: 'Work month', vi: 'Tháng làm việc' },
};

const DAILY_LOG_LABELS = {
  ko: '일일 기록',
  en: 'Daily Records',
  vi: 'Ghi chep ngay',
};


const resolveText = (bundle, languageCode, fallback = '') =>
  bundle?.[languageCode] || bundle?.ko || fallback;
const buildImportSuccessMessage = ({
  languageCode,
  recordCount,
  createdCount,
}) => `${resolveText(TEXT.importSuccess, languageCode, 'Excel work logs imported.')} (${recordCount} rows, ${createdCount} logs)`;

const normalizeImportText = (value) => String(value ?? '').trim();
const isImportDateBeforeOperationStart = (
  value,
  operationStartDateKey = DEFAULT_FACTORY_MANAGEMENT_START_DATE_KEY
) => isDateBeforeFactoryManagementStart(normalizeImportText(value), operationStartDateKey);
const findImportRowsBeforeOperationStart = (
  rows,
  operationStartDateKey = DEFAULT_FACTORY_MANAGEMENT_START_DATE_KEY
) =>
  (Array.isArray(rows) ? rows : []).filter(
    (row) =>
      isImportDateBeforeOperationStart(row?.coverageStartDate, operationStartDateKey) ||
      isImportDateBeforeOperationStart(row?.coverageEndDate, operationStartDateKey)
  );
const buildImportStartDateErrorMessage = (
  rows,
  operationStartDateKey = DEFAULT_FACTORY_MANAGEMENT_START_DATE_KEY,
  languageCode
) => {
  const [firstRow] = Array.isArray(rows) ? rows : [];
  const location = [
    normalizeImportText(firstRow?.sheetName),
    firstRow?.rowNumber ? `row ${firstRow.rowNumber}` : '',
  ]
    .filter(Boolean)
    .join(' / ');
  const suffix = location ? ` (${location})` : '';
  if (languageCode === 'ko') {
    return `작업기록은 ${operationStartDateKey} 이후만 업로드할 수 있습니다.${suffix}`;
  }
  if (languageCode === 'vi') {
    return `Chi co the nhap ghi chep tu ${operationStartDateKey} tro di.${suffix}`;
  }
  return `Only work logs from ${operationStartDateKey} onward can be imported.${suffix}`;
};

const buildWorkDateKey = (value) => dayjs(value).format('YYYY-MM-DD');

const buildWorkCreateTabLabel = (languageCode) => {
  if (languageCode === 'en') return 'New Daily Record';
  if (languageCode === 'vi') return 'Tao ghi chep ngay';
  return '일일 기록 신규';
};

const buildWorkDetailTabLabel = (workDateKey, languageCode) => {
  const title =
    languageCode === 'vi'
      ? 'Chi tiết nhat ky cong viec'
      : languageCode === 'en'
        ? 'Work Log Detail'
        : '작업 기록 상세';
  return workDateKey ? `${title}: ${workDateKey}` : title;
};

const formatDuration = (seconds, languageCode) => {
  const totalSeconds = Math.max(0, Math.round(Number(seconds) || 0));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (languageCode === 'en') return `${hours}h ${minutes}m`;
  if (languageCode === 'vi') return `${hours} gio ${minutes} phut`;
  return `${hours}시간 ${minutes}분`;
};

const formatCurrencyValue = (value, languageCode) => {
  return formatCurrency(value, { currencyCode: 'VND', languageCode, fallback: '-' });
};

const resolveWorkLogCoverageDayCount = (log) => {
  const start = dayjs(log?.coverageStartDate);
  const end = dayjs(log?.coverageEndDate);
  if (!start.isValid() || !end.isValid()) return 1;
  const dayCount = end.diff(start, 'day') + 1;
  return dayCount > 0 ? dayCount : 1;
};

// The list's date column otherwise only ever shows workDate (== coverageEndDate,
// AGENTS.md "WorkLog Date 규칙"), so a whole-month period entry (e.g. imported
// with DATE(START) 2026-08-01 / DATE(END) 2026-08-31) looks identical to a
// genuine single-day entry that happens to land on the same end date - there
// is no way to tell from the list that it actually spans a period. Show the
// real range whenever the log covers more than one day; a single-day log
// still shows just its one date, unchanged.
const formatWorkLogDateRangeLabel = (log, languageCode = 'ko') => {
  const label = value => {
    if (!value || !dayjs(value).isValid()) return value || '-';
    const day = dayjs(value);
    const weekday = day.toDate().toLocaleDateString(languageCode, { weekday: 'short' });
    return day.format('YYYY-MM-DD') + ' (' + weekday + ')';
  };
  const { coverageStartDate: start, coverageEndDate: end } = log || {};
  if (!start || !end || !dayjs(start).isValid() || !dayjs(end).isValid() || dayjs(start).isSame(end, 'day')) {
    return label(log?.workDate);
  }
  return label(start) + ' ~ ' + label(end);
};

const resolveAverageCtSecondsPerWorker = (log) => {
  const workerCount = Math.max(0, Math.round(Number(log?.workerCount) || 0));
  if (workerCount <= 0) return null;
  const totalCtSeconds = Math.max(
    0,
    Math.round(Number(log?.totalCtSeconds) || 0)
  );
  // A single WorkLog can cover a multi-day period (period_summary entries),
  // so dividing by workerCount alone gives a multi-day sum, not a daily
  // figure - divide by the covered day count too so this reads as "1인 일
  // 평균 CT" (per person, per day) rather than an inflated period total.
  const dayCount = resolveWorkLogCoverageDayCount(log);
  return Math.round(totalCtSeconds / workerCount / dayCount);
};

// Retain unsaved import review when the workspace unmounts this tab while
// visiting orders/styles. Scope it to the authenticated user and organization.
const quantityReviewDrafts = new Map();

const loadListRows = async options => {
  if (options.recordKind !== 'ALL') return loadWorkLogs(options);
  const groups = await Promise.all(['EMPLOYEE', 'OUTSOURCING'].map(async recordKind => {
    const rows = await loadWorkLogs({ ...options, recordKind });
    return rows.map(row => ({ ...row, recordKind }));
  }));
  return groups.flat().sort((a, b) => String(b.workDate).localeCompare(String(a.workDate)) || b.id - a.id);
};

const WorkList = ({ recordKind = 'ALL' } = {}) => {
  const pageDialogs = usePageDialogs();
  const allKinds = recordKind === 'ALL';
  const kindOf = log => allKinds ? log.recordKind : recordKind;
  const isOutsourcingMode = recordKind === 'OUTSOURCING';
  const { navigateToPath, showNotification } = useAppActions();
  const { activeOrgId, activeFactoryId, user } = useAuth();
  const draftKey = `${user?.id || ''}:${activeOrgId}:${recordKind}`;
  const [, setDraftRevision] = useState(0);
  const quantityReviewDraft = quantityReviewDrafts.get(draftKey) || null;
  const { languageCode } = useLanguage();
  const [reviewScope,setReviewScope] = useState(null);
  const reviewTitle = languageCode === 'ko' ? '초과 생산 검토' : languageCode === 'vi' ? 'Kiểm tra sản lượng vượt đơn hàng' : 'Review excess production';
  const closeReview = () => setReviewScope(null);
  const setQuantityReviewDraft = (draft) => {
    if (draft) quantityReviewDrafts.set(draftKey, draft);
    else quantityReviewDrafts.delete(draftKey);
    setDraftRevision(value => value + 1);
  };
  const [logs, setLogs] = useState([]);
  const [loadError, setLoadError] = useState(false);
 const [noticeLoadErrorCause,setNoticeLoadErrorCause]=useState(null);
  const [loading, setLoading] = useState(true);
  const [factories, setFactories] = useState([]);
  const [factoryError, setFactoryError] = useState(false);
 const [noticeFactoryErrorCause,setNoticeFactoryErrorCause]=useState(null);
  const [loadingFactories, setLoadingFactories] = useState(false);
  const [selectedFactoryId, setSelectedFactoryId] = useState(() =>
    activeFactoryId ? String(activeFactoryId) : ''
  );
  const [searchTerm, setSearchTerm] = useState('');
  const selectedFactory = useMemo(
    () =>
      factories.find((factory) => String(factory?.id || '') === String(selectedFactoryId)) || null,
    [factories, selectedFactoryId]
  );
  const workHistoryOperationStartDateKey = useMemo(
    () =>
      resolveScopedFactoryManagementStartDateKey({
        factory: selectedFactory,
        factories,
      }),
    [factories, selectedFactory]
  );
  const [dateFilterStart, setDateFilterStart] = useState(() => dayjs().startOf('month').toDate());
  const [dateFilterEnd, setDateFilterEnd] = useState(() => dayjs().endOf('month').toDate());
  const [deletingId, setDeletingId] = useState('');
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [importIssueRows, setImportIssueRows] = useState([]);
  const [importIssueDialogOpen, setImportIssueDialogOpen] = useState(false);
  const importInputRef = useRef(null);
  const exportActiveRef = useRef(false);
  useEffect(() => {
    exportActiveRef.current = true;
    return () => { exportActiveRef.current = false; };
  }, []);

  const selectedFactoryIdNumber = useMemo(() => {
    const parsed = Number(selectedFactoryId);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }, [selectedFactoryId]);

  const dateFrom = useMemo(
    () => dayjs(dateFilterStart).format('YYYY-MM-DD'),
    [dateFilterStart]
  );
  const dateTo = useMemo(
    () => dayjs(dateFilterEnd).format('YYYY-MM-DD'),
    [dateFilterEnd]
  );

  useEffect(() => {
    const abortController = new AbortController();
    let cancelled = false;

    const loadFactories = async () => {
      setLoadingFactories(true);
      (setNoticeFactoryErrorCause(null), setFactoryError(false));
      try {
        const query = buildQueryString({ orgId: activeOrgId });
        const rows = await requestJSON(`/factories${query}`, {
          skipGlobalLoading: true,
          signal: abortController.signal,
        });

        if (cancelled) return;

        const nextFactories = Array.isArray(rows) ? rows : [];
        setFactories(nextFactories);
        setSelectedFactoryId((prev) => {
          if (
            activeFactoryId &&
            nextFactories.some((factory) => String(factory?.id) === String(activeFactoryId))
          ) {
            return String(activeFactoryId);
          }
          if (prev && nextFactories.some((factory) => String(factory?.id) === String(prev))) {
            return prev;
          }
          return '';
        });
      } catch (error) {
        if (!cancelled) (setNoticeFactoryErrorCause(error), setFactoryError(true));
      } finally {
        if (!cancelled) {
          setLoadingFactories(false);
        }
      }
    };

    loadFactories();
    return () => {
      cancelled = true;
      abortController.abort();
    };
  }, [activeFactoryId, activeOrgId, reloadNonce]);


  useEffect(() => {
    const abortController = new AbortController();
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      (setNoticeLoadErrorCause(null), setLoadError(false));
      try {
        const rows = await loadListRows({
          orgId: activeOrgId,
          factoryId: selectedFactoryIdNumber,
          dateFrom,
          dateTo,
          includeRecords: false,
          recordKind,
          skipGlobalLoading: true,
          signal: abortController.signal,
        });

        if (!cancelled) {
          setLogs(Array.isArray(rows) ? rows : []);
        }
      } catch (_error) {
        if (!cancelled) {
          setLogs([]);
          (setNoticeLoadErrorCause(_error), setLoadError(true));
          showNotification(
            explainUserNotice(_error, resolveText(TEXT.fetchError, languageCode, '기록을 불러오지 못했습니다.'), languageCode),
            'error'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    load();
    return () => {
      cancelled = true;
      abortController.abort();
    };
  }, [
    activeOrgId,
    dateFrom,
    dateTo,
    languageCode,
    recordKind,
    reloadNonce,
    selectedFactoryIdNumber,
    showNotification,
  ]);

  const refreshQueryKey=JSON.stringify([activeOrgId,selectedFactoryIdNumber,dateFrom,dateTo,recordKind]);
  const refreshQueryRef=useRef(refreshQueryKey);refreshQueryRef.current=refreshQueryKey;
  useWorkspaceRefreshOnEvent({orgId:activeOrgId,topics:['assignment-board'],isBlocked:loading||importing||Boolean(deletingId)||Boolean(quantityReviewDraft),onRefresh:async()=>{
    try{
      const rows=await loadListRows({orgId:activeOrgId,factoryId:selectedFactoryIdNumber,dateFrom,dateTo,includeRecords:false,recordKind,skipGlobalLoading:true,forceRefresh:true,skipCache:true});
      if(refreshQueryRef.current===refreshQueryKey){setLogs(Array.isArray(rows)?rows:[]);(setNoticeLoadErrorCause(null), setLoadError(false));}
    }catch(error){showNotification(explainUserNotice(error, resolveText(TEXT.fetchError,languageCode,'기록을 불러오지 못했습니다.'), languageCode),'error');throw error;}
  }});
  const filteredLogs = useMemo(() => {
    const keyword = String(searchTerm || '').trim().toLowerCase();
    const sorted = [...logs].sort((left, right) => {
      return (
        dayjs(right?.workDate || right?.updatedAt || right?.createdAt || 0).valueOf() -
        dayjs(left?.workDate || left?.updatedAt || left?.createdAt || 0).valueOf()
      );
    });

    if (!keyword) return sorted;

    return sorted.filter((log) => {
      const searchText = [
        log?.workDate,
        log?.factoryName,
        log?.updatedBy,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return searchText.includes(keyword);
    });
  }, [logs, searchTerm]);

  const basePath = '/work-history';

  const handleExport = async () => {
    if (exporting || !activeOrgId) return;
    const exportQueryKey = refreshQueryKey;
    const isCurrentExport = () => exportActiveRef.current && refreshQueryRef.current === exportQueryKey;
    const exportRange = resolveWorkLogExportRange(dateFrom, dateTo);
    setExporting(true);
    try {
      const rows = await loadMonthlyWorkLogDetails(loadWorkLogs, {
        orgId: activeOrgId, factoryId: selectedFactoryIdNumber, ...exportRange,
      });
      if (!isCurrentExport()) return;
      await downloadWorkLogs(rows, exportRange.dateFrom, exportRange.dateTo, languageCode, isCurrentExport);
    } catch (noticeFailure) {
      if (isCurrentExport()) showNotification(explainUserNotice(noticeFailure, resolveText(TEXT.exportError, languageCode), languageCode), 'error');
    } finally {
      if (exportActiveRef.current) setExporting(false);
    }
  };

  const handleAdd = useCallback((kind) => {
    navigateToPath(`${basePath}/new?recordKind=${kind}`, {
      label: buildWorkCreateTabLabel(languageCode),
    });
  }, [basePath, languageCode, navigateToPath]);

  const handleOpen = useCallback(
    (log) => {
      if (!log?.id) return;
      navigateToPath(`${basePath}/${log.id}?recordKind=${log.recordKind || recordKind}`, {
        label: buildWorkDetailTabLabel(
          buildWorkDateKey(log.workDate || log.updatedAt || log.createdAt),
          languageCode
        ),
      });
    },
    [basePath, recordKind, languageCode, navigateToPath]
  );

  const handleDelete = useCallback(
    async (event, log) => {
      event.stopPropagation();
      if (!log?.id) return;
      const confirmed = await pageDialogs.confirm(
        resolveText(TEXT.deleteConfirm, languageCode, '이 기록을 삭제하시겠습니까?')
      );
      if (!confirmed) return;

      const currentId = String(log.id);
      setDeletingId(currentId);
      try {
        await deleteWorkLog(log.id, { orgId: activeOrgId, updatedAt:log.updatedAt });
        setLogs((prev) => prev.filter((item) => String(item?.id || '') !== currentId));
        showNotification(
          resolveText(TEXT.deleteSuccess, languageCode, '기록을 삭제했습니다.'),
          'success'
        );
      } catch (error) {
        showNotification(
          explainUserNotice(error, deletionErrorMessage(error,languageCode) || resolveText(TEXT.deleteError, languageCode, '기록 삭제에 실패했습니다.'), languageCode),
          'error'
        );
      } finally {
        setDeletingId('');
      }
    },
    [activeOrgId, languageCode, showNotification]
  );

  const handleImportClick = useCallback(() => {
    if (!isOutsourcingMode) importInputRef.current?.click?.();
  }, [isOutsourcingMode]);

  const handleImportFileChange = useCallback(
    async (event) => {
      const input = event?.target;
      const [file] = Array.from(input?.files || []);
      if (!file || importing || isOutsourcingMode) {
        if (input) input.value = '';
        return;
      }

      setImporting(true);
      try {
        const rows = await parseWorkLogImportWorkbook(file);
        const rowsBeforeStart = findImportRowsBeforeOperationStart(
          rows,
          workHistoryOperationStartDateKey
        );
        if (rowsBeforeStart.length > 0) {
          showNotification(
            buildImportStartDateErrorMessage(
              rowsBeforeStart,
              workHistoryOperationStartDateKey,
              languageCode
            ),
            'error'
          );
          return;
        }
        const result = await importWorkLogRows({
          orgId: activeOrgId,
          fileName: file.name,
          rows,
        });
        if (result?.requiresQuantityReview) {
          setReviewScope(draftKey);
          setQuantityReviewDraft({ orgId: activeOrgId, fileName: file.name, rows,
            items: result.quantityReviewItems || [], comparisons: result.quantityComparisonItems || [], approvedQuantityKeys: [] });
          return;
        }
        setQuantityReviewDraft(null);
        setReloadNonce((current) => current + 1);
        const createdCount = Number(result?.createdCount ?? 0) || 0;
        const recordCount = Number(result?.recordCount ?? rows.length) || rows.length;
        showNotification(
          buildImportSuccessMessage({
            languageCode,
            recordCount,
            createdCount,
          }),
          'success'
        );
      } catch (error) {
        const issueRows = extractWorkLogImportIssueRows(error, languageCode);
        if (issueRows.length > 0) {
          setImportIssueRows(issueRows);
          setImportIssueDialogOpen(true);
          showNotification(
            explainUserNotice(error, resolveText(
              TEXT.importDataErrorToast,
              languageCode,
              'Import failed due to data errors. Check the details.'
            ), languageCode),
            'error'
          );
        } else {
          showNotification(
            explainUserNotice(error, formatWorkLogImportError(error, languageCode) ||
              resolveText(TEXT.importError, languageCode, 'Failed to import Excel work logs.'), languageCode),
            'error'
          );
        }
      } finally {
        setImporting(false);
        if (input) input.value = '';
      }
    },
    [activeOrgId, draftKey, importing, isOutsourcingMode, languageCode, showNotification, workHistoryOperationStartDateKey]
  );

  const saveReviewedImport = async () => {
    if (!quantityReviewDraft || importing || isOutsourcingMode) return;
    setImporting(true);
    try {
      const result = await importWorkLogRows(quantityReviewDraft);
      if (result.requiresQuantityReview) {
        setQuantityReviewDraft({ ...quantityReviewDraft, items: result.quantityReviewItems || [], comparisons: result.quantityComparisonItems || [], approvedQuantityKeys: [] });
        showNotification(languageCode === 'ko' ? '주문 수량이나 기존 실적이 변경되었습니다. 다시 확인해 주세요.' : languageCode === 'vi' ? 'Số lượng đơn hàng hoặc sản lượng đã thay đổi. Vui lòng kiểm tra lại.' : 'Order quantity or production changed. Please review again.', 'warning');
        return;
      }
      setQuantityReviewDraft(null);
      setReloadNonce(value => value + 1);
      showNotification(buildImportSuccessMessage({ languageCode, recordCount: result.recordCount, createdCount: result.createdCount }), 'success');
    } catch (error) {
      const issues = extractWorkLogImportIssueRows(error, languageCode);
      if (issues.length) { setImportIssueRows(issues); setImportIssueDialogOpen(true); }
      showNotification(explainUserNotice(error, formatWorkLogImportError(error, languageCode), languageCode), 'error');
    } finally { setImporting(false); }
  };

  const changeFilterDate = setter => value => {
    if(value?.isValid?.()) setter(value.toDate());
  };

  return (
    <AppPageContainer
      header={
          <PageSectionHeader
            titleComponent="h1"
            title={getUiMessage(
              'menu.workHistory',
              '\uC791\uC5C5 \uAE30\uB85D',
              languageCode
            )}
            actions={(
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                <Button
                  variant="outlined"
                  startIcon={<DownloadIcon />}
                  onClick={handleExport}
                  disabled={exporting || importing || loading || loadingFactories || loadError || factoryError || !activeOrgId}
                >
                  {resolveText(TEXT.export, languageCode)}
                </Button>
                {!isOutsourcingMode && <Button
                  variant="outlined"
                  startIcon={<UploadFileIcon />}
                  onClick={quantityReviewDraft ? () => setReviewScope(draftKey) : handleImportClick}
                  disabled={isOutsourcingMode || importing}
                  title={quantityReviewDraft?.fileName}
                >
                  {quantityReviewDraft ? reviewTitle : resolveText(TEXT.import, languageCode, 'Import File')}
                </Button>}
                <WorkRecordCreateActions onCreate={handleAdd} disabled={importing || Boolean(quantityReviewDraft)} />
              </Stack>
            )}
          />
      }
      toolbar={
          <SearchPanel onReset={()=>{if (!allKinds && !importing && !quantityReviewDraft) navigateToPath('/work-history?recordKind=ALL');setSearchTerm('');setDateFilterStart(dayjs().startOf('month').toDate());setDateFilterEnd(dayjs().endOf('month').toDate());setSelectedFactoryId(String(factories.find(row=>String(row.id)===String(activeFactoryId))?.id||factories[0]?.id||''));}}
            search={<SearchInput
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder={resolveText(TEXT.searchPlaceholder, languageCode, '날짜, 공장 검색')}

            />}
            dates={<DateRangeSelector languageCode={languageCode} factoryId={selectedFactoryId} startValue={dayjs(dateFilterStart)} endValue={dayjs(dateFilterEnd)} onStartChange={changeFilterDate(setDateFilterStart)} onEndChange={changeFilterDate(setDateFilterEnd)}/>}
          filters={<Box sx={{ display: 'flex', gap: 1, minWidth: 0, '&& .MuiFormControl-root': { width: { xs: 144, sm: 180 }, minWidth: 0 } }}>
            <WorkRecordKindSelect value={recordKind} disabled={importing || Boolean(quantityReviewDraft)}
              onChange={kind => navigateToPath(`/work-history?recordKind=${kind}`)} />
            <FormControl size="small" sx={{ flexShrink: 0 }}>
              <InputLabel id="work-list-factory-filter-label">
                {resolveText(TEXT.factory, languageCode, '공장')}
              </InputLabel>
              <Select
                labelId="work-list-factory-filter-label"
                value={selectedFactoryId}
                label={resolveText(TEXT.factory, languageCode, '공장')}
                onChange={(event) => setSelectedFactoryId(String(event.target.value || ''))}
                disabled={loadingFactories}
              >
                <MenuItem value="">
                  {resolveText(TEXT.selectFactory, languageCode, '공장 선택')}
                </MenuItem>
                {factories.map((factory) => (
                  <MenuItem key={factory.id} value={String(factory.id)}>
                    {factory.name ||
                      `${resolveText(TEXT.factory, languageCode, '공장')} ${factory.id}`}
                  </MenuItem>
                ))}
              </Select>
            </FormControl></Box>}
          />
      }
    >
      <input
        ref={importInputRef}
        type="file"
        accept=".xlsx,.xls"
        onChange={handleImportFileChange}
        style={{ display: 'none' }}
      />
      {quantityReviewDraft ? <Dialog open={reviewScope===draftKey} fullWidth maxWidth="lg" onClose={importing?undefined:closeReview}>
        <DialogTitle sx={{display:'flex',alignItems:'center',gap:1,flexWrap:'wrap'}}>
          <Box component="span" sx={{flex:'1 1 240px',minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={quantityReviewDraft.fileName}>{reviewTitle} · {quantityReviewDraft.fileName}</Box>
          <Button disabled={importing} onClick={() => {closeReview();navigateToPath('/order');}}>{languageCode === 'ko' ? '주문 확인' : languageCode === 'vi' ? 'Xem đơn hàng' : 'View orders'}</Button>
          <Button disabled={importing} onClick={() => {closeReview();navigateToPath('/style');}}>{languageCode === 'ko' ? '스타일·공정 확인' : languageCode === 'vi' ? 'Xem kiểu dáng / công đoạn' : 'View styles / processes'}</Button>
        </DialogTitle>
        <DialogContent dividers>
        <QuantityImportReviewTable rows={quantityReviewDraft.comparisons || []} items={quantityReviewDraft.items} approvedKeys={quantityReviewDraft.approvedQuantityKeys} disabled={importing} languageCode={languageCode} onToggleAll={(keys, checked) => setQuantityReviewDraft({ ...quantityReviewDraft, approvedQuantityKeys: checked ? [...new Set([...quantityReviewDraft.approvedQuantityKeys, ...keys])] : quantityReviewDraft.approvedQuantityKeys.filter(key => !keys.includes(key)) })} onToggle={(key, checked) => setQuantityReviewDraft({ ...quantityReviewDraft, approvedQuantityKeys: checked ? [...quantityReviewDraft.approvedQuantityKeys, key] : quantityReviewDraft.approvedQuantityKeys.filter(value => value !== key) })} />
        </DialogContent>
        <DialogActions>
          <Button disabled={importing} color="error" sx={{mr:'auto'}} onClick={() => setQuantityReviewDraft(null)}>{languageCode === 'ko' ? '가져오기 취소' : languageCode === 'vi' ? 'Hủy nhập' : 'Cancel import'}</Button>
          <Button disabled={importing} onClick={closeReview}>{languageCode==='ko'?'닫기':languageCode==='vi'?'Đóng':'Close'}</Button>
          <Button variant="contained" disabled={importing || !quantityReviewDraft.items.length || quantityReviewDraft.items.some(item => !quantityReviewDraft.approvedQuantityKeys.includes(item.key))} onClick={saveReviewedImport}>{languageCode === 'ko' ? '확인 후 저장' : languageCode === 'vi' ? 'Xác nhận và lưu' : 'Confirm and save'}</Button>
        </DialogActions>
      </Dialog> : null}
      <Paper component={ResultViewport} fillAvailable variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
        <ResultViewport sx={{ display: { xs: 'block', sm: 'none' }, p: 1.25 }}>
          {loading || loadingFactories ? (
            <Typography variant="body2" color="text.secondary">
              {resolveText(TEXT.loading, languageCode, '기록을 불러오는 중입니다.')}
            </Typography>
          ) : loadError || factoryError || filteredLogs.length === 0 ? (
            <><QueryFeedback errorCause={noticeLoadErrorCause||noticeFactoryErrorCause} error={loadError || factoryError} onRetry={() => setReloadNonce(value => value + 1)} />{!loadError && !factoryError && <Typography variant="body2">{resolveText(TEXT.empty, languageCode)}</Typography>}</>
          ) : (
            <RecordInteractionScope as={Stack} spacing={1}>
              {filteredLogs.map((log) => (
                <RecordRow openPresentation="page" as={Paper}
                  key={log.id}
                  variant="outlined"
                    recordKey={log.id} onOpen={() => handleOpen(log)}
                  sx={{
                    p: 1.25,
                    borderRadius: 1.5,
                    cursor: 'pointer',
                  }}
                >
                  <Stack spacing={0.75}>
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        gap: 1,
                      }}
                    >
                      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                        <RecordOpenButton onOpen={()=>handleOpen(log)}>{formatWorkLogDateRangeLabel(log, languageCode)}</RecordOpenButton>
                      </Typography>
                      <Tooltip title={getUiMessage('common.delete', '삭제', languageCode)}>
                        <span>
                          <DeleteActionButton
                            size="small"
                            color="error"
                            onClick={(event) => handleDelete(event, log)}
                            onDoubleClick={(event) => event.stopPropagation()}
                            disabled={deletingId === String(log.id)}
                           />
                        </span>
                      </Tooltip>
                    </Box>
                    <Typography variant="body2" color="text.secondary">
                      {log.factoryName || '-'}{allKinds && ' · ' + resolveText(TEXT[log.recordKind], languageCode)}
                    </Typography>
                    <Box
                      sx={{
                        display: 'grid',
                        gap: 0.75,
                        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                      }}
                    >
                      <Typography variant="caption" color="text.secondary">
                        {kindOf(log) === 'OUTSOURCING'
                          ? `${resolveText(TEXT.partnerCount, languageCode, '업체 수')} ${
                              log.partnerCount || 0
                            }`
                          : `${resolveText(TEXT.workers, languageCode, '작업자')} ${
                              log.workerCount || 0
                            }`}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {`${resolveText(TEXT.items, languageCode, '기록 건수')} ${
                          log.itemCount || 0
                        }`}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {kindOf(log) === 'OUTSOURCING'
                          ? `${resolveText(TEXT.averageUnitPrice, languageCode, '평균 단가')} ${
                              log.averageUnitPrice == null
                                ? '-'
                                : formatCurrencyValue(log.averageUnitPrice, languageCode)
                            }`
                          : `${resolveText(TEXT.averageCtPerWorker, languageCode, '1인 일 평균 CT')} ${
                              resolveAverageCtSecondsPerWorker(log) === null
                                ? '-'
                                : formatDuration(
                                    resolveAverageCtSecondsPerWorker(log),
                                    languageCode
                                  )
                            }`}
                      </Typography>
                    </Box>
                  </Stack>
                </RecordRow>
              ))}
            </RecordInteractionScope>
          )}
        </ResultViewport>
        <TableContainer sx={{ display: { xs: 'none', sm: 'block' } }}>
          <Table data-table-kind="records" size="small">
            <TableHead>
              <TableRow>
                <TableCell>{resolveText(TEXT.workDate, languageCode, '작업일자')}</TableCell>
                {allKinds && <TableCell>{resolveText(TEXT.kind, languageCode)}</TableCell>}
                <TableCell>{resolveText(TEXT.factory, languageCode, '공장')}</TableCell>
                <TableCell align="right">
                  {allKinds ? [TEXT.workers, TEXT.partnerCount].map(label => resolveText(label, languageCode)).join(' / ') : isOutsourcingMode
                    ? resolveText(TEXT.partnerCount, languageCode, '업체 수')
                    : resolveText(TEXT.workers, languageCode, '작업자')}
                </TableCell>
                <TableCell align="right">
                  {resolveText(TEXT.items, languageCode, '기록 건수')}
                </TableCell>
                <TableCell>
                  {allKinds ? [TEXT.averageCtPerWorker, TEXT.averageUnitPrice].map(label => resolveText(label, languageCode)).join(' / ') : isOutsourcingMode
                    ? resolveText(TEXT.averageUnitPrice, languageCode, '평균 단가')
                    : resolveText(TEXT.averageCtPerWorker, languageCode, '1인 일 평균 CT')}
                </TableCell>
                <TableActionsHeader languageCode={languageCode} align="right">&nbsp;</TableActionsHeader>
              </TableRow>
            </TableHead>
            <RecordInteractionScope>
              {loading ? (
                <TableStatusRow
                  colSpan={allKinds ? 7 : 6}
                  state="loading"
                />
              ) : loadError || factoryError || filteredLogs.length === 0 ? (
                <TableStatusRow errorCause={noticeLoadErrorCause||noticeFactoryErrorCause}
                  colSpan={allKinds ? 7 : 6}
                  state={loadError || factoryError ? 'error' : 'empty'} onRetry={() => setReloadNonce(value => value + 1)}
                />
              ) : (
                filteredLogs.map((log) => (
                  <RecordRow openPresentation="page"
                    key={log.id}
                    hover
                      recordKey={log.id} onOpen={() => handleOpen(log)}
                    sx={{
                      cursor: 'pointer',
                      '& td': { verticalAlign: 'middle' },
                    }}
                  >
                    <TableCell sx={{ whiteSpace: 'nowrap' }}><RecordText >{formatWorkLogDateRangeLabel(log, languageCode)}</RecordText></TableCell>
                    {allKinds && <TableCell>{resolveText(TEXT[log.recordKind], languageCode)}</TableCell>}
                    <TableCell>{log.factoryName || '-'}</TableCell>
                    <TableCell align="right">
                      {kindOf(log) === 'OUTSOURCING' ? log.partnerCount || 0 : log.workerCount || 0}
                    </TableCell>
                    <TableCell align="right">{formatNumericValue(log.itemCount || 0)}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      {kindOf(log) === 'OUTSOURCING'
                        ? log.averageUnitPrice == null
                          ? '-'
                          : formatCurrencyValue(log.averageUnitPrice, languageCode)
                        : resolveAverageCtSecondsPerWorker(log) === null
                          ? '-'
                          : formatDuration(
                              resolveAverageCtSecondsPerWorker(log),
                              languageCode
                            )}
                    </TableCell>
                    <TableActionsCell languageCode={languageCode} align="right">
                      <Tooltip title={getUiMessage('common.delete', '삭제', languageCode)}>
                        <span>
                          <DeleteActionButton
                            size="small"
                            color="error"
                            onClick={(event) => handleDelete(event, log)}
                            onDoubleClick={(event) => event.stopPropagation()}
                            disabled={deletingId === String(log.id)}
                           />
                        </span>
                      </Tooltip>
                    </TableActionsCell>
                  </RecordRow>
                ))
              )}
            </RecordInteractionScope>
          </Table>
        </TableContainer>
      </Paper>
      <Dialog
        open={importIssueDialogOpen}
        onClose={() => setImportIssueDialogOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>
          {resolveText(TEXT.importIssueDialogTitle, languageCode, 'Work-log import errors')}
          {importIssueRows.length > 0 && (
            <Chip
              size="small"
              color="error"
              label={importIssueRows.length}
              sx={{ ml: 1 }}
            />
          )}
        </DialogTitle>
        <DialogContent dividers>

          <TableContainer sx={{ maxHeight: 420 }}>
            <Table data-table-kind="summary" size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    {resolveText(TEXT.importIssueLocation, languageCode, 'Location')}
                  </TableCell>
                  <TableCell>
                    {resolveText(TEXT.importIssueReason, languageCode, 'Reason')}
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {importIssueRows.map((issue) => (
                  <TableRow key={issue.key}>
                    <TableCell sx={{ whiteSpace: 'nowrap', verticalAlign: 'top' }}>
                      {issue.location}
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'pre-line', verticalAlign: 'top' }}>{issue.detail}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </DialogContent>
        <DialogActions>
          <PageActions secondary={
          <Button onClick={() => setImportIssueDialogOpen(false)}>
            {resolveText(TEXT.close, languageCode, 'Close')}
          </Button>
          } primary={
          <Button
            variant="contained"
            startIcon={<DownloadIcon />}
            disabled={importIssueRows.length === 0}
            onClick={() => {
              try {
                downloadWorkLogImportIssues(importIssueRows, {
                  locationLabel: resolveText(TEXT.importIssueLocation, languageCode, 'Location'),
                  reasonLabel: resolveText(TEXT.importIssueReason, languageCode, 'Reason'),
                });
              } catch (noticeFailure) {
                showNotification(explainUserNotice(noticeFailure, resolveText(TEXT.downloadError, languageCode, 'Failed To Download The Error File.'), languageCode), 'error');
              }
            }}
          >
            {resolveText(TEXT.downloadErrors, languageCode, 'Download Errors')}
          </Button>
          } />
        </DialogActions>
      </Dialog>
    </AppPageContainer>
  );
};

export default WorkList;
