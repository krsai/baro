import {accountingAlertText} from '../../constants/accountingAlerts';
import InventoryBalanceAlerts from '../../components/InventoryBalanceAlerts';
import {inventoryBalanceText} from '../../constants/inventoryBalanceAlerts';
import {canShowApprovals,canShowInventoryAlerts} from '../../utils/dashboardAccess.mjs';
import AccountingAlerts from '../../components/AccountingAlerts';
import WorkRequestsCard from '../../components/WorkRequestsCard';
import OperationsReview,{reviewLabel} from '../../components/OperationsReview';
import DashboardAlertsCard from '../../components/DashboardAlertsCard';
import {dashboardAlertText} from '../../constants/dashboardAlerts';
import DashboardWidgets from '../../components/DashboardWidgets';
import DashboardRecipientSettings from '../../components/DashboardRecipientSettings';
import useDocumentVisible from '../../hooks/useDocumentVisible';
import {useRequestScopeContext} from '../../context/RequestScopeContext';
import useAccountingAlertVisibility from '../../hooks/useAccountingAlertVisibility';
import {dashboardRole} from '../../utils/dashboardAccess.mjs';
import ProductionExcessCard from '../../components/ProductionExcessCard';
import {workRequestText} from '../../constants/dashboardWorkRequests';
import ApprovalDashboardCard from '../../components/ApprovalDashboardCard';
import QuantityReviewDrawer from '../../components/QuantityReviewDrawer';
import { ORDER_WORKFLOW_KEYS, getOrderWorkflowLabel } from '../../constants/orderWorkflow.mjs';
import { ui } from '../../theme/ui';
import QueryFeedback from '../../components/QueryFeedback';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import DashboardDocumentDialog from '../../components/DashboardDocumentDialog';


import ShoppingCartIcon from '@mui/icons-material/ShoppingCart';
import StyleIcon from '@mui/icons-material/Style';
import ContentCutIcon from '@mui/icons-material/ContentCut';
import HistoryIcon from '@mui/icons-material/History';
import GroupIcon from '@mui/icons-material/Group';
import DnsIcon from '@mui/icons-material/Dns';
import TuneIcon from '@mui/icons-material/Tune';
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import {
  STATIC_OPTION_GROUPS,
  countStaticOptionItems,
} from '../../constants/staticOptionRegistry';
import { getUiMessage } from '../../constants/uiMessages';
import { useAppActions } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import useWorkspaceRefreshOnEvent from '../../hooks/useWorkspaceRefreshOnEvent';
import { canAccessPath } from '../../utils/accessControl';
import { buildQueryString, requestJSON } from '../../utils/apiClient';
import { buildLocalDateKey as buildDateKey } from '../../utils/dateKey.mjs';
import { formatNumberWithCommas } from '../../utils/numberFormat';
import { fetchOrders } from '../../utils/orderApi';
import { subscribeOrderModificationLockChanged } from '../../utils/orderSyncEvents';
import { WORKSPACE_DATA_TOPICS } from '../../utils/workspaceDataEvents';

const resolveText = (bundle, languageCode) =>
  bundle?.[languageCode] || bundle?.ko || bundle?.en || '';

const DASHBOARD_TEXT = {
  title: {
    ko: '대시보드',
    en: 'Dashboard',
    vi: 'Bảng điều khiển',
  },
  summaryTitle: {
    ko: '핵심 요약',
    en: 'Key Summary',
    vi: 'Tom tat chinh',
  },
  systemSummaryTitle: {
    ko: '시스템 요약',
    en: 'System Summary',
    vi: 'Tom tat he thong',
  },
  quickActionTitle: {
    ko: '빠른 이동',
    en: 'Quick Actions',
    vi: 'Di chuyen nhanh',
  },
  notificationTitle: { ko: '알림', en: 'Notifications', vi: 'Thông báo' },
  notificationDescription: { ko: '확인이 필요한 항목을 모아 보여줍니다.', en: 'Items that need your attention.', vi: 'Các mục cần bạn kiểm tra.' },
  notificationEmpty: { ko: '확인이 필요한 알림이 없습니다.', en: 'You are all caught up.', vi: 'Không có thông báo cần kiểm tra.' },
  widgetSlotTitle: {
    ko: '위젯 슬롯',
    en: 'Widget Slots',
    vi: 'O widget',
  },
  widgetSlotDescription: {
    ko: '요청한 기능을 이 영역에 순차적으로 붙일 수 있습니다.',
    en: 'Requested features can be added into these slots step by step.',
    vi: 'Co the gan cac tinh nang da yeu cau vao day theo tung buoc.',
  },
  live: {
    ko: '실시간',
    en: 'Live',
    vi: 'Truc tiep',
  },
  syncing: {
    ko: '연동 중',
    en: 'Syncing',
    vi: 'Đang đồng bộ',
  },
  pending: {
    ko: '준비중',
    en: 'Pending',
    vi: 'Đang chuẩn bị',
  },
  slotStatus: {
    ko: '준비됨',
    en: 'Ready',
    vi: 'San sang',
  },
  summaryLoadError: {
    ko: '대시보드 요약을 불러오지 못했습니다.',
    en: 'Failed to load dashboard summary.',
    vi: 'Không thể tai tom tat bang dieu khien.',
  },
  systemPolicyLinked: {
    ko: '메뉴 연동',
    en: 'Menu-linked',
    vi: 'Lien ket menu',
  },
};

