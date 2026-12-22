import WorkRecordKindSelect from './WorkRecordKindSelect';
import {explainUserNotice} from '../../../utils/userNotice';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CircularProgress, Paper, Stack, Typography } from '@mui/material';
import { useLocation, useParams } from 'react-router-dom';
import AppPageContainer from '../../../components/AppPageContainer';
import { useAppActions } from '../../../context/AppContext';
import { useAuth } from '../../../context/AuthContext';
import { useLanguage } from '../../../context/LanguageContext';
import WorkDetail from './WorkDetail';
import {isWorkLogPayrollLocked,workLogPayrollLockedMessage} from '../../../utils/workLogError.mjs';
import { appendWorkLog, findWorkLogById, updateWorkLog } from './workLogStorage';

const TEXT = {
  detailTitle: {
    ko: '작업 기록 상세',
    en: 'Work Log Detail',
    vi: 'Chi tiết nhật ký công việc',
  },
  outsourcingDetailTitle: {
    ko: '외주 내역 상세',
    en: 'Outsourcing Record Detail',
    vi: 'Chi tiết hồ sơ gia công',
  },
  notFound: {
    ko: '기록을 찾을 수 없습니다.',
    en: 'Log not found.',
    vi: 'Không tìm thấy nhật ký.',
  },
  loadError: {
    ko: '기록을 불러오지 못했습니다.',
    en: 'Failed to load the log.',
    vi: 'Không thể tải nhật ký.',
  },
  saveSuccess: {
    ko: '작업 기록을 저장했습니다. 다음 단계에서 수량 정산을 진행하세요.',
    en: 'Work log saved. Next, continue in Quantity Settlement.',
    vi: 'Đã lưu nhật ký công việc. Tiếp theo, hãy thực hiện đối chiếu số lượng.',
  },
  updateSuccess: {
    ko: '작업 기록을 수정했습니다. 다음 단계에서 수량 정산을 다시 확인하세요.',
    en: 'Work log updated. Next, review Quantity Settlement again.',
    vi: 'Đã cập nhật nhật ký công việc. Tiếp theo, hãy kiểm tra lại đối chiếu số lượng.',
  },
  saveError: {
    ko: '기록 저장에 실패했습니다.',
    en: 'Failed to save the log.',
    vi: 'Không thể lưu nhật ký.',
  },
  loading: {
    ko: '기록 상세를 불러오는 중입니다.',
    en: 'Loading log detail...',
    vi: 'Đang tải chi tiết nhật ký.',
  },
};

const resolveText = (bundle, languageCode, fallback = '') =>
  bundle?.[languageCode] || bundle?.ko || fallback;
const normalizeWorkLogId = (value) => String(value || '').trim();
const buildWorkListTabLabel = (languageCode, isOutsourcing) => {
  if (isOutsourcing) {
    if (languageCode === 'en') return 'Outsourcing Records';
    if (languageCode === 'vi') return 'Hồ sơ gia công';
    return '외주 내역';
  }
  if (languageCode === 'en') return 'Work Logs';
  if (languageCode === 'vi') return 'Nhật ký công việc';
  return '작업 기록';
};
const buildWorkDetailTabLabel = (workDateKey, languageCode, isOutsourcing) => {
  const title = isOutsourcing
    ? languageCode === 'vi'
      ? 'Chi tiết hồ sơ gia công'
      : languageCode === 'en'
        ? 'Outsourcing Record Detail'
        : '외주 내역 상세'
    : languageCode === 'vi'
      ? 'Chi tiết nhật ký công việc'
      : languageCode === 'en'
        ? 'Work Log Detail'
        : '작업 기록 상세';
  return workDateKey ? `${title}: ${workDateKey}` : title;
};

