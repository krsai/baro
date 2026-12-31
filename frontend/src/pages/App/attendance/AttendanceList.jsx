import {PageResultTable} from '../../../components/ResultViewport';
import {explainUserNotice} from '../../../utils/userNotice';
import {formatNumericValue} from '../../../utils/numericPresentation.mjs';
import {TableActionsCell,TableActionsHeader} from '../../../components/TableActions';
import {RecordInteractionScope, RecordRow, RecordOpenButton, RecordText} from '../../../components/RecordInteraction';
import Dialog from '../../../components/AppDialog';

import {workplaceText} from '../../../utils/serviceCompany.mjs';
import SearchPanel from '../../../components/SearchPanel';
import DeleteActionButton from '../../../components/DeleteActionButton';
import { resolveScopedFactoryManagementStartDay } from '../../../utils/factoryManagementStart';
import { usePageDialogs } from '../../../components/PageDialogProvider';
import { isAttendanceEmployeeVisibleOnDate } from './attendanceEmployment';
import PayrollSettingsDialog from '../payroll/PayrollSettingsDialog';
import PageSettingsButton from '../../../components/PageSettingsButton';
import useWorkspaceRefreshOnEvent from '../../../hooks/useWorkspaceRefreshOnEvent';
import { WORKSPACE_DATA_TOPICS } from '../../../utils/workspaceDataEvents';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {Button,Chip,CircularProgress,DialogActions,DialogContent,DialogTitle,FormControl,InputLabel,MenuItem,Paper,Select,Stack,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,Tooltip,Typography} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import dayjs from 'dayjs';
import 'dayjs/locale/en';
import 'dayjs/locale/ko';
import 'dayjs/locale/vi';
import AppPageContainer from '../../../components/AppPageContainer';
import SearchInput from '../../../components/SearchInput';
import DateRangeSelector from '../../../components/DateRangeSelector';
import TableStatusRow from '../../../components/TableStatusRow';
import { getUiMessage } from '../../../constants/uiMessages';
import { useAppActions } from '../../../context/AppContext';
import { useAuth } from '../../../context/AuthContext';
import { useLanguage } from '../../../context/LanguageContext';
import useHolidayCalendar from '../../../hooks/useHolidayCalendar';
import { buildQueryString, requestJSON } from '../../../utils/apiClient';
import { formatNumberWithCommas } from '../../../utils/numberFormat';
import {
  buildAttendanceImportPlan,
  parseAttendanceImportFile,
} from './attendanceFileImport';

