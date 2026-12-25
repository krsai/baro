import {explainUserNotice} from '../../../utils/userNotice';
import {formatNumericValue} from '../../../utils/numericPresentation.mjs';
import {workplaceText} from '../../../utils/serviceCompany.mjs';
import SearchPanel from '../../../components/SearchPanel';
import { resolveScopedFactoryManagementStartDay } from '../../../utils/factoryManagementStart';
import QueryFeedback from '../../../components/QueryFeedback';
import { isAttendanceEmployeeVisibleOnDate } from './attendanceEmployment';
import useWorkspaceRefreshOnEvent from '../../../hooks/useWorkspaceRefreshOnEvent';
import { WORKSPACE_DATA_TOPICS } from '../../../utils/workspaceDataEvents';
import useUnsavedChanges from '../../../hooks/useUnsavedChanges';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
} from '@mui/material';
import LoginIcon from '@mui/icons-material/Login';
import LogoutIcon from '@mui/icons-material/Logout';
import dayjs from 'dayjs';
import 'dayjs/locale/en';
import 'dayjs/locale/ko';
import 'dayjs/locale/vi';
import AppPageContainer from '../../../components/AppPageContainer';
import CustomDatePicker from '../../../components/CustomDatePicker';
import SaveButton from '../../../components/SaveButton';
import SearchInput from '../../../components/SearchInput';
import TableStatusRow from '../../../components/TableStatusRow';
import { useAppActions } from '../../../context/AppContext';
import { useAuth } from '../../../context/AuthContext';
import { useLanguage } from '../../../context/LanguageContext';
import { buildQueryString, requestJSON } from '../../../utils/apiClient';
import CustomTimePicker from '../../../components/CustomTimePicker';
import { formatNumberWithCommas } from '../../../utils/numberFormat';

const toDateKey = (value) => dayjs(value).format('YYYY-MM-DD');


const parseTimeToMinutes = (value) => {
  const text = String(value || '').trim();
  if (!/^\d{2}:\d{2}$/.test(text)) return null;
  const [hoursText, minutesText] = text.split(':');
  const hours = Number(hoursText);
  const minutes = Number(minutesText);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
};

const ATTENDANCE_DEFAULT_CLOCK_IN = '08:00';
const ATTENDANCE_DEFAULT_CLOCK_OUT = '18:00';

const resolveWorkedMinuteRange = (clockIn, clockOut) => {
  const inMinutes = parseTimeToMinutes(clockIn);
  const outMinutes = parseTimeToMinutes(clockOut);
  if (inMinutes == null && outMinutes == null) return null;
  return {
    inMinutes: inMinutes ?? parseTimeToMinutes(ATTENDANCE_DEFAULT_CLOCK_IN),
    outMinutes: outMinutes ?? parseTimeToMinutes(ATTENDANCE_DEFAULT_CLOCK_OUT),
  };
};

const calcWorkedMinutes = (clockIn, clockOut) => {
  const resolvedRange = resolveWorkedMinuteRange(clockIn, clockOut);
  if (!resolvedRange) return null;
  const { inMinutes, outMinutes } = resolvedRange;
  if (outMinutes >= inMinutes) return outMinutes - inMinutes;
  return 24 * 60 - inMinutes + outMinutes;
};

const buildAttendanceEntryRows = (entriesByWorker) => {
  const rows = Object.entries(entriesByWorker || {}).reduce((acc, [workerId, value]) => {
    const parsedWorkerId = Number(workerId);
    if (!Number.isFinite(parsedWorkerId) || parsedWorkerId <= 0) return acc;
    const clockIn = String(value?.clockIn || '').trim();
    const clockOut = String(value?.clockOut || '').trim();
    const note = String(value?.note || '').trim();
    const confirmed = !clockIn && !clockOut && typeof value.confirmedAbsent === 'boolean';
    if (!clockIn && !clockOut && !note && !confirmed) return acc;
    acc.push({
      workerId: Math.round(parsedWorkerId),
      ...(confirmed ? { confirmedAbsent: value.confirmedAbsent } : {}),
      clockIn: clockIn || null,
      clockOut: clockOut || null,
      note: note || null,
    });
    return acc;
  }, []);
  return rows.sort((a, b) => a.workerId - b.workerId);
};

const buildAttendanceEntriesSignature = (entriesByWorker) =>
  JSON.stringify(buildAttendanceEntryRows(entriesByWorker));