const ORDER_STATUS_SUMMARY_KEYS = ORDER_WORKFLOW_KEYS;

const EMPTY_SUMMARY = Object.freeze({
  orderCounts: Object.fromEntries(ORDER_WORKFLOW_KEYS.map(key => [key, 0])),
  monthlyAssignedOrderCount: 0,
  monthlyAssignedQuantity: 0,
  materialStockRate: null,
  pendingEmployeeCount: 0,
  missingSalesPriceCustomerCount: 0,
});

const createEmptySummary = () => ({
  orderCounts: { ...EMPTY_SUMMARY.orderCounts },
  monthlyAssignedOrderCount: EMPTY_SUMMARY.monthlyAssignedOrderCount,
  monthlyAssignedQuantity: EMPTY_SUMMARY.monthlyAssignedQuantity,
  materialStockRate: EMPTY_SUMMARY.materialStockRate,
  pendingEmployeeCount: EMPTY_SUMMARY.pendingEmployeeCount,
  missingSalesPriceCustomerCount: EMPTY_SUMMARY.missingSalesPriceCustomerCount,
  missingRecordAlerts: [],
  unassignedOrderCount:0,
});

const EMPTY_SYSTEM_SUMMARY = Object.freeze({
  pendingOnboardingCount: 0,
});

const createEmptySystemSummary = () => ({
  pendingOnboardingCount: EMPTY_SYSTEM_SUMMARY.pendingOnboardingCount,
});

const normalizeDateKey = (value) => {
  const key = String(value || '').trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : '';
};

const getCurrentMonthRange = (baseDate = new Date()) => {
  const anchor = baseDate instanceof Date ? new Date(baseDate) : new Date();
  anchor.setHours(0, 0, 0, 0);
  const startDate = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const endDate = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  return {
    startKey: buildDateKey(startDate),
    endKey: buildDateKey(endDate),
  };
};

const resolveAssignmentRangeKeys = (assignment) => {
  const schedule = (assignment?.assignmentCtSnapshot ?? assignment?.ctSnapshot)?.schedule;
  const startKey =
    normalizeDateKey(assignment?.startDateKey) ||
    normalizeDateKey(schedule?.startDateKey);
  const endKey =
    normalizeDateKey(assignment?.endDateKey) ||
    normalizeDateKey(schedule?.endDateKey) ||
    startKey;
  if (!startKey) return null;
  return {
    startKey,
    endKey: endKey || startKey,
  };
};

const isOverlappingDateRange = (range, monthRange) => {
  if (!range?.startKey || !range?.endKey || !monthRange?.startKey || !monthRange?.endKey) {
    return false;
  }
  return range.startKey <= monthRange.endKey && range.endKey >= monthRange.startKey;
};

const resolveAssignmentOrderKey = (assignment) => {
  const workOrderId = Number(assignment?.workOrderId);
  return Number.isInteger(workOrderId) && workOrderId > 0 ? String(workOrderId) : '';
};

const formatInteger = (value) =>
  formatNumberWithCommas(value, {
    fallback: '0',
    maximumFractionDigits: 0,
  });

const COUNT_VALUE_SUFFIX = {
  order: {
    ko: '건',
    en: ' orders',
    vi: ' don',
  },
  quantity: {
    ko: '개',
    en: ' pcs',
    vi: ' cai',
  },
};

