import {explainUserNotice} from '../../utils/userNotice';
import NumericTextField from '../../components/NumericTextField';
import Dialog from '../../components/AppDialog';
import {activateOnKeyboard} from '../../utils/keyboardPolicy.mjs';
import {calendarPayrollText} from '../../constants/calendarPayroll';
import ActionNotice from '../../components/ActionNotice';
import { applicableMonthVersion } from '../../utils/versionApplication.mjs';
import MonthVersionBoard from '../../components/MonthVersionBoard';
import LocalizedNameFields from '../../components/LocalizedNameFields';
import { resolveLocalizedAttributeName } from '../../utils/appLanguage';
import { normalizeLocalizedName, hasLocalizedName } from '../../utils/localizedName.mjs';
import DeleteActionButton from '../../components/DeleteActionButton';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import { useLocation } from 'react-router-dom';
import useEditRevision, { isStaleEditError } from '../../hooks/useEditRevision';
import StaleEditNotice from '../../components/StaleEditNotice';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {Box,Button,Checkbox,Chip,DialogActions,DialogContent,DialogTitle,FormControl,FormControlLabel,FormHelperText,IconButton,InputAdornment,InputLabel,ListItemText,MenuItem,Paper,Select,Stack,Tab,Tabs,TextField,Tooltip,Typography} from '@mui/material';

import AddIcon from '@mui/icons-material/Add';
import FunctionsIcon from '@mui/icons-material/Functions';
import HistoryIcon from '@mui/icons-material/History';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import { DragDropContext, Draggable, Droppable } from '@hello-pangea/dnd';
import AppPageContainer from '../../components/AppPageContainer';
import {createPortal} from 'react-dom';
import PageSettingsButton from '../../components/PageSettingsButton';
import SaveButton from '../../components/SaveButton';
import { currentVersionMonth, versionTimelineMonths } from '../../utils/versionApplication.mjs';
import PayTypeScheduleSettingsDialog from './PayTypeScheduleSettingsDialog';
import SalaryRateMatrix from './SalaryRateMatrix';
import EmployeeSalaryPreview from './EmployeeSalaryPreview';
import { salaryDisplayGroup } from './salaryAllowanceGroups.mjs';
import { useAppActions } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { buildQueryString, requestJSON } from '../../utils/apiClient';
import { salaryText } from './salarySystemI18n';
import { getPayTypeLabel } from '../../constants/payType';
import { CURRENCY_CODES, currencySymbol } from '../../constants/currencies';
import { emitWorkspaceDataChanged, WORKSPACE_DATA_TOPICS } from '../../utils/workspaceDataEvents';
import { resolveFactoryManagementStartDateKey } from '../../utils/factoryManagementStart';

const versionSavedMessage = language => language === 'ko'
  ? '새 버전을 저장했습니다. 버전 관리에서 적용할 월로 드래그한 뒤 저장해 주세요.'
  : language === 'vi' ? 'Đã lưu phiên bản mới. Kéo phiên bản đến tháng áp dụng trong Quản lý phiên bản rồi lưu.'
    : 'New version saved. Drag it to its effective month in Version Management, then save.';