const formatWorkedHours = (minutes) => {
  const value = Number(minutes);
  if (!Number.isFinite(value) || value < 0) return '-';
  return `${formatNumericValue((value / 60).toFixed(1))}h`;
};

const TEXT = {
  workerFallbackName: {
    ko: '작업자 {id}',
    en: 'Worker {id}',
    vi: 'Cong nhan {id}',
  },
  fetchEntriesError: {
    ko: '출퇴근 입력을 불러오지 못했습니다.',
    en: 'Failed to load attendance entries.',
    vi: 'Không thể tai du lieu cham cong.',
  },
  saveSuccess: {
    ko: '출퇴근 입력을 저장했습니다.',
    en: 'Attendance entries saved.',
    vi: 'Đã lưu du lieu cham cong.',
  },
  saveFailed: {
    ko: '출퇴근 입력 저장에 실패했습니다.',
    en: 'Failed to save attendance entries.',
    vi: 'Không thể luu du lieu cham cong.',
  },
  title: {
    ko: '출퇴근 상세',
    en: 'Attendance Detail',
    vi: 'Chi tiết cham cong',
  },
  searchWorker: {
    ko: '작업자 검색',
    en: 'Search worker',
    vi: 'Tim cong nhan',
  },
  workDate: {
    ko: '근무일자',
    en: 'Work date',
    vi: 'Ngay lam viec',
  },
  factory: {
    ko: '공장',
    en: 'Factory',
    vi: 'Nhà máy',
  },
  factoryFallback: {
    ko: '공장 {id}',
    en: 'Factory {id}',
    vi: 'Nhà máy {id}',
  },
  colWorker: {
    ko: '작업자',
    en: 'Worker',
    vi: 'Cong nhan',
  },
  colClockIn: {
    ko: '출근',
    en: 'Clock In',
    vi: 'Vao ca',
  },
  colClockOut: {
    ko: '퇴근',
    en: 'Clock Out',
    vi: 'Tan ca',
  },
  colWorked: {
    ko: '근무시간',
    en: 'Worked',
    vi: 'Gio lam',
  },
  colNote: {
    ko: '메모',
    en: 'Note',
    vi: 'Ghi chu',
  },
  loadingWorkers: {
    ko: '작업자 목록을 불러오는 중입니다.',
    en: 'Loading workers...',
    vi: 'Đang tải danh sach cong nhan...',
  },
  loadingEntries: {
    ko: '출퇴근 입력을 불러오는 중입니다.',
    en: 'Loading attendance entries...',
    vi: 'Đang tải du lieu cham cong...',
  },
  selectFactoryFirstForTable: {
    ko: '공장을 먼저 선택하세요.',
    en: 'Select a factory first.',
    vi: 'Hay chon nha may truoc.',
  },
  emptySearch: {
    ko: '검색 결과가 없습니다.',
    en: 'No matching workers found.',
    vi: 'Không có ket qua tim kiem.',
  },
  emptyWorkers: {
    ko: '등록된 작업자가 없습니다.',
    en: 'No workers registered.',
    vi: 'Không có cong nhan duoc dang ky.',
  },
  notePlaceholder: {
    ko: '특이사항',
    en: 'Note',
    vi: 'Ghi chu',
  },
  summaryWorkerCount: {
    ko: '작업자 {count}명',
    en: 'Workers {count}',
    vi: 'Cong nhan {count}',
  },
  summaryEnteredCount: {
    ko: '입력 완료 {count}명',
    en: 'Entered {count}',
    vi: 'Da nhap {count}',
  },
  summaryWorkedTotal: {
    ko: '입력 근무합계 {hours}',
    en: 'Total worked {hours}',
    vi: 'Tong gio da nhap {hours}',
  },
};

const resolveText = (bundle, languageCode, fallback = '') =>
  bundle?.[languageCode] || bundle?.ko || fallback;

const formatTemplate = (template, params = {}) =>
  String(template || '').replace(/\{(\w+)\}/g, (_match, token) => {
    if (!Object.prototype.hasOwnProperty.call(params, token)) return '';
    return String(params[token] ?? '');
  });

const resolveInitialDate = (value) => {
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.startOf('day') : dayjs().startOf('day');
};