const WorkEntryForm = ({ recordKind = 'EMPLOYEE' } = {}) => {

  const { workLogId } = useParams();
  const location = useLocation();
  const requestedKind = new URLSearchParams(location.search).get('recordKind');

  const basePath = '/work-history';
  const { navigateToPath, showNotification } = useAppActions();
  const { activeOrgId } = useAuth();
  const { languageCode } = useLanguage();

  const routeWorkLogId = normalizeWorkLogId(workLogId);
  const isEditMode = Boolean(routeWorkLogId) && routeWorkLogId !== 'new';

  const [loading, setLoading] = useState(Boolean(isEditMode));
  const [saving, setSaving] = useState(false);
  const [existingLog, setExistingLog] = useState(null);
  const [existingContext, setExistingContext] = useState(null);
  const activeEntry = useRef(true);
  useEffect(() => {
    activeEntry.current = true;
    return () => { activeEntry.current = false; };
  }, []);
  recordKind = existingLog?.recordKind || (requestedKind === 'OUTSOURCING' ? 'OUTSOURCING' : recordKind);
  const isOutsourcingMode = recordKind === 'OUTSOURCING';

  const closeEntry = useCallback(() => {
    const closeTabId = isEditMode && routeWorkLogId
      ? `${basePath}/${routeWorkLogId}`
      : `${basePath}/new`;

    navigateToPath(`${basePath}?recordKind=${recordKind}`, {
      label: buildWorkListTabLabel(languageCode, isOutsourcingMode),
      closeTabId,
    });
  }, [basePath, recordKind, isEditMode, isOutsourcingMode, languageCode, navigateToPath, routeWorkLogId]);

  useEffect(() => {
    if (!isEditMode) {
      setExistingLog(null);
      setExistingContext(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const record = await findWorkLogById(routeWorkLogId, {
          orgId: activeOrgId,
          skipGlobalLoading: true,
          skipCache: true,
          forceRefresh: true,
          requestTimeoutMs: 15000,
        });

        if (cancelled) return;
        if (!record) {
          showNotification(resolveText(TEXT.notFound, languageCode, '기록을 찾을 수 없습니다.'), 'error');
          closeEntry();
          return;
        }

        setExistingLog(record);
        setExistingContext(null);
      } catch (_error) {
        if (!cancelled) {
          showNotification(explainUserNotice(_error, resolveText(TEXT.loadError, languageCode, '기록을 불러오지 못했습니다.'), languageCode), 'error');
          closeEntry();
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
    };
  }, [activeOrgId, closeEntry, isEditMode, languageCode, location.search, routeWorkLogId, showNotification]);

  const handleSave = useCallback(
    async (payload) => {
      setSaving(true);
      try {
        if (isEditMode && routeWorkLogId) {
          const updated = await updateWorkLog(routeWorkLogId, payload, { orgId: activeOrgId });
          if (!activeEntry.current) return;
          if (!updated) {
            showNotification(resolveText(TEXT.saveError, languageCode, '기록 저장에 실패했습니다.'), 'error');
            return;
          }
          showNotification(
            resolveText(TEXT.updateSuccess, languageCode, '기록을 수정했습니다.'),
            'success'
          );
          setExistingLog(updated);
          return;
        }

        const created = await appendWorkLog(payload, { orgId: activeOrgId });
        if (!activeEntry.current) return;
        if (!created?.id) {
          showNotification(resolveText(TEXT.saveError, languageCode, '기록 저장에 실패했습니다.'), 'error');
          return;
        }

        showNotification(
          resolveText(TEXT.saveSuccess, languageCode, '기록을 저장했습니다.'),
          'success'
        );
        navigateToPath(`${basePath}/${created.id}`, {
          label: buildWorkDetailTabLabel(payload?.workDate, languageCode, isOutsourcingMode),
          skipUnsavedChangesCheck: true,
        });
      } catch (error) {
        if (!activeEntry.current) return;
        if (error?.details?.quantityReviewItems) return error.details;
        if (!isWorkLogPayrollLocked(error)) console.error('[WorkEntry.handleSave] error', {
          mode: isEditMode ? 'update' : 'create',
          workLogId: routeWorkLogId ?? null,
          orgId: activeOrgId ?? null,
          status: error?.status ?? null,
          message: error?.message || String(error || ''),
          details: error?.details ?? null,
        });
        showNotification(
          explainUserNotice(error, isWorkLogPayrollLocked(error) ? workLogPayrollLockedMessage(languageCode) : error?.message || resolveText(TEXT.saveError, languageCode, '기록 저장에 실패했습니다.'), languageCode),
          'error'
        );
      } finally {
        if (activeEntry.current) setSaving(false);
      }
    },
    [activeOrgId, basePath, isEditMode, isOutsourcingMode, languageCode, navigateToPath, routeWorkLogId, showNotification]
  );

  if (loading) {
    return (
      <AppPageContainer title={resolveText(isOutsourcingMode ? TEXT.outsourcingDetailTitle : TEXT.detailTitle, languageCode, '기록 상세')}>
        <Paper
          variant="outlined"
          sx={{
            minHeight: 280,
            borderRadius: 2.5,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Stack spacing={1.5} alignItems="center">
            <CircularProgress size={28} />
            <Typography variant="body2" color="text.secondary">
              {resolveText(TEXT.loading, languageCode, '기록 상세를 불러오는 중입니다.')}
            </Typography>
          </Stack>
        </Paper>
      </AppPageContainer>
    );
  }

  return (
    <WorkDetail
      key={`${activeOrgId}:${routeWorkLogId}:${recordKind}`}
      recordKindControl={<WorkRecordKindSelect value={recordKind} disabled={saving || isEditMode}
        onChange={kind => navigateToPath(`${basePath}/new?recordKind=${kind}`)} />}
      initialLog={existingLog}
      initialContext={existingContext}
      loading={loading}
      saving={saving}
      onSave={handleSave}
      recordKind={recordKind}
      requestedPartnerId={isOutsourcingMode && !isEditMode ? Number(new URLSearchParams(location.search).get('partnerOrgId')) || null : null}
    />
  );
};

const WorkEntry = (props) => {
  const { activeOrgId } = useAuth();
  const { workLogId } = useParams();
  return <WorkEntryForm key={`${activeOrgId}:${workLogId || 'new'}`} {...props} />;
};

export default WorkEntry;