const TEXT = {
  add: { ko: '기록 추가', en: 'Add Entry', vi: 'Them ban ghi' },
  import: { ko: '파일 등록', en: 'Import File', vi: 'Nhap tep' },
  importing: { ko: '등록 중', en: 'Importing', vi: 'Đăng nhập' },
  importHint: {
    ko: '수동 수정한 CSV/XLSX도 등록할 수 있습니다. 파일의 사번·근무일·출퇴근 시각을 읽어 등록 전 검토합니다.',
    en: 'Edited CSV/XLSX files can be imported. Review employee codes, work dates and attendance times before saving.',
    vi: 'Có thể nhập CSV/XLSX đã chỉnh sửa. Kiểm tra mã nhân viên, ngày làm việc và giờ chấm công trước khi lưu.',
  },
  searchPlaceholder: { ko: '날짜 검색', en: 'Search date', vi: 'Tim ngay' },
  workDate: { ko: '근무일자', en: 'Work Date', vi: 'Ngay lam viec' },
  workType: { ko: '타입', en: 'Type', vi: 'Loai' },
  enteredWorkers: { ko: '기록 인원 / 관리 대상', en: 'Recorded / attendance target', vi: 'Đã ghi / Cần chấm công' },
  workerCountHelp: {
    ko: '해당 근무일에 기록된 인원 / 출퇴근 관리 대상 인원입니다. 출퇴근 관리 제외·급여 제외 직원은 포함하지 않으며, 근무일의 재직 기간과 적용월 설정을 기준으로 계산합니다.',
    en: 'Employees with attendance records / employees requiring attendance management on that work date. Attendance-exempt and payroll-excluded employees are excluded, using employment dates and the policy effective for that month.',
    vi: 'Số người đã có bản ghi / số người cần quản lý chấm công trong ngày. Không tính người được miễn chấm công hoặc loại khỏi bảng lương; áp dụng thời gian làm việc và thiết lập có hiệu lực trong tháng.',
  },
  workerCountMeaning: {
    ko: '{entered}명 기록 / 관리 대상 {target}명',
    en: 'Recorded: {entered} / attendance target: {target}',
    vi: 'Đã ghi: {entered} / cần chấm công: {target}',
  },
  workedHoursAverage: { ko: '평균 근무시간', en: 'Avg Hours', vi: 'Gio lam trung binh' },
  noteCount: { ko: '메모 건수', en: 'Notes', vi: 'So ghi chu' },
  holidayMark: { ko: '공휴일', en: 'Holiday', vi: 'Ngay le' },
  typeSunday: { ko: '일요일', en: 'Sunday', vi: 'Chu nhat' },
  typeHoliday: { ko: '공휴일', en: 'Holiday', vi: 'Ngay le' },
  typeNone: { ko: '-', en: '-', vi: '-' },
  typeMissing: { ko: '\uBBF8\uC785\uB825', en: 'Missing', vi: 'Chua nhap' },
  loading: {
    ko: '출퇴근 기록을 불러오는 중입니다.',
    en: 'Loading attendance...',
    vi: 'Đang tải cham cong...',
  },
  empty: {
    ko: '해당 조건의 출퇴근 기록이 없습니다.',
    en: 'No attendance records found.',
    vi: 'Không có du lieu cham cong.',
  },
  fetchError: {
    ko: '출퇴근 기록을 불러오지 못했습니다.',
    en: 'Failed to load attendance records.',
    vi: 'Không thể tai du lieu cham cong.',
  },
  monthLabel: { ko: '조회 월', en: 'Month', vi: 'Thang' },
  prevMonth: { ko: '이전 달', en: 'Previous month', vi: 'Thang truoc' },
  nextMonth: { ko: '다음 달', en: 'Next month', vi: 'Thang sau' },
  factory: { ko: '공장', en: 'Factory', vi: 'Nhà máy' },
  selectFactoryFirst: {
    ko: '공장을 먼저 선택하세요.',
    en: 'Select a factory first.',
    vi: 'Hay chon nha may truoc.',
  },
  importNoWorkers: {
    ko: '작업자 목록이 없어 파일을 등록할 수 없습니다.',
    en: 'No workers found. Cannot import this file.',
    vi: 'Không có cong nhan. Không thể nhap tep.',
  },
  importNoRows: {
    ko: '가져올 수 있는 출퇴근 데이터가 없습니다.',
    en: 'No importable attendance rows found.',
    vi: 'Không có du lieu cham cong de nhap.',
  },
  importConfirm: {
    ko: '파일에서 {eventCount}건 이벤트, {dayCount}일 데이터를 찾았습니다. 등록할까요?',
    en: 'Found {eventCount} events for {dayCount} days. Import now?',
    vi: 'Da tim thay {eventCount} su kien trong {dayCount} ngay. Tiep tuc nhap?',
  },
  importDone: {
    ko: '파일 등록 완료: {dayCount}일분, 등록 {matchedCount}건, 제외 {unmatchedCount}건',
    en: 'Import done: {dayCount} days, {matchedCount} records imported, {unmatchedCount} excluded',
    vi: 'Đã nhập: {dayCount} ngày, {matchedCount} bản ghi, loại trừ {unmatchedCount} bản ghi',
  },
  importFail: {
    ko: '파일 등록에 실패했습니다.',
    en: 'Failed to import file.',
    vi: 'Nhap tep that bai.',
  },
  importReviewTitle: {
    ko: '가져오기 확인',
    en: 'Review import',
    vi: 'Xem lai truoc khi nhap',
  },
  importReviewSummary: {
    ko: '출퇴근 기록 {rawCount}건 중 등록 가능 {matchedCount}건, 제외 {unmatchedCount}건 ({dayCount}일분).',
    en: '{matchedCount} of {rawCount} attendance records can be imported; {unmatchedCount} excluded ({dayCount} days).',
    vi: 'Có thể nhập {matchedCount}/{rawCount} bản ghi chấm công; loại trừ {unmatchedCount} bản ghi ({dayCount} ngày).',
  },
  importReviewUnmatchedHint: {
    ko: '아래 기록은 출퇴근 관리 제외 설정 또는 사번·근로기간 사유로 등록하지 않습니다. 각 기록의 제외 사유를 확인해 주세요.',
    en: 'The records below are excluded by attendance settings or employee code/employment period checks. Review each reason.',
    vi: 'Các bản ghi dưới đây bị loại do cài đặt miễn chấm công hoặc mã nhân viên/thời gian làm việc. Hãy kiểm tra từng lý do.',
  },
  importReviewColumnCode: { ko: '사번(엑셀)', en: 'Code (Excel)', vi: 'Ma (Excel)' },
  importReviewColumnName: { ko: '이름(엑셀)', en: 'Name (Excel)', vi: 'Ten (Excel)' },
  importReviewColumnTime: { ko: '시각', en: 'Time', vi: 'Thoi gian' },
  importReviewColumnReason: { ko: '사유', en: 'Reason', vi: 'Ly do' },
  importReviewReasonMissingCode: { ko: '사번 없음', en: 'No employee code', vi: 'Khong co ma NV' },
  importReviewReasonUnmatched: { ko: '일치하는 직원 없음', en: 'No matching employee', vi: 'Khong khop nhan vien' },
  importReviewCancel: { ko: '취소', en: 'Cancel', vi: 'Huy' },
  importReviewProceed: { ko: '등록 가능한 기록 가져오기', en: 'Import eligible records', vi: 'Nhập bản ghi hợp lệ' },
  importReviewAll: { ko: '전체 등록', en: 'Import all', vi: 'Nhập tất cả' },
  deleteConfirm: {
    en: 'Delete all attendance records for this day?',
    vi: 'Ban co muon xoa toan bo cham cong cua ngay nay khong?',
    ko: '해당 일자의 출퇴근 기록을 모두 삭제하시겠습니까?',
  },
  deleteSuccess: {
    en: 'Attendance records deleted.',
    vi: 'Đã xóa du lieu cham cong.',
    ko: '출퇴근 기록을 삭제했습니다.',
  },
  deleteError: {
    en: 'Failed to delete attendance records.',
    vi: 'Không thể xoa du lieu cham cong.',
    ko: '출퇴근 기록 삭제에 실패했습니다.',
  },
};