const resolveCountSuffix = (type, languageCode) =>
  COUNT_VALUE_SUFFIX[type]?.[languageCode] ||
  COUNT_VALUE_SUFFIX[type]?.ko ||
  '';

const formatCountValue = (value, loading, type, languageCode) => {
  if (loading) return '...';
  return `${formatInteger(Math.max(0, Number(value) || 0))}${resolveCountSuffix(
    type,
    languageCode
  )}`;
};

const formatPercentValue = (value, loading, pendingValue = '--%') => {
  if (loading) return '...';
  if (value === '' || value === null || value === undefined) return pendingValue;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return pendingValue;
  return `${formatInteger(parsed)}%`;
};

const formatPlainValue = (value, loading) => {
  if (loading) return '...';
  return formatInteger(Math.max(0, Number(value) || 0));
};

const SUMMARY_CARD_SX = {
  p: 1.5,
  borderRadius: 1,
  borderColor: 'divider',
  bgcolor: ui.color.surface,
  boxShadow: ui.shadow,
  minHeight: 150,
};

const SUMMARY_TITLE_SX = {
  fontSize: 'var(--ui-body-font-size)',
  lineHeight: 1.35,
  fontWeight: 700,
};

const SUMMARY_BADGE_SX = {
  height: 22,
  borderRadius: '11px',
  fontSize: 'var(--ui-caption-font-size)',
  fontWeight: 500,
  '& .MuiChip-label': {
    px: 0.85,
  },
};

const SUMMARY_LABEL_SX = {
  fontSize: 'var(--ui-body-font-size)',
  lineHeight: 1.45,
};

const SUMMARY_VALUE_SX = {
  fontSize: 'var(--ui-body-font-size)',
  lineHeight: 1.45,
  fontWeight: 600,
  fontVariantNumeric: 'tabular-nums',
  color: 'text.primary',
};

const SUMMARY_DESCRIPTION_SX = {
  display: 'block',
  mt: 0.75,
  fontSize: 'var(--ui-caption-font-size)',
  lineHeight: 1.45,
};

const buildSummaryData = ({ orders, assignments }) => {
  const summary = createEmptySummary();

  (Array.isArray(orders) ? orders : []).forEach((order) => {
    if(order.hasAssignments===false&&order.workflowStatus==='RECEIVED')summary.unassignedOrderCount++;
    for (const assignment of order.productionAssignments || []) {
      if (!assignment.missingRecordProcesses?.length) continue;
      summary.missingRecordAlerts.push({
        id: assignment.id, orderNo: order.orderNumber, styleName: assignment.style,
        factoryName: assignment.factory, plannedQuantity: assignment.plannedQuantity,
        processes: assignment.missingRecordProcesses,
      });
    }
    const statusKey = String(order?.workflowStatus || '').trim().toUpperCase();
    if (!(statusKey in summary.orderCounts)) return;
    summary.orderCounts[statusKey] += 1;
  });

  const monthRange = getCurrentMonthRange();
  const assignedOrderKeySet = new Set();

  (Array.isArray(assignments) ? assignments : []).forEach((assignment) => {
    if (assignment?.isCompleted) return;
    const range = resolveAssignmentRangeKeys(assignment);
    if (!isOverlappingDateRange(range, monthRange)) return;

    const quantity = Math.max(0, Number(assignment?.quantity) || 0);
    if (quantity <= 0) return;

    summary.monthlyAssignedQuantity += quantity;

    const orderKey = resolveAssignmentOrderKey(assignment);
    if (orderKey) {
      assignedOrderKeySet.add(orderKey);
    }
  });

  summary.monthlyAssignedOrderCount = assignedOrderKeySet.size;
  return summary;
};