const PAY_TYPE_ORDER = ['GENERAL', 'OUTPUT_FIXED', 'OUTPUT'];
const CATEGORIES = { BASE: '기본급', ALLOWANCE: '기본 수당', ADDITIONAL_ALLOWANCE: '추가 수당', INCENTIVE: '성과급' };
const PAY_CYCLES = {
  MONTHLY: '1개월', QUARTERLY: '3개월', SEMIANNUAL: '6개월', ANNUAL: '12개월',
};
const PAY_CYCLE_MONTHS = { MONTHLY: 1, QUARTERLY: 3, SEMIANNUAL: 6, ANNUAL: 12 };
const MONTHS_LABEL_KEY = { 1: '1개월', 3: '3개월', 6: '6개월', 12: '12개월' };
// 계산식이 "... ÷ CONST:N"으로 끝나면, 입력한 단가는 정산 주기(payCycle)가 아니라
// 정산 주기 × N 기간을 기준으로 산정된 값이다(예: 6개월 주기 항목의 단가를
// 연 단위로 산정해 매 회차 절반씩 나눠 지급하려고 "÷ CONST:2"를 붙인 경우,
// 단가의 실제 기준 단위는 6개월이 아니라 12개월이다). 단가 입력값의 실제 기준
// 단위는 이 나눗셈까지 반영해야 정확하다.
const resolveFormulaTrailingDivisor = (formula) => {
  const tokens = Array.isArray(formula) ? formula : [];
  const last = tokens[tokens.length - 1];
  const operator = tokens[tokens.length - 2];
  if (operator === '÷' && typeof last === 'string' && last.startsWith('CONST:')) {
    const value = Number(last.slice(6));
    if (Number.isFinite(value) && value > 0) return value;
  }
  return 1;
};
const resolveRateUnitLabel = (item, currencyCode, t) => {
  const cycleMonths = PAY_CYCLE_MONTHS[item?.payCycle] || 1;
  const months = cycleMonths * resolveFormulaTrailingDivisor(item?.formula);
  const monthsLabel = MONTHS_LABEL_KEY[months] ? t(MONTHS_LABEL_KEY[months]) : `${months}${t('개월')}`;
  return `${currencyCode}/${monthsLabel}`;
};
const PAYMENT_MONTHS_BY_CYCLE = {
  MONTHLY: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  QUARTERLY: [3, 6, 9, 12],
  SEMIANNUAL: [6, 12],
  ANNUAL: [12],
};
// 파라미터를 성격별로 묶어서 보여준다 (단가/근속 -> 근무일수 -> 근무시간 -> 조건·외부 계산값).
const FORMULA_PARAMETERS = {
 PAID_LEAVE_WORKDAYS:{label:calendarPayrollText.ko.paidLeave,unit:'일'},
 UNPAID_LEAVE_WORKDAYS:{label:calendarPayrollText.ko.unpaidLeave,unit:'일'},
 ANNUAL_LEAVE_WORKDAYS:{label:calendarPayrollText.ko.annual,unit:'일'},
 PAYABLE_WORKDAYS:{label:calendarPayrollText.ko.payable,unit:'일',hint:calendarPayrollText.ko.payableHint},
 PAID_HOLIDAY_WORKDAYS:{label:calendarPayrollText.ko.paid,unit:'일'},
 UNPAID_HOLIDAY_WORKDAYS:{label:calendarPayrollText.ko.unpaid,unit:'일'},
 REQUIRED_WORKDAYS:{label:calendarPayrollText.ko.required,unit:'일',hint:calendarPayrollText.ko.requiredHint},
 SCHEDULED_WORK_HOURS:{label:calendarPayrollText.ko.hours,unit:'시간'},
 PAYABLE_WORK_HOURS:{label:calendarPayrollText.ko.payableHours,unit:'시간'},
  GRADE_RATE: { label: '직급별 단가', currencyUnit: true, hint: '직원의 급여 타입과 직급에 지정된 이 급여 항목의 단가입니다.' },
  BASE_SALARY: { label: '기본급', currencyUnit: true, hint: '같은 적용 급여 버전의 급여 타입·직급에 설정된 기본급 단가입니다. 근무일수로 비례 계산하기 전의 금액을 사용합니다.' },
  TENURE_YEARS: { label: '인정 근속연수', unit: '년', hint: '실제 만 근속연수에 적용월 기준 회사의 추가 인정 연수를 더합니다.' },
  ACTUAL_TENURE_YEARS: { label: '실제 근속연수', unit: '년', hint: '입사일 기준 실제 만 근속연수입니다.' },
  ADDITIONAL_TENURE_YEARS: { label: '추가 인정 근속연수', unit: '년', hint: '회사가 별도 이력으로 인정한 추가 연수입니다.' },
  ACTUAL_WORKDAYS: { label: '실제 근무일수', unit: '일', hint: '정상 출근은 체류시간과 무관하게 1일입니다. 승인된 오전·오후 반차는 각각 0.5일을 나누며 휴일 근무는 포함하지 않습니다.' },
  SCHEDULED_WORKDAYS: {label:calendarPayrollText.ko.scheduled,unit:'일',hint:calendarPayrollText.ko.hint},
  HOLIDAY_WORKDAYS: { label: '휴일 근무일수', unit: '일', hint: '휴무일·휴일에 특근을 신청하여 최종 승인된 날짜 수입니다. 실제 근무일수와 만근 여부에는 포함하지 않습니다.' },
  WORK_HOURS: { label: '정규 근무시간', unit: '시간', hint: '정상 근무일수에 회사의 하루 기준 근무시간을 곱합니다. 출퇴근 분 단위 체류시간으로 계산하지 않습니다.' },
  OVERTIME_HOURS: { label: '연장근무시간', unit: '시간', hint: '정상 근무시간 밖의 야근을 신청하여 최종 승인된 시간만 반영합니다. 출퇴근 기록으로 자동 생성하지 않습니다.' },
  HOLIDAY_HOURS: { label: '휴일 특근시간', unit: '시간', hint: '휴무일·휴일 특근을 신청하여 최종 승인된 시간만 반영합니다.' },
  FULL_ATTENDANCE_FACTOR: { label: '만근 여부', unit: '1 또는 0', hint: '실제 근무일수가 기준 근무일수 이상이면 1, 아니면 0입니다. 휴일 근무일수는 만근 판정에 포함하지 않습니다.' },
  PRODUCTION_ALLOWANCE: { label: '생산수당 계산 결과', currencyUnit: true, hint: '작업 기록과 공장 생산수당 단가로 별도 계산된 해당 월의 생산수당 금액입니다.' },
  PRODUCTION_ST_EXCESS_PERCENT: { label: '생산 ST 초과율', unit: '%p', hint: '그 직원이 그 달 실제로 생산한 수량의 ST초 합계가 공장 공통 기준 근무시간(생산 급여 타입의 그 달 기준 근무일수 × 1일 기준 근무시간, 개인 출퇴근 실적과 무관)을 초과한 정도를 퍼센트 포인트 숫자로 나타냅니다. 예: 10% 초과하면 10, 미달이면 0입니다(비율 0.1이 아닙니다). 직급별 단가는 "초과 1%포인트당 지급액"을 의미합니다 — 예를 들어 단가를 100,000으로 설정하면 10% 초과 시 100,000 × 10 = 1,000,000이 지급됩니다.' },
};
const formulaParameterUnit = (parameter, currencyCode) => parameter.currencyUnit ? currencyCode : parameter.unit;
const hasValidPaymentMonths = (item) => {
  const months = Array.isArray(item.paymentMonths) ? item.paymentMonths : [];
  const expectedCount = PAYMENT_MONTHS_BY_CYCLE[item.payCycle]?.length;
  return Boolean(expectedCount) && months.length === expectedCount && new Set(months).size === months.length && months.every((month) => Number.isInteger(Number(month)) && Number(month) >= 1 && Number(month) <= 12);
};
const FORMULA_PARAMETER_GROUPS = [
  { label: '단가·근속', keys: ['GRADE_RATE', 'BASE_SALARY', 'TENURE_YEARS', 'ACTUAL_TENURE_YEARS', 'ADDITIONAL_TENURE_YEARS'] },
  { label: '근무일수', keys: ['ACTUAL_WORKDAYS', 'PAYABLE_WORKDAYS', 'SCHEDULED_WORKDAYS', 'PAID_HOLIDAY_WORKDAYS', 'UNPAID_HOLIDAY_WORKDAYS', 'PAID_LEAVE_WORKDAYS', 'UNPAID_LEAVE_WORKDAYS', 'ANNUAL_LEAVE_WORKDAYS', 'REQUIRED_WORKDAYS', 'HOLIDAY_WORKDAYS'] },
  { label: '근무시간', keys: ['WORK_HOURS', 'PAYABLE_WORK_HOURS', 'SCHEDULED_WORK_HOURS', 'OVERTIME_HOURS', 'HOLIDAY_HOURS'] },
  { label: '조건', keys: ['FULL_ATTENDANCE_FACTOR'] },
  // 성과급(INCENTIVE) 카테고리 항목을 편집할 때만 보여준다 - 일반/수당 항목에는 의미가 없다.
  { label: '생산 실적', keys: ['PRODUCTION_ST_EXCESS_PERCENT'], incentiveOnly: true },
];
const FORMULA_OPERATORS = ['+', '−', '×', '÷', '(', ')'];
const DEFAULT_FORMULA = ['GRADE_RATE', '×', 'PAYABLE_WORKDAYS', '÷', 'SCHEDULED_WORKDAYS'];
// 새 항목의 최초 급여 타입만 카테고리 기준으로 정하고, 이후에는 항목 목록의 체크박스로 직접 편집한다.
const defaultPayTypesForCategory = (category) => (category === 'INCENTIVE' ? ['OUTPUT'] : PAY_TYPE_ORDER);
const DEFAULT_DRAFT = { name: '', nameKo: '', nameEn: '', nameVi: '', category: 'ALLOWANCE', formula: ['GRADE_RATE'], payCycle: 'MONTHLY', paymentMonths: PAYMENT_MONTHS_BY_CYCLE.MONTHLY, capValue: '' };
const item = (id, name, category, payCycle = 'MONTHLY', extra = {}) =>
  ({ id, name: salaryText(name, 'en'), nameKo: name, nameEn: salaryText(name, 'en'), nameVi: salaryText(name, 'vi'), category, payTypes: defaultPayTypesForCategory(category), formula: ['GRADE_RATE'], payCycle, paymentMonths: PAYMENT_MONTHS_BY_CYCLE[payCycle], capValue: '', ...extra });
