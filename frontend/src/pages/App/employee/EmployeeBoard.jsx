import useSourceLoader from '../../../hooks/useSourceLoader';
import {PageResultTable} from '../../../components/ResultViewport';
import {TableActionsCell,TableActionsHeader} from '../../../components/TableActions';
import {RecordInteractionScope, RecordRow, RecordOpenButton, RecordText} from '../../../components/RecordInteraction';
import {todayDateKey} from '../../../utils/dateKey.mjs';
import {initialChoice} from '../../../utils/initialChoice.mjs';
import LocalizedDateField from '../../../components/LocalizedDateField';
import PersonalPhoneField from '../../../components/PersonalPhoneField';
import Dialog from '../../../components/AppDialog';

import TenureRecognitionDialog from '../../../components/TenureRecognitionDialog';
import EmployeeAnnualLeave from '../../../components/EmployeeAnnualLeave';
import {tenureRecognitionText} from '../../../constants/tenureRecognition';
import ActionNotice from '../../../components/ActionNotice';
import {workplaceText} from '../../../utils/serviceCompany.mjs';
import SearchPanel from '../../../components/SearchPanel';
import useUnsavedChanges from '../../../hooks/useUnsavedChanges';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {Box,Button,Drawer,MenuItem,Paper,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,TextField,Typography} from '@mui/material';
import Alert from "../../../components/AppNotice";
import AppPageContainer from '../../../components/AppPageContainer';
import SaveButton from '../../../components/SaveButton';
import SearchInput from '../../../components/SearchInput';
import TableStatusRow from '../../../components/TableStatusRow';
import { useAuth } from '../../../context/AuthContext';
import { useLanguage } from '../../../context/LanguageContext';
import { getPayTypeOptions, PAY_TYPE_KEYS } from '../../../constants/payType';
import { TOP_OFFSET_DRAWER_PAPER_SX } from '../../../constants/layout';
import {
  getStaticOptionLabel,
  getStaticOptionOptions,
} from '../../../constants/staticOptionRegistry';
import { buildQueryString, requestJSON } from '../../../utils/apiClient';
import { fetchAttributes } from '../../../utils/attributeApi';
import { canAccessFeature, FEATURE_KEYS } from '../../../utils/accessControl';
import {
  emitWorkspaceDataChanged,
  WORKSPACE_DATA_TOPICS,
} from '../../../utils/workspaceDataEvents';

const lastWorkingDayPassed = date => Boolean(date && date < todayDateKey('Asia/Ho_Chi_Minh'));
const EMPLOYEE_STATUS_VALUES = ['ACTIVE', 'SUSPENDED', 'TERMINATED'];
const EMPLOYEE_STATUS_FILTER_VALUES = ['ALL', ...EMPLOYEE_STATUS_VALUES];
const ORG_ROLE_VALUES = ['ADMIN', 'OPERATOR', 'ACCOUNTANT', 'WORKER'];
const EMPLOYEE_STATUS_LABELS = {
  ACTIVE: { ko: '재직', en: 'Active', vi: 'Dang lam' },
  SUSPENDED: { ko: '휴직', en: 'Suspended', vi: 'Tam nghi' },
  TERMINATED: { ko: '퇴사', en: 'Terminated', vi: 'Nghi viec' },
  ALL: { ko: '전체 상태', en: 'All statuses', vi: 'Tất cả trang thai' },
};
const EMPLOYEE_BOARD_TEXT = {
  gradeLabel: { ko: '직급', en: 'Grade', vi: 'Cấp bậc' },
  pageTitle: { ko: '직원 관리', en: 'Employee Management', vi: 'Quản lý nhan vien' },
  addEmployee: { ko: '직원 추가', en: 'Add Employee', vi: 'Them nhan vien' },
  drawerAddTitle: { ko: '직원 추가', en: 'Add Employee', vi: 'Them nhan vien' },
  drawerEditTitle: { ko: '직원 상세', en: 'Employee Details', vi: 'Chi tiết nhan vien' },
  loginEmailLabel: { ko: '로그인 이메일', en: 'Login Email', vi: 'Email dang nhap' },
  employeeCodePrefix: { ko: '사번', en: 'Employee Code', vi: 'Ma nhan vien' },
  nameLabel: { ko: '이름', en: 'Name', vi: 'Ten' },
  bankLabel: { ko: '은행', en: 'Bank', vi: 'Ngan hang' },
  accountLabel: { ko: '계좌번호', en: 'Account Number', vi: 'So tai khoan' },
  roleLabel: { ko: '권한', en: 'Role', vi: 'Quyen' },
  jobLabel: { ko: '직무', en: 'Job Role', vi: 'Vai tro cong viec' },
  factoryLabel: { ko: '공장', en: 'Factory', vi: 'Nhà máy' },
  factorySelect: { ko: '공장 선택', en: 'Select Factory', vi: 'Chon nha may' },
  allFactory: { ko: '전체 공장', en: 'All Factories', vi: 'Tất cả nha may' },
  noFactory: { ko: '공장 없음', en: 'No Factory', vi: 'Khong nha may' },
  factoryRequiredAuto: {
    ko: '필수 항목(내 소속 공장으로 자동 설정)',
    en: 'Required (auto-set to your assigned factory)',
    vi: 'Bat buoc (tu dong dat theo nha may cua ban)',
  },
  payTypeLabel: { ko: '급여 타입', en: 'Pay Type', vi: 'Loai luong' },
  joinedAtLabel: { ko: '입사일', en: 'Join Date', vi: 'Ngay vao lam' },
  leftAtLabel: { ko: '퇴사일', en: 'Leave Date', vi: 'Ngày nghỉ viec' },
  statusLabel: { ko: '상태', en: 'Status', vi: 'Trạng thái' },
  drawerHint: {
    ko: '직원 목록에서 선택한 항목을 여기서 수정하고 저장합니다.',
    en: 'Edit and save the selected employee here.',
    vi: 'Chinh sua va luu nhan vien da chon tai day.',
  },
  cancelButton: { ko: '취소', en: 'Cancel', vi: 'Huy' },
  pendingTitle: { ko: '승인 대기 목록', en: 'Pending Approvals', vi: 'Danh sách cho duyet' },
  emailColumn: { ko: '이메일', en: 'Email', vi: 'Email' },
  requestDateColumn: { ko: '요청일', en: 'Requested At', vi: 'Ngay yeu cau' },
  approve: { ko: '승인', en: 'Approve', vi: 'Duyet' },
  approving: { ko: '승인 중...', en: 'Approving...', vi: 'Dang duyet...' },
  reject: { ko: '반려', en: 'Reject', vi: 'Tu choi' },
  rejecting: { ko: '반려 중...', en: 'Rejecting...', vi: 'Dang tu choi...' },
  activeListTitle: {
    ko: '재직/퇴직 직원 목록',
    en: 'Active/Former Employees',
    vi: 'Danh sách nhan vien dang lam/nghi viec',
  },
  searchPlaceholder: {
    ko: '이름, 사번, 이메일, 직무 검색',
    en: 'Search name, employee no., email, or job role',
    vi: 'Tim ten, ma NV, email, hoac vai tro',
  },
  nameColumn: { ko: '이름', en: 'Name', vi: 'Ten' },
  emailOrCodeColumn: { ko: '이메일', en: 'Email', vi: 'Email' },
  employeeNoColumn: { ko: '사번', en: 'Employee No.', vi: 'Ma NV' },
  employeeNoLabel: { ko: '사번', en: 'Employee No.', vi: 'Ma NV' },
  employeeNoAutoHint: {
    ko: '조직 전체 4자리 순번으로 자동 생성됩니다. 예: 0001',
    en: 'Auto-generated as an organization-wide 4-digit number, e.g. 0001.',
    vi: 'Tu dong tao theo so thu tu 4 chu so trong toan cong ty, vi du 0001.',
  },
  employeeNoAutoPlaceholder: {
    ko: '저장 시 자동 생성',
    en: 'Generated on save',
    vi: 'Tu dong tao khi luu',
  },
  payTypeColumn: { ko: '급여 타입', en: 'Pay Type', vi: 'Loai luong' },
  joinedAtColumn: { ko: '입사일', en: 'Join Date', vi: 'Ngay vao lam' },
  leftAtColumn: { ko: '퇴사일', en: 'Leave Date', vi: 'Ngày nghỉ viec' },
  noSearchResult: { ko: '검색 결과가 없습니다.', en: 'No search results.', vi: 'Không có ket qua tim kiem.' },
  noEmployeeRows: { ko: '표시할 직원이 없습니다.', en: 'No employees to display.', vi: 'Không có nhan vien de hien thi.' },
  terminatedPreserveNote: {
    ko: '퇴사 처리 시 기존 생산/급여 집계 데이터는 보존됩니다.',
    en: 'When terminated, existing production/payroll aggregate data is preserved.',
    vi: 'Khi nghi viec, du lieu tong hop san xuat/luong hien co van duoc giu nguyen.',
  },
  rehiredNote: {
    ko: "재입사 처리됩니다. 저장 후 소속 공장과 입사일을 확인해 주세요.",
    en: 'This will be treated as rehire. Please review the factory and join date after saving.',
    vi: 'Se duoc xu ly la tai gia nhap. Hay kiem tra phan cong chuyen sau khi luu.',
  },
  errLoadMembership: {
    ko: '조직 멤버 정보를 불러오지 못했습니다.',
    en: 'Failed to load organization members.',
    vi: 'Không thể tai thong tin thanh vien to chuc.',
  },
  errLoadFactory: {
    ko: '공장 정보를 불러오지 못했습니다.',
    en: 'Failed to load factory information.',
    vi: 'Không thể tai thong tin nha may.',
  },
  errLoadEmployee: {
    ko: '직원 정보를 불러오지 못했습니다.',
    en: 'Failed to load employee information.',
    vi: 'Không thể tai thong tin nhan vien.',
  },
  errLoadJobRole: {
    ko: '직무 정보를 불러오지 못했습니다.',
    en: 'Failed to load job role information.',
    vi: 'Không thể tai thong tin vai tro cong viec.',
  },
  errNeedFactoryBeforeApprove: {
    ko: '승인 전에 공장을 선택해 주세요.',
    en: 'Please select a factory before approval.',
    vi: 'Vui lòng chon nha may truoc khi duyet.',
  },
  errNeedRoleBeforeApprove: {
    ko: '승인 전에 역할을 선택해 주세요.',
    en: 'Please select a role before approval.',
    vi: 'Vui lòng chon quyen truoc khi duyet.',
  },
  approveSuccess: { ko: '승인을 완료했습니다.', en: 'Approval completed.', vi: 'Da duyet xong.' },
  approveError: { ko: '승인에 실패했습니다.', en: 'Approval failed.', vi: 'Duyet that bai.' },
  rejectSuccess: { ko: '반려 처리를 완료했습니다.', en: 'Rejection completed.', vi: 'Da tu choi xong.' },
  rejectError: { ko: '반려 처리에 실패했습니다.', en: 'Rejection failed.', vi: 'Tu choi that bai.' },
  employeeSaved: { ko: '직원 정보가 저장되었습니다.', en: 'Employee information saved.', vi: 'Đã lưu thong tin nhan vien.' },
  employeeSaveError: { ko: '직원 정보 저장에 실패했습니다.', en: 'Failed to save employee information.', vi: 'Không thể luu thong tin nhan vien.' },
  errNoEditPermission: { ko: '직원 수정 권한이 없습니다.', en: 'No permission to edit employees.', vi: 'Ban khong co quyen sua nhan vien.' },
  errInvalidEmail: { ko: '유효한 이메일 형식이 아닙니다.', en: 'Invalid email format.', vi: 'Dinh dang email khong hop le.' },
  errNameRequired: { ko: '이름은 필수 입력입니다.', en: 'Name is required.', vi: 'Ten la bat buoc.' },
  errEmailRequired: { ko: '이메일은 필수 입력입니다.', en: 'Email is required.', vi: 'Email la bat buoc.' },
  errNeedLoginEmail: {
    ko: '관리자/운영자/회계사는 로그인 이메일이 필요합니다.',
    en: 'Admin/Operator/Accountant roles require a login email.',
    vi: 'Vai tro Quan tri/Van hanh/Kế toán can email dang nhap.',
  },
  errInvalidDateRange: {
    ko: '입사일/퇴사일 형식이 올바르지 않습니다.',
    en: 'Join/leave date format is invalid.',
    vi: 'Dinh dang ngay vao lam/nghi viec khong hop le.',
  },
  errLeftBeforeJoin: {
    ko: '퇴사일은 입사일 이후여야 합니다.',
    en: 'Leave date must be after join date.',
    vi: 'Ngày nghỉ viec phai sau ngay vao lam.',
  },
  errNeedFactory: { ko: '공장을 선택해 주세요.', en: 'Please select a factory.', vi: 'Vui lòng chon nha may.' },
  errInvalidFactory: { ko: '유효한 공장을 선택해 주세요.', en: 'Please select a valid factory.', vi: 'Vui lòng chon nha may hop le.' },
  errEmailAlreadyRegisteredDetail: {
    ko: '이미 등록된 이메일입니다. 기존 직원을 선택해 수정해 주세요.',
    en: 'This email is already registered. Select existing employee to edit.',
    vi: 'Email nay da duoc dang ky. Hay chon nhan vien da co de sua.',
  },
  errMemberNotFound: {
    ko: '선택한 직원 정보를 찾을 수 없습니다.',
    en: 'Could not find selected employee.',
    vi: 'Không tìm thấy nhan vien da chon.',
  },
  errEmailAlreadyRegistered: {
    ko: '이미 등록된 이메일입니다.',
    en: 'This email is already registered.',
    vi: 'Email nay da duoc dang ky.',
  },
  errEmployeeSaveFailed: { ko: '직원 저장에 실패했습니다.', en: 'Failed to save employee.', vi: 'Luu nhan vien that bai.' },
  errEmployeeNoDuplicate: { ko: '이미 사용 중인 사번입니다.', en: 'Employee number already in use.', vi: 'Ma nhan vien da duoc su dung.' },
};
const resolveLocalized = (entry, languageCode = 'ko') =>
  entry?.[languageCode] || entry?.ko || entry?.en || entry?.vi || '';
