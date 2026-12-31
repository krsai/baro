import {explainUserNotice} from '../../../utils/userNotice';
import {employeeLeaveText} from '../../../constants/employeeLeave';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {Box,Button,Chip,Paper,Stack,Typography,TextField,MenuItem} from '@mui/material';
import Alert from "../../../components/AppNotice";
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { DateCalendar } from '@mui/x-date-pickers/DateCalendar';
import { PickersDay } from '@mui/x-date-pickers/PickersDay';
import dayjs from 'dayjs';
import 'dayjs/locale/ko';
import 'dayjs/locale/vi';
import AppPageContainer from '../../../components/AppPageContainer';
import PageToolbar from '../../../components/PageToolbar';
import SaveButton from '../../../components/SaveButton';
import useUnsavedChanges from '../../../hooks/useUnsavedChanges';
import { getUiMessage } from '../../../constants/uiMessages';
import { useAppActions } from '../../../context/AppContext';
import { useAuth } from '../../../context/AuthContext';
import { useLanguage } from '../../../context/LanguageContext';
import { fetchHolidayDetails, normalizeHolidayList, saveHolidayDetails } from '../../../utils/holidayApi';

const getTodayStart = () => dayjs().startOf('day');
const toDateKey = (value) => dayjs(value).format('YYYY-MM-DD');
const isPastDateKey = (key) => dayjs(key).startOf('day').isBefore(getTodayStart(), 'day');
const normalizeHolidayKeys = (keys = []) =>
  Array.from(
    new Set(
      (Array.isArray(keys) ? keys : []).filter(
        (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '').trim())
      )
    )
  ).sort();
const resolveCalendarLocale = (languageCode = 'ko') => {
  const code = String(languageCode || '').toLowerCase();
  if (code.startsWith('vi')) return 'vi';
  if (code.startsWith('en')) return 'en';
  return 'ko';
};
const formatHolidayLabel = (key, localeCode) =>
  dayjs(key).locale(localeCode || 'ko').format('YYYY-MM-DD (ddd)');

const HolidayDay = (props) => {
  const { day, holidaysSet, ...other } = props;
  const dateKey = day.format('YYYY-MM-DD');
  const isCustomHoliday = holidaysSet.has(dateKey);
  const isSunday = day.day() === 0;
  const isPastDay = day.startOf('day').isBefore(getTodayStart(), 'day');

  return (
    <PickersDay
      day={day}
      {...other}
      sx={{
        ...(isPastDay
          ? {
              backgroundColor: '#F3F4F6',
              color: '#6B7280',
              '&:hover': {
                backgroundColor: '#ECEFF3',
              },
            }
          : {}),
        ...(isSunday || isCustomHoliday
          ? {
              backgroundColor: isPastDay ? '#F5E9EC' : '#FCECEF',
              color: isPastDay ? '#9C6B75' : '#B42334',
              '&:hover': {
                backgroundColor: isPastDay ? '#F1DEE3' : '#F8DDE4',
              },
            }
          : {}),
        ...(isCustomHoliday
          ? {
              border: `1px solid ${isPastDay ? '#C79AA6' : '#B42334'}`,
              fontWeight: 700,
            }
          : {}),
      }}
    />
  );
};