const DEFAULT_ITEMS = [
  item('baseSalary', '기본급', 'BASE', 'MONTHLY', { required: true, formula: DEFAULT_FORMULA }),
  item('lunch', '점심수당', 'ALLOWANCE', 'MONTHLY', { formula: ['GRADE_RATE', '×', 'ACTUAL_WORKDAYS'] }),
  item('phone', '통신비', 'ALLOWANCE'),
  item('transport', '교통비', 'ALLOWANCE'),
  item('position', '직책수당', 'ALLOWANCE'),
  item('housing', '주거수당', 'ALLOWANCE'),
  item('language', '어학수당', 'ALLOWANCE'),
  item('holiday', '휴일근무수당', 'ALLOWANCE', 'MONTHLY', { formula: ['GRADE_RATE', '×', 'HOLIDAY_WORKDAYS'] }),
  item('attendance', '만근수당', 'ALLOWANCE', 'MONTHLY', { formula: ['GRADE_RATE', '×', 'FULL_ATTENDANCE_FACTOR'] }),
  item('seniority', '근속수당', 'ALLOWANCE', 'SEMIANNUAL', { formula: ['GRADE_RATE', '×', 'TENURE_YEARS'], capValue: '5' }),
  item('incentiveTotal', '생산수당', 'INCENTIVE', 'MONTHLY', { formula: ['PRODUCTION_ALLOWANCE'], required: true }),
];