const text = (key, languageCode = 'ko') =>
  resolveLocalized(EMPLOYEE_BOARD_TEXT[key], languageCode);
const getEmployeeStatusOptions = (languageCode = 'ko') =>
  EMPLOYEE_STATUS_VALUES.map((value) => ({
    value,
    label: resolveLocalized(EMPLOYEE_STATUS_LABELS[value], languageCode),
  }));
const getEmployeeStatusFilterOptions = (languageCode = 'ko') =>
  EMPLOYEE_STATUS_FILTER_VALUES.map((value) => ({
    value,
    label: resolveLocalized(EMPLOYEE_STATUS_LABELS[value], languageCode),
  }));
const getOrgRoleOptions = (languageCode = 'ko') =>
  getStaticOptionOptions('orgRole', languageCode).filter((option) =>
    ORG_ROLE_VALUES.includes(option.value)
  );

const WORKER_JOB_ROLE_CODES = new Set([
  'WORKER_SUPERVISOR',
  'WORKER_CUTTING',
  'WORKER_SEWING',
  'WORKER_IRONING',
  'WORKER_INSPECTION',
  'WORKER_PACKING',
  'WORKER_OTHER',
]);
const DEFAULT_WORKER_JOB_ROLE_CODE = 'WORKER_SEWING';
const ORG_ROLE_SORT_ORDER = {
  ADMIN: 1,
  OPERATOR: 2,
  ACCOUNTANT: 3,
  WORKER: 4,
};

const getRoleOptionsByOrgType = (orgType, languageCode = 'ko') =>
  String(orgType || '').toUpperCase() === 'BRAND'
    ? getOrgRoleOptions(languageCode).filter((option) => option.value !== 'WORKER')
    : getOrgRoleOptions(languageCode).map(option=>String(orgType).toUpperCase()==='SERVICE'&&option.value==='WORKER'?{...option,label:({ko:'직원',en:'Employee',vi:'Nhân viên'})[languageCode]||'Employee'}:option);
const LOGIN_REQUIRED_ROLES = new Set(['ADMIN', 'OPERATOR', 'ACCOUNTANT']);
const ORG_MEMBERSHIPS_UPDATED_EVENT = 'baro:org-memberships-updated';
const resolveDefaultInviteRole = (roleOptions = []) => {
  const workerOption = roleOptions.find((option) => option.value === 'WORKER');
  if (workerOption?.value) return workerOption.value;
  const firstOption = roleOptions[0];
  if (firstOption?.value) return firstOption.value;
  return 'WORKER';
};
const getMemberUniqueCode = (memberId, orgId) => {
  const orgText = String(Math.max(0, Number(orgId) || 0)).padStart(3, '0');
  const idText = String(Math.max(0, Number(memberId) || 0)).padStart(5, '0');
  return `EMP-${orgText}-${idText}`;
};
const getMemberIdentityLabel = (member) =>
  String(member?.email || '');
const isLoginRequiredRole = (role) =>
  LOGIN_REQUIRED_ROLES.has(String(role || '').toUpperCase());
const isAdminOrgRole = (value) => String(value || '').toUpperCase() === 'ADMIN';
const isWorkerOrgRole = (value) => String(value || '').toUpperCase() === 'WORKER';
const isWorkerJobRoleOption = (role) =>
  WORKER_JOB_ROLE_CODES.has(String(role?.code || '').trim().toUpperCase());
const getOrgRoleLabel = (value, languageCode = 'ko') =>
  getStaticOptionLabel('orgRole', value, '-', languageCode);
const getJobRoleLabel = (role, languageCode = 'ko', fallback = '-') => {
  const code = String(role?.code || role?.roleCode || '').trim().toUpperCase();
  if(code==='WORKER_GENERAL')return ({ko:'직원',en:'Employee',vi:'Nhân viên'})[languageCode]||'Employee';
  const storedName = String(role?.name || role?.roleName || '').trim();
  return getStaticOptionLabel(
    'jobRole',
    code,
    storedName || code || fallback,
    languageCode
  );
};
const resolveEmployeeJobRoleLabel = (
  employee,
  jobRoleOptions,
  languageCode = 'ko',
  fallback = '-'
) => {
  const matchedRole = jobRoleOptions.find(
    (role) => String(role?.id) === String(employee?.roleId)
  );
  return getJobRoleLabel(
    {
      code: employee?.roleCode || matchedRole?.code,
      name: matchedRole?.name || employee?.roleName,
    },
    languageCode,
    fallback
  );
};
const getOrgRoleSortOrder = (value) =>
  ORG_ROLE_SORT_ORDER[String(value || '').toUpperCase()] || Number.MAX_SAFE_INTEGER;
const getEmployeeStatusLabel = (value, languageCode = 'ko') =>
  resolveLocalized(
    EMPLOYEE_STATUS_LABELS[String(value || '').toUpperCase()],
    languageCode
  ) || '-';
const getEmployeeGradeLabel = (employee, languageCode = 'ko') => {
  const nameKo = employee?.gradeNameKo || employee?.nameKo || employee?.gradeName || employee?.name;
  if (languageCode === 'en') return employee?.gradeNameEn || employee?.nameEn || nameKo || '-';
  if (languageCode === 'vi') return employee?.gradeNameVi || employee?.nameVi || employee?.gradeNameEn || employee?.nameEn || nameKo || '-';
  return nameKo || '-';
};
const normalizeEmail = (value) => String(value || '').trim().toLowerCase();
const emitMembershipUpdated = ({ orgId, pendingCount }) => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(ORG_MEMBERSHIPS_UPDATED_EVENT, {
      detail: {
        orgId: Number(orgId) || null,
        pendingCount: Number.isFinite(Number(pendingCount))
          ? Math.max(0, Number(pendingCount))
          : undefined,
      },
    })
  );
};

const sortJobRoleOptions = (rows = []) =>
  [...rows].sort((a, b) => {
    const aOrder = Number.isFinite(Number(a?.sortOrder)) ? Number(a.sortOrder) : Number.MAX_SAFE_INTEGER;
    const bOrder = Number.isFinite(Number(b?.sortOrder)) ? Number(b.sortOrder) : Number.MAX_SAFE_INTEGER;
    if (aOrder !== bOrder) return aOrder - bOrder;
    return String(a?.name || a?.code || '').localeCompare(String(b?.name || b?.code || ''));
  });