const resolveText = (bundle, languageCode, fallback = '') =>
  bundle?.[languageCode] || bundle?.ko || fallback;

const formatTemplate = (template, params = {}) =>
  String(template || '').replace(/\{(\w+)\}/g, (_match, token) => {
    if (!Object.prototype.hasOwnProperty.call(params, token)) return '';
    return String(params[token] ?? '');
  });

const resolveImportUnmatchedReasonLabel = (reason, languageCode) => {
  if (reason === 'management_excluded') {
    return resolveText({ ko: '출퇴근 관리 제외 직원', en: 'Attendance-exempt employee', vi: 'Nhân viên miễn chấm công' }, languageCode);
  }
  if (reason === 'outside_employment_period') {
    return resolveText({ ko: '근로기간 밖의 기록', en: 'Outside employment period', vi: 'Ngoài thời gian làm việc' }, languageCode);
  }
  if (reason === 'missing_employee_code') {
    return resolveText(TEXT.importReviewReasonMissingCode, languageCode, 'No employee code');
  }
  return resolveText(TEXT.importReviewReasonUnmatched, languageCode, 'No matching employee');
};

const buildAttendanceCreateTabLabel = (languageCode) => {
  if (languageCode === 'en') return 'New Attendance';
  if (languageCode === 'vi') return 'Cham cong moi';
  return '출퇴근 신규';
};

const buildAttendanceDetailTabLabel = (workDate, languageCode) => {
  const title =
    languageCode === 'vi'
      ? 'Chi tiết cham cong'
      : languageCode === 'en'
        ? 'Attendance Detail'
        : '출퇴근 상세';
  return workDate ? `${title}: ${workDate}` : title;
};

const toHoursTextFromSeconds = (seconds, languageCode) => {
  const safeSeconds = Math.max(0, Math.round(Number(seconds) || 0));
  const hours = safeSeconds / 3600;
  const roundedHours = Number.isFinite(hours) ? formatNumericValue(hours.toFixed(1)) : '0.0';
  if (languageCode === 'en') return `${roundedHours}h`;
  if (languageCode === 'vi') return `${roundedHours} gio`;
  return `${roundedHours}시간`;
};


const toWorkerAttendanceRatioText = (enteredWorkerCount, activeWorkerCount) => {
  const entered = Number(enteredWorkerCount);
  const active = Number(activeWorkerCount);
  if (!Number.isFinite(active) || active <= 0) return '-';
  const safeEntered = Number.isFinite(entered) && entered > 0 ? Math.trunc(entered) : 0;
  return `${formatNumberWithCommas(safeEntered, {
    fallback: '0',
    maximumFractionDigits: 0,
  })}/${formatNumberWithCommas(active, {
    fallback: '0',
    maximumFractionDigits: 0,
  })}`;
};

const toAverageHoursTextFromRow = (row, languageCode) => {
  const workerCount = Number(row?.enteredWorkerCount);
  const avgSeconds = Number(row?.workedSecondsAverage);
  if (!Number.isFinite(workerCount) || workerCount <= 0) return '-';
  if (!Number.isFinite(avgSeconds)) return '-';
  return toHoursTextFromSeconds(avgSeconds, languageCode);
};
const toCountTextOrDash = (value) => {
  const count = Number(value);
  if (!Number.isFinite(count) || count <= 0) return '-';
  return formatNumberWithCommas(count, {
    fallback: '-',
    maximumFractionDigits: 0,
  });
};