const AttendanceBoard = ({
  initialFactoryId = '',
  initialWorkDate = '',
}) => {
  const { showNotification } = useAppActions();
  const { activeOrgId, activeFactoryId, activeProfile } = useAuth();
  const { languageCode } = useLanguage();
  const text=(bundle,lang,fallback)=>workplaceText(resolveText(bundle,lang,fallback),activeProfile?.orgType);
  const [queryError, setQueryError] = useState(false);
 const [noticeQueryErrorCause,setNoticeQueryErrorCause]=useState(null);
  const [selectedDate, setSelectedDate] = useState(() => resolveInitialDate(initialWorkDate));
  const [factories, setFactories] = useState([]);
  const [selectedFactoryId, setSelectedFactoryId] = useState('');
  const [employees, setEmployees] = useState([]);
  const [entriesByWorker, setEntriesByWorker] = useState({});
  const [savedEntriesSignature, setSavedEntriesSignature] = useState('[]');
  const [loadingFactories, setLoadingFactories] = useState(false);
  const [loadingEmployees, setLoadingEmployees] = useState(false);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [savingEntries, setSavingEntries] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [reloadToken, setReloadToken] = useState(0);

  const operationStartDay = useMemo(() => resolveScopedFactoryManagementStartDay({ factories, factory: factories.find(row => String(row.id) === String(selectedFactoryId)) }), [factories,selectedFactoryId]);
  const managedDate = selectedDate.isBefore(operationStartDay,'day') ? operationStartDay : selectedDate;
  const dateKey = toDateKey(managedDate);
  useEffect(() => { if (factories.length && selectedDate.isBefore(operationStartDay,'day')) setSelectedDate(operationStartDay); }, [operationStartDay,selectedDate]);
  const hasUnsavedEntryChanges = useMemo(
    () => buildAttendanceEntriesSignature(entriesByWorker) !== savedEntriesSignature,
    [entriesByWorker, savedEntriesSignature]
  );
  useUnsavedChanges(hasUnsavedEntryChanges);
  useWorkspaceRefreshOnEvent({
    orgId: activeOrgId,
    topics: [WORKSPACE_DATA_TOPICS.EMPLOYEES, 'attendance', 'holidays', 'work-time'],
    isBlocked: hasUnsavedEntryChanges || savingEntries,
    onRefresh: () => setReloadToken((value) => value + 1),
  });
  const attendanceEmployees = useMemo(
    () => employees.filter((employee) => isAttendanceEmployeeVisibleOnDate(employee, dateKey)),
    [dateKey, employees]
  );
  const filteredEmployees = useMemo(() => {
    const keyword = String(searchTerm || '').trim().toLowerCase();
    const visibleEmployees = keyword
      ? attendanceEmployees.filter((employee) => {
          const text = [employee?.displayName, employee?.name, employee?.email]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return text.includes(keyword);
        })
      : attendanceEmployees;

    return [...visibleEmployees].sort((left, right) => {
      const leftEntry = entriesByWorker[String(left?.id || '')];
      const rightEntry = entriesByWorker[String(right?.id || '')];
      const leftHasAttendance = Boolean(leftEntry?.clockIn || leftEntry?.clockOut);
      const rightHasAttendance = Boolean(rightEntry?.clockIn || rightEntry?.clockOut);
      if (leftHasAttendance !== rightHasAttendance) return leftHasAttendance ? -1 : 1;
      return String(left?.displayName || left?.name || '').localeCompare(
        String(right?.displayName || right?.name || '')
      );
    });
  }, [attendanceEmployees, entriesByWorker, searchTerm]);

  useEffect(() => {
    setSelectedDate(resolveInitialDate(initialWorkDate));
  }, [initialWorkDate]);

  useEffect(() => {
    let cancelled = false;
    const loadFactories = async () => {
      setLoadingFactories(true);
      try {
        const query = buildQueryString({ orgId: activeOrgId });
        const rows = await requestJSON('/factories' + query);
        if (cancelled) return;
        const list = Array.isArray(rows) ? rows : [];
        setFactories(list);
        if (list.length === 0) {
          setSelectedFactoryId('');
          return;
        }

        const normalizedInitialFactoryId = String(initialFactoryId || '').trim();
        const hasInitialFactory = normalizedInitialFactoryId
          ? list.some((factory) => String(factory?.id) === normalizedInitialFactoryId)
          : false;
        if (hasInitialFactory) {
          setSelectedFactoryId(normalizedInitialFactoryId);
          return;
        }

        const hasActiveFactory = list.some(
          (factory) => String(factory?.id) === String(activeFactoryId)
        );
        if (hasActiveFactory) {
          setSelectedFactoryId(String(activeFactoryId));
          return;
        }
        setSelectedFactoryId((prev) => {
          const hasPrev = list.some((factory) => String(factory?.id) === String(prev));
          return hasPrev ? prev : String(list[0]?.id || '');
        });
      } catch (error) { if (!cancelled) (setNoticeQueryErrorCause(error), setQueryError(true));
      } finally {
        if (!cancelled) setLoadingFactories(false);
      }
    };
    loadFactories();
    return () => {
      cancelled = true;
    };
  }, [activeFactoryId, activeOrgId, initialFactoryId, reloadToken]);

  useEffect(() => {
    let cancelled = false;
    const loadEmployees = async () => {
      if (!selectedFactoryId) {
        setEmployees([]);
        return;
      }
      setLoadingEmployees(true);
      try {
        const query = buildQueryString({
          orgId: activeOrgId,
          factoryId: selectedFactoryId,
        });
        const rows = await requestJSON('/employees' + query);
        if (cancelled) return;
        const list = Array.isArray(rows) ? rows : [];
        const workerNameTemplate = text(
          TEXT.workerFallbackName,
          languageCode,
          'Worker {id}'
        );
        setEmployees(
          list
            .map((employee) => ({
              ...employee,
              displayName:
                employee?.name ||
                formatTemplate(workerNameTemplate, { id: employee?.id || '' }),
            }))
            .sort((a, b) => String(a.displayName).localeCompare(String(b.displayName)))
        );
      } catch (error) { if (!cancelled) (setNoticeQueryErrorCause(error), setQueryError(true));
      } finally {
        if (!cancelled) setLoadingEmployees(false);
      }
    };
    loadEmployees();
    return () => {
      cancelled = true;
    };
  }, [activeOrgId, languageCode, selectedFactoryId, reloadToken]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    if (!selectedFactoryId) {
      setEntriesByWorker({});
      setSavedEntriesSignature('[]');
      setLoadingEntries(false);
      return () => {
        cancelled = true;
        controller.abort();
      };
    }
    const loadEntries = async () => {
      setLoadingEntries(true);
      try {
        const query = buildQueryString({
          orgId: activeOrgId,
          factoryId: selectedFactoryId,
          workDate: dateKey,
        });
        const rows = await requestJSON('/attendance-entries' + query, {
          signal: controller.signal,
        });
        if (cancelled) return;
        const nextEntriesByWorker = (Array.isArray(rows) ? rows : []).reduce((acc, row) => {
          const workerId = String(row?.workerId || '').trim();
          if (!workerId) return acc;
          acc[workerId] = {
            clockIn: String(row?.clockIn || ''),
            clockOut: String(row?.clockOut || ''),
            note: String(row?.note || ''),
          ...(!row.clockIn && !row.clockOut && row.workedSeconds === 0 ? { confirmedAbsent: true } : {}),
          };
          return acc;
        }, {});
        setEntriesByWorker(nextEntriesByWorker);
        setSavedEntriesSignature(buildAttendanceEntriesSignature(nextEntriesByWorker));
      } catch (_error) {
        if (cancelled || controller.signal.aborted) return;
        (setNoticeQueryErrorCause(_error), setQueryError(true));
        setEntriesByWorker({});
        setSavedEntriesSignature('[]');
        showNotification(
          explainUserNotice(_error, text(TEXT.fetchEntriesError, languageCode, 'Failed to load attendance entries.'), languageCode),
          'error'
        );
      } finally {
        if (!cancelled) setLoadingEntries(false);
      }
    };
    loadEntries();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activeOrgId, dateKey, languageCode, selectedFactoryId, showNotification, reloadToken]);

  const [reviewRevision, setReviewRevision] = useState(0);
  const [review, setReview] = useState(null);
  const reviewQuery = buildQueryString({ orgId: activeOrgId, factoryId: selectedFactoryId, workDate: dateKey, review: true });
  useEffect(() => {
    if (!selectedFactoryId || !activeOrgId) return;
    const controller = new AbortController();
    setReview(null);
    requestJSON('/attendance-entries' + reviewQuery, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setReview({ query: reviewQuery, data }); })
      .catch(() => { if (!controller.signal.aborted) setReview({ query: reviewQuery, error: true }); });
    return () => controller.abort();
  }, [reviewQuery, selectedFactoryId, activeOrgId, reloadToken, reviewRevision]);
  const label = (ko, en, vi) => text({ ko, en, vi }, languageCode, en);

  const handleEntryChange = (workerId, field, value) => {
    const key = String(workerId || '');
    if (!key) return;
    const nextValue = field === 'confirmedAbsent' ? Boolean(value) : String(value || '');
    setEntriesByWorker((prev) => {
      const current = prev[key] || { clockIn: '', clockOut: '', note: '' };
      const next = { ...current, [field]: nextValue };
      if (next.clockIn || next.clockOut) delete next.confirmedAbsent;
      return {
        ...prev,
        [key]: next,
      };
    });
  };

  const handleSaveEntries = async () => {
    if (!selectedFactoryId || queryError || loadingFactories || loadingEmployees || loadingEntries) return;
    setSavingEntries(true);
    try {
      const entries = buildAttendanceEntryRows(entriesByWorker);
      const query = buildQueryString({ orgId: activeOrgId });
      const rows = await requestJSON('/attendance-entries' + query, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          factoryId: Number(selectedFactoryId),
          workDate: dateKey,
          entries,
        }),
      });
      const nextEntriesByWorker = (Array.isArray(rows) ? rows : []).reduce((acc, row) => {
        const workerId = String(row?.workerId || '').trim();
        if (!workerId) return acc;
        acc[workerId] = {
          clockIn: String(row?.clockIn || ''),
          clockOut: String(row?.clockOut || ''),
          note: String(row?.note || ''),
          ...(!row.clockIn && !row.clockOut && row.workedSeconds === 0 ? { confirmedAbsent: true } : {}),
        };
        return acc;
      }, {});
      setEntriesByWorker(nextEntriesByWorker);
      setSavedEntriesSignature(buildAttendanceEntriesSignature(nextEntriesByWorker));
      setReviewRevision(n => n + 1);
      showNotification(text(TEXT.saveSuccess, languageCode, 'Attendance entries saved.'), 'success');
    } catch (error) {
      showNotification(
        explainUserNotice(error, error?.message || text(TEXT.saveFailed, languageCode, 'Failed to save attendance entries.'), languageCode),
        'error'
      );
    } finally {
      setSavingEntries(false);
    }
  };

  const summary = useMemo(() => {
    const workerCount = attendanceEmployees.length;
    let enteredCount = 0;
    let workedMinutesTotal = 0;
    attendanceEmployees.forEach((employee) => {
      const key = String(employee?.id || '');
      const entry = entriesByWorker[key];
      if (!entry) return;
      const hasAnyInput =
        String(entry.clockIn || '').trim() ||
        String(entry.clockOut || '').trim() ||
        String(entry.note || '').trim();
      if (!hasAnyInput) return;
      enteredCount += 1;
      const worked = calcWorkedMinutes(entry.clockIn, entry.clockOut);
      if (worked != null) workedMinutesTotal += worked;
    });
    return {
      workerCount,
      enteredCount,
      workedMinutesTotal,
    };
  }, [attendanceEmployees, entriesByWorker]);

  return (
    <AppPageContainer
      title={text(TEXT.title, languageCode, 'Attendance Detail')}
      titleActions={(
        <Stack direction="row" spacing={1}>
          <SaveButton
            onClick={handleSaveEntries}
            disabled={queryError || loadingFactories || loadingEmployees || loadingEntries || !selectedFactoryId || savingEntries || !hasUnsavedEntryChanges}
            loading={savingEntries}
          />
        </Stack>
      )}
      toolbar={(
        <SearchPanel onReset={()=>{setSearchTerm('');setSelectedDate(resolveInitialDate(initialWorkDate));setSelectedFactoryId(String(factories.find(row=>String(row.id)===String(activeFactoryId))?.id||factories[0]?.id||''));}} disabled={hasUnsavedEntryChanges||savingEntries}
          search={(
            <SearchInput
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder={text(TEXT.searchWorker, languageCode, 'Search worker')}
            />
          )}
          dates={<><CustomDatePicker
                label={text(TEXT.workDate, languageCode, 'Work date')}
                value={managedDate}
                minDate={operationStartDay}
                disabled={loadingFactories || !selectedFactoryId}
                onChange={(value) => {
                  if (!value || !value.isValid?.()) return;
                  if (!value.isBefore(operationStartDay,'day')) setSelectedDate(value.startOf('day'));
                }}
                slotProps={{ textField: { sx: { minWidth: 160 } } }}
              /></>}
          filters={<><FormControl size="small" sx={{ minWidth: 200 }}>
                <InputLabel id="attendance-factory-select-label">
                  {text(TEXT.factory, languageCode, 'Factory')}
                </InputLabel>
                <Select
                  labelId="attendance-factory-select-label"
                  value={selectedFactoryId}
                  label={text(TEXT.factory, languageCode, 'Factory')}
                  onChange={(event) => setSelectedFactoryId(String(event.target.value || ''))}
                  disabled={loadingFactories || factories.length === 0}
                >
                  {factories.map((factory) => (
                    <MenuItem key={factory.id} value={String(factory.id)}>
                      {factory.name ||
                        formatTemplate(text(TEXT.factoryFallback, languageCode, 'Factory {id}'), {
                          id: factory.id,
                        })}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl></>}
        />
      )}
    >
      <Paper variant="outlined" sx={{ overflow: 'hidden', borderRadius: 2 }}>
        <TableContainer>
          <Table data-table-kind="entry" data-table-layout="wide" size="small">
            <TableHead>
              <TableRow>
                <TableCell>{text(TEXT.colWorker, languageCode, 'Worker')}</TableCell>
                <TableCell align="center">{text(TEXT.colClockIn, languageCode, 'Clock In')}</TableCell>
                <TableCell align="center">{text(TEXT.colClockOut, languageCode, 'Clock Out')}</TableCell>
                <TableCell align="center">{text(TEXT.colWorked, languageCode, 'Worked')}</TableCell>
                <TableCell>{text(TEXT.colNote, languageCode, 'Note')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              <TableStatusRow errorCause={noticeQueryErrorCause}
                colSpan={5}
                state={loadingFactories || loadingEmployees || loadingEntries ? "loading" : queryError ? "error" : undefined}
                onRetry={() => { (setNoticeQueryErrorCause(null), setQueryError(false)); setReloadToken(value => value + 1); }}
                message={
                  loadingEmployees
                    ? text(TEXT.loadingWorkers, languageCode, 'Loading workers...')
                    : loadingEntries
                      ? text(TEXT.loadingEntries, languageCode, 'Loading attendance entries...')
                    : !selectedFactoryId
                      ? text(TEXT.selectFactoryFirstForTable, languageCode, 'Select a factory first.')
                      : filteredEmployees.length === 0
                        ? searchTerm
                          ? text(TEXT.emptySearch, languageCode, 'No matching workers found.')
                          : text(TEXT.emptyWorkers, languageCode, 'No workers registered.')
                        : ''
                }
                sx={{
                  py:
                    loadingFactories || loadingEmployees || loadingEntries || queryError || !selectedFactoryId || filteredEmployees.length === 0
                      ? 3
                      : 0,
                  display:
                    loadingFactories || loadingEmployees || loadingEntries || queryError || !selectedFactoryId || filteredEmployees.length === 0
                      ? 'table-cell'
                      : 'none',
                }}
              />
              {!loadingEmployees &&
                !loadingEntries &&
                selectedFactoryId &&
                filteredEmployees.map((employee) => {
                  const workerId = String(employee?.id || '');
                  const status = !hasUnsavedEntryChanges && review?.query === reviewQuery && review.data?.[workerId];
                  const entry = entriesByWorker[workerId] || { clockIn: '', clockOut: '', note: '' };
                  const workedMinutes = calcWorkedMinutes(entry.clockIn, entry.clockOut);

                  return (
                    <TableRow key={workerId} hover>
                      <TableCell sx={{ fontWeight: 600 }}>{employee.displayName}
                        <Stack direction="row" spacing={0.5} alignItems="center" flexWrap="wrap">
                          {!entry.clockIn && !entry.clockOut && <label>
                            <input type="checkbox" checked={Boolean(entry.confirmedAbsent)} disabled={savingEntries || loadingEntries}
                              onChange={e => handleEntryChange(workerId, 'confirmedAbsent', e.target.checked)} />
                            {label('미출근 확인','Confirmed absent','Xác nhận vắng mặt')}
                          </label>}
                          {status?.review && <Chip size="small" label={label('기록 확인','Check punches','Kiểm tra chấm công')} />}
                          {status?.half && <Chip size="small" color="warning" label={status.half === 'ANNUAL_AM'
                            ? label('오전 반차 경고 · 연차 −0.5일','AM warning · −0.5 day','Cảnh báo nghỉ sáng · −0,5 ngày')
                            : label('오후 반차 경고 · 연차 −0.5일','PM warning · −0.5 day','Cảnh báo nghỉ chiều · −0,5 ngày')} />}
                          {status?.late && <Chip size="small" label={label('지각','Late','Đi muộn')} />}
                          {status?.absent && <Chip size="small" color="error" label={label('무단결근','Unexcused absence','Vắng không phép')} />}
                          {status?.lateCount > 0 && <Chip size="small" color={status.lateCount >= 3 ? 'warning' : 'default'}
                            label={label('월 누적 지각','Late this month','Đi muộn trong tháng') + ' ' + status.lateCount} />}
                          {status?.automaticLeaveDays > 0 && <Chip size="small" variant="outlined"
                            label={label('월 누적 자동 반차(일)','Auto leave days this month','Số ngày nghỉ tự động trong tháng') + ' ' + status.automaticLeaveDays} />}
                          {status?.absenceCount > 0 && <Chip size="small" color="error" variant="outlined"
                            label={label('월 누적 무단결근','Unexcused this month','Vắng không phép trong tháng') + ' ' + status.absenceCount} />}
                        </Stack>
                      </TableCell>
                      <TableCell align="center" sx={{ width: 140 }}>
                        <CustomTimePicker
                          size="small"
                          languageCode={languageCode}
                          value={entry.clockIn}
                          onChange={(event) =>
                            handleEntryChange(workerId, 'clockIn', event.target.value)
                          }
                          InputProps={{ startAdornment: <LoginIcon fontSize="small" sx={{ mr: 0.5 }} /> }}
                        />
                      </TableCell>
                      <TableCell align="center" sx={{ width: 140 }}>
                        <CustomTimePicker
                          size="small"
                          languageCode={languageCode}
                          value={entry.clockOut}
                          onChange={(event) =>
                            handleEntryChange(workerId, 'clockOut', event.target.value)
                          }
                          InputProps={{ startAdornment: <LogoutIcon fontSize="small" sx={{ mr: 0.5 }} /> }}
                        />
                      </TableCell>
                      <TableCell align="center" sx={{ width: 110 }}>
                        {formatWorkedHours(workedMinutes)}
                      </TableCell>
                      <TableCell>
                        <TextField
                          size="small"
                          fullWidth
                          placeholder={text(TEXT.notePlaceholder, languageCode, 'Note')}
                          value={entry.note}
                          onChange={(event) =>
                            handleEntryChange(workerId, 'note', event.target.value)
                          }
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} sx={{ mt: 1.5 }}>
        <Chip
          variant="outlined"
          label={formatTemplate(
            text(TEXT.summaryWorkerCount, languageCode, 'Workers {count}'),
            {
              count: formatNumberWithCommas(summary.workerCount, {
                fallback: '0',
                maximumFractionDigits: 0,
              }),
            }
          )}
        />
        <Chip
          variant="outlined"
          label={formatTemplate(
            text(TEXT.summaryEnteredCount, languageCode, 'Entered {count}'),
            {
              count: formatNumberWithCommas(summary.enteredCount, {
                fallback: '0',
                maximumFractionDigits: 0,
              }),
            }
          )}
        />
        <Chip
          color="primary"
          variant="outlined"
          label={formatTemplate(
            text(TEXT.summaryWorkedTotal, languageCode, 'Total worked {hours}'),
            { hours: formatWorkedHours(summary.workedMinutesTotal) }
          )}
        />
      </Stack>
      {review?.query === reviewQuery && review.error && <QueryFeedback error onRetry={() => setReviewRevision(n => n + 1)} />}
      <QueryFeedback errorCause={noticeQueryErrorCause} error={queryError} onRetry={() => { (setNoticeQueryErrorCause(null), setQueryError(false)); setReloadToken(value => value + 1); }} />
    </AppPageContainer>
  );
};

export default AttendanceBoard;