const money = (value) => {
  const digits = String(value ?? '').replace(/[^0-9]/g, '');
  return digits ? Number(digits).toLocaleString('en-US') : '0';
};
const optionalMoney = (value) => {
  const digits = String(value ?? '').replace(/[^0-9]/g, '');
  return digits ? Number(digits).toLocaleString('en-US') : '';
};
const salaryStateSignature = ({ currencyCode, items, rates }) => {
  const normalizedItems = items.map((item) => ({
    id: String(item.id),
    nameKo: String(item.nameKo || '').trim(),
    nameEn: String(item.nameEn || '').trim(),
    nameVi: String(item.nameVi || '').trim(),
    category: item.category,
    payTypes: PAY_TYPE_ORDER.filter((payType) => (item.payTypes || []).includes(payType)),
    formula: Array.isArray(item.formula) ? item.formula : [],
    payCycle: item.payCycle,
    paymentMonths: [...(item.paymentMonths || PAYMENT_MONTHS_BY_CYCLE[item.payCycle] || [])].map(Number).sort((a, b) => a - b),
    capValue: item.capValue === '' || item.capValue == null
      ? null
      : Number.isFinite(Number(item.capValue)) ? Number(item.capValue) : String(item.capValue),
    required: item.required === true,
  }));
  const activeItems = new Map(normalizedItems.filter((item) => item.id !== 'incentiveTotal').map((item) => [item.id, item]));
  const normalizedRates = Object.entries(rates).flatMap(([key, itemRates]) => {
    const [payType, gradeId] = key.split(':');
    return Object.entries(itemRates || {}).flatMap(([itemId, value]) => {
      const amount = Number(String(value).replace(/,/g, '')) || 0;
      const item = activeItems.get(String(itemId));
      return amount !== 0 && item?.payTypes.includes(payType)
        ? [{ payType, gradeId: Number(gradeId), itemId: String(itemId), amount }]
        : [];
    });
  }).sort((left, right) => `${left.payType}:${left.gradeId}:${left.itemId}`.localeCompare(`${right.payType}:${right.gradeId}:${right.itemId}`));
  return JSON.stringify({ currencyCode, items: normalizedItems, rates: normalizedRates });
};
const monthKey = () => new Date().toISOString().slice(0, 7);
const VERSION_GRAPH_COLORS = ['#1976d2', '#9c27b0', '#2e7d32', '#ed6c02', '#d32f2f', '#0288d1', '#6d4c41', '#5e35b1'];
const monthRange = (startMonth, endMonth) => {
  const months = [];
  const cursor = new Date(`${startMonth}-01T00:00:00Z`);
  const end = new Date(`${endMonth}-01T00:00:00Z`);
  while (cursor <= end) {
    months.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return months;
};
const salaryItemName = resolveLocalizedAttributeName;
const formulaTokenLabel = (token, t) => token.startsWith('CONST:')
  ? token.slice(6)
  : t(FORMULA_PARAMETERS[token]?.label || token);
const formulaLabel = (formula = [], t) => formula.map((token) => formulaTokenLabel(token, t)).join(' ');

// 계산식은 "파라미터/상수(피연산자) - 연산자 - 파라미터/상수 - 연산자 ..." 순서만 허용한다.
// 상수는 파라미터와 같은 피연산자 취급이라 서로 자리를 대신할 수 있다.
const isOperandToken = (token) => typeof token === 'string' && (token.startsWith('CONST:') || Boolean(FORMULA_PARAMETERS[token]));
const isOperatorSymbolToken = (token) => token === '+' || token === '−' || token === '×' || token === '÷';
const canAppendOperand = (formula) => {
  const last = formula[formula.length - 1];
  return formula.length === 0 || isOperatorSymbolToken(last) || last === '(';
};
const canAppendOperatorToken = (formula, token) => {
  if (token === '(') return canAppendOperand(formula);
  if (formula.length === 0) return false;
  const last = formula[formula.length - 1];
  return isOperandToken(last) || last === ')';
};
// 커서 위치(cursorIndex)에 토큰을 끼워 넣어도 좌우 모두 올바른 순서를 유지하는지 검사한다.
// 왼쪽은 "커서 앞부분 배열에 이 토큰을 이어붙일 수 있는가", 오른쪽은 "커서 뒤에 있던 토큰이
// 방금 끼운 토큰 다음에 와도 되는가"를 같은 canAppendOperand/canAppendOperatorToken으로 검사한다.
const canInsertTokenAt = (formula, cursorIndex, token) => {
  const left = formula.slice(0, cursorIndex);
  const right = formula[cursorIndex];
  const leftOk = (token === '(' || isOperandToken(token))
    ? canAppendOperand(left)
    : canAppendOperatorToken(left, token);
  if (!leftOk) return false;
  if (right === undefined) return true;
  const hypothetical = [...left, token];
  return (isOperandToken(right) || right === '(')
    ? canAppendOperand(hypothetical)
    : canAppendOperatorToken(hypothetical, right);
};
const completeFormula = tokens => {
  let depth = 0;
  for (const [index, token] of tokens.entries()) {
    const operand = index === 0 || isOperatorSymbolToken(tokens[index - 1]) || tokens[index - 1] === '(';
    if (operand ? !isOperandToken(token) && token !== '(' : !isOperatorSymbolToken(token) && token !== ')') return false;
    if (token === '(') depth++;
    if (token === ')' && --depth < 0) return false;
  }
  return depth === 0 && !canAppendOperand(tokens);
};
// Keep the chosen grade-rate/base-salary basis when reopening an existing formula.
const ensureFormulaHasBasis = (formula) => {
  const normalized = Array.isArray(formula) ? formula : [];
  const isProductionAllowancePassthrough = normalized.length === 1 && normalized[0] === 'PRODUCTION_ALLOWANCE';
  if (isProductionAllowancePassthrough || ['GRADE_RATE','BASE_SALARY'].includes(normalized[0])) return normalized;
  return ['GRADE_RATE', ...normalized];
};

// 계산식 칩 사이사이에 놓이는 삽입 위치 표시. 클릭하면 그 자리가 커서가 되고, 다음 모듈/연산자
// 클릭은 항상 이 위치에 끼워진다. 현재 커서는 굵은 파란 막대로, 나머지는 옅은 클릭 영역으로 보인다.
const FormulaCursorSlot = ({ position, active, onSelect, label }) => (
  <Box
    role="button" tabIndex={0} onKeyDown={activateOnKeyboard} aria-label={`${label} ${position+1}`}
    onClick={() => onSelect(position)}
    sx={{
      width: active ? 3 : 10,
      height: 32,
      mx: 0.375,
      borderRadius: 1,
      flexShrink: 0,
      cursor: 'pointer',
      bgcolor: active ? 'primary.main' : 'transparent',
      transition: 'background-color .12s, width .12s',
      '&:hover': { bgcolor: active ? 'primary.main' : 'action.selected' },
    }}
  />
);

const SalarySystem = ({headerActionsTarget,active=true,onBusyChange} = {}) => {
  const { activeOrgId, activeProfile } = useAuth();
  const isService=activeProfile?.orgType==='SERVICE', availablePayTypes=isService?['GENERAL']:PAY_TYPE_ORDER;
  const pathname=useLocation().pathname,embedded=headerActionsTarget!==undefined;
  const isRouteActive = embedded?active:pathname === '/salary-system';
  const { showNotification } = useAppActions();
  const { languageCode } = useLanguage();
  const t = useCallback((text) => salaryText(text, languageCode), [languageCode]);
  const [grades, setGrades] = useState([]);
  const [factories, setFactories] = useState([]);
  const [factoryId, setFactoryId] = useState(null);
  const [rates, setRates] = useState({});
  const [currencyCode, setCurrencyCode] = useState('VND');
  const [items, setItems] = useState(()=>isService?DEFAULT_ITEMS.filter(row=>row.category!=='INCENTIVE').map(row=>({...row,payTypes:['GENERAL']})):DEFAULT_ITEMS);
  const [selectedId, setSelectedId] = useState('baseSalary');
  // 저장(=버전 확정)할 때마다 그 시점의 항목/단가 스냅샷이 쌓인다. 공정 버전 관리처럼
  // 버전 목록을 훑어보고, 하나를 고르면 그 시점 스냅샷을 읽기 전용으로 볼 수 있다.
  const [versions, setVersions] = useState([]);
  const [versionDialogOpen, setVersionDialogOpen] = useState(false);
  const [versionBoundaries, setVersionBoundaries] = useState({});
  const [savedVersionBoundaries, setSavedVersionBoundaries] = useState({});
  const [versionBusy, setVersionBusy] = useState(false);
  const [versionDefaultMonth, setVersionDefaultMonth] = useState(currentVersionMonth);
  const [saving, setSaving] = useState(false);
  useEffect(()=>{onBusyChange?.(saving||versionBusy);return()=>onBusyChange?.(false);},[saving,versionBusy,onBusyChange]);
  const [scheduleSettingsOpen, setScheduleSettingsOpen] = useState(false);
  const edit = useEditRevision({ scope: `${activeOrgId}:${factoryId}`, url: `/salary-system/revision${buildQueryString({ orgId: activeOrgId, factoryId })}`, enabled: isRouteActive && Boolean(activeOrgId && factoryId), busy: saving || versionBusy });
  const [message, setMessage] = useState(null);
  const [formulaDialogOpen, setFormulaDialogOpen] = useState(false);
  const [employeePreviewOpen, setEmployeePreviewOpen] = useState(false);
  const [formulaDraft, setFormulaDraft] = useState([]);
  // 새 토큰이 끼워질 위치. 항상 이 인덱스 앞에 삽입되고, 삽입 후에는 그 다음 자리로 한 칸 이동한다.
  const [cursorIndex, setCursorIndex] = useState(0);
  const [formulaSettingsDraft, setFormulaSettingsDraft] = useState(DEFAULT_DRAFT);
  const [constantDraft, setConstantDraft] = useState('');
  // 마지막으로 불러오거나(저장을 흉내낸) 저장한 시점의 스냅샷. 현재 상태와 다르면 미저장 변경으로 본다.
  const [savedSnapshot, setSavedSnapshot] = useState(null);

  useEffect(() => {
    if (!activeOrgId) return;
    let cancelled = false;
    requestJSON(`/factories${buildQueryString({ orgId: activeOrgId })}`).then((rows) => {
      if (cancelled) return;
      const nextFactories = Array.isArray(rows) ? rows : [];
      setFactories(nextFactories);
      setFactoryId((current) => nextFactories.some((factory) => Number(factory.id) === Number(current)) ? current : (nextFactories[0]?.id || null));
    }).catch((error) => { if (!cancelled) setMessage({ severity: 'error', text: error?.message || 'Failed to load factories.' }); });
    return () => { cancelled = true; };
  }, [activeOrgId]);

  const loadSequence = useRef(0);
  const loadScope = useRef(null);
  loadScope.current = `${activeOrgId}:${factoryId}`;
  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    const scope = `${activeOrgId}:${factoryId}`;
    if (!activeOrgId || !factoryId) return;
    try {
      const [sets, salarySystem] = await Promise.all([
        requestJSON(`/employee-grades${buildQueryString({ orgId: activeOrgId })}`),
        requestJSON(`/salary-system${buildQueryString({ orgId: activeOrgId, factoryId })}`, { forceRefresh: true }),
      ]);
      if (sequence !== loadSequence.current || scope !== loadScope.current) return null;
      setGrades((Array.isArray(sets) ? sets : []).flatMap((set) => set.grades || []).filter((grade) => grade.isActive));
      const loadedItems = (Array.isArray(salarySystem?.items) && salarySystem.items.length ? salarySystem.items : DEFAULT_ITEMS).filter(row=>!isService||row.category!=='INCENTIVE').map(row=>isService?{...row,payTypes:['GENERAL']}:row).map((row) => row.id === 'incentiveTotal'
        ? { ...row, ...normalizeLocalizedName(row), payTypes: ['OUTPUT'], formula: ['PRODUCTION_ALLOWANCE'], payCycle: 'MONTHLY', paymentMonths: PAYMENT_MONTHS_BY_CYCLE.MONTHLY, capValue: '', required: true }
        : { ...row, ...normalizeLocalizedName(row), paymentMonths: Array.isArray(row.paymentMonths) ? row.paymentMonths : PAYMENT_MONTHS_BY_CYCLE[row.payCycle], capValue: optionalMoney(row.capValue) });
      const next = {};
      (Array.isArray(salarySystem?.rates) ? salarySystem.rates : []).forEach((row) => {
        const key = `${row.payType}:${row.gradeId}`;
        next[key] = { ...next[key], [row.salaryItemCode]: money(row.amount) };
      });
      edit.accept(salarySystem?.editRevision);
      setItems(loadedItems);
      const loadedCurrencyCode = CURRENCY_CODES.includes(salarySystem?.currencyCode) ? salarySystem.currencyCode : 'VND';
      setCurrencyCode(loadedCurrencyCode);
      setVersions(Array.isArray(salarySystem?.versions) ? salarySystem.versions : []);
      setVersionDefaultMonth(salarySystem?.defaultVersionStartMonth || currentVersionMonth());
      setRates(next);
      setSavedSnapshot(salaryStateSignature({ currencyCode: loadedCurrencyCode, items: loadedItems, rates: next }));
      return salarySystem;
    } catch (error) {
      setMessage({ severity: 'error', text: error?.message || t('급여 기준을 불러오지 못했습니다.') });
      return null;
    }
  }, [activeOrgId, factoryId, t, edit.accept]);
  useEffect(() => { load(); }, [load]);

  const isDirty = useMemo(
    () => savedSnapshot !== null && salaryStateSignature({ currencyCode, items, rates }) !== savedSnapshot,
    [currencyCode, items, rates, savedSnapshot]
  );
  useUnsavedChanges(isDirty);

  const selected = items.find((row) => row.id === selectedId) || items[0];
  const adding = formulaSettingsDraft.id == null;
  const isFixedIncentive = formulaSettingsDraft.id === 'incentiveTotal';
  const toggleDraftPayType = payType => {
    if (formulaSettingsDraft.category === 'INCENTIVE') return;
    const current = formulaSettingsDraft.payTypes || [];
    if (current.includes(payType) && current.length === 1) { showNotification(t('선택된 급여 타입이 없습니다.'), 'warning'); return; }
    setFormulaSettingsDraft(previous => ({...previous,payTypes:PAY_TYPE_ORDER.filter(type => type === payType ? !current.includes(type) : current.includes(type))}));
  };
  const changeRate = (itemId, payType, gradeId, value) => {
    const key = payType + ':' + gradeId;
    setRates(previous => ({...previous,[key]:{...previous[key],[itemId]:money(value)}}));
  };
  const reorderItems = ({ source, destination }) => {
    if (!destination || source.droppableId !== destination.droppableId || source.index === destination.index) return;
    const category = source.droppableId.replace('salary-items:', '');
    setItems((rows) => {
      const categoryItems = rows.filter((row) => salaryDisplayGroup(row) === category);
      const [moved] = categoryItems.splice(source.index, 1);
      if (!moved) return rows;
      categoryItems.splice(destination.index, 0, moved);
      let categoryIndex = 0;
      return rows.map((row) => salaryDisplayGroup(row) === category ? categoryItems[categoryIndex++] : row);
    });
  };
  const saveDraft = async () => {
    if (saving || versionBusy || !isDirty || edit.stale || !edit.revision) return;
    setSaving(true);
    try {
      const editableItems = new Map(items.filter((itemRow) => itemRow.id !== 'incentiveTotal').map((itemRow) => [String(itemRow.id), itemRow]));
      const rateRows = Object.entries(rates).flatMap(([key, itemRates]) => {
        const [payType, gradeId] = key.split(':');
        return Object.entries(itemRates || {}).filter(([salaryItemCode]) => editableItems.get(String(salaryItemCode))?.payTypes?.includes(payType)).map(([salaryItemCode, amount]) => ({ payType, gradeId: Number(gradeId), salaryItemCode, amount: Number(String(amount).replace(/,/g, '')) || 0 }));
      });
      await requestJSON(`/salary-system${buildQueryString({ orgId: activeOrgId, factoryId })}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedRevision: edit.revision, createVersion: true, currencyCode, items: items.map((row) => ({ ...row, code: row.code || row.id, capValue: row.capValue === '' || row.capValue == null ? null : Number(String(row.capValue).replace(/,/g, '')) })), rates: rateRows }) });
      emitWorkspaceDataChanged({ topics: [WORKSPACE_DATA_TOPICS.SALARY_SYSTEM_SETTINGS], orgId: activeOrgId, source: 'salary-system-version-create' });
      const saved = await load();
      showNotification(versionSavedMessage(languageCode), 'success');
      openVersionDialog(saved?.versions);
    } catch (error) {
      if (isStaleEditError(error)) { edit.markStale(); return; }
      showNotification(explainUserNotice(error, error?.message || 'Failed to save salary settings.', languageCode), 'error');
    } finally {
      setSaving(false);
    }
  };
  const openVersionDialog = (versionRows = versions) => {
    const sourceVersions = Array.isArray(versionRows) ? versionRows : versions;
    const next = {};
    sourceVersions.forEach((version) => { if (version.versionNumber > 1 && version.effectiveMonth) next[version.id] = version.effectiveMonth; });
    setVersionBoundaries(next);
    setSavedVersionBoundaries(next);
    setVersionDialogOpen(true);
  };
  const selectedFactory = useMemo(
    () => factories.find((factory) => Number(factory.id) === Number(factoryId)) || null,
    [factories, factoryId]
  );
  const managementStartMonth = useMemo(
    () => resolveFactoryManagementStartDateKey(selectedFactory).slice(0, 7),
    [selectedFactory]
  );
  const managedMonths = useMemo(() => versionTimelineMonths(monthRange(managementStartMonth, versionDefaultMonth), versionDefaultMonth, versionBoundaries), [managementStartMonth, versionDefaultMonth, versionBoundaries]);
  const colorByVersionId = useMemo(() => new Map([...versions].sort((a, b) => a.versionNumber - b.versionNumber).map((version, index) => [version.id, VERSION_GRAPH_COLORS[index % VERSION_GRAPH_COLORS.length]])), [versions]);
  const versionForMonth = useCallback(month => applicableMonthVersion(versions, versionBoundaries, month, 1), [versionBoundaries, versions]);
  const assignVersionToMonth = (version, month) => {
    if (versionBusy || saving || edit.stale || version.versionNumber === 1 || month && (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month < managementStartMonth)) return;
    setVersionBoundaries((current) => {
      const next = { ...current, [version.id]: month };
      if (!month) { delete next[version.id]; return next; }
      versions.forEach((other) => {
        if (other.id === version.id || other.versionNumber === 1 || !next[other.id]) return;
        const conflicts = other.versionNumber < version.versionNumber ? next[other.id] > month : next[other.id] < month;
        if (conflicts) delete next[other.id];
      });
      return next;
    });
  };
  const saveVersionBoundaries = async () => {
    if (versionBusy || saving || edit.stale || !edit.revision) return;
    setVersionBusy(true);
    try {
      const response = await requestJSON(`/salary-system/version-boundaries${buildQueryString({ orgId: activeOrgId, factoryId })}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedRevision: edit.revision, boundaries: Object.entries(versionBoundaries).map(([versionId, startMonth]) => ({ versionId: Number(versionId), startMonth })) }) });
      edit.accept(response?.editRevision);
      setVersions(Array.isArray(response?.versions) ? response.versions : versions);
      setSavedVersionBoundaries(versionBoundaries);
      emitWorkspaceDataChanged({ topics: [WORKSPACE_DATA_TOPICS.SALARY_SYSTEM_SETTINGS], orgId: activeOrgId, source: 'salary-system-version-boundaries' });
      setVersionDialogOpen(false);
      showNotification(t('급여 버전 적용 구간을 저장했습니다.'), 'success');
    } catch (error) {
      if (isStaleEditError(error)) { edit.markStale(); return; }
      showNotification(explainUserNotice(error, error?.message || t('급여 버전 적용 구간을 저장하지 못했습니다.'), languageCode), 'error');
    } finally { setVersionBusy(false); }
  };
  const hasVersionBoundaryChanges = JSON.stringify(versionBoundaries) !== JSON.stringify(savedVersionBoundaries);
  const removeItem = () => {
    if (selected.required || isFixedIncentive) return;
    setItems((rows) => rows.filter((row) => row.id !== selected.id));
    setSelectedId('baseSalary');
  };
  const openFormulaDialog = (row = selected) => {
    if (row.id != null) setSelectedId(row.id);
    const initialFormula = ensureFormulaHasBasis(row.formula);
    setFormulaDraft(initialFormula);
    setCursorIndex(initialFormula.length);
    setFormulaSettingsDraft({
      ...row, payTypes: [...(row.payTypes || [])],
      ...(row.category === 'ALLOWANCE' && { allowanceGroup: salaryDisplayGroup(row) === 'ADDITIONAL_ALLOWANCE' ? 'ADDITIONAL' : 'REGULAR' }),
    });
    setConstantDraft('');
    setFormulaDialogOpen(true);
  };
  const changeCategory = group => {
    const category = group === 'ADDITIONAL_ALLOWANCE' ? 'ALLOWANCE' : group;
    const allowanceGroup = category === 'ALLOWANCE' ? (group === 'ALLOWANCE' ? 'REGULAR' : 'ADDITIONAL') : null;
    setFormulaSettingsDraft(previous => ({
      ...previous, category, allowanceGroup,
      payTypes: category === 'INCENTIVE' ? ['OUTPUT'] : previous.category === 'INCENTIVE' ? availablePayTypes : previous.payTypes,
    }));
    if (category === 'BASE' && formulaDraft[0] === 'BASE_SALARY') {
      setFormulaDraft(tokens => ['GRADE_RATE', ...tokens.slice(1)]);
    }
  };
  const isFirstTokenLocked = !isFixedIncentive;
  const minCursorIndex = isFirstTokenLocked ? 1 : 0;
  const resetFormulaDraft = () => {
    const resetFormula = isFirstTokenLocked ? [formulaDraft[0] === 'BASE_SALARY' ? 'BASE_SALARY' : 'GRADE_RATE'] : [];
    setFormulaDraft(resetFormula);
    setCursorIndex(resetFormula.length);
  };
  const insertFormulaToken = (token) => {
    setFormulaDraft((tokens) => [...tokens.slice(0, cursorIndex), token, ...tokens.slice(cursorIndex)]);
    setCursorIndex((index) => index + 1);
  };
  const removeFormulaToken = (index) => {
    setFormulaDraft((tokens) => tokens.filter((_token, tokenIndex) => tokenIndex !== index));
    setCursorIndex((current) => {
      const next = index < current ? current - 1 : current;
      return Math.max(minCursorIndex, next);
    });
  };
  const appendFormulaConstant = () => {
    const normalized = String(constantDraft || '').trim();
    if (!/^\d+(\.\d+)?$/.test(normalized)) return;
    insertFormulaToken(`CONST:${normalized}`);
    setConstantDraft('');
  };
  const saveFormula = () => {
    const names = normalizeLocalizedName(formulaSettingsDraft);
    if (adding) {
      const next = { ...formulaSettingsDraft, ...names, name: names.nameEn, formula: formulaDraft, id: `draft-${Date.now()}` };
      setItems(rows => [...rows, next]);
      setSelectedId(next.id);
      setFormulaDialogOpen(false);
      showNotification(t('급여 항목을 추가했습니다. 저장하면 새 버전으로 등록됩니다.'), 'info');
      return;
    }
    if (isFixedIncentive) {
      setItems(rows=>rows.map(row=>row.id===selected.id?{...row,...names}:row));
      setFormulaDialogOpen(false);
      return;
    }
    const payTypes = formulaSettingsDraft.payTypes || [];
    setRates(previous => Object.fromEntries(Object.entries(previous).map(([key,itemRates]) => {
      if (payTypes.includes(key.split(':')[0])) return [key,itemRates];
      const next = {...itemRates}; delete next[selected.id]; return [key,next];
    })));
    setItems((rows) => rows.map((row) => row.id === selected.id ? { ...row, ...formulaSettingsDraft, ...names, name: names.nameEn, formula: formulaDraft } : row));
    setFormulaDialogOpen(false);
  };

  const calculationFields = (value, onChange) => <>
    {/* 성과급(INCENTIVE) 항목은 서버가 항상 1개월 정산으로 고정한다 - 다른 값을 골라도 저장 시 되돌아간다. */}
    <FormControl fullWidth size="small" disabled={value.category === 'INCENTIVE'}><InputLabel>{t('정산 주기')}</InputLabel><Select label={t('정산 주기')} value={value.payCycle} onChange={(e) => { onChange('payCycle', e.target.value); onChange('paymentMonths', PAYMENT_MONTHS_BY_CYCLE[e.target.value]); }}>
      {Object.entries(PAY_CYCLES).map(([key, label]) => <MenuItem key={key} value={key}>{t(label)}</MenuItem>)}
    </Select></FormControl>
    <FormControl fullWidth size="small" disabled={value.payCycle === 'MONTHLY' || value.category === 'INCENTIVE'} error={(value.paymentMonths || []).length !== PAYMENT_MONTHS_BY_CYCLE[value.payCycle].length}>
      <InputLabel>{t('지급 월')}</InputLabel>
      <Select multiple label={t('지급 월')} value={value.paymentMonths || []} renderValue={(selectedMonths) => value.payCycle === 'MONTHLY' ? t('매월') : selectedMonths.map((month) => `${month}${t('월')}`).join(', ')} onChange={(event) => { const months = event.target.value.map(Number).sort((a, b) => a - b); if (months.length <= PAYMENT_MONTHS_BY_CYCLE[value.payCycle].length) onChange('paymentMonths', months); }}>
        {PAYMENT_MONTHS_BY_CYCLE.MONTHLY.map((month) => <MenuItem key={month} value={month}><Checkbox size="small" checked={(value.paymentMonths || []).includes(month)} /><ListItemText primary={`${month}${t('월')}`} /></MenuItem>)}
      </Select>
      {value.payCycle !== 'MONTHLY' && <FormHelperText>{t(`${PAYMENT_MONTHS_BY_CYCLE[value.payCycle].length}개 월을 선택하세요.`)}</FormHelperText>}
    </FormControl>
    <NumericTextField size="small" label={t('상한값 (선택)')} value={value.capValue || ''} onChange={(e) => onChange('capValue', optionalMoney(e.target.value))} placeholder={t('계산 결과 최대 금액')} inputProps={{ inputMode: 'numeric', style: { textAlign: 'right' } }} InputProps={{ startAdornment: <InputAdornment position="start">{currencySymbol(currencyCode)}</InputAdornment> }} />
  </>;

  const Container=embedded?Box:AppPageContainer;
  const saveAction=(<SaveButton onClick={saveDraft} loading={saving} disabled={!isDirty || edit.stale || !edit.revision || versionBusy}>{t('저장')}</SaveButton>);
  const headerActions=(<>
    <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
      <Button variant="outlined" onClick={() => setEmployeePreviewOpen(true)}>{languageCode === 'ko' ? '직원별 예상 급여' : languageCode === 'vi' ? 'Lương dự kiến theo nhân viên' : 'Employee salary estimate'}</Button>
      <PageSettingsButton label={t('설정')} onClick={() => setScheduleSettingsOpen(true)} />
    </Stack>
{embedded&&factories.length>0&&saveAction}</>);
  return <>{headerActionsTarget&&createPortal(headerActions,headerActionsTarget)}<Container {...(embedded?{sx:{minWidth:0,width:'100%'}}:{title:t('\uAE09\uC5EC \uC124\uC815'),titleActions:headerActions})}><Box sx={{ width: '100%' }}>
    <EmployeeSalaryPreview open={employeePreviewOpen} onClose={() => setEmployeePreviewOpen(false)} orgId={activeOrgId} languageCode={languageCode} />
    <StaleEditNotice stale={edit.stale && isRouteActive} dirty={isDirty || hasVersionBoundaryChanges || formulaDialogOpen} busy={saving || versionBusy} languageCode={languageCode} onRefresh={async () => { const result = await load(); if (result) { setVersionDialogOpen(false); setFormulaDialogOpen(false); setVersionBoundaries({}); setSavedVersionBoundaries({}); } }} />
    {factories.length > 0 && <Stack direction={{ xs: 'column', md: 'row' }} alignItems={{ xs: 'stretch', md: 'center' }} spacing={1} sx={{ mb: 2, borderBottom: 1, borderColor: 'divider' }}>
      <Tabs value={factoryId} onChange={(_event, value) => { setSavedSnapshot(null); setSelectedId('baseSalary'); setFactoryId(value); }} sx={{ flex: 1, minWidth: 0 }}>
        {factories.map((factory) => <Tab key={factory.id} value={factory.id} label={languageCode === 'ko' ? (factory.nameKo || factory.name) : languageCode === 'vi' ? (factory.nameVi || factory.name) : factory.name} />)}
      </Tabs>
      <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ pb: 0.75, flexShrink: 0, justifyContent: 'flex-end' }}>
        <FormControl size="small" sx={{minWidth:100}}><InputLabel>{t('통화')}</InputLabel><Select label={t('통화')} value={currencyCode} onChange={event=>setCurrencyCode(event.target.value)} disabled={saving||versionBusy||edit.stale}>{CURRENCY_CODES.map(code=><MenuItem key={code} value={code}>{code}</MenuItem>)}</Select></FormControl>
        <Button variant="outlined" startIcon={<AddIcon />} disabled={saving || versionBusy || edit.stale || savedSnapshot === null} onClick={() => openFormulaDialog({ ...DEFAULT_DRAFT, allowanceGroup: 'REGULAR', payTypes: availablePayTypes })}>{t('항목 추가')}</Button>
        <Button variant="outlined" startIcon={<HistoryIcon />} onClick={openVersionDialog}>{t('버전 관리')}</Button>
        {!embedded&&saveAction}
      </Stack>
    </Stack>}
    {message && <ActionNotice eventKey={message} severity={message.severity} onClose={() => setMessage(null)} sx={{ mb: 2 }}>{message.text}</ActionNotice>}

    <SalaryRateMatrix payTypes={availablePayTypes} items={items} grades={grades} rates={rates} languageCode={languageCode} currencyCode={currencyCode} t={t} categories={CATEGORIES} unitLabel={row => resolveRateUnitLabel(row, currencyCode, t)} onEdit={openFormulaDialog} onReorder={reorderItems} onChangeRate={changeRate} disabled={saving || versionBusy || edit.stale || savedSnapshot === null} />
    <Dialog open={formulaDialogOpen} onClose={() => setFormulaDialogOpen(false)} fullWidth maxWidth="md"><DialogTitle>{adding ? t('급여 항목 추가') : <>{t('정산 설정')} · {salaryItemName(selected, languageCode)}</>}</DialogTitle><DialogContent dividers>{isFixedIncentive ? <Stack spacing={2}><LocalizedNameFields value={formulaSettingsDraft} languageCode={languageCode} onChange={(field,value)=>setFormulaSettingsDraft(previous=>({...previous,[field]:value}))}/></Stack> : <Stack spacing={2}>
      <LocalizedNameFields value={formulaSettingsDraft} languageCode={languageCode} onChange={(field, value) => setFormulaSettingsDraft(prev => ({ ...prev, [field]: value }))} />
      {(adding || formulaSettingsDraft.category === 'ALLOWANCE') && <FormControl fullWidth size="small">
        <InputLabel id="salary-category">{t('급여 구분')}</InputLabel>
        <Select labelId="salary-category" label={t('급여 구분')} value={salaryDisplayGroup(formulaSettingsDraft)} onChange={event => changeCategory(event.target.value)}>
          {Object.entries(CATEGORIES).filter(([key]) => adding ? !isService || key !== 'INCENTIVE' : ['ALLOWANCE','ADDITIONAL_ALLOWANCE'].includes(key)).map(([key,label]) =>
            <MenuItem key={key} value={key} disabled={key !== 'INCENTIVE' && formulaDraft.includes('PRODUCTION_ST_EXCESS_PERCENT')}>{t(label)}</MenuItem>)}
        </Select>
      </FormControl>}
      <Box><Typography variant="body2" fontWeight={600}>{languageCode === 'ko' ? '적용 대상' : languageCode === 'vi' ? 'Đối tượng áp dụng' : 'Applies to'}</Typography><Stack direction="row" useFlexGap flexWrap="wrap">{availablePayTypes.map(payType=><FormControlLabel key={payType} label={getPayTypeLabel(payType,payType,languageCode)} control={<Checkbox size="small" checked={(formulaSettingsDraft.payTypes||[]).includes(payType)} disabled={formulaSettingsDraft.category==='INCENTIVE'} onChange={()=>toggleDraftPayType(payType)} inputProps={{'aria-label':getPayTypeLabel(payType,payType,languageCode)}}/>}/>)}</Stack></Box>
      <Paper variant="outlined" sx={{ p: 2, minHeight: 80, bgcolor: 'background.default' }}>
        <Stack direction="row" alignItems="center" sx={{ mb: 1.5 }}>
          <FunctionsIcon fontSize="small" color="primary" sx={{ mr: 1 }} />
          <Typography variant="subtitle2" fontWeight={700}>{t('계산식')}</Typography>
          <Tooltip title={t('초기화')}><span style={{ marginLeft: 'auto' }}>
            <IconButton size="small" disabled={formulaDraft.length === (isFirstTokenLocked ? 1 : 0)} onClick={resetFormulaDraft}><RestartAltIcon fontSize="small" /></IconButton>
          </span></Tooltip>
        </Stack>
        <Stack direction="row" spacing={0} useFlexGap flexWrap="wrap" alignItems="center">
          {formulaDraft.length === 0
            ? <Typography color="text.secondary" variant="body2">{t('아래 모듈을 눌러 계산식을 만드세요.')}</Typography>
            : <>
              {minCursorIndex === 0 && <FormulaCursorSlot label={({ko:'삽입 위치',en:'Insertion position',vi:'Vị trí chèn'})[languageCode]||'Insertion position'} position={0} active={cursorIndex === 0} onSelect={setCursorIndex} />}
              {formulaDraft.map((token, index) => {
                const operand = isOperandToken(token);
                const removable = !(index === 0 && isFirstTokenLocked);
                return <React.Fragment key={`${token}-${index}`}>
                  <Chip
                    label={formulaTokenLabel(token, t)}
                    onDelete={removable ? () => removeFormulaToken(index) : undefined}
                    color={operand ? 'primary' : 'default'}
                    variant="outlined"
                    sx={{ fontWeight: operand ? 600 : 700 }}
                  />
                  <FormulaCursorSlot label={({ko:'삽입 위치',en:'Insertion position',vi:'Vị trí chèn'})[languageCode]||'Insertion position'} position={index + 1} active={cursorIndex === index + 1} onSelect={setCursorIndex} />
                </React.Fragment>;
              })}
            </>}
        </Stack>
      </Paper>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '2fr 1fr' }, gap: 2 }}>
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Typography fontWeight={700} sx={{ mb: 1.5 }}>{t('파라미터 모듈')}</Typography>
          <Stack spacing={1.5}>
            {FORMULA_PARAMETER_GROUPS.filter((group) => !group.incentiveOnly || !isService&&formulaSettingsDraft.category === 'INCENTIVE').map((group) => <Box key={group.label}>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>{t(group.label)}</Typography>
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">{group.keys.filter(key=>key!=='BASE_SALARY'||formulaSettingsDraft.category!=='BASE').map((key) => {
                const unit = formulaParameterUnit(FORMULA_PARAMETERS[key], currencyCode);
                const replacesBasis = key === 'GRADE_RATE' || key === 'BASE_SALARY';
                return <Stack key={key} direction="row" spacing={0.25} alignItems="center">
                  <Button size="small" variant="outlined" disabled={replacesBasis ? formulaDraft[0] === key : !canInsertTokenAt(formulaDraft, cursorIndex, key)} onClick={() => replacesBasis ? setFormulaDraft(previous => [key, ...previous.slice(1)]) : insertFormulaToken(key)}>{t(FORMULA_PARAMETERS[key].label)} · {t(unit)}</Button>
                  <Tooltip arrow title={t(FORMULA_PARAMETERS[key].hint || unit)}>
                    <IconButton size="small" aria-label={`${t(FORMULA_PARAMETERS[key].label)} ${t('설명')}`} sx={{ color: 'text.secondary' }}><InfoOutlinedIcon sx={{ fontSize: 17 }} /></IconButton>
                  </Tooltip>
                </Stack>;
              })}</Stack>
            </Box>)}
          </Stack>
        </Paper>
        <Stack spacing={2}>
          <Paper variant="outlined" sx={{ p: 2 }}>
            <Typography fontWeight={700} sx={{ mb: 1 }}>{t('연산자')}</Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1, mb: 1.5 }}>
              {FORMULA_OPERATORS.map((operator) => <Button key={operator} size="small" variant="outlined" disabled={!canInsertTokenAt(formulaDraft, cursorIndex, operator)} onClick={() => insertFormulaToken(operator)}>{operator}</Button>)}
            </Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>{t('숫자 상수')}</Typography>
            <Stack spacing={1}>
              <NumericTextField fullWidth size="small" value={constantDraft} onChange={(e) => setConstantDraft(e.target.value)} placeholder={t('예: 할증률 1.5')} inputProps={{ inputMode: 'decimal' }} />
              <Button fullWidth variant="outlined" disabled={!canInsertTokenAt(formulaDraft, cursorIndex, 'CONST:0') || !/^\d+(\.\d+)?$/.test(String(constantDraft || '').trim())} onClick={appendFormulaConstant}>{t('상수 추가')}</Button>
            </Stack>
          </Paper>
          <Paper variant="outlined" sx={{ p: 2 }}>
            <Stack spacing={1.5}>{calculationFields(formulaSettingsDraft, (field, value) => setFormulaSettingsDraft((prev) => ({ ...prev, [field]: value })))}</Stack>
          </Paper>
        </Stack>
      </Box>
    </Stack>}</DialogContent><DialogActions>{!adding&&!selected.required&&!isFixedIncentive&&<DeleteActionButton color="error" onClick={()=>{removeItem();setFormulaDialogOpen(false);}} sx={{mr:'auto'}} />}<Button variant="contained" onClick={saveFormula} disabled={!hasLocalizedName(formulaSettingsDraft)||(!isFixedIncentive&&(!completeFormula(formulaDraft) || !hasValidPaymentMonths(formulaSettingsDraft)))}>{adding ? t('추가') : languageCode === 'ko' ? '확인' : languageCode === 'vi' ? 'Xác nhận' : 'Confirm'}</Button></DialogActions></Dialog>

    <Dialog open={versionDialogOpen} onClose={versionBusy ? undefined : () => setVersionDialogOpen(false)} fullWidth maxWidth="md"><DialogTitle>{t('급여 설정 버전 관리')}</DialogTitle><DialogContent dividers>
      <MonthVersionBoard versions={versions} months={managedMonths} boundaries={versionBoundaries} versionForMonth={versionForMonth}
        onAssign={assignVersionToMonth} languageCode={languageCode} busy={versionBusy || saving || edit.stale} colors={colorByVersionId}
        isVersionDisabled={version => version.versionNumber === 1}
        getVersionLabel={version => version.confirmedAt + ' · Ver.' + version.versionNumber}
        getVersionMeta={version => String(version.items?.length || 0) + t('개')}
        getVersionSubtitle={version => version.versionNumber === 1 ? (languageCode === 'ko' ? '기본 버전' : languageCode === 'vi' ? 'Phiên bản cơ sở' : 'Base version') : versionBoundaries[version.id] || t('미지정')} />
    </DialogContent><DialogActions><Button onClick={() => setVersionDialogOpen(false)} disabled={versionBusy}>{languageCode === 'ko' ? '닫기' : languageCode === 'vi' ? 'Đóng' : 'Close'}</Button><Button variant="contained" onClick={saveVersionBoundaries} disabled={versionBusy || saving || edit.stale || !edit.revision || !hasVersionBoundaryChanges}>{t('저장')}</Button></DialogActions></Dialog>



    <PayTypeScheduleSettingsDialog open={scheduleSettingsOpen} onClose={() => setScheduleSettingsOpen(false)} orgId={activeOrgId} languageCode={languageCode} showNotification={showNotification} />
  </Box></Container></>;
};

export default SalarySystem;