const buildSummaryCards = ({ languageCode, summaryData, summaryLoading }) => [
  {
    key: 'order-status',
    title: {
      ko: '주문 현황',
      en: 'Order Status',
      vi: 'Tinh trang don hang',
    },
    description: {
      ko: '실제 주문 상태 기준으로 집계됩니다.',
      en: 'Counts are based on the current real order status.',
      vi: 'So lieu duoc tinh theo trang thai don hang thuc te.',
    },
    statusItems: ORDER_STATUS_SUMMARY_KEYS.map((statusKey) => ({
      key: statusKey,
      label: {
        ko: getOrderWorkflowLabel(statusKey, 'ko'),
        en: getOrderWorkflowLabel(statusKey, 'en'),
        vi: getOrderWorkflowLabel(statusKey, 'vi'),
      },
      value: formatCountValue(
        summaryData?.orderCounts?.[statusKey],
        summaryLoading,
        'order',
        languageCode
      ),
    })),
    badge: resolveText(
      summaryLoading ? DASHBOARD_TEXT.syncing : DASHBOARD_TEXT.live,
      languageCode
    ),
  },
  {
    key: 'monthly-production-plan',
    title: {
      ko: '이번달 제작 예정',
      en: 'This Month Plan',
      vi: 'Ke hoach thang nay',
    },
    description: {
      ko: '이번 달 일정이 걸린 미완료 배정 기준입니다.',
      en: 'Based on incomplete assignments scheduled in this month.',
      vi: 'Duoc tinh theo cac phan cong chua hoan tat trong thang nay.',
    },
    statusItems: [
      {
        key: 'assigned-orders',
        label: {
          ko: '배정 주문 수',
          en: 'Assigned Orders',
          vi: 'So don da phan cong',
        },
        value: formatCountValue(
          summaryData?.monthlyAssignedOrderCount,
          summaryLoading,
          'order',
          languageCode
        ),
      },
      {
        key: 'assigned-quantity',
        label: {
          ko: '배정 수량',
          en: 'Assigned Quantity',
          vi: 'Số lượng da phan cong',
        },
        value: formatCountValue(
          summaryData?.monthlyAssignedQuantity,
          summaryLoading,
          'quantity',
          languageCode
        ),
      },
    ],
    badge: resolveText(
      summaryLoading ? DASHBOARD_TEXT.syncing : DASHBOARD_TEXT.live,
      languageCode
    ),
  },
  {
    key: 'material-stock-rate',
    title: {
      ko: '원부자재 재고율',
      en: 'Material Stock Rate',
      vi: 'Ty le ton kho nguyen lieu',
    },
    description: {
      ko: '재고 관리와 BOM 연동 완료 후 실제 재고율로 계산할 예정입니다.',
      en: 'This will use real inventory and BOM data after that flow is completed.',
      vi: 'Se tinh theo ton kho va BOM thuc te sau khi tinh nang do hoan tat.',
    },
    value: formatPercentValue(summaryData?.materialStockRate, summaryLoading),
    badge: resolveText(DASHBOARD_TEXT.pending, languageCode),
  },
];

const buildSystemSummaryCards = ({ languageCode, summaryLoading, systemSummaryData }) => [
  {
    key: 'system-access-policy',
    title: {
      ko: '접근 권한',
      en: 'Access Policy',
      vi: 'Chính sách truy cap',
    },
    description: {
      ko: '현재 메뉴 구조에 연결된 역할별 접근 권한을 관리합니다.',
      en: 'Manage role-based access linked to the current menu structure.',
      vi: 'Quản lý quyen truy cap theo vai tro duoc lien ket voi cau truc menu hien tai.',
    },
    value: resolveText(DASHBOARD_TEXT.systemPolicyLinked, languageCode),
    badge: resolveText(DASHBOARD_TEXT.slotStatus, languageCode),
  },
  {
    key: 'system-onboarding',
    title: {
      ko: '가입 승인',
      en: 'Onboarding Approval',
      vi: 'Duyet dang ky',
    },
    description: {
      ko: '대기 중인 조직 가입 요청을 검토하고 승인합니다.',
      en: 'Review and approve pending organization onboarding requests.',
      vi: 'Xem xet va phe duyet cac yeu cau dang ky to chuc dang cho xu ly.',
    },
    statusItems: [
      {
        key: 'pending-onboarding-count',
        label: {
          ko: '대기 요청',
          en: 'Pending Requests',
          vi: 'Yeu cau cho duyet',
        },
        value: formatPlainValue(systemSummaryData?.pendingOnboardingCount, summaryLoading),
      },
    ],
    badge: resolveText(summaryLoading ? DASHBOARD_TEXT.syncing : DASHBOARD_TEXT.live, languageCode),
  },
  {
    key: 'system-static-options',
    title: {
      ko: '정적 사전',
      en: 'Static Dictionary',
      vi: 'Tu dien tinh',
    },
    description: {
      ko: '앱 전반에서 쓰는 정적 코드와 별칭 사전을 확인합니다.',
      en: 'Review the static codes and aliases used across the app.',
      vi: 'Kiểm tra cac ma tinh va alias duoc su dung trong toan bo ung dung.',
    },
    statusItems: [
      {
        key: 'static-option-group-count',
        label: {
          ko: '그룹 수',
          en: 'Groups',
          vi: 'So nhom',
        },
        value: formatPlainValue(STATIC_OPTION_GROUPS.length, false),
      },
      {
        key: 'static-option-item-count',
        label: {
          ko: '항목 수',
          en: 'Items',
          vi: 'So muc',
        },
        value: formatPlainValue(countStaticOptionItems(), false),
      },
    ],
    badge: resolveText(DASHBOARD_TEXT.slotStatus, languageCode),
  },
];