const resolveWorkerJobSortOrder = (employee, workerRoleOrderIndex) => {
  const roleCode = String(employee?.roleCode || '').trim().toUpperCase();
  if (roleCode === 'WORKER_SUPERVISOR') return -1;

  const roleIdKey = String(employee?.roleId || '').trim();
  if (roleIdKey && workerRoleOrderIndex.byId.has(roleIdKey)) {
    return workerRoleOrderIndex.byId.get(roleIdKey);
  }
  if (roleCode && workerRoleOrderIndex.byCode.has(roleCode)) {
    return workerRoleOrderIndex.byCode.get(roleCode);
  }
  return Number.MAX_SAFE_INTEGER;
};

const formatDate = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleDateString();
};
const formatDateInput = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
};
const isValidDateInput = (value) => {
  const text = String(value || '').trim();
  if (!text) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00`);
  return !Number.isNaN(date.getTime());
};
const drawerValidationErrors = (draft, email, orgType) => {
  const errors = {}, normalizedEmail = normalizeEmail(email);
  if (isLoginRequiredRole(String(draft.orgRole || '').toUpperCase()) && !normalizedEmail) errors.email = 'errNeedLoginEmail';
  else if (normalizedEmail && !normalizedEmail.includes('@')) errors.email = 'errInvalidEmail';
  if (!String(draft.name || '').trim()) errors.name = 'errNameRequired';
  if (orgType !== 'BRAND') {
    if (!draft.factoryId) errors.factoryId = 'errNeedFactory';
    else if (!Number.isFinite(Number(draft.factoryId))) errors.factoryId = 'errInvalidFactory';
  }
  if (!isValidDateInput(draft.joinedAt)) errors.joinedAt = 'errInvalidDateRange';
  if (!isValidDateInput(draft.leftAt)) errors.leftAt = 'errInvalidDateRange';
  if (draft.joinedAt && draft.leftAt && draft.joinedAt > draft.leftAt) errors.leftAt = 'errLeftBeforeJoin';
  return errors;
};
const normalizeSearchText = (value) => String(value || '').trim().toLowerCase();
const resolveFactoryIdForSave = (value) => {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};
const resolveNameFromEmail = (email) => {
  const normalized = normalizeEmail(email);
  if (!normalized || !normalized.includes('@')) return '';
  return normalized.split('@')[0];
};

const buildEmployeeDraft = (member, employee, options = {}) => {
  const orgRole = String(member?.role || 'WORKER').toUpperCase();
  const defaultPayType = orgRole === 'WORKER'
    ? PAY_TYPE_KEYS.OUTPUT
    : PAY_TYPE_KEYS.GENERAL;
  return {
    name:
      String(employee?.name || '').trim() ||
      String(options.currentUserName || '').trim() ||
      (options.useEmailFallback ? resolveNameFromEmail(member?.email) : ''),
    phone: employee?.phone || '',
    bankName: employee?.bankName || '',
    bankAccountNumber: employee?.bankAccountNumber || '',
    orgRole,
    jobRoleId: employee?.roleId ? String(employee.roleId) : '',
    gradeId: employee?.gradeId ? String(employee.gradeId) : '',
    payType: String(employee?.payType || employee?.effectivePayType || defaultPayType).toUpperCase(),
    factoryId: employee?.factoryId ? String(employee.factoryId) : '',
    employeeNo: employee?.employeeNo || '',
    joinedAt: formatDateInput(employee?.joinedAt || member?.approvedAt),
    leftAt: formatDateInput(employee?.leftAt),
    status: member.status,
  };
};
const buildDrawerSignature = (email, draft) => JSON.stringify({
  email: String(email || '').trim(),
  name: String(draft?.name || '').trim(),
  phone: String(draft?.phone || '').trim(),
  bankName: String(draft?.bankName || '').trim(),
  bankAccountNumber: String(draft?.bankAccountNumber || '').trim(),
  orgRole: String(draft?.orgRole || '').toUpperCase(),
  jobRoleId: String(draft?.jobRoleId || ''),
  gradeId: String(draft?.gradeId || ''),
  payType: String(draft?.payType || '').toUpperCase(),
  factoryId: String(draft?.factoryId || ''),
  employeeNo: String(draft?.employeeNo || ''),
  joinedAt: String(draft?.joinedAt || ''),
  leftAt: String(draft?.leftAt || ''),
  status: String(draft?.status || '').toUpperCase(),
});
const getEmployeeDisplayName = (member, employee, myEmail, currentUserName) => {
  const normalizedMemberEmail = normalizeEmail(member?.email);
  return (
    String(employee?.name || '').trim() ||
    (normalizedMemberEmail === normalizeEmail(myEmail) ? String(currentUserName || '').trim() : '') ||
    '-'
  );
};

const EmployeeRow = React.memo(
  ({
    member,
    employee,
    roleOptions,
    jobRoleOptions,
    useEmailFallback,
    currentUserName,
    isBulkSaving,
    isUpdating,
    onSave,
    onRowStateChange,
  }) => {
    const { languageCode } = useLanguage();
    const baseDraft = useMemo(
      () =>
        buildEmployeeDraft(member, employee, {
          useEmailFallback,
          currentUserName,
        }),
      [currentUserName, employee, member, useEmailFallback]
    );
    const employeeStatusOptions = useMemo(
      () => getEmployeeStatusOptions(languageCode),
      [languageCode]
    );
    const payTypeOptions = useMemo(() => getPayTypeOptions(languageCode), [languageCode]);
    const [draft, setDraft] = useState(baseDraft);
    const [isDirty, setIsDirty] = useState(false);
    const latestDraftRef = useRef(baseDraft);
    const latestEffectiveJobRoleIdRef = useRef('');
    const joinedAt = employee?.joinedAt || member.approvedAt;
    const leftAt = employee?.leftAt;
    const isWorker = isWorkerOrgRole(draft.orgRole);
    const defaultWorkerJobRoleId = useMemo(() => {
      const matchedRole = jobRoleOptions.find(
        (role) => String(role?.code || '').trim().toUpperCase() === DEFAULT_WORKER_JOB_ROLE_CODE
      );
      return matchedRole?.id ? String(matchedRole.id) : '';
    }, [jobRoleOptions]);
    const effectiveJobRoleId = isWorker ? draft.jobRoleId || defaultWorkerJobRoleId : '';

    useEffect(() => {
      if (!isDirty) {
        setDraft(baseDraft);
      }
    }, [baseDraft, isDirty]);
    useEffect(() => {
      latestDraftRef.current = draft;
    }, [draft]);
    useEffect(() => {
      latestEffectiveJobRoleIdRef.current = effectiveJobRoleId;
    }, [effectiveJobRoleId]);

    const handleDraftChange = (patch) => {
      setDraft((prev) => {
        const next = { ...prev, ...patch };
        latestDraftRef.current = next;
        return next;
      });
      setIsDirty(true);
    };

    const handleSave = useCallback(async () => {
      const didSave = await onSave(member, {
        ...latestDraftRef.current,
        jobRoleId: latestEffectiveJobRoleIdRef.current,
      });
      if (didSave) {
        setIsDirty(false);
      }
      return didSave;
    }, [member, onSave]);

    useEffect(() => {
      if (typeof onRowStateChange !== 'function') return undefined;
      onRowStateChange(member.id, {
        isDirty,
        save: handleSave,
      });
      return () => {
        onRowStateChange(member.id, null);
      };
    }, [handleSave, isDirty, member.id, onRowStateChange]);

    return (
      <TableRow>
        <TableCell>
          <TextField
            size="small"
            value={draft.name}
            name="employeeName"
            onChange={(e) => handleDraftChange({ name: e.target.value })}
            disabled={isUpdating || isBulkSaving}
          />
        </TableCell>

        <TableCell>{member.email || '-'}</TableCell>

        <TableCell>
          <TextField
            size="small"
            value={draft.bankName}
            onChange={(e) => handleDraftChange({ bankName: e.target.value })}
            disabled={isUpdating || isBulkSaving}
          />
        </TableCell>

        <TableCell>
          <TextField
            size="small"
            value={draft.bankAccountNumber}
            onChange={(e) => handleDraftChange({ bankAccountNumber: e.target.value })}
            disabled={isUpdating || isBulkSaving}
          />
        </TableCell>

        <TableCell>
          <TextField
            select
            size="small"
            value={draft.orgRole}
            onChange={(e) => handleDraftChange({ orgRole: e.target.value })}
            disabled={isUpdating || isBulkSaving}
          >
            {roleOptions.map((role) => (
              <MenuItem key={role.value} value={role.value}>
                {role.label}
              </MenuItem>
            ))}
          </TextField>
        </TableCell>

        <TableCell>
          {isWorker ? (
            <TextField
              select
              size="small"
              value={effectiveJobRoleId}
              onChange={(e) => handleDraftChange({ jobRoleId: e.target.value })}
              disabled={isUpdating || isBulkSaving}
              sx={{ minWidth: 180 }}
            >
              {jobRoleOptions.map((role) => (
                <MenuItem key={role.id} value={String(role.id)}>
                  {getJobRoleLabel(role, languageCode)}
                </MenuItem>
              ))}
            </TextField>
          ) : null}
        </TableCell>

        <TableCell>
          <TextField
            select
            size="small"
            value={draft.payType}
            onChange={(e) => handleDraftChange({ payType: e.target.value })}
            disabled={isUpdating || isBulkSaving}
            sx={{ minWidth: 170 }}
          >
            {payTypeOptions.map((option) => (
              <MenuItem key={option.value || 'default'} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </TextField>
        </TableCell>

        <TableCell>
          <TextField
            select
            size="small"
            value={draft.status}
            onChange={(e) => handleDraftChange({ status: e.target.value })}
            disabled={isUpdating || isBulkSaving}
          >
            {employeeStatusOptions.map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </TextField>


        </TableCell>

        <TableCell>{formatDate(joinedAt)}</TableCell>
        <TableCell>{formatDate(leftAt)}</TableCell>
      </TableRow>
    );
  }
);

const EmployeeBoard = ({ orgId: overrideOrgId, orgType: overrideOrgType }) => {
  const {
    user,
    activeProfile,
    activeOrgId: authOrgId,
    activeOrgType: authOrgType,
    activeOrgRole,
    activeFactoryId,
    accessProfile,
    devBypass,
    devProfile,
    isAuthenticated,
  } = useAuth();
  const { languageCode } = useLanguage();

  const activeOrgId = overrideOrgId != null ? overrideOrgId : authOrgId;
  const activeOrgType = overrideOrgType != null ? overrideOrgType : authOrgType;
  const tenantText=(key,lang)=>workplaceText(text(key,lang),activeOrgType);
  const isSystemProfile = activeProfile?.entryType === 'SYSTEM';
  // overrideOrgId가 있으면 시스템 관리자가 특정 조직을 직접 조회하는 상황 — systemOnly 적용 안 함
  const isBrowsingOrgAsSystemAdmin = isSystemProfile && overrideOrgId != null;
  const myEmail = useMemo(
    () => normalizeEmail(user?.email || activeProfile?.email || ''),
    [activeProfile?.email, user?.email]
  );

  const [factories, setFactories] = useState([]);
  const [pendingMembers, setPendingMembers] = useState([]);
  const [activeMembers, setActiveMembers] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [jobRoleOptions, setJobRoleOptions] = useState([]);
  const [gradeOptions, setGradeOptions] = useState([]);
  const [selectedFactoryFilterId, setSelectedFactoryFilterId] = useState('');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState(() => initialChoice(EMPLOYEE_STATUS_FILTER_VALUES));
  const [searchTerm, setSearchTerm] = useState('');

  const [statusMessage, setStatusMessage] = useState(null);
  const [approvingId, setApprovingId] = useState(null);
  const [rejectingId, setRejectingId] = useState(null);
  const [tenureOpen,setTenureOpen]=useState(false);
  const [isDrawerSaving, setIsDrawerSaving] = useState(false);
  const [drawerValidationAttempted, setDrawerValidationAttempted] = useState(false);
  const drawerFieldsRef = useRef(null);
  const [isAddDrawerOpen, setIsAddDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState('create');
  const [selectedMemberId, setSelectedMemberId] = useState(null);
  const [drawerEmail, setDrawerEmail] = useState('');
  const [drawerDraft, setDrawerDraft] = useState({
    name: '',
    phone: '',
    bankName: '',
    bankAccountNumber: '',
    orgRole: 'WORKER',
    jobRoleId: '',
    gradeId: '',
    payType: PAY_TYPE_KEYS.OUTPUT,
    factoryId: '',
    employeeNo: '',
    joinedAt: '',
    leftAt: '',
    status: 'ACTIVE',
  });
  const [drawerBaseline, setDrawerBaseline] = useState(null);

  const [pendingFactoryOverrides, setPendingFactoryOverrides] = useState({});
  const [pendingRoleOverrides, setPendingRoleOverrides] = useState({});
  const [updatingMembershipIds, setUpdatingMembershipIds] = useState({});
  const [updatingEmployeeIds, setUpdatingEmployeeIds] = useState({});

  const roleOptions = useMemo(
    () => getRoleOptionsByOrgType(activeOrgType, languageCode),
    [activeOrgType, languageCode]
  );
  const employeeStatusOptions = useMemo(
    () => getEmployeeStatusOptions(languageCode),
    [languageCode]
  );
  const employeeStatusFilterOptions = useMemo(
    () => getEmployeeStatusFilterOptions(languageCode),
    [languageCode]
  );
  const isAdmin = overrideOrgId != null ? true : isAdminOrgRole(activeOrgRole);
  const canManageMembers =
    overrideOrgId != null ||
    canAccessFeature(FEATURE_KEYS.EMPLOYEE, {
      isAuthenticated,
      devBypass,
      devProfile,
      accessProfile,
    });
  const operatorFactoryId = '';
  const canFilterByFactory = activeOrgType !== 'BRAND' && factories.length > 0;
  const defaultPendingFactoryId =
    operatorFactoryId ||
    selectedFactoryFilterId ||
    (factories.length === 1 ? String(factories[0].id) : '') ||
    '';
  const currentUserName = String(activeProfile?.employeeName || '').trim();
  const payTypeOptions = useMemo(() => getPayTypeOptions(languageCode).filter(option=>activeOrgType!=='SERVICE'||option.value==='GENERAL'), [languageCode,activeOrgType]);

  const employeeByMembership = useMemo(() => {
    const map = new Map();
    employees.forEach((item) => {
      map.set(item.orgMembershipId, item);
    });
    return map;
  }, [employees]);
  const factoryById = useMemo(() => {
    const map = new Map();
    factories.forEach((factory) => {
      map.set(String(factory.id), factory);
    });
    return map;
  }, [factories]);

  const fetchMemberships = useSourceLoader(async (orgId) => {
    try {
      const data = await requestJSON(
        `/org-memberships${buildQueryString({
          orgId,
          systemOnly: isSystemProfile && !isBrowsingOrgAsSystemAdmin ? '1' : undefined,
        })}`
      );
      const list = Array.isArray(data) ? data : [];
      const pendingList = list.filter(
        (item) => String(item?.status || '').toUpperCase() === 'PENDING'
      );
      setPendingMembers(pendingList);
      setActiveMembers(
        list.filter((item) => {
          const status = String(item?.status || '').toUpperCase();
          return status !== 'PENDING';
        })
      );
      emitMembershipUpdated({ orgId, pendingCount: pendingList.length });
    } catch (_error) {
      emitMembershipUpdated({ orgId, pendingCount: 0 });
      setStatusMessage({ type: 'error', text: tenantText('errLoadMembership', languageCode) });
    }
  }, [isBrowsingOrgAsSystemAdmin, isSystemProfile]);

  const fetchFactories = useSourceLoader(async (orgId, orgType) => {
    if (!orgId) return;
    if (orgType === 'BRAND') {
      setFactories([]);
      return;
    }

    try {
      const data = await requestJSON(`/factories${buildQueryString({ orgId })}`);
      const allFactories = Array.isArray(data) ? data : [];
      setFactories(allFactories);
    } catch (_error) {
      setStatusMessage({ type: 'error', text: tenantText('errLoadFactory', languageCode) });
    }
  }, []);

  const fetchEmployees = useSourceLoader(async (orgId, factoryId) => {
    if (!orgId) return;
    try {
      const normalizedFactoryFilterId = String(factoryId || '').trim();
      const data = await requestJSON(
        `/employees${buildQueryString({
          orgId,
          factoryId: normalizedFactoryFilterId || undefined,
          systemOnly: isSystemProfile && !isBrowsingOrgAsSystemAdmin ? '1' : undefined,
        })}`
      );
      setEmployees(Array.isArray(data) ? data : []);
    } catch (_error) {
      setStatusMessage({ type: 'error', text: tenantText('errLoadEmployee', languageCode) });
    }
  }, [isBrowsingOrgAsSystemAdmin, isSystemProfile]);

  const fetchJobRoles = useSourceLoader(async (orgId) => {
    if (!orgId) return;
    try {
      const data = await fetchAttributes({
        orgId,
        includeColors: false,
        includeCategories: false,
        includeRoles: true,
        includeProcesses: false,
        skipGlobalLoading: true,
      });
      const roles = Array.isArray(data?.roles) ? data.roles : [];
      setJobRoleOptions(sortJobRoleOptions(roles.filter(isWorkerJobRoleOption)));
    } catch (_error) {
      setJobRoleOptions([]);
      setStatusMessage({ type: 'error', text: tenantText('errLoadJobRole', languageCode) });
    }
  }, []);

  const fetchGrades = useCallback(async (orgId) => {
    if (!orgId) return;
    try {
      const data = await requestJSON(`/employee-grades${buildQueryString({ orgId })}`);
      setGradeOptions((Array.isArray(data) ? data : []).flatMap((set) => set.grades || []).filter((grade) => grade.isActive));
    } catch (_error) {
      setGradeOptions([]);
    }
  }, []);

  useEffect(() => {
    if (!activeOrgId) return;
    fetchMemberships(activeOrgId);
    fetchFactories(activeOrgId, activeOrgType);
    fetchJobRoles(activeOrgId);
    fetchGrades(activeOrgId);
  }, [activeOrgId, activeOrgType, fetchMemberships, fetchEmployees, fetchFactories, fetchJobRoles, fetchGrades]);

  useEffect(() => {
    if (activeOrgType === 'BRAND') {
      setSelectedFactoryFilterId('');
      return;
    }
    if (!canFilterByFactory) {
      return;
    }
    setSelectedFactoryFilterId((prev) => {
      if (!prev) return '';
      const exists = factories.some((factory) => String(factory?.id) === String(prev));
      return exists ? prev : '';
    });
  }, [activeOrgType, canFilterByFactory, factories]);

  useEffect(() => {
    if (!activeOrgId) return;
    fetchEmployees(activeOrgId, selectedFactoryFilterId);
  }, [activeOrgId, fetchEmployees, selectedFactoryFilterId]);

  const handleApprove = useCallback(
    async (member) => {
      if (approvingId) return;
      setApprovingId(member.id);
      setStatusMessage(null);

      const factoryId = pendingFactoryOverrides[member.id] || defaultPendingFactoryId || '';
      const selectedRole = String(
        pendingRoleOverrides[member.id] || member.role || ''
      ).toUpperCase();

      if (
        activeOrgType !== 'BRAND' &&
        !factoryId
      ) {
        setStatusMessage({ type: 'error', text: tenantText('errNeedFactoryBeforeApprove', languageCode) });
        setApprovingId(null);
        return;
      }

      if (!selectedRole) {
        setStatusMessage({ type: 'error', text: tenantText('errNeedRoleBeforeApprove', languageCode) });
        setApprovingId(null);
        return;
      }

      try {
        await requestJSON(`/org-memberships/${member.id}/approve`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            role: selectedRole,
            approvedBy: myEmail,
            factoryId: resolveFactoryIdForSave(factoryId),
          }),
        });

        await Promise.all([
          fetchMemberships(activeOrgId),
          fetchEmployees(activeOrgId, selectedFactoryFilterId),
        ]);
        setStatusMessage({ type: 'success', text: tenantText('approveSuccess', languageCode) });
      } catch (error) {
        setStatusMessage({
          type: 'error',
          text: error?.message || tenantText('approveError', languageCode),
        });
      } finally {
        setApprovingId(null);
      }
    },
    [
      activeOrgId,
      activeOrgType,
      approvingId,
      defaultPendingFactoryId,
      fetchEmployees,
      fetchMemberships,
      languageCode,
      myEmail,
      pendingFactoryOverrides,
      pendingRoleOverrides,
      selectedFactoryFilterId,
    ]
  );

  const handleReject = async (member) => {
    if (rejectingId) return;
    setRejectingId(member.id);
    setStatusMessage(null);

    try {
      await requestJSON(`/org-memberships/${member.id}/reject`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approvedBy: myEmail }),
      });

      await fetchMemberships(activeOrgId);
      setStatusMessage({ type: 'success', text: tenantText('rejectSuccess', languageCode) });
    } catch (error) {
      setStatusMessage({
        type: 'error',
        text: error?.message || tenantText('rejectError', languageCode),
      });
    } finally {
      setRejectingId(null);
    }
  };

  const upsertActiveMember = useCallback((nextMember) => {
    if (!nextMember || !Number.isFinite(Number(nextMember.id))) return;
    const memberId = Number(nextMember.id);
    const normalizedStatus = String(nextMember.status || '').toUpperCase();

    setPendingMembers((prev) => prev.filter((item) => Number(item?.id) !== memberId));
    setActiveMembers((prev) => {
      const filtered = prev.filter((item) => Number(item?.id) !== memberId);
      if (normalizedStatus === 'PENDING' || normalizedStatus === 'REJECTED') {
        return filtered;
      }
      return [...filtered, nextMember].sort((a, b) => Number(a?.id || 0) - Number(b?.id || 0));
    });
  }, []);

  const upsertEmployeeForCurrentFilter = useCallback(
    (nextEmployee) => {
      if (!nextEmployee || !Number.isFinite(Number(nextEmployee.orgMembershipId))) return;
      const membershipId = Number(nextEmployee.orgMembershipId);
      const activeFilterId = String(selectedFactoryFilterId || '');
      const nextFactoryId = String(nextEmployee?.factoryId || '');
      const shouldInclude = !activeFilterId || nextFactoryId === activeFilterId;

      setEmployees((prev) => {
        const filtered = prev.filter(
          (item) => Number(item?.orgMembershipId) !== membershipId
        );
        if (!shouldInclude) return filtered;
        return [...filtered, nextEmployee].sort(
          (a, b) => Number(a?.id || 0) - Number(b?.id || 0)
        );
      });
    },
    [selectedFactoryFilterId]
  );

  const handleEmployeeSave = useCallback(
    async (member, draft) => {
      if (updatingEmployeeIds[member.id] || updatingMembershipIds[member.id]) return false;

      setUpdatingEmployeeIds((prev) => ({ ...prev, [member.id]: true }));
      setUpdatingMembershipIds((prev) => ({ ...prev, [member.id]: true }));
      setStatusMessage(null);

      try {
        const resolvedMemberStatus = String(draft?.status || 'ACTIVE').toUpperCase();
        const saveMembership = async () => {
          const hasEmailPatch = typeof draft.email === 'string';
          const normalizedMemberEmail = normalizeEmail(member?.email);
          const normalizedDraftEmail = hasEmailPatch ? normalizeEmail(draft.email) : '';
          const shouldUpdateEmail = hasEmailPatch && normalizedDraftEmail !== normalizedMemberEmail;
          if (
            resolvedMemberStatus === member.status
            && draft.orgRole === member.role
            && !shouldUpdateEmail
          ) {
            return member;
          }
          const updatedMembership = await requestJSON(`/org-memberships/${member.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...(resolvedMemberStatus !== member.status ? {status: resolvedMemberStatus} : {}),
              role: draft.orgRole,
              approvedBy: myEmail,
              ...(hasEmailPatch ? { email: draft.email } : {}),
            }),
          });
          return updatedMembership || member;
        };
        const shouldSaveMembershipFirst =
          resolvedMemberStatus !== member.status ||
          draft.orgRole !== member.role;
        let savedMember = member;

        if (shouldSaveMembershipFirst) {
          savedMember = await saveMembership();
        }

        const normalizedPayType = String(
          draft.payType || (
            draft.orgRole === 'WORKER'
              ? PAY_TYPE_KEYS.OUTPUT
              : PAY_TYPE_KEYS.GENERAL
          )
        ).toUpperCase();
        const employeePayload = {
          orgMembershipId: member.id,
          name: draft.name,
          phone: draft.phone,
          bankName: draft.bankName,
          bankAccountNumber: draft.bankAccountNumber,
          roleId: draft.orgRole === 'WORKER' && draft.jobRoleId ? Number(draft.jobRoleId) : null,
          gradeId: draft.gradeId ? Number(draft.gradeId) : undefined,
          payType: normalizedPayType,
        };

        if (Object.prototype.hasOwnProperty.call(draft, 'factoryId')) {
          employeePayload.factoryId = resolveFactoryIdForSave(draft.factoryId);
        }
        if (draft.joinedAt) employeePayload.joinedAt = draft.joinedAt;
        if (Object.prototype.hasOwnProperty.call(draft, 'leftAt')) {
          const normalizedLeftAt = String(draft.leftAt || '').trim();
          if (normalizedLeftAt !== formatDateInput(employeeByMembership.get(member.id)?.leftAt)) {
            employeePayload.leftAt = normalizedLeftAt || null;
          }
        }

        const savedEmployee = await requestJSON('/employees', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(employeePayload),
        });

        if (!shouldSaveMembershipFirst) {
          savedMember = await saveMembership();
        }

        upsertActiveMember({...savedMember,status: savedEmployee.status});
        upsertEmployeeForCurrentFilter(savedEmployee);
        emitMembershipUpdated({ orgId: activeOrgId });
        emitWorkspaceDataChanged({
          topics: [WORKSPACE_DATA_TOPICS.EMPLOYEES],
          orgId: activeOrgId,
          employeeIds: [savedEmployee?.id || member?.id],
          source: 'employee-save',
        });
        setStatusMessage({ type: 'success', text: tenantText('employeeSaved', languageCode) });
        return true;
      } catch (error) {
        setStatusMessage({
          type: 'error',
          text: error?.message || tenantText('employeeSaveError', languageCode),
        });
        return false;
      } finally {
        setUpdatingEmployeeIds((prev) => ({ ...prev, [member.id]: false }));
        setUpdatingMembershipIds((prev) => ({ ...prev, [member.id]: false }));
      }
    },
    [
      activeOrgId,
      languageCode,
      myEmail,
      employeeByMembership,
      updatingEmployeeIds,
      updatingMembershipIds,
      upsertActiveMember,
      upsertEmployeeForCurrentFilter,
    ]
  );

  const defaultWorkerJobRoleId = useMemo(() => {
    const matchedRole = jobRoleOptions.find(
      (role) => String(role?.code || '').trim().toUpperCase() === (activeOrgType==='SERVICE'?'WORKER_GENERAL':DEFAULT_WORKER_JOB_ROLE_CODE)
    );
    return matchedRole?.id ? String(matchedRole.id) : '';
  }, [jobRoleOptions]);

  const openAddDrawer = useCallback(() => {
    setDrawerValidationAttempted(false);
    setStatusMessage(current => current?.source === 'drawer-validation' ? null : current);
    const defaultRole = resolveDefaultInviteRole(roleOptions);
    const defaultFactoryId =
      activeOrgType === 'BRAND'
        ? ''
        : selectedFactoryFilterId || (factories.length === 1 ? String(factories[0].id) : '');
    setDrawerMode('create');
    setSelectedMemberId(null);
    setDrawerEmail('');
    setDrawerDraft({
      name: '',
      phone: '',
      bankName: '',
      bankAccountNumber: '',
      orgRole: defaultRole,
      jobRoleId: defaultRole === 'WORKER' ? defaultWorkerJobRoleId : '',
      gradeId: String(gradeOptions.find((grade) => grade.isDefault)?.id || ''),
      payType: defaultRole === 'WORKER' && activeOrgType!=='SERVICE'
        ? PAY_TYPE_KEYS.OUTPUT
        : PAY_TYPE_KEYS.GENERAL,
      factoryId: defaultFactoryId,
      employeeNo: '',
      joinedAt: todayDateKey('Asia/Ho_Chi_Minh'),
      leftAt: '',
      status: 'ACTIVE',
    });
    setDrawerBaseline(null);
    setIsAddDrawerOpen(true);
  }, [
    activeOrgType,
    defaultWorkerJobRoleId,
    gradeOptions,
    roleOptions,
    selectedFactoryFilterId,
    factories,
  ]);

  const openEditDrawer = useCallback((member) => {
    setDrawerValidationAttempted(false);
    setStatusMessage(current => current?.source === 'drawer-validation' ? null : current);
    const employee = employeeByMembership.get(member.id) || null;
    const normalizedMemberEmail = normalizeEmail(member?.email);
    const draft = buildEmployeeDraft(member, employee, {
      useEmailFallback: normalizedMemberEmail === myEmail,
      currentUserName: normalizedMemberEmail === myEmail ? currentUserName : '',
    });
    setDrawerMode('edit');
    setSelectedMemberId(member.id);
    setDrawerEmail(member?.email || '');
    setDrawerDraft(draft);
    setDrawerBaseline({ email: member?.email || '', draft });
    setIsAddDrawerOpen(true);
  }, [activeOrgType, currentUserName, employeeByMembership, myEmail]);

  const closeEmployeeDrawer = useCallback(() => {
    setDrawerValidationAttempted(false);
    setStatusMessage(current => current?.source === 'drawer-validation' ? null : current);
    const focusedElement = document.activeElement;
    if (focusedElement instanceof HTMLElement) {
      focusedElement.blur();
    }
    setIsAddDrawerOpen(false);
  }, []);

  const handleDrawerDraftChange = useCallback((patch) => {
    setStatusMessage(current => current?.source === 'drawer-validation' ? null : current);
    setDrawerDraft((prev) => {
      const next = { ...prev, ...patch };
      const normalizedRole = String(next.orgRole || '').toUpperCase();
      const normalizedPayType = String(next.payType || '').toUpperCase();

      if (patch.leftAt && next.status === 'TERMINATED' && !lastWorkingDayPassed(patch.leftAt) &&
          (drawerMode === 'create' || activeMembers.find(member => member.id === selectedMemberId)?.status !== 'TERMINATED')) {
        next.status = activeMembers.find(member => member.id === selectedMemberId)?.status || 'ACTIVE';
      }
      if (!isWorkerOrgRole(normalizedRole)) {
        next.jobRoleId = '';
        if (!normalizedPayType || normalizedPayType === PAY_TYPE_KEYS.OUTPUT) {
          next.payType = PAY_TYPE_KEYS.GENERAL;
        }
      } else if (!normalizedPayType) {
        next.payType = PAY_TYPE_KEYS.OUTPUT;
      }

      return next;
    });
  }, [drawerMode,activeMembers,selectedMemberId]);

  const handleDrawerSave = useCallback(async () => {
    if (isDrawerSaving || !activeOrgId) return;

    if (!canManageMembers) {
      setStatusMessage({ type: 'error', text: tenantText('errNoEditPermission', languageCode) });
      return;
    }

    const normalizedOrgRole = String(drawerDraft.orgRole || '').toUpperCase();
    const normalizedName = String(drawerDraft.name || '').trim();
    const isWorker = isWorkerOrgRole(normalizedOrgRole);
    const effectiveJobRoleId = isWorker
      ? drawerDraft.jobRoleId || defaultWorkerJobRoleId
      : '';
    const normalizedPayType = String(
      drawerDraft.payType || (
        isWorker && activeOrgType!=='SERVICE' ? PAY_TYPE_KEYS.OUTPUT : PAY_TYPE_KEYS.GENERAL
      )
    ).toUpperCase();
    const normalizedStatus = String(drawerDraft.status || 'ACTIVE').toUpperCase();
    const normalizedJoinedAt = String(drawerDraft.joinedAt || '').trim();
    const normalizedLeftAt = String(drawerDraft.leftAt || '').trim();
    const resolvedStatus = lastWorkingDayPassed(normalizedLeftAt) ? 'TERMINATED' : normalizedStatus;
    const normalizedDrawerEmail = normalizeEmail(drawerEmail);
    const roleNeedsLoginEmail = isLoginRequiredRole(normalizedOrgRole);
    const selectedFactoryId = drawerDraft.factoryId;

    setDrawerValidationAttempted(true);
    const errors = drawerValidationErrors(drawerDraft, drawerEmail, activeOrgType);
    const firstInvalid = Object.keys(errors)[0];
    if (firstInvalid) {
      setStatusMessage({ type: 'error', source: 'drawer-validation', text: tenantText(errors[firstInvalid], languageCode) });
      const field = drawerFieldsRef.current?.querySelector(`[data-employee-field="${firstInvalid}"]`);
      field?.scrollIntoView({ block: 'nearest' });
      field?.querySelector('[role="spinbutton"], input:not([aria-hidden="true"]), [role="combobox"]')?.focus({ preventScroll: true });
      return;
    }

    setIsDrawerSaving(true);
    setStatusMessage(null);

    try {
      let targetMember = null;
      let membershipEmailForSave;
      if (drawerMode === 'create') {
        if (normalizedDrawerEmail) {
          const duplicatedMember = [...pendingMembers, ...activeMembers].find(
            (member) => normalizeEmail(member?.email) === normalizedDrawerEmail
          );
          if (duplicatedMember) {
            throw new Error(tenantText('errEmailAlreadyRegisteredDetail', languageCode));
          }
        }

        targetMember = await requestJSON('/org-memberships', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orgId: activeOrgId,
            role: normalizedOrgRole || resolveDefaultInviteRole(roleOptions),
            status: resolvedStatus,
            name: normalizedName,
            phone: drawerDraft.phone,
            bankName: drawerDraft.bankName,
            bankAccountNumber: drawerDraft.bankAccountNumber,
            employeeRoleId:
              normalizedOrgRole === 'WORKER' && effectiveJobRoleId
                ? Number(effectiveJobRoleId)
                : null,
            payType: normalizedPayType,
            ...(normalizedJoinedAt ? { joinedAt: normalizedJoinedAt } : {}),
            ...(normalizedLeftAt ? { leftAt: normalizedLeftAt } : {}),
            ...(normalizedDrawerEmail ? { email: normalizedDrawerEmail } : {}),
            ...(activeOrgType !== 'BRAND'
              ? { factoryId: resolveFactoryIdForSave(selectedFactoryId) }
              : {}),
          }),
        });

        await Promise.all([
          fetchMemberships(activeOrgId),
          fetchEmployees(activeOrgId, selectedFactoryFilterId),
        ]);
        upsertActiveMember(targetMember);
        emitMembershipUpdated({ orgId: activeOrgId });
        emitWorkspaceDataChanged({
          topics: [WORKSPACE_DATA_TOPICS.EMPLOYEES],
          orgId: activeOrgId,
          employeeIds: [targetMember?.employee?.id || targetMember?.id],
          source: 'employee-create',
        });
        setStatusMessage({ type: 'success', text: tenantText('employeeSaved', languageCode) });
        closeEmployeeDrawer();
        return;
      } else {
        targetMember = activeMembers.find((member) => member.id === selectedMemberId) || null;
        if (!targetMember) {
          throw new Error(tenantText('errMemberNotFound', languageCode));
        }

        const currentMemberEmail = normalizeEmail(targetMember.email);
        if (normalizedDrawerEmail && normalizedDrawerEmail !== currentMemberEmail) {
          const duplicatedMember = [...pendingMembers, ...activeMembers].find(
            (member) =>
              member.id !== targetMember.id
              && normalizeEmail(member?.email) === normalizedDrawerEmail
          );
          if (duplicatedMember) {
            throw new Error(tenantText('errEmailAlreadyRegistered', languageCode));
          }
          membershipEmailForSave = normalizedDrawerEmail;
        } else if (!normalizedDrawerEmail && roleNeedsLoginEmail) {
          throw new Error(tenantText('errNeedLoginEmail', languageCode));
        } else if (!normalizedDrawerEmail && !roleNeedsLoginEmail && currentMemberEmail) {
          membershipEmailForSave = '';
        }
      }

      const didSave = await handleEmployeeSave(targetMember, {
        ...drawerDraft,
        name: normalizedName,
        orgRole: normalizedOrgRole || resolveDefaultInviteRole(roleOptions),
        jobRoleId: effectiveJobRoleId,
        payType: normalizedPayType,
        status: normalizedLeftAt && normalizedStatus === 'TERMINATED' ? targetMember.status : normalizedStatus,
        factoryId:
          activeOrgType === 'BRAND'
            ? ''
            : selectedFactoryId
              ? String(selectedFactoryId)
              : '',
        ...(typeof membershipEmailForSave === 'string'
          ? { email: membershipEmailForSave }
          : {}),
        ...(normalizedJoinedAt ? { joinedAt: normalizedJoinedAt } : {}),
        ...(normalizedLeftAt ? { leftAt: normalizedLeftAt } : {}),
      });

      if (didSave) {
        closeEmployeeDrawer();
      }
    } catch (error) {
      const isConflict = error?.details?.error === 'employeeNo already in use' || error?.status === 409;
      setStatusMessage({
        type: 'error',
        text: isConflict
          ? tenantText('errEmployeeNoDuplicate', languageCode)
          : error?.message || tenantText('errEmployeeSaveFailed', languageCode),
      });
    } finally {
      setIsDrawerSaving(false);
    }
  }, [
    activeMembers,
    activeOrgId,
    activeOrgType,
    canManageMembers,
    closeEmployeeDrawer,
    defaultWorkerJobRoleId,
    drawerDraft,
    drawerEmail,
    drawerMode,
    fetchEmployees,
    fetchMemberships,
    handleEmployeeSave,
    isDrawerSaving,
    languageCode,
    myEmail,
    pendingMembers,
    roleOptions,
    selectedFactoryFilterId,
    selectedMemberId,
    upsertActiveMember,
  ]);

  const visibleActiveMembers = useMemo(() => {
    if (!selectedFactoryFilterId) return activeMembers;
    return activeMembers.filter((member) => {
      const employee = employeeByMembership.get(member.id);
      if (!employee) return false;
      return String(employee?.factoryId || '') === String(selectedFactoryFilterId);
    });
  }, [activeMembers, employeeByMembership, selectedFactoryFilterId]);
  const statusFilteredActiveMembers = useMemo(() => {
    const normalizedStatusFilter = String(selectedStatusFilter || '').toUpperCase();
    if (!normalizedStatusFilter || normalizedStatusFilter === 'ALL') {
      return visibleActiveMembers;
    }
    return visibleActiveMembers.filter(
      (member) => String(member?.status || '').toUpperCase() === normalizedStatusFilter
    );
  }, [selectedStatusFilter, visibleActiveMembers]);
  const filteredActiveMembers = useMemo(() => {
    const keyword = normalizeSearchText(searchTerm);
    if (!keyword) return statusFilteredActiveMembers;

    return statusFilteredActiveMembers.filter((member) => {
      const employee = employeeByMembership.get(member.id) || null;
      const roleLabel = getOrgRoleLabel(member.role, languageCode);
      const jobRoleLabel = resolveEmployeeJobRoleLabel(
        employee,
        jobRoleOptions,
        languageCode,
        ''
      );
      const statusLabel = getEmployeeStatusLabel(member.status, languageCode);
      const factoryName =
        factoryById.get(String(employee?.factoryId || ''))?.name || '';
      const searchableText = [
        employee?.name,
        employee?.employeeNo,
        getMemberIdentityLabel(member),
        getMemberUniqueCode(member?.id, member?.orgId),
        employee?.bankName,
        employee?.bankAccountNumber,
        roleLabel,
        jobRoleLabel,
        statusLabel,
        factoryName,
      ]
        .map(normalizeSearchText)
        .join(' ');

      return searchableText.includes(keyword);
    });
  }, [
    employeeByMembership,
    factoryById,
    jobRoleOptions,
    languageCode,
    searchTerm,
    statusFilteredActiveMembers,
  ]);
  const workerRoleOrderIndex = useMemo(() => {
    const byId = new Map();
    const byCode = new Map();
    jobRoleOptions.forEach((role, index) => {
      const order = Number.isFinite(Number(role?.sortOrder))
        ? Number(role.sortOrder)
        : index + 1;
      const roleIdKey = String(role?.id || '').trim();
      const roleCodeKey = String(role?.code || '').trim().toUpperCase();
      if (roleIdKey) byId.set(roleIdKey, order);
      if (roleCodeKey) byCode.set(roleCodeKey, order);
    });
    return { byId, byCode };
  }, [jobRoleOptions]);

  const sortedActiveMembers = useMemo(() => {
    return [...filteredActiveMembers].sort((a, b) => {
      const aEmployee = employeeByMembership.get(a.id) || null;
      const bEmployee = employeeByMembership.get(b.id) || null;

      const roleOrderDiff = getOrgRoleSortOrder(a.role) - getOrgRoleSortOrder(b.role);
      if (roleOrderDiff !== 0) return roleOrderDiff;
      if (isWorkerOrgRole(a.role) && isWorkerOrgRole(b.role)) {
        const workerJobDiff =
          resolveWorkerJobSortOrder(aEmployee, workerRoleOrderIndex)
          - resolveWorkerJobSortOrder(bEmployee, workerRoleOrderIndex);
        if (workerJobDiff !== 0) return workerJobDiff;
      }

      const aNo = String(aEmployee?.employeeNo || '');
      const bNo = String(bEmployee?.employeeNo || '');
      if (aNo && bNo) {
        const noCompare = aNo.localeCompare(bNo, undefined, { numeric: true, sensitivity: 'base' });
        if (noCompare !== 0) return noCompare;
      } else if (aNo) return -1;
      else if (bNo) return 1;

      const aName = getEmployeeDisplayName(a, aEmployee, myEmail, currentUserName);
      const bName = getEmployeeDisplayName(b, bEmployee, myEmail, currentUserName);
      return aName.localeCompare(bName, 'ko');
    });
  }, [
    currentUserName,
    employeeByMembership,
    filteredActiveMembers,
    myEmail,
    workerRoleOrderIndex,
  ]);
  const isCreateDrawerMode = drawerMode === 'create';
  const selectedMember = useMemo(
    () => activeMembers.find((member) => member.id === selectedMemberId) || null,
    [activeMembers, selectedMemberId]
  );
  const drawerIsWorker = isWorkerOrgRole(drawerDraft.orgRole);
  const drawerNeedsLoginEmail = isLoginRequiredRole(drawerDraft.orgRole);
  const drawerErrors = drawerValidationAttempted ? drawerValidationErrors(drawerDraft, drawerEmail, activeOrgType) : {};
  const isDrawerDirty = drawerMode !== 'edit' || !drawerBaseline || (
    buildDrawerSignature(drawerEmail, drawerDraft) !== buildDrawerSignature(drawerBaseline.email, drawerBaseline.draft)
  );
  useUnsavedChanges(isAddDrawerOpen && isDrawerDirty);

  return (
    <AppPageContainer
      title={tenantText('pageTitle', languageCode)}
      titleActions={(
        canManageMembers ? (
          <Button
            variant="outlined"
            onClick={openAddDrawer}
            disabled={!activeOrgId}
          >
            {tenantText('addEmployee', languageCode)}
          </Button>
        ) : null
      )}
      toolbar={(
        <SearchPanel onReset={()=>{setSearchTerm('');setSelectedStatusFilter('ACTIVE');setSelectedFactoryFilterId('');}}
          search={<SearchInput value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder={tenantText('searchPlaceholder', languageCode)}  />}
          filters={(
            <>
              <TextField select label={tenantText('statusLabel', languageCode)} size="small" value={selectedStatusFilter} onChange={(e) => setSelectedStatusFilter(e.target.value)} sx={{ minWidth: 160 }}>
                {employeeStatusFilterOptions.map((option) => <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)}
              </TextField>
              {canFilterByFactory && (
                <TextField select label={tenantText('factoryLabel', languageCode)} size="small" value={selectedFactoryFilterId} onChange={(e) => setSelectedFactoryFilterId(e.target.value)} sx={{ minWidth: 220 }} SelectProps={{ displayEmpty: true, renderValue: (value) => factories.find((factory) => String(factory?.id) === String(value || ''))?.name || tenantText('allFactory', languageCode) }} InputLabelProps={{ shrink: true }}>
                  <MenuItem value="">{tenantText('allFactory', languageCode)}</MenuItem>
                  {factories.map((factory) => <MenuItem key={factory.id} value={String(factory.id)}>{factory.name}</MenuItem>)}
                </TextField>
              )}
            </>
          )}
        />
      )}
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3, width: '100%' }}>
        {statusMessage && (
          <ActionNotice eventKey={statusMessage} severity={statusMessage.type || 'info'}>{statusMessage.text}</ActionNotice>
        )}

        {canManageMembers && (
          <Drawer
            anchor="right"
            open={isAddDrawerOpen}
            onClose={() => {
              if (isDrawerSaving) return;
              closeEmployeeDrawer();
            }}
            PaperProps={{
              sx: {
                ...TOP_OFFSET_DRAWER_PAPER_SX,
                width: { xs: '100%', sm: 420 },
              },
            }}
          >
            <Box
              ref={drawerFieldsRef}
              sx={{
                width: '100%',
                height: '100%',
                overflowY: 'auto',
                p: 3,
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              <Typography variant="h6">
                {isCreateDrawerMode
                  ? tenantText('drawerAddTitle', languageCode)
                  : tenantText('drawerEditTitle', languageCode)}
              </Typography>
              {drawerMode==='edit'&&isAddDrawerOpen&&employeeByMembership.get(selectedMemberId)?.id&&<EmployeeAnnualLeave key={String(activeOrgId)+':'+employeeByMembership.get(selectedMemberId).id} orgId={activeOrgId} employeeId={employeeByMembership.get(selectedMemberId).id} languageCode={languageCode}/>}
              <TextField
                data-employee-field="email"
                error={!!drawerErrors.email}
                size="small"
                label={tenantText('loginEmailLabel', languageCode)}
                required={drawerNeedsLoginEmail}
                value={drawerEmail}
                onChange={(e) => { setDrawerEmail(e.target.value); setStatusMessage(current => current?.source === 'drawer-validation' ? null : current); }}
                placeholder="admin@company.com"
                disabled={isDrawerSaving}
                inputProps={{'aria-description':drawerErrors.email ? tenantText(drawerErrors.email, languageCode) : undefined}}
              />
              <TextField
                size="small"
                label={tenantText('employeeNoLabel', languageCode)}
                value={isCreateDrawerMode ? '' : drawerDraft.employeeNo}
                disabled={isDrawerSaving}
                placeholder={isCreateDrawerMode
                  ? tenantText('employeeNoAutoPlaceholder', languageCode)
                  : ''}
                helperText={isCreateDrawerMode ? tenantText('employeeNoAutoHint', languageCode) : ''}
                InputProps={{ readOnly: true }}
                inputProps={{ style: { letterSpacing: 1 } }}
              />
              <TextField
                size="small"
                label={tenantText('nameLabel', languageCode)}
                data-employee-field="name"
                name="employeeName"
                error={!!drawerErrors.name}
                required
                value={drawerDraft.name}
                onChange={(e) => handleDrawerDraftChange({ name: e.target.value })}
                disabled={isDrawerSaving}
                inputProps={{'aria-description':drawerErrors.name ? tenantText(drawerErrors.name, languageCode) : undefined}}
              />
              <PersonalPhoneField name="phone" languageCode={languageCode} label={({ko:'연락처',en:'Phone',vi:'Số Điện Thoại'})[languageCode]||'Phone'} value={drawerDraft.phone||''} disabled={isDrawerSaving} onChange={event=>handleDrawerDraftChange({phone:event.target.value})}/>
              <TextField
                size="small"
                label={tenantText('bankLabel', languageCode)}
                value={drawerDraft.bankName}
                onChange={(e) => handleDrawerDraftChange({ bankName: e.target.value })}
                disabled={isDrawerSaving}
              />
              <TextField
                size="small"
                label={tenantText('accountLabel', languageCode)}
                value={drawerDraft.bankAccountNumber}
                onChange={(e) => handleDrawerDraftChange({ bankAccountNumber: e.target.value })}
                disabled={isDrawerSaving}
              />
              <TextField
                select
                size="small"
                label={tenantText('roleLabel', languageCode)}
                value={drawerDraft.orgRole}
                onChange={(e) => handleDrawerDraftChange({ orgRole: e.target.value })}
                disabled={isDrawerSaving}
              >
                {roleOptions.map((role) => (
                  <MenuItem key={role.value} value={role.value}>
                    {role.label}
                  </MenuItem>
                ))}
              </TextField>
              {drawerIsWorker && (
                <TextField
                  select
                  size="small"
                  label={tenantText('jobLabel', languageCode)}
                  value={drawerDraft.jobRoleId || defaultWorkerJobRoleId}
                  onChange={(e) => handleDrawerDraftChange({ jobRoleId: e.target.value })}
                  disabled={isDrawerSaving}
                >
                  {jobRoleOptions.map((role) => (
                    <MenuItem key={role.id} value={String(role.id)}>
                      {getJobRoleLabel(role, languageCode)}
                    </MenuItem>
                  ))}
                </TextField>
              )}
              <TextField
                select
                size="small"
                label={tenantText('gradeLabel', languageCode)}
                value={drawerDraft.gradeId || ''}
                onChange={(e) => handleDrawerDraftChange({ gradeId: e.target.value })}
                disabled={isDrawerSaving}
              >
                {gradeOptions.map((grade) => (
                  <MenuItem key={grade.id} value={String(grade.id)}>
                    {getEmployeeGradeLabel(grade, languageCode)} ({grade.code})
                  </MenuItem>
                ))}
              </TextField>
              {activeOrgType !== 'BRAND' && (
                <TextField
                  select
                  size="small"
                  label={tenantText('factoryLabel', languageCode)}
                  data-employee-field="factoryId"
                  error={!!drawerErrors.factoryId}
                  required
                  value={drawerDraft.factoryId}
                  onChange={(e) => handleDrawerDraftChange({ factoryId: e.target.value })}
                  disabled={isDrawerSaving}
                  SelectProps={{SelectDisplayProps:{'aria-description':drawerErrors.factoryId ? tenantText(drawerErrors.factoryId, languageCode) : undefined}}}
                >
                  <MenuItem value="">{tenantText('factorySelect', languageCode)}</MenuItem>
                  {factories.map((factory) => (
                    <MenuItem key={factory.id} value={String(factory.id)} disabled={factory.isActive === false}>
                      {factory.name}
                    </MenuItem>
                  ))}
                </TextField>
              )}
              <TextField
                select
                size="small"
                label={tenantText('payTypeLabel', languageCode)}
                value={drawerDraft.payType}
                onChange={(e) => handleDrawerDraftChange({ payType: e.target.value })}
                disabled={isDrawerSaving}
              >
                {payTypeOptions.map((option) => (
                  <MenuItem key={option.value || 'default'} value={option.value}>
                    {option.label}
                  </MenuItem>
                ))}
              </TextField>
              {drawerMode==='edit'&&employeeByMembership.get(selectedMemberId)?.id&&<Button variant="outlined" disabled={isDrawerSaving||isDrawerDirty} onClick={()=>setTenureOpen(true)}>{(tenureRecognitionText[languageCode]||tenureRecognitionText.en).title}</Button>}
              <LocalizedDateField
                size="small"
                type="date"
                label={tenantText('joinedAtLabel', languageCode)}
                data-employee-field="joinedAt"
                error={!!drawerErrors.joinedAt}
                inputProps={{'aria-description':drawerErrors.joinedAt ? tenantText(drawerErrors.joinedAt, languageCode) : undefined}}
                value={drawerDraft.joinedAt || ''}
                onChange={(e) => handleDrawerDraftChange({ joinedAt: e.target.value })}
                disabled={isDrawerSaving}
                InputLabelProps={{ shrink: true }}
              />
              <LocalizedDateField
                size="small"
                type="date"
                label={tenantText('leftAtLabel', languageCode)}
                data-employee-field="leftAt"
                error={!!drawerErrors.leftAt}
                inputProps={{'aria-description':drawerErrors.leftAt ? tenantText(drawerErrors.leftAt, languageCode) : undefined}}
                value={drawerDraft.leftAt || ''}
                onChange={(e) => handleDrawerDraftChange({ leftAt: e.target.value })}
                disabled={isDrawerSaving}
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                select
                size="small"
                label={tenantText('statusLabel', languageCode)}
                value={lastWorkingDayPassed(drawerDraft.leftAt) ? 'TERMINATED' : drawerDraft.status}
                onChange={(e) => handleDrawerDraftChange({ status: e.target.value })}
                disabled={isDrawerSaving || Boolean(drawerDraft.leftAt)}
              >
                {employeeStatusOptions.map((option) => (
                  <MenuItem key={option.value} value={option.value}>
                    {option.label}
                  </MenuItem>
                ))}
              </TextField>

              <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, mt: 1 }}>

                <SaveButton
                  onClick={handleDrawerSave}
                  disabled={isDrawerSaving || !activeOrgId || !isDrawerDirty}
                  loading={isDrawerSaving}
                />
              </Box>
            </Box>
          </Drawer>
        )}

        {canManageMembers && pendingMembers.length > 0 && (
          <Paper variant="outlined" sx={{ p: 3, width: '100%' }}>
            <Typography variant="h6" sx={{ mb: 2 }}>
              {tenantText('pendingTitle', languageCode)}
            </Typography>

            <TableContainer>
              <Table data-table-kind="entry" size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{tenantText('nameColumn', languageCode)}</TableCell>
                    <TableCell>{tenantText('emailColumn', languageCode)}</TableCell>
                    <TableCell>{tenantText('factoryLabel', languageCode)}</TableCell>
                    <TableCell>{tenantText('roleLabel', languageCode)}</TableCell>
                    <TableCell>{tenantText('requestDateColumn', languageCode)}</TableCell>
                    <TableActionsHeader languageCode={languageCode}/>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {pendingMembers.map((member) => (
                    <TableRow key={member.id}>
                      <TableCell>{member.requestedName || '-'}</TableCell>
                      <TableCell>{member.email || '-'}</TableCell>

                      <TableCell>
                        {activeOrgType === 'BRAND' ? (
                          <Typography variant="body2" color="text.secondary">
                            {tenantText('noFactory', languageCode)}
                          </Typography>
                        ) : (
                          <TextField
                            select
                            size="small"
                            value={pendingFactoryOverrides[member.id] || defaultPendingFactoryId}
                            onChange={(e) =>
                              setPendingFactoryOverrides((prev) => ({
                                ...prev,
                                [member.id]: e.target.value,
                              }))
                            }
                            sx={{ minWidth: 150 }}
                          >
                            <MenuItem value="">{tenantText('factorySelect', languageCode)}</MenuItem>
                            {factories.map((factory) => (
                              <MenuItem key={factory.id} value={String(factory.id)} disabled={factory.isActive === false}>
                                {factory.name}
                              </MenuItem>
                            ))}
                          </TextField>
                        )}
                      </TableCell>

                      <TableCell>
                            <TextField
                              select
                              size="small"
                              value={pendingRoleOverrides[member.id] || member.role || ''}
                              onChange={(e) =>
                                setPendingRoleOverrides((prev) => ({
                                  ...prev,
                                  [member.id]: e.target.value,
                                }))
                              }
                              sx={{ minWidth: 150 }}
                            >
                              {roleOptions.map((role) => (
                                <MenuItem key={role.value} value={role.value}>
                                  {role.label}
                                </MenuItem>
                              ))}
                        </TextField>
                      </TableCell>

                      <TableCell>{formatDate(member.requestedAt)}</TableCell>
                      <TableActionsCell languageCode={languageCode} showOpen={false}>
                            <Button
                              variant="contained"
                              size="small"
                              onClick={() => handleApprove(member)}
                              disabled={Boolean(approvingId) || Boolean(rejectingId)}
                            >
                              {approvingId === member.id
                                ? tenantText('approving', languageCode)
                                : tenantText('approve', languageCode)}
                            </Button>
                            <Button
                              variant="outlined"
                              color="error"
                              size="small"
                              onClick={() => handleReject(member)}
                              disabled={Boolean(approvingId) || Boolean(rejectingId)}
                            >
                              {rejectingId === member.id
                                ? tenantText('rejecting', languageCode)
                                : tenantText('reject', languageCode)}
                            </Button>
                      </TableActionsCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        )}

        <Paper variant="outlined" sx={{ p: 3, width: '100%' }}>
          <Typography variant="h6" sx={{ mb: 2 }}>{tenantText('activeListTitle', languageCode)}</Typography>
          <PageResultTable>
            <Table data-table-kind="records" data-table-layout="columns" size="small">
              <TableHead>
                <TableRow><TableCell>{tenantText('statusLabel', languageCode)}</TableCell>
                  <TableCell sx={{ width: '17%' }}>{tenantText('nameColumn', languageCode)}</TableCell>
                  <TableCell sx={{ width: 110, minWidth: 104 }}>{tenantText('employeeNoColumn', languageCode)}</TableCell>
                  <TableCell>{tenantText('emailOrCodeColumn', languageCode)}</TableCell>
                  <TableCell>{tenantText('factoryLabel', languageCode)}</TableCell>
                  <TableCell>{tenantText('roleLabel', languageCode)}</TableCell>
                  <TableCell>{tenantText('jobLabel', languageCode)}</TableCell>
                  <TableCell>{tenantText('gradeLabel', languageCode)}</TableCell>
                  <TableCell>{tenantText('payTypeColumn', languageCode)}</TableCell>

                  <TableCell>{tenantText('joinedAtColumn', languageCode)}</TableCell>
                  <TableCell>{tenantText('leftAtColumn', languageCode)}</TableCell>
                <TableActionsHeader languageCode={languageCode}/></TableRow>
              </TableHead>
              <RecordInteractionScope>
                {sortedActiveMembers.length === 0 ? (
                  <TableStatusRow
                    colSpan={(11)+1}
                    message={
                      searchTerm
                        ? tenantText('noSearchResult', languageCode)
                        : tenantText('noEmployeeRows', languageCode)
                    }
                    sx={{ py: 2 }}
                  />
                ) : (
                  sortedActiveMembers.map((member) => {
                    const employee = employeeByMembership.get(member.id) || null;
                    const roleLabel = getOrgRoleLabel(member.role, languageCode);
                    const jobRoleLabel = resolveEmployeeJobRoleLabel(
                      employee,
                      jobRoleOptions,
                      languageCode
                    );
                    const payTypeValue = String(
                      employee?.effectivePayType ||
                      employee?.payType ||
                      (isWorkerOrgRole(member.role)
                        ? PAY_TYPE_KEYS.OUTPUT
                        : PAY_TYPE_KEYS.GENERAL)
                    ).toUpperCase();
                    const payTypeLabel =
                      payTypeOptions.find((option) => option.value === payTypeValue)?.label ||
                      payTypeValue ||
                      '-';
                    const factoryName =
                      factoryById.get(String(employee?.factoryId || ''))?.name || '-';
                    const displayName = getEmployeeDisplayName(
                      member,
                      employee,
                      myEmail,
                      currentUserName
                    );
                    return (
                      <RecordRow openPresentation="modal"
                        key={member.id}
                        hover

                        recordKey={member.id} onOpen={canManageMembers ? () => openEditDrawer(member) : undefined} disabled={!canManageMembers}
                        sx={{ cursor: canManageMembers ? 'pointer' : 'default' }}
                      ><TableCell>{getEmployeeStatusLabel(member.status, languageCode)}</TableCell>
                        <TableCell><RecordText  >{displayName}</RecordText></TableCell>
                        <TableCell sx={{ fontWeight: 'bold', letterSpacing: 1, color: 'text.secondary' }}>
                          {employee?.employeeNo || '-'}
                        </TableCell>
                        <TableCell>{getMemberIdentityLabel(member) || '-'}</TableCell>
                        <TableCell>{factoryName}</TableCell>
                        <TableCell>{roleLabel}</TableCell>
                        <TableCell>{jobRoleLabel}</TableCell>
                        <TableCell>{getEmployeeGradeLabel(employee, languageCode)}</TableCell>
                        <TableCell>{payTypeLabel}</TableCell>

                        <TableCell>{formatDate(employee?.joinedAt || member.approvedAt)}</TableCell>
                        <TableCell>{formatDate(employee?.leftAt)}</TableCell>
                      <TableActionsCell languageCode={languageCode}/></RecordRow>
                    );
                  })
                )}
              </RecordInteractionScope>
            </Table>
          </PageResultTable>
        </Paper>
      </Box>
    <TenureRecognitionDialog open={tenureOpen} onClose={()=>setTenureOpen(false)} orgId={activeOrgId} employeeId={employeeByMembership.get(selectedMemberId)?.id} languageCode={languageCode}/>
    </AppPageContainer>
  );
};

export default EmployeeBoard;