const HolidayBoard = () => {
  const { showNotification } = useAppActions();
  const { activeOrgId } = useAuth();
  const { languageCode } = useLanguage();

  const [selectedDate, setSelectedDate] = useState(dayjs());
  const [calendarYear, setCalendarYear] = useState(selectedDate.year());
  const [savedHolidayKeys, setSavedHolidayKeys] = useState([]);
  const [draftHolidayKeys, setDraftHolidayKeys] = useState([]);
  const [savedPayStatus,setSavedPayStatus]=useState({});
  const [draftPayStatus,setDraftPayStatus]=useState({});
  const payText=({ko:{kind:'휴무 구분',paid:'유급 휴무',unpaid:'무급 휴무'},en:{kind:'Holiday pay',paid:'Paid holiday',unpaid:'Unpaid holiday'},vi:{kind:'Loại nghỉ',paid:'Nghỉ có lương',unpaid:'Nghỉ không lương'}})[languageCode]||{kind:'Holiday pay',paid:'Paid holiday',unpaid:'Unpaid holiday'};
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  const calendarLocale = useMemo(
    () => resolveCalendarLocale(languageCode),
    [languageCode]
  );
  const visibleHolidayKeys = draftHolidayKeys.filter(key => key.startsWith(`${calendarYear}-`));
  const text = useMemo(
    () => ({
      title: getUiMessage('holidayBoard.title', 'Holiday Management', languageCode),
      manualHolidayCount: getUiMessage(
        'holidayBoard.manualHolidayCount',
        'Manual holidays {count} days',
        languageCode,
        { count: visibleHolidayKeys.length }
      ),
      selectedDate: getUiMessage('holidayBoard.selectedDate', 'Selected Date', languageCode),
      registerSelected: getUiMessage(
        'holidayBoard.registerSelected',
        'Register Selected Date',
        languageCode
      ),
      unregisterSelected: getUiMessage(
        'holidayBoard.unregisterSelected',
        'Remove Selected Date',
        languageCode
      ),
      sundayInfo: getUiMessage(
        'holidayBoard.sundayInfo',
        'Sundays are automatically treated as holidays.',
        languageCode
      ),
      registeredHolidays: getUiMessage(
        'holidayBoard.registeredHolidays',
        'Registered Holidays',
        languageCode
      ),
      emptyMessage: getUiMessage(
        'holidayBoard.emptyMessage',
        'No registered holidays. Select a date from the calendar to register one.',
        languageCode
      ),
      pastSuffix: getUiMessage('holidayBoard.pastSuffix', 'Past', languageCode),
      noChanges: getUiMessage(
        'holidayBoard.noChanges',
        'There are no changes to save.',
        languageCode
      ),
      saveSuccess: getUiMessage(
        'holidayBoard.saveSuccess',
        'Holiday changes have been saved.',
        languageCode
      ),
      saveError: getUiMessage(
        'holidayBoard.saveError',
        'Failed to save holiday changes.',
        languageCode
      ),
      loading: getUiMessage(
        'holidayBoard.loading',
        languageCode === 'vi'
          ? 'Đang tải ngay nghi...'
          : languageCode === 'en'
            ? 'Loading holidays...'
            : '휴일 정보를 불러오는 중입니다.',
        languageCode
      ),
      fetchError: getUiMessage(
        'holidayBoard.fetchError',
        languageCode === 'vi'
          ? 'Không thể tai du lieu ngay nghi.'
          : languageCode === 'en'
            ? 'Failed to load holiday data.'
            : '휴일 정보를 불러오지 못했습니다.',
        languageCode
      ),
    }),
    [visibleHolidayKeys.length, languageCode]
  );

  const holidaySet = useMemo(() => new Set(draftHolidayKeys), [draftHolidayKeys]);
  const selectedKey = useMemo(() => toDateKey(selectedDate), [selectedDate]);
  const isSelectedHoliday = holidaySet.has(selectedKey);
  const isSelectedSunday = selectedDate.day() === 0;
  const isDirty = useMemo(
    () => JSON.stringify(savedHolidayKeys.map(holidayDate=>({holidayDate,isPaid:savedPayStatus[holidayDate]!==false}))) !== JSON.stringify(draftHolidayKeys.map(holidayDate=>({holidayDate,isPaid:draftPayStatus[holidayDate]!==false}))),
    [draftHolidayKeys, savedHolidayKeys,draftPayStatus,savedPayStatus]
  );

  useUnsavedChanges(isDirty);

  useEffect(() => {
    const abortController = new AbortController();
    let cancelled = false;

    if (!activeOrgId) {
      setSavedHolidayKeys([]);
      setDraftHolidayKeys([]);
      setLoadError(null);
      setIsLoading(false);
      return () => {
        cancelled = true;
        abortController.abort();
      };
    }

    setIsLoading(true);
    setLoadError(null);
    fetchHolidayDetails({
      orgId: activeOrgId,
      signal: abortController.signal,
      forceRefresh: true,
    })
      .then((nextKeys) => {
        if (cancelled) return;
        const normalizedKeys = normalizeHolidayList(nextKeys.map(row=>row.holidayDate));
        const status=Object.fromEntries(nextKeys.map(row=>[row.holidayDate,row.isPaid]));
        setSavedPayStatus(status);setDraftPayStatus(status);
        setSavedHolidayKeys(normalizedKeys);
        setDraftHolidayKeys(normalizedKeys);
      })
      .catch((_error) => {
        if (cancelled || abortController.signal.aborted) return;
        setSavedHolidayKeys([]);
        setDraftHolidayKeys([]);
        setLoadError(_error || new Error());
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
      abortController.abort();
    };
  }, [activeOrgId]);

  const updateDraftHolidayKeys = useCallback((nextKeys) => {
    setDraftHolidayKeys(normalizeHolidayKeys(nextKeys));
  }, []);

  const handleToggleSelectedHoliday = useCallback(() => {
    if (!selectedDate || !selectedDate.isValid()) return;

    if (isSelectedHoliday) {
      updateDraftHolidayKeys(draftHolidayKeys.filter((key) => key !== selectedKey));
      return;
    }

    updateDraftHolidayKeys([...draftHolidayKeys, selectedKey]);
  }, [
    draftHolidayKeys,
    isSelectedHoliday,
    isSelectedSunday,
    selectedDate,
    selectedKey,
    showNotification,
    text.sundayInfo,
    updateDraftHolidayKeys,
  ]);

  const handleRemoveHoliday = useCallback(
    (dateKey) => {
      if (isSaving) return;
      updateDraftHolidayKeys(draftHolidayKeys.filter((key) => key !== dateKey));
    },
    [draftHolidayKeys, isSaving, updateDraftHolidayKeys]
  );

  const handleSaveChanges = useCallback(async () => {
    if (isSaving || !activeOrgId || isLoading || loadError) return;

    if (!isDirty) {
      showNotification(text.noChanges, 'info');
      return;
    }

    setIsSaving(true);
    try {
      const details = await saveHolidayDetails({
        orgId: activeOrgId,
        holidayDetails: draftHolidayKeys.map(holidayDate=>({holidayDate,isPaid:draftPayStatus[holidayDate]!==false})),
      });
      const saved=details.map(row=>row.holidayDate),status=Object.fromEntries(details.map(row=>[row.holidayDate,row.isPaid]));
      setSavedPayStatus(status);setDraftPayStatus(status);
      setSavedHolidayKeys(saved);
      setDraftHolidayKeys(saved);
      setLoadError(null);
      showNotification(text.saveSuccess, 'success');
    } catch (_error) {
      showNotification(explainUserNotice(_error, (employeeLeaveText[languageCode]||employeeLeaveText.en).errors[_error?.message]||text.saveError, languageCode), 'error');
    } finally {
      setIsSaving(false);
    }
  }, [
    activeOrgId,
    draftHolidayKeys,
    draftPayStatus,
    isDirty,
    isLoading,
    isSaving,
    loadError,
    languageCode,
    showNotification,
    text.noChanges,
    text.saveError,
    text.saveSuccess,
  ]);

  return (
    <AppPageContainer showWorkspaceViews
      title={text.title}
      titleActions={(
        <SaveButton
          onClick={handleSaveChanges}
          disabled={isLoading || isSaving || !isDirty || !activeOrgId || Boolean(loadError)}
          loading={isSaving}
        />
      )}
      toolbar={(
        <PageToolbar
          right={(
            <Chip
              icon={<CalendarMonthIcon color="primary" />}
              label={text.manualHolidayCount}
              variant="outlined"
            />
          )}
        />
      )}
    >
      {loadError ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {explainUserNotice(loadError, text.fetchError, languageCode)}
        </Alert>
      ) : null}

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
        <Paper
          variant="outlined"
          sx={{ p: 2, width: { xs: '100%', md: 420 }, flexShrink: 0, borderRadius: 2 }}
        >
          <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale={calendarLocale}>
            <DateCalendar
              value={selectedDate}
              onMonthChange={date => setCalendarYear(date.year())}
              onChange={(value) => {
                if (value) {
                  setSelectedDate(value);
                  setCalendarYear(value.year());
                }
              }}
              slots={{ day: HolidayDay }}
              slotProps={{ day: { holidaysSet: holidaySet } }}
            />
          </LocalizationProvider>

          <Stack spacing={1.5} sx={{ mt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              {text.selectedDate}: {formatHolidayLabel(selectedKey, calendarLocale)}
            </Typography>
            <TextField select size="small" label={payText.kind} value={draftPayStatus[selectedKey]===false?'UNPAID':'PAID'} disabled={isLoading||isSaving||Boolean(loadError)} onChange={event=>setDraftPayStatus(current=>({...current,[selectedKey]:event.target.value==='PAID'}))}><MenuItem value="PAID">{payText.paid}</MenuItem><MenuItem value="UNPAID">{payText.unpaid}</MenuItem></TextField>

            <Button
              variant={isSelectedHoliday ? 'outlined' : 'contained'}
              onClick={handleToggleSelectedHoliday}
              disabled={
                isLoading ||
                isSaving ||
                !activeOrgId ||
                Boolean(loadError)
              }
            >
              {isSelectedHoliday ? text.unregisterSelected : text.registerSelected}
            </Button>

            {false && (
              <Typography variant="caption" color="text.secondary">
                {text.sundayInfo}
              </Typography>
            )}

            {isLoading && (
              <Typography variant="caption" color="text.secondary">
                {text.loading}
              </Typography>
            )}
          </Stack>
        </Paper>

        <Paper variant="outlined" sx={{ p: 2, flexGrow: 1, minWidth: 0, minHeight: 260, borderRadius: 2 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              {text.registeredHolidays}
            </Typography>
          </Box>

          {visibleHolidayKeys.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              {text.emptyMessage}
            </Typography>
          ) : (
            <Box data-holiday-list sx={{
              display: 'grid', gap: 1,
              gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${languageCode === 'ko' ? 222 : 280}px), 1fr))`,
              '& .MuiChip-root': { width: '100%', minWidth: 0, height: 'auto', minHeight: 32 },
              '& .MuiChip-label': { flex: 1, whiteSpace: 'normal', py: 0.5 },
            }}>
              {visibleHolidayKeys.map((dateKey) => {
                const isPastHoliday = isPastDateKey(dateKey);

                return (
                  <Chip
                    key={dateKey}
                    label={
                      (draftPayStatus[dateKey]===false?payText.unpaid:payText.paid)+' · '+ (isPastHoliday
                        ? `${formatHolidayLabel(dateKey, calendarLocale)} (${text.pastSuffix})`
                        : formatHolidayLabel(dateKey, calendarLocale))
                    }
                    onClick={()=>setSelectedDate(dayjs(dateKey))}
                    onDelete={isSaving ? undefined : () => handleRemoveHoliday(dateKey)}
                    color="error"
                    variant="outlined"
                    sx={
                      isPastHoliday
                        ? {
                            backgroundColor: '#F3F4F6',
                            borderColor: '#C6CBD5',
                            color: '#6B7280',
                          }
                        : {}
                    }
                  />
                );
              })}
            </Box>
          )}
        </Paper>
      </Stack>
    </AppPageContainer>
  );
};

export default HolidayBoard;