const buildQuickActions = (languageCode, isSystemProfile) =>
  isSystemProfile
    ? [
        {
          path: '/system-setting/access-policy',
          label: getUiMessage('menu.accessPolicy', 'Access Policy', languageCode),
          icon: <TuneIcon fontSize="small" />,
        },
        {
          path: '/system-onboarding',
          label: getUiMessage('menu.onboardingApproval', 'Onboarding Approval', languageCode),
          icon: <GroupIcon fontSize="small" />,
        },
        {
          path: '/system-setting/static-options',
          label: getUiMessage('menu.staticOptions', 'Static Dictionary', languageCode),
          icon: <DnsIcon fontSize="small" />,
        },
      ]
    : [
        {
          path: '/order',
          label: getUiMessage('menu.order', '주문', languageCode),
          icon: <ShoppingCartIcon fontSize="small" />,
        },
        {
          path: '/style',
          label: getUiMessage('menu.style', '스타일', languageCode),
          icon: <StyleIcon fontSize="small" />,
        },
        {
          path: '/assignment',
          label: getUiMessage('menu.assignment', '배정', languageCode),
          icon: <ContentCutIcon fontSize="small" />,
        },
        {
          path: '/work-history',
          label: getUiMessage('menu.workHistory', '기록', languageCode),
          icon: <HistoryIcon fontSize="small" />,
        },
      ];

const buildNotificationItems = ({ languageCode, isSystemProfile, summaryData, systemSummaryData }) => {
  const candidates = isSystemProfile
    ? [{ key: 'onboarding', count: systemSummaryData?.pendingOnboardingCount, path: '/system-onboarding', label: { ko: '가입 승인 대기', en: 'Pending onboarding requests', vi: 'Yêu cầu đăng ký chờ duyệt' } }]
    : [
        { key:'unassigned',count:summaryData?.unassignedOrderCount,path:'/order',label:{ko:'미배정 주문',en:'Orders without assignments',vi:'Đơn hàng chưa phân công'} },
        { key: 'employees', count: summaryData?.pendingEmployeeCount, path: '/employee', label: { ko: '승인 대기 직원', en: 'Employees awaiting approval', vi: 'Nhân viên chờ phê duyệt' } },
        { key: 'sales-prices', count: summaryData?.missingSalesPriceCustomerCount, path: '/customer', label: { ko: '판매단가 미설정 고객사', en: 'Customers missing sales prices', vi: 'Khách hàng chưa có đơn giá bán' } },
        ...(summaryData?.missingRecordAlerts || []).map(alert => ({
          key: `missing-record:${alert.id}`, count: alert.processes.length, path: '/assignment', recordAlert: alert,
          label: {
            ko: `작업 기록 누락 의심 · ${alert.orderNo} · ${alert.styleName}`,
            en: `Possible missing work records · ${alert.orderNo} · ${alert.styleName}`,
            vi: `Nghi thiếu nhật ký công việc · ${alert.orderNo} · ${alert.styleName}`,
          },
        })),
      ];
  return candidates
    .filter((item) => Number(item.count) > 0)
    .map((item) => ({ ...item, countLabel: languageCode === 'ko' ? `${item.count}건` : String(item.count) }));
};