const WEEKDAY_TOKENS = {
  ko: ['\uC77C', '\uC6D4', '\uD654', '\uC218', '\uBAA9', '\uAE08', '\uD1A0'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  vi: ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'],
};

const buildWorkDateDisplay = (workDate, languageCode, holidaySet) => {
  const dateText = String(workDate || '').trim();
  if (!dateText) {
    return { dateText: '-', weekdayText: '', isSunday: false, isHoliday: false };
  }
  const isHoliday = holidaySet?.has(dateText);

  const parsedDate = dayjs(dateText);
  if (!parsedDate.isValid()) {
    return { dateText, weekdayText: '', isSunday: false, isHoliday: Boolean(isHoliday) };
  }

  const dayIndex = parsedDate.day();
  const tokens = WEEKDAY_TOKENS[languageCode] || WEEKDAY_TOKENS.ko;
  const weekdayToken = tokens[dayIndex];

  return {
    dateText,
    weekdayText: weekdayToken ? `(${weekdayToken})` : '',
    isSunday: dayIndex === 0,
    isHoliday: Boolean(isHoliday),
  };
};

const buildWorkTypeText = ({ isSunday, isHoliday, hasEntries, languageCode }) => {
  const types = [];
  if (isSunday) {
    types.push(resolveText(TEXT.typeSunday, languageCode, 'Sunday'));
  }
  if (isHoliday) {
    types.push(resolveText(TEXT.typeHoliday, languageCode, 'Holiday'));
  }
  if (types.length === 0 && !hasEntries) {
    return resolveText(TEXT.typeMissing, languageCode, 'Missing');
  }
  if (types.length === 0) return resolveText(TEXT.typeNone, languageCode, '-');
  return types.join(' + ');
};

const AttendanceList = () => {
  const pageDialogs = usePageDialogs();
  const { navigateToPath, showNotification } = useAppActions();
  const { activeOrgId, activeFactoryId, activeProfile } = useAuth();
  const { languageCode } = useLanguage();
  const text=(bundle,lang,fallback)=>workplaceText(resolveText(bundle,lang,fallback),activeProfile?.orgType);

  const [dateFrom,setDateFrom]=useState(()=>dayjs().startOf('month').format('YYYY-MM-DD')),[dateTo,setDateTo]=useState(()=>dayjs().endOf('month').format('YYYY-MM-DD'));
  const [factories, setFactories] = useState([]);
  const [factoryError, setFactoryError] = useState(false);
 const [noticeFactoryErrorCause,setNoticeFactoryErrorCause]=useState(null);
  const [selectedFactoryId, setSelectedFactoryId] = useState('');
  const [rows, setRows] = useState([]);
  const [loadError, setLoadError] = useState(false);
 const [noticeLoadErrorCause,setNoticeLoadErrorCause]=useState(null);
  const [employees, setEmployees] = useState([]);
  const [loadingFactories, setLoadingFactories] = useState(false);
  const [loadingRows, setLoadingRows] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [importingFile, setImportingFile] = useState(false);
  const [pendingReview, setImportReview] = useState(null);
  const importScope = useMemo(() => ({ activeOrgId, selectedFactoryId }), [activeOrgId, selectedFactoryId]);
  const latestScope = useRef(importScope);
  useEffect(() => {
    latestScope.current = importScope;
    setImportReview(null);
    setImportingFile(false);
    setImportError('');
    return () => { latestScope.current = null; };
  }, [importScope]);
  const importReview = pendingReview?.scope === importScope ? pendingReview : null;
  const [importError, setImportError] = useState(null);
  const [deletingWorkDate, setDeletingWorkDate] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  useWorkspaceRefreshOnEvent({
    orgId: activeOrgId,
    topics: [WORKSPACE_DATA_TOPICS.EMPLOYEES, 'attendance', 'holidays', 'work-time'],
    isBlocked: importingFile || Boolean(importReview),
    onRefresh: () => setReloadToken((value) => value + 1),
  });
  const fileInputRef = useRef(null);

  const { holidaySet } = useHolidayCalendar(activeOrgId, {isBlocked: () => importingFile || Boolean(importReview)});

  useEffect(() => {
    let cancelled = false;
    const loadFactories = async () => {
      setLoadingFactories(true);
      (setNoticeFactoryErrorCause(null), setFactoryError(false));
      try {
        const query = buildQueryString({ orgId: activeOrgId });
        const fetched = await requestJSON('/factories' + query);
        if (cancelled) return;
        const list = Array.isArray(fetched) ? fetched : [];
        setFactories(list);

        if (list.length === 0) {
          setSelectedFactoryId('');
          return;
        }

        setSelectedFactoryId(previous => {
          const options = new Set(list.map(factory => String(factory.id)));
          const candidates = [previous, activeFactoryId];
          return candidates.map(String).find(id => options.has(id)) || String(list[0].id);
        });
      } catch (error) {
        if (!cancelled) (setNoticeFactoryErrorCause(error), setFactoryError(true));
      } finally {
        if (!cancelled) setLoadingFactories(false);
      }
    };

    loadFactories();
    return () => {
      cancelled = true;
    };
  }, [activeFactoryId, activeOrgId, reloadToken]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    if (!selectedFactoryId || !dateFrom || !dateTo) {
      setRows([]);
      setEmployees([]);
      setLoadingRows(false);
      return () => {
        cancelled = true;
        controller.abort();
      };
    }

    const loadRows = async () => {
      setLoadingRows(true);
      (setNoticeLoadErrorCause(null), setLoadError(false));
      try {
        const employeeQuery = buildQueryString({
          orgId: activeOrgId,
          factoryId: selectedFactoryId,
        });
        const [fetchedRows, fetchedEmployees] = await Promise.all([
          requestJSON('/attendance-entries' + buildQueryString({
            orgId: activeOrgId,
            factoryId: selectedFactoryId,
            dateFrom, dateTo,
          }), { signal: controller.signal }),
          requestJSON('/employees' + employeeQuery, {
            signal: controller.signal,
          }),
        ]);
        if (cancelled) return;
        setRows(Array.isArray(fetchedRows) ? fetchedRows : []);
        setEmployees(Array.isArray(fetchedEmployees) ? fetchedEmployees : []);
      } catch (_error) {
        if (cancelled || controller.signal.aborted) return;
        setRows([]);
        setEmployees([]);
        (setNoticeLoadErrorCause(_error), setLoadError(true));
        showNotification(
          explainUserNotice(_error, text(TEXT.fetchError, languageCode, '출퇴근 기록을 불러오지 못했습니다.'), languageCode),
          'error'
        );
      } finally {
        if (!cancelled) setLoadingRows(false);
      }
    };

    loadRows();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    activeOrgId,
    languageCode,
    reloadToken,
    selectedFactoryId,
    dateFrom, dateTo,
    showNotification,
  ]);

  const summaryRows = useMemo(() => {
    const groupedByDate = new Map();
    rows.forEach((row) => {
      const workDate = String(row?.workDate || '').trim();
      if (!workDate) return;
      const workerId = String(row?.workerId || '').trim();
      const employee = employees.find((item) => String(item?.id || '').trim() === workerId);
      if (!workerId || !isAttendanceEmployeeVisibleOnDate(employee, workDate)) return;

      if (!groupedByDate.has(workDate)) {
        groupedByDate.set(workDate, {
          workDate,
          workerIds: new Set(),
          workedSecondsTotal: 0,
          noteCount: 0,
        });
      }

      const bucket = groupedByDate.get(workDate);
      bucket.workerIds.add(workerId);

      const workedSeconds = Number(row?.workedSeconds);
      if (Number.isFinite(workedSeconds) && workedSeconds > 0) {
        bucket.workedSecondsTotal += workedSeconds;
      }

      if (String(row?.note || '').trim()) {
        bucket.noteCount += 1;
      }
    });

    const nextRows = [];
    const selectedStartDate = dayjs(dateFrom);
    const selectedEndDate = dayjs(dateTo);
    if (!dateFrom || !dateTo || !selectedStartDate.isValid() || !selectedEndDate.isValid()) return [];
    const minDay = resolveScopedFactoryManagementStartDay({ factories, factory: factories.find(row => String(row.id) === String(selectedFactoryId)) });
    let cursor = selectedStartDate.isBefore(minDay,'day') ? minDay : selectedStartDate.startOf('day');

    while (!cursor.isAfter(selectedEndDate, 'day')) {
      const workDate = cursor.format('YYYY-MM-DD');
      const item = groupedByDate.get(workDate);
      const enteredWorkerCount = item?.workerIds?.size || 0;
      const activeWorkerCount = employees.filter((employee) =>
        isAttendanceEmployeeVisibleOnDate(employee, workDate)
      ).length;
      const noteCount = item?.noteCount || 0;
      const workedSecondsTotal = item?.workedSecondsTotal || 0;

      nextRows.push({
        workDate,
        enteredWorkerCount,
        activeWorkerCount,
        workedSecondsTotal,
        workedSecondsAverage:
          enteredWorkerCount > 0 ? workedSecondsTotal / enteredWorkerCount : null,
        noteCount,
        hasEntries: enteredWorkerCount > 0 || noteCount > 0,
      });
      cursor = cursor.add(1, 'day');
    }

    return nextRows.sort(
      (left, right) =>
        dayjs(right.workDate).valueOf() - dayjs(left.workDate).valueOf()
    );
  }, [employees, rows, dateFrom, dateTo, factories, selectedFactoryId]);

  const filteredRows = useMemo(() => {
    const keyword = String(searchTerm || '').trim().toLowerCase();
    if (!keyword) return summaryRows;
    return summaryRows.filter((row) =>
      String(row?.workDate || '').toLowerCase().includes(keyword)
    );
  }, [searchTerm, summaryRows]);

  const refreshRows = useCallback(() => {
    setReloadToken((prev) => prev + 1);
  }, []);

  const loadWorkersForFactory = useCallback(async () => {
    const query = buildQueryString({
      orgId: activeOrgId,
      factoryId: selectedFactoryId,
    });
    const fetched = await requestJSON('/employees' + query, {
      skipGlobalLoading: true,
    });
    return Array.isArray(fetched) ? fetched : [];
  }, [activeOrgId, selectedFactoryId]);

  const handleAdd = useCallback(() => {
    navigateToPath('/attendance/new', {
      label: buildAttendanceCreateTabLabel(languageCode),
    });
  }, [languageCode, navigateToPath]);

  const handleOpenDetail = useCallback(
    (row) => {
      if (!selectedFactoryId || !row?.workDate) return;
      const targetPath = `/attendance/${selectedFactoryId}/${row.workDate}`;
      navigateToPath(targetPath, {
        label: buildAttendanceDetailTabLabel(row.workDate, languageCode),
      });
    },
    [languageCode, navigateToPath, selectedFactoryId]
  );

  const handleDelete = useCallback(
    async (event, row) => {
      event.stopPropagation();
      const workDate = String(row?.workDate || '').trim();
      if (!selectedFactoryId || !workDate) return;

      const confirmed = await pageDialogs.confirm(
        text(
          TEXT.deleteConfirm,
          languageCode,
          'Delete all attendance records for this day?'
        )
      );
      if (!confirmed) return;

      setDeletingWorkDate(workDate);
      try {
        const query = buildQueryString({ orgId: activeOrgId });
        await requestJSON('/attendance-entries' + query, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            factoryId: Number(selectedFactoryId),
            workDate,
            entries: [], deleteDay: true,
          }),
        });
        setRows((prev) =>
          prev.filter((item) => String(item?.workDate || '').trim() !== workDate)
        );
        showNotification(
          text(TEXT.deleteSuccess, languageCode, 'Attendance records deleted.'),
          'success'
        );
      } catch (_error) {
        showNotification(
          explainUserNotice(_error, text(
            TEXT.deleteError,
            languageCode,
            'Failed to delete attendance records.'
          ), languageCode),
          'error'
        );
      } finally {
        setDeletingWorkDate('');
      }
    },
    [activeOrgId, languageCode, selectedFactoryId, showNotification]
  );

  const handleClickImport = useCallback(() => {
    if (!selectedFactoryId) {
      setImportError(text(TEXT.selectFactoryFirst, languageCode, 'Select a factory first.'));
      return;
    }
    fileInputRef.current?.click();
  }, [languageCode, selectedFactoryId]);

  const commitImportPlan = useCallback(
    async (importPlan) => {
      const result=await requestJSON('/attendance-entries/import'+buildQueryString({orgId:activeOrgId}),{
        method:'POST',skipGlobalLoading:true,requestTimeoutMs:90000,
        body:JSON.stringify({factoryId:Number(selectedFactoryId),dailyEntries:importPlan.dailyEntries}),
      });
      if(result?.dayCount!==importPlan.dailyEntries.length||result?.entryCount!==importPlan.dailyEntries.reduce((sum,day)=>sum+day.entries.length,0))throw new Error(text(TEXT.importFail,languageCode));
      if (latestScope.current !== importScope) return;
      const updatedDayCount=result.dayCount;

      refreshRows();
      const doneTemplate = text(
        TEXT.importDone,
        languageCode,
        'Import done: {dayCount} days, matched {matchedCount}, unmatched {unmatchedCount}'
      );
      showNotification(
        formatTemplate(doneTemplate, {
          dayCount: updatedDayCount,
          matchedCount: importPlan.matchedEventCount,
          unmatchedCount: importPlan.unmatchedEventCount,
        }),
        'success'
      );
    },
    [activeOrgId, languageCode, refreshRows, selectedFactoryId, showNotification, importScope]
  );

  const handleImportFile = useCallback(
    async (event) => {
      const file = event.target.files?.[0] || null;
      event.target.value = '';
      if (!file) return;

      if (!selectedFactoryId) {
        setImportError(text(TEXT.selectFactoryFirst, languageCode, 'Select a factory first.'));
        return;
      }

      setImportingFile(true);
      try {
        const parsed = await parseAttendanceImportFile(file);
        if (latestScope.current !== importScope) return;
        if (!parsed.events.length) {
          setImportError(text(TEXT.importNoRows, languageCode, 'No importable attendance rows found.'));
          return;
        }

        const workers = await loadWorkersForFactory();
        if (latestScope.current !== importScope) return;
        if (!workers.length) {
          setImportError(text(TEXT.importNoWorkers, languageCode, 'No workers found. Cannot import this file.'));
          return;
        }

        const importPlan = buildAttendanceImportPlan({
          events: parsed.events,
          employees: workers,
          languageCode,
        });
        if (!importPlan.dailyEntries.length && !importPlan.unmatchedDetails.length) {
          setImportError(text(TEXT.importNoRows, languageCode, 'No importable attendance rows found.'));
          return;
        }

        setImportReview({ scope: importScope, importPlan });
      } catch (error) {
        if (latestScope.current === importScope) setImportError(explainUserNotice(error, error?.message ||
            text(TEXT.importFail, languageCode, 'Failed to import file.'), languageCode));
      } finally {
        if (latestScope.current === importScope) setImportingFile(false);
      }
    },
    [languageCode, loadWorkersForFactory, selectedFactoryId, importScope]
  );

  const handleCancelImportReview = useCallback(() => {
    setImportReview(null);
  }, []);

  const handleConfirmImportReview = useCallback(async () => {
    const importPlan = importReview?.importPlan;
    if (importingFile || latestScope.current !== importScope || !importPlan || !importPlan.dailyEntries.length) return;

    setImportingFile(true);
    try {
      await commitImportPlan(importPlan);
      if (latestScope.current !== importScope) return;
      setImportReview(null);
    } catch (error) {
      if (latestScope.current === importScope) setImportError(explainUserNotice(error, error?.message || text(TEXT.importFail, languageCode, 'Failed to import file.'), languageCode));
    } finally {
      if (latestScope.current === importScope) setImportingFile(false);
    }
  }, [commitImportPlan, importReview, languageCode, importScope, importingFile]);

  return (
    <>
    <AppPageContainer showWorkspaceViews
      title={getUiMessage('menu.attendance', 'Attendance', languageCode)}
      titleActions={(
        <Stack direction="row" spacing={1}>
          <PageSettingsButton
            label={text({ ko: '관리 대상 설정', en: 'Manage Employees', vi: 'Đối tượng quản lý' }, languageCode)}
            onClick={() => setSettingsOpen(true)}
            disabled={!activeOrgId || importingFile}
          />
          <Button
            variant="outlined"
            startIcon={importingFile ? <CircularProgress size={16} /> : <UploadFileIcon />}
            onClick={handleClickImport}
            disabled={!selectedFactoryId || importingFile}
            title={text(TEXT.importHint, languageCode, '')}
          >
            {importingFile
              ? text(TEXT.importing, languageCode, 'Importing')
              : text(TEXT.import, languageCode, 'Import File')}
          </Button>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={handleAdd}
            disabled={!selectedFactoryId || importingFile}
          >
            {text(TEXT.add, languageCode, 'Add Entry')}
          </Button>
        </Stack>
      )}
      toolbar={(
        <SearchPanel onReset={()=>{setSearchTerm('');setDateFrom(dayjs().startOf('month').format('YYYY-MM-DD'));setDateTo(dayjs().endOf('month').format('YYYY-MM-DD'));setSelectedFactoryId(String(factories.find(row=>String(row.id)===String(activeFactoryId))?.id||factories[0]?.id||''));}}
          search={(
            <SearchInput
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder={text(TEXT.searchPlaceholder, languageCode, 'Search date')}
            />
          )}
          dates={<DateRangeSelector factoryId={selectedFactoryId} languageCode={languageCode} startValue={dateFrom?dayjs(dateFrom):null} endValue={dateTo?dayjs(dateTo):null} onStartChange={value=>{if(value?.isValid?.())setDateFrom(value.format('YYYY-MM-DD'))}} onEndChange={value=>{if(value?.isValid?.())setDateTo(value.format('YYYY-MM-DD'))}} disabled={loadingRows}/>}
          filters={<><FormControl key="factory" size="small" sx={{ minWidth: 190 }}>
              <InputLabel id="attendance-list-factory-label">
                {text(TEXT.factory, languageCode, 'Factory')}
              </InputLabel>
              <Select
                labelId="attendance-list-factory-label"
                value={selectedFactoryId}
                label={text(TEXT.factory, languageCode, 'Factory')}
                onChange={(event) => setSelectedFactoryId(String(event.target.value || ''))}
                disabled={importingFile || Boolean(importReview) || loadingFactories || factories.length === 0}
              >
                {factories.map((factory) => (
                  <MenuItem key={factory.id} value={String(factory.id)}>
                    {factory.name || `Factory ${factory.id}`}
                  </MenuItem>
                ))}
              </Select>
            </FormControl></>}
        />
      )}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleImportFile}
        style={{ display: 'none' }}
      />

      <Paper variant="outlined" sx={{ overflow: 'hidden', borderRadius: 2 }}>
        <PageResultTable>
          <Table data-table-kind="records" size="small">
            <TableHead>
              <TableRow>
                <TableCell>{text(TEXT.workDate, languageCode, 'Work Date')}</TableCell>
                <TableCell>{text(TEXT.workType, languageCode, 'Type')}</TableCell>
                <TableCell align="right">
                  <Tooltip describeChild title={text(TEXT.workerCountHelp, languageCode)}>
                    <span>{text(TEXT.enteredWorkers, languageCode, 'Recorded / attendance target')}</span>
                  </Tooltip>
                </TableCell>
                <TableCell align="right">
                  {text(TEXT.workedHoursAverage, languageCode, 'Avg Worked')}
                </TableCell>
                <TableCell align="right">
                  {text(TEXT.noteCount, languageCode, 'Notes')}
                </TableCell>
                <TableActionsHeader languageCode={languageCode} align="right">&nbsp;</TableActionsHeader>
              </TableRow>
            </TableHead>
            <RecordInteractionScope>
              {loadingRows || loadingFactories ? (
                <TableStatusRow
                  colSpan={6}
                  state="loading"
                />
              ) : loadError || factoryError || !selectedFactoryId || filteredRows.length === 0 ? (
                <TableStatusRow errorCause={noticeFactoryErrorCause||noticeLoadErrorCause}
                  colSpan={6}
                  state={loadError || factoryError ? 'error' : 'empty'} onRetry={() => setReloadToken(value => value + 1)}
                />
              ) : (
                filteredRows.map((row) => {
                  const { dateText, weekdayText, isSunday, isHoliday } = buildWorkDateDisplay(
                    row.workDate,
                    languageCode,
                    holidaySet
                  );
                  const isSpecialDay = isSunday || isHoliday;
                  const workTypeText = buildWorkTypeText({
                    isSunday,
                    isHoliday,
                    hasEntries: Boolean(row.hasEntries),
                    languageCode,
                  });

                  return (
                    <RecordRow openPresentation="page"
                      key={row.workDate}
                      hover
                        recordKey={row.workDate} onOpen={() => handleOpenDetail(row)}
                      sx={{
                        cursor: 'pointer',
                        ...(isSpecialDay
                          ? {
                              backgroundColor: '#FFF1F3',
                              '&:hover': {
                                backgroundColor: '#FFE4E8 !important',
                              },
                            }
                          : {}),
                      }}
                    >
                      <TableCell sx={{ whiteSpace: 'nowrap' }}><RecordText >
                        {dateText}
                        {weekdayText ? ` ${weekdayText}` : ''}
                      </RecordText></TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{workTypeText}</TableCell>
                      <TableCell align="right">
                        <Tooltip describeChild title={formatTemplate(text(TEXT.workerCountMeaning, languageCode), { entered: row.enteredWorkerCount, target: row.activeWorkerCount })}>
                          <span>{toWorkerAttendanceRatioText(row.enteredWorkerCount, row.activeWorkerCount)}</span>
                        </Tooltip>
                      </TableCell>
                      <TableCell align="right">
                        {toAverageHoursTextFromRow(row, languageCode)}
                      </TableCell>
                      <TableCell align="right">{toCountTextOrDash(row.noteCount)}</TableCell>
                      <TableActionsCell languageCode={languageCode} align="right">
                        <Tooltip title={getUiMessage('common.delete', '삭제', languageCode)}>
                          <span>
                            <DeleteActionButton
                              size="small"
                              color="error"
                              onClick={(event) => handleDelete(event, row)}
                              onDoubleClick={(event) => event.stopPropagation()}
                              disabled={
                                deletingWorkDate === String(row.workDate) || !row.hasEntries
                              }
                             />
                          </span>
                        </Tooltip>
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
    <PayrollSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} orgId={activeOrgId} languageCode={languageCode} showNotification={showNotification} />
    <Dialog open={Boolean(importError)} onClose={() => setImportError(null)} maxWidth="md" fullWidth>
      <DialogTitle>{text(TEXT.importFail, languageCode)}</DialogTitle>
      <DialogContent dividers><Typography sx={{ whiteSpace: 'pre-wrap' }}>{importError}</Typography></DialogContent>

    </Dialog>
    <Dialog open={Boolean(importReview)} onClose={importingFile?undefined:handleCancelImportReview} maxWidth="md" fullWidth>
      <DialogTitle>{text(TEXT.importReviewTitle, languageCode, 'Review import')}</DialogTitle>
      <DialogContent dividers>
        {importReview?.importPlan && (
          <Stack spacing={1.5}>
            <Typography variant="body2">
              {formatTemplate(
                text(
                  TEXT.importReviewSummary,
                  languageCode,
                  '{matchedCount} of {rawCount} events matched, {unmatchedCount} unmatched ({dayCount} days).'
                ),
                {
                  rawCount: importReview.importPlan.rawEventCount,
                  matchedCount: importReview.importPlan.matchedEventCount,
                  unmatchedCount: importReview.importPlan.unmatchedEventCount,
                  dayCount: importReview.importPlan.dailyEntries.length,
                }
              )}
            </Typography>
            {importReview.importPlan.unmatchedDetails.length > 0 && <>
            <Typography variant="body2" color="text.secondary">
              {text(
                TEXT.importReviewUnmatchedHint,
                languageCode,
                'The rows below have no code or no matching employee and will be skipped.'
              )}
            </Typography>
            <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 360 }}>
              <Table data-table-kind="summary" size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell>{text(TEXT.importReviewColumnCode, languageCode, 'Code (Excel)')}</TableCell>
                    <TableCell>{text(TEXT.importReviewColumnName, languageCode, 'Name (Excel)')}</TableCell>
                    <TableCell>{text(TEXT.importReviewColumnTime, languageCode, 'Time')}</TableCell>
                    <TableCell>{text(TEXT.importReviewColumnReason, languageCode, 'Reason')}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {importReview.importPlan.unmatchedDetails.map((detail, index) => (
                    <TableRow key={`${detail.workerCode}-${index}`}>
                      <TableCell>{detail.workerCode || '-'}</TableCell>
                      <TableCell>{detail.workerName || '-'}</TableCell>
                      <TableCell>
                        {detail.occurredAt ? dayjs(detail.occurredAt).format('YYYY-MM-DD HH:mm') : '-'}
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          color="warning"
                          variant="outlined"
                          label={resolveImportUnmatchedReasonLabel(detail.reason, languageCode)}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            </>}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>

        <Button
          variant="contained"
          onClick={handleConfirmImportReview}
          disabled={importingFile||!importReview?.importPlan?.dailyEntries.length}
        >
          {text(importReview?.importPlan?.unmatchedEventCount ? TEXT.importReviewProceed : TEXT.importReviewAll, languageCode)}
        </Button>
      </DialogActions>
    </Dialog>
    </>
  );
};

export default function CompanyAttendanceList(props) {
  const { activeOrgId } = useAuth();
  return <AttendanceList key={activeOrgId} {...props} />;
}
