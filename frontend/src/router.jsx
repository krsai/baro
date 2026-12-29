import React from 'react';
import { createBrowserRouter, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import GlobalLoadingOverlay from './components/GlobalLoadingOverlay';
import { canAccessPath, resolveFirstAccessiblePath } from './utils/accessControl';
import { readPersonalPreferences } from './utils/personalPreferences';
import Login from './pages/Auth/Login';
import SubscriptionRequired from './pages/Auth/SubscriptionRequired';

// A failed chunk reaches the existing error boundary; never discard open drafts by reloading.
const lazyImportWithRetry = (importer) => React.lazy(importer);

const SystemAiQueue = lazyImportWithRetry(() => import('./pages/App/system/SystemAiQueue'));
const SystemLocalAi = lazyImportWithRetry(() => import('./pages/App/system/SystemLocalAi'));
const SystemShippingLocations = lazyImportWithRetry(() => import('./pages/App/system/SystemShippingLocations'));
const ShippingRequests = lazyImportWithRetry(() => import('./pages/App/ShippingRequests'));
const FreightJobs = lazyImportWithRetry(() => import('./pages/App/FreightJobs'));

const MainLayout = lazyImportWithRetry(() => import('./layouts/MainLayout'));
const BrandSewingWorkspace = lazyImportWithRetry(() => import('./pages/App/BrandSewingWorkspace'));
const LogisticsStatusBoard = lazyImportWithRetry(() => import('./pages/App/LogisticsStatusBoard'));
function SewingBrandPage({mode,children}){const {activeOrgType}=useAuth();if(activeOrgType==='SERVICE'&&mode==='progress')return <LogisticsStatusBoard/>;return activeOrgType==='BRAND'&&mode!=='styles'?<BrandSewingWorkspace mode={mode}/>:children;}
const FreightWorkspace = lazyImportWithRetry(() => import('./pages/App/FreightWorkspace'));
const AccountOverview = lazyImportWithRetry(() => import('./pages/App/AccountOverview'));
const BankLedgerEntry = lazyImportWithRetry(() => import('./pages/App/BankLedgerEntry'));
const BankLedger = lazyImportWithRetry(() => import('./pages/App/BankLedger'));
const SignUp = lazyImportWithRetry(() => import('./pages/Auth/SignUp'));
const Organization = lazyImportWithRetry(() => import('./pages/App/Organization'));
const Employee = lazyImportWithRetry(() => import('./pages/App/Employee'));
const Permission = lazyImportWithRetry(() => import('./pages/App/Permission'));
const Holiday = lazyImportWithRetry(() => import('./pages/App/Holiday'));
const SystemBoard = lazyImportWithRetry(() => import('./pages/App/system/systemBoard'));
const StaticOptionBoard = lazyImportWithRetry(() => import('./pages/App/system/StaticOptionBoard'));
const SystemTextAcronyms = lazyImportWithRetry(() => import('./pages/App/system/SystemTextAcronyms'));
const SystemEntities = lazyImportWithRetry(() => import('./pages/App/system/SystemEntities'));
const AccessPolicyBoard = lazyImportWithRetry(() => import('./pages/App/system/AccessPolicyBoard'));
const OnboardingBoard = lazyImportWithRetry(() => import('./pages/App/system/OnboardingBoard'));
const TradePartners = lazyImportWithRetry(() => import('./pages/App/TradePartners'));
const CustomerDetail = lazyImportWithRetry(() => import('./pages/App/customer/CustomerDetail'));
const CustomerPricingBoard = lazyImportWithRetry(() => import('./pages/App/customer/CustomerPricingBoard'));
const FreightQuotations = lazyImportWithRetry(() => import('./pages/App/FreightQuotations'));
const Style = lazyImportWithRetry(() => import('./pages/App/Style'));
const StyleBoard = lazyImportWithRetry(() => import('./pages/App/style/StyleBoard'));
const StyleDetail = lazyImportWithRetry(() => import('./pages/App/style/StyleDetail'));
const StReview = lazyImportWithRetry(() => import('./pages/App/StReview'));
const OrderShipmentHistory = lazyImportWithRetry(() => import('./pages/App/OrderShipmentHistory'));
const OrderShipments = lazyImportWithRetry(() => import('./pages/App/OrderShipments'));
const ShipmentReview = lazyImportWithRetry(() => import('./pages/App/ShipmentReview'));
const QcReview = lazyImportWithRetry(() => import('./pages/App/QcReview'));
const Assign = lazyImportWithRetry(() => import('./pages/App/Assign'));
const AssignDetail = lazyImportWithRetry(() => import('./pages/App/assign/AssignDetail'));
const Work = lazyImportWithRetry(() => import('./pages/App/Work'));
const Attendance = lazyImportWithRetry(() => import('./pages/App/Attendance'));
const MyApprovals = lazyImportWithRetry(() => import('./pages/App/MyApprovals'));
const WorkTimeRequests = lazyImportWithRetry(() => import('./pages/App/WorkTimeRequests'));
const AttendanceEntry = lazyImportWithRetry(() => import('./pages/App/attendance/AttendanceEntry'));
const WorkEntry = lazyImportWithRetry(() => import('./pages/App/work/WorkEntry'));
const OutsourcingRecordList = lazyImportWithRetry(() => import('./pages/App/OutsourcingRecordList'));
const Payroll = lazyImportWithRetry(() => import('./pages/App/Payroll'));
const PayrollEntry = lazyImportWithRetry(() => import('./pages/App/payroll/PayrollEntry'));
const RevenueAnalysis = lazyImportWithRetry(() => import('./pages/App/RevenueAnalysis'));
const CustomerProductionReport = lazyImportWithRetry(() => import('./pages/App/CustomerProductionReport'));
const TransactionRequestEntry = lazyImportWithRetry(() => import('./pages/App/TransactionRequestEntry'));
const ApplicationSettings = lazyImportWithRetry(() => import('./pages/App/ApplicationSettings'));
const TransactionCodeSettings = lazyImportWithRetry(() => import('./pages/App/TransactionCodeSettings'));
const ExpenseMasterSettings = lazyImportWithRetry(() => import('./pages/App/ExpenseMasterSettings'));
const ApprovalSettings = lazyImportWithRetry(() => import('./pages/App/ApprovalSettings'));
const AccountingCodeSettings = lazyImportWithRetry(() => import('./pages/App/AccountingCodeSettings'));

const Onboarding = lazyImportWithRetry(() => import('./pages/Auth/Onboarding'));
const Attribute = lazyImportWithRetry(() => import('./pages/App/Attribute'));
const Order = lazyImportWithRetry(() => import('./pages/App/Order.jsx'));
const Invoice = lazyImportWithRetry(() => import('./pages/App/invoice/InvoiceWorkspace.jsx'));
const Inventory = lazyImportWithRetry(() => import('./pages/App/Inventory'));
const PersonalSettings = lazyImportWithRetry(() => import('./pages/App/PersonalSettings'));
const WorkspaceDashboard = lazyImportWithRetry(() => import('./pages/App/WorkspaceDashboard'));

const AuthOnlyRoute = () => {
  const {
    isAuthenticated,
    loading,
    hasWorkspaceAccess,
    requiresOnboarding,
    requiresSubscriptionContact,
  } = useAuth();

  if (loading) {
    return (
      <GlobalLoadingOverlay
        open
        fullscreen
        startedAt={Date.now()}
        activeRequestCount={1}
      />
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  if (hasWorkspaceAccess) {
    return <Navigate to="/" replace />;
  }
  if (requiresOnboarding) {
    return <Navigate to="/onboarding" replace />;
  }
  if (requiresSubscriptionContact) {
    return <Outlet />;
  }
  return <Navigate to="/login" replace />;
};

const OAuthCallbackRedirect = () => {
  const location = useLocation();
  const nextPath = `/login${location.search || ''}${location.hash || ''}`;
  return <Navigate to={nextPath} replace />;
};

// Mount registration only after the server has explicitly classified this
// identity as ONBOARDING, never during the company/context handoff.
const OnboardingEntry = () => {
  const { loading, isAuthenticated, requiresOnboarding, hasWorkspaceAccess, requiresSubscriptionContact } = useAuth();
  if (loading) return <GlobalLoadingOverlay open fullscreen startedAt={Date.now()} activeRequestCount={1}/>;
  if (isAuthenticated && requiresOnboarding) return <Onboarding/>;
  return <Navigate to={hasWorkspaceAccess ? '/' : requiresSubscriptionContact ? '/subscription-required' : '/login'} replace/>;
};

const RootRedirect = () => {
  const { isAuthenticated, activeProfile, user, accessProfile, devBypass, devProfile } = useAuth();
  if(activeProfile?.orgType==='SERVICE')return <Navigate to={resolveFirstAccessiblePath({isAuthenticated,accessProfile,devBypass,devProfile})} replace/>;
  const shouldOpenDashboard =
    readPersonalPreferences(activeProfile, user).openDashboardOnLogin &&
    canAccessPath('/dashboard', { isAuthenticated, accessProfile, devBypass, devProfile });

  return (
    <Navigate
      to={isAuthenticated ? (shouldOpenDashboard ? '/dashboard' : '/workspace') : '/login'}
      replace
    />
  );
};

// 인증 상태를 확인하고, 인증되지 않은 사용자는 로그인으로 보낸다.
const ProtectedRoute = () => {
  const {
    isAuthenticated,
    loading,
    hasWorkspaceAccess,
    requiresWorkspaceSelection,
    requiresOnboarding,
    requiresSubscriptionContact,
    devBypass,
    devProfile,
    accessProfile,
  } = useAuth();
  const location = useLocation();
  const loadingStartedAtRef = React.useRef(null);
  const authState = {
    isAuthenticated,
    devBypass,
    devProfile,
    accessProfile,
  };

  if (loading) {
    if (!loadingStartedAtRef.current) {
      loadingStartedAtRef.current = Date.now();
    }
    return (
      <GlobalLoadingOverlay
        open
        fullscreen
        startedAt={loadingStartedAtRef.current}
        activeRequestCount={1}
      />
    );
  }

  loadingStartedAtRef.current = null;

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (requiresWorkspaceSelection) return <Navigate to="/login" replace />;
  if (!hasWorkspaceAccess) {
    if (requiresSubscriptionContact) {
      return <Navigate to="/subscription-required" replace />;
    }
    return <Navigate to={requiresOnboarding ? '/onboarding' : '/login'} replace />;
  }

  const canAccessCurrentPath = canAccessPath(location.pathname, authState);
  if (!canAccessCurrentPath) {
    return <Navigate to={resolveFirstAccessiblePath(authState)} replace />;
  }

  return <Outlet />;
};

const router = createBrowserRouter([
  {
    path: '/login',
    element: <Login />,
  },
  {
    path: '/auth/callback',
    element: <OAuthCallbackRedirect />,
  },
  {
    path: '/signup',
    element: <SignUp />,
  },
  {
    element: <AuthOnlyRoute />,
    children: [
      {
        path: '/subscription-required',
        element: <SubscriptionRequired />,
      },
    ],
  },
  {
    path: '/onboarding',
    element: <OnboardingEntry />,
  },
  {
    path: '/',
    element: <ProtectedRoute />,
    children: [
      {
        element: <MainLayout />,
        children: [
          {path:'account-overview',element:<AccountOverview/>},
          {path:'transport-exchange',element:<Navigate to="/shipping" replace/>},
          {path:'shipping',element:<ShippingRequests/>},
          {path:'shipping/:jobId',element:<FreightJobs/>},
          {path:'freight',element:<FreightWorkspace/>},
          {path:'bank-ledger',element:<BankLedger/>},
          {path:'bank-ledger/new',element:<BankLedgerEntry/>},
          {path:'bank-ledger/edit/:entryId',element:<BankLedgerEntry/>},
          {
            index: true,
            element: <RootRedirect />,
          },
          {
            path: 'workspace',
            element: <></>,
          },
          {
            path: 'dashboard',
            element: <WorkspaceDashboard />,
          },
          {
            path: 'business',
            element: <Organization />,
          },
          {
            path: 'employee',
            element: <Employee />,
          },
          {
            path: 'employee-system',
            element: <Organization initialTab="employees" />,
          },
          { path: 'employee-system/feedback', element: <Navigate to="/" replace /> },
          { path: 'my-feedback', element: <Navigate to="/" replace /> },
          {
            path: 'salary-system',
            element: <Organization initialTab="salary" />,
          },
          {
            path: 'permission',
            element: <Permission />,
          },
          {
            path: 'system-setting',
            element: <SystemBoard />,
          },
          {
            path: 'app-settings/transaction-codes', element: <TransactionCodeSettings />,
          },
          { path: 'system-setting/local-ai/queue', element: <SystemAiQueue /> },
          { path: 'system-setting/local-ai', element: <SystemLocalAi /> },
          { path: 'system-setting/entities', element: <SystemEntities /> },
          { path: 'system-setting/text-acronyms', element: <SystemTextAcronyms /> },
          { path: 'system-setting/shipping-ports', element: <SystemShippingLocations /> },
          { path: 'system-setting/shipping-airports', element: <Navigate to="/system-setting/shipping-ports?mode=AIR" replace /> },
          { path: 'system-setting/app-defaults', element: <ApplicationSettings systemDefaults /> },
          { path: 'system-setting/approval-defaults', element: <ApprovalSettings systemDefaults /> },
          { path: 'app-settings', element: <ApplicationSettings />,
          },
          { path: 'review-inbox', element: <WorkspaceDashboard reviewInbox /> },
          { path: 'approval-inbox', element: <MyApprovals /> },
          { path: 'approval-settings', element: <ApprovalSettings /> },
          { path: 'system-setting/expense-units', element: <ExpenseMasterSettings units /> },
          { path: 'system-setting/expense-types', element: <Navigate to="/system-setting/transaction-codes" replace /> },
          { path: 'system-setting/partner-industries', element: <ExpenseMasterSettings industries /> },
          { path: 'system-setting/transaction-codes', element: <AccountingCodeSettings />,
          },
          {
            path: 'system-setting/static-options',
            element: <StaticOptionBoard />,
          },
          {
            path: 'system-setting/industry-menus', element: <Navigate to="/system-setting/access-policy" replace />,
          },
          {
            path: 'system-setting/access-policy',
            element: <AccessPolicyBoard />,
          },
          {
            path: 'system-onboarding',
            element: <OnboardingBoard />,
          },
          {
            path: 'customer',
            element: <TradePartners initialType="CUSTOMER" />,
          },
          {
            path: 'customer/new',
            element: <CustomerDetail />,
          },
          {
            path: 'customer/:customerId',
            element: <CustomerDetail />,
          },
          {
            path: 'labor-quotation',
            element: <CustomerPricingBoard />,
          },
          {path: 'freight-quotations', element: <FreightQuotations />},
          {
            path: 'customer-pricing',
            element: <CustomerPricingBoard />,
          },
          {
            path: 'order',
            element: <SewingBrandPage mode="orders"><Order /></SewingBrandPage>,
          },
          {
            path: 'shipment-history',
            element: <OrderShipmentHistory />,
          },
          {
            path: 'order/shipment-history',
            element: <Navigate to="/shipment-history" replace />,
          },
          {
            path: 'order/:orderId',
            element: <SewingBrandPage mode="orders"><Order /></SewingBrandPage>,
          },
          {
            path: 'customer-production-report',
            element: <SewingBrandPage mode="progress"><CustomerProductionReport /></SewingBrandPage>,
          },
          {
            path: 'outsourcing-partner',
            element: <TradePartners initialType="PROCESS_OUTSOURCING" />,
          },
          {
            path: 'logistics-partner',
            element: <TradePartners initialType="LOGISTICS_PROVIDER" />,
          },
          {
            path: 'material-supplier',
            element: <TradePartners initialType="MATERIAL_SUPPLIER" />,
          },
          {
            path: 'business-partner',
            element: <TradePartners />,
          },
          {
            path: 'style',
            element: <SewingBrandPage mode="styles"><Style /></SewingBrandPage>,
          },
          {
            path: 'style/new',
            element: <SewingBrandPage mode="styles"><StyleDetail /></SewingBrandPage>,
          },
          {
            path: 'style/:styleId',
            element: <SewingBrandPage mode="styles"><StyleBoard /></SewingBrandPage>,
          },
          {
            path: 'st-review',
            element: <StReview />,
          },
          {
            path: 'order/:orderId/shipment-status',
            element: <OrderShipments />,
          },
          {
            path: 'order/:orderId/shipments',
            element: <OrderShipments />,
          },
          {
            path: 'shipment-review',
            element: <ShipmentReview />,
          },
          {
            path: 'qc-review',
            element: <QcReview />,
          },
          {
            path: 'assignment',
            element: <Assign />,
          },
          {
            path: 'assignment/new',
            element: <AssignDetail />,
          },
          {
            path: 'assignment/:assignmentId',
            element: <AssignDetail />,
          },
          {
            path: 'work-history',
            element: <Work />,
          },
          {
            path: 'outsourcing-record',
            element: <OutsourcingRecordList />,
          },
          {
            path: 'outsourcing-record/new',
            element: <TransactionRequestEntry />,
          },
          {
            path: 'outsourcing-record/edit/:sourceKind/:sourceId',
            element: <TransactionRequestEntry />,
          },
          {
            path: 'outsourcing-record/:workLogId',
            element: <Navigate to="/outsourcing-record" replace />,
          },
          {
            path: 'leave-management',
            element: <WorkTimeRequests mode="management" />,
          },
          {
            path: 'work-time',
            element: <WorkTimeRequests />,
          },
          {
            path: 'attendance',
            element: <Attendance />,
          },
          {
            path: 'attendance/new',
            element: <AttendanceEntry />,
          },
          {
            path: 'attendance/:factoryId/:workDate',
            element: <AttendanceEntry />,
          },
          {
            path: 'inventory',
            element: <Navigate to="/inventory/stock" replace />,
          },
          {
            path: 'inventory/stock',
            element: <Inventory view="stock" />,
          },
          {
            path: 'inventory/movements/new',
            element: <Inventory view="entry" />,
          },
          {
            path: 'inventory/movements',
            element: <Inventory view="history" />,
          },
          {
            path: 'inventory/materials',
            element: <Inventory view="materials" />,
          },
          {
            path: 'inventory/settings',
            element: <Inventory view="settings" />,
          },
          {
            path: 'work-history/new',
            element: <WorkEntry />,
          },
          {
            path: 'work-history/:workLogId',
            element: <WorkEntry />,
          },
          {
            path: 'payroll',
            element: <Payroll />,
          },
          {
            path: 'payroll/new',
            element: <Navigate to="/payroll" replace />,
          },
          {
            path: 'payroll/:payrollId',
            element: <PayrollEntry />,
          },
          {
            path: 'revenue-forecast',
            element: <Navigate to="/revenue-analysis" replace />,
          },
          { path: 'invoices', element: <Invoice /> },
          { path: 'invoices/list', element: <Navigate to="/invoices" replace /> },
          { path: 'invoices/new', element: <Invoice view="editor" /> },
          { path: 'invoices/new/order/:sourceOrderId', element: <Invoice view="editor" /> },
          { path: 'invoices/:invoiceId', element: <Invoice view="detail" /> },
          {
            path: 'revenue-analysis',
            element: <RevenueAnalysis />,
          },
          {
            path: 'attribute/*',
            element: <Attribute />,
          },
          {
            path: 'holiday',
            element: <Holiday />,
          },
          {
            path: 'profile',
            element: <Navigate to="/personal-settings" replace />,
          },
          {
            path: 'personal-settings',
            element: <PersonalSettings />,
          },
        ],
      },
    ],
  },
]);

export default router;