const WorkspaceDashboard = ({reviewInbox}) => {
  const { languageCode } = useLanguage();
  const { navigateToPath, showNotification } = useAppActions();
  const {
    user,
    isAuthenticated,
    devBypass,
    devProfile,
    accessProfile,
    activeOrgId,
    activeOrgRole,
    activeProfile,
  } = useAuth();
  const [queryError, setQueryError] = useState(false);
 const [noticeQueryErrorCause,setNoticeQueryErrorCause]=useState(null);
  const [queryRetry, setQueryRetry] = useState(0);
  const [summaryData, setSummaryData] = useState(() => createEmptySummary());
  const [systemSummaryData, setSystemSummaryData] = useState(() =>
    createEmptySystemSummary()
  );
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [recordAlert, setRecordAlert] = useState(null);
  const [notificationDocument,setNotificationDocument]=useState(null);
  const summaryScope = React.useRef(null);
  const isService = activeProfile?.orgType === 'SERVICE';
  const isSystemProfile = activeProfile?.entryType === 'SYSTEM';

  const authState = useMemo(
    () => ({
      isAuthenticated,
      devBypass,
      devProfile,
      accessProfile,
      activeOrgId,
      activeOrgRole,
      activeProfile,
    }),
    [accessProfile, activeOrgId, activeOrgRole, activeProfile, devBypass, devProfile, isAuthenticated]
  );
  const canViewEmployee = canAccessPath('/employee', authState);
  const canViewCustomer = canAccessPath('/customer', authState);

  const alertVisibility=useAccountingAlertVisibility({...authState,activeOrgId});
  const {active}=useRequestScopeContext();
  const documentVisible=useDocumentVisible();
  const activeView=active&&documentVisible;
  const loadSummaryData = useCallback(
    async ({ forceRefresh = false, cancelledRef = null } = {}) => {
      if (cancelledRef?.current) return;
      const attempt = {};
      if (cancelledRef) cancelledRef.latest = attempt;
      const isCurrent = () => !cancelledRef || (!cancelledRef.current && cancelledRef.latest === attempt);
      const reportFailure = error => {
        if (!isCurrent() || error?.name === 'AbortError' || error?.details?.reason === 'workspace_context_changed') return;
        setNoticeQueryErrorCause(error);
        setQueryError(true);
        return false;
      };
      if (isSystemProfile) {
        if (isCurrent()) {
          setSummaryLoading(true);
          (setNoticeQueryErrorCause(null), setQueryError(false));
        }

        try {
          const data = await requestJSON('/system/onboarding-requests', {
            forceRefresh,
            skipGlobalLoading: true,
          });
          const pendingOnboardingCount = Array.isArray(data?.pendingCompanyRequests)
            ? data.pendingCompanyRequests.length
            : 0;
          if (isCurrent()) {
            setSystemSummaryData({
              pendingOnboardingCount,
            });
          }
        } catch (error) {
          return reportFailure(error);
        } finally {
          if (isCurrent()) {
            setSummaryLoading(false);
          }
        }
        return;
      }

      if (!activeOrgId) {
        if (isCurrent()) {
          setSummaryData(createEmptySummary());
          (setNoticeQueryErrorCause(null), setQueryError(false));
          setSummaryLoading(false);
        }
        return;
      }

      if (isCurrent()) {
        setSummaryLoading(true);
          (setNoticeQueryErrorCause(null), setQueryError(false));
      }

      try {
        const boardQuery = buildQueryString({
          orgId: activeOrgId,
          includeCards: 0,
        });
        const [orders, boardState, memberships, customers] = await Promise.all([
          canAccessPath('/order',authState)?fetchOrders({ orgId: activeOrgId, forceRefresh, projection:'dashboard' }):[],
          !reviewInbox&&canAccessPath('/assignment',authState)?requestJSON('/assignment-board-view' + boardQuery, {
            forceRefresh,
            skipGlobalLoading: true,
          }):{assignments:[]},
          canViewEmployee ? requestJSON(`/org-memberships${buildQueryString({ status: 'PENDING', orgId: activeOrgId })}`, { forceRefresh, skipGlobalLoading: true }) : [],
          canViewCustomer ? requestJSON(`/customers${buildQueryString({ orgId: activeOrgId })}`, { forceRefresh, skipGlobalLoading: true }) : [],
        ]);
        if (isCurrent()) {
          const nextSummary = buildSummaryData({
              orders,
              assignments: Array.isArray(boardState?.assignments)
                ? boardState.assignments
                : [],
            });
          nextSummary.pendingEmployeeCount = Array.isArray(memberships) ? memberships.filter((item) => String(item?.status || '').toUpperCase() === 'PENDING').length : 0;
          nextSummary.missingSalesPriceCustomerCount = Array.isArray(customers) ? customers.filter((customer) => Number(customer?.missingSalesPriceStyleCount) > 0).length : 0;
          setSummaryData(nextSummary);
        }
      } catch (error) {
        return reportFailure(error);
      } finally {
        if (isCurrent()) {
          setSummaryLoading(false);
        }
      }
    },
    [activeOrgId, canViewCustomer, canViewEmployee, isSystemProfile, authState, reviewInbox]
  );

  useEffect(() => {
    if (!activeView || isService) {
      setQueryError(false);
      setNoticeQueryErrorCause(null);
      return;
    }
    const cancelledRef = { current: false };
    const previousScope = summaryScope.current;
    summaryScope.current = cancelledRef;
    void loadSummaryData({ cancelledRef, forceRefresh: queryRetry > 0 || Boolean(previousScope) });
    return () => {
      cancelledRef.current = true;
    };
  }, [loadSummaryData,isService,activeView,queryRetry]);

  useWorkspaceRefreshOnEvent({
    orgId: isService ? null : activeOrgId,
    topics: [WORKSPACE_DATA_TOPICS.ORDERS, WORKSPACE_DATA_TOPICS.ASSIGNMENT_BOARD, WORKSPACE_DATA_TOPICS.PAYROLL_SOURCES],
    isActive: activeView && !isSystemProfile,
    onRefresh: () => loadSummaryData({ forceRefresh: true, cancelledRef: summaryScope.current }),
  });

  useEffect(() => {
    if (!activeView || !activeOrgId || isSystemProfile || isService) return undefined;
    return subscribeOrderModificationLockChanged((detail) => {
      const eventOrgId = Number(detail?.orgId);
      const currentOrgId = Number(activeOrgId);
      if (
        Number.isFinite(eventOrgId) &&
        eventOrgId > 0 &&
        Number.isFinite(currentOrgId) &&
        currentOrgId > 0 &&
        eventOrgId !== currentOrgId
      ) {
        return;
      }
      void loadSummaryData({ forceRefresh: true, cancelledRef: summaryScope.current });
    });
  }, [activeView, activeOrgId, isSystemProfile, isService, loadSummaryData]);

  const notificationItems = useMemo(
    () => isService ? [] : buildNotificationItems({ languageCode, isSystemProfile, summaryData, systemSummaryData }).filter((item) => canAccessPath(item.path, authState)),
    [authState, isService, isSystemProfile, languageCode, summaryData, systemSummaryData]
  );

  const a=dashboardAlertText[languageCode]||dashboardAlertText.en;
  const showInventoryAlerts=!isSystemProfile&&canShowInventoryAlerts(authState);
  const showProduction=!isService&&canAccessPath('/work-history',authState);
  const [companyWidget,setCompanyWidget]=useState(null);
  const canManageRecipients=!isSystemProfile&&dashboardRole(authState)==='ADMIN';
  const financeAlerts=!isSystemProfile&&alertVisibility.show;
  const reviewWidget=(id,label,content)=>({id,label,review:true,policyId:'suspected-errors',content:<DashboardAlertsCard languageCode={languageCode} title={label} text={a} items={[]}>{content}</DashboardAlertsCard>});
  const widgets=[
    {id:'notifications',label:a.notifications,content:<DashboardAlertsCard languageCode={languageCode} title={a.notifications} text={a} items={isSystemProfile?notificationItems.map(item=>({...item,text:resolveText(item.label,languageCode)})):[]} onSelect={item=>navigateToPath(item.path)}/>},
    ...(canManageRecipients?[
      reviewWidget('operations-review',reviewLabel(languageCode),<OperationsReview key={activeOrgId+':'+activeProfile?.employeeId} orgId={activeOrgId} languageCode={languageCode} onNavigate={navigateToPath}/>),
      ...[
        ...(financeAlerts?['RETIRED_EMPLOYEE','DIRECTION','PARTNER_INDUSTRY','PARTNER_HANDLED_ITEM','PARTNER_HANDLED_SETTINGS']:[]),
        ...(alertVisibility.showUncoded?['UNCODED_LEDGER','EXPENSE_PAYMENT_DIFFERENCE']:[]),
      ].map(kind=>reviewWidget('accounting-'+kind,(accountingAlertText[languageCode]||accountingAlertText.en)[kind],<AccountingAlerts key={activeOrgId+':'+kind} orgId={activeOrgId} languageCode={languageCode} onNavigate={navigateToPath} alertKinds={kind}/>)),
      ...(showInventoryAlerts?[reviewWidget('negative-stock',(inventoryBalanceText[languageCode]||inventoryBalanceText.en).title,<InventoryBalanceAlerts key={activeOrgId} orgId={activeOrgId} languageCode={languageCode} onNavigate={navigateToPath} canOpenHistory={canAccessPath('/inventory/movements',authState)}/>)]:[]),
      ...(showProduction?[reviewWidget('production-excess',a.excess,<ProductionExcessCard embedded key={activeOrgId} orgId={activeOrgId} languageCode={languageCode} onNavigate={navigateToPath} canOpenExpense={canAccessPath('/outsourcing-record',authState)}/>)]:[]),
      ...(!isService?['unassigned','employees','sales-prices','missing-records'].map(id=>{
        const label={unassigned:a.unassigned,employees:a.employees,'sales-prices':a.prices,'missing-records':a.missing}[id];
        const items=notificationItems.filter(item=>id==='missing-records'?Boolean(item.recordAlert):item.key===id).map(item=>({...item,text:resolveText(item.label,languageCode)}));
        return {...reviewWidget(id,label),content:<DashboardAlertsCard languageCode={languageCode} title={label} text={a} loading={summaryLoading} items={items} onSelect={item=>item.recordAlert?setRecordAlert(item.recordAlert):setNotificationDocument(item)}/>};
      }):[]),
    ]:[]),
    ...(!isSystemProfile?[{id:'work-requests',label:reviewInbox?(workRequestText[languageCode]||workRequestText.en).title:getUiMessage('menu.reviewInbox','Review inbox',languageCode),newDefault:true,content:<WorkRequestsCard inboxTitle={getUiMessage('menu.reviewInbox','Review inbox',languageCode)} onOpenInbox={reviewInbox?undefined:()=>navigateToPath('/review-inbox')} key={activeOrgId+':'+activeProfile?.employeeId} orgId={activeOrgId} languageCode={languageCode}/>}]:[]),
    ...(!isSystemProfile&&canShowApprovals(authState)?[{id:'approvals',label:({ko:'결재 현황',en:'Approvals',vi:'Phê duyệt'})[languageCode]||'Approvals',content:<ApprovalDashboardCard orgId={activeOrgId} role={activeProfile?.orgRole} languageCode={languageCode} onNavigate={navigateToPath}/>}]:[]),
  ];
  return (
    <DashboardWidgets reviewInbox={reviewInbox} reviewTitle={getUiMessage('menu.reviewInbox','Review inbox',languageCode)} onOpenReviews={()=>navigateToPath('/review-inbox')} canManageWidgetSettings={canManageRecipients} onWidgetSettings={widget=>setCompanyWidget({...widget,orgId:activeOrgId})} title={resolveText(DASHBOARD_TEXT.title, languageCode)} widgets={widgets} companyId={activeOrgId} userId={user?.id||activeProfile?.employeeId} languageCode={languageCode} onSaved={message=>showNotification(message,'success')}>
      {canManageRecipients&&companyWidget?.orgId===activeOrgId&&<DashboardRecipientSettings key={activeOrgId} orgId={activeOrgId} widget={companyWidget} languageCode={languageCode} onClose={()=>setCompanyWidget(null)}/>}
      {notificationDocument&&<React.Suspense fallback={null}><DashboardDocumentDialog key={activeOrgId} row={notificationDocument} languageCode={languageCode} onClose={()=>setNotificationDocument(null)} onNavigate={navigateToPath}/></React.Suspense>}
      <QueryFeedback errorCause={noticeQueryErrorCause} error={activeView&&queryError&&!summaryLoading} onRetry={() => setQueryRetry(value => value + 1)} />
      {recordAlert && <QuantityReviewDrawer externalId={recordAlert.id} orgId={activeOrgId} languageCode={languageCode}
        headerOrderNo={recordAlert.orderNo} headerStyleLabel={recordAlert.styleName} headerQuantity={recordAlert.plannedQuantity}
        onClose={() => setRecordAlert(null)} />}
    </DashboardWidgets>
  );
};

export default function CompanyDashboard({reviewInbox=false}){
  const auth=useAuth(), profile=auth.activeProfile;
  const scope=JSON.stringify([auth.activeOrgId, auth.user?.id, profile?.employeeId, profile?.entryType, profile?.orgType, dashboardRole(auth)]);
  return <WorkspaceDashboard key={scope} reviewInbox={reviewInbox}/>;
}
