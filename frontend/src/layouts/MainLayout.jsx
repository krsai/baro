import {compactCompanyMenu,sidebarPath} from '../utils/workspaceViews.mjs';
import {hierarchyBranch} from '../components/hierarchyStyles';
import {isOrderShipmentWorkspacePath,matchesTabReplacement} from '../utils/workspaceTabPolicy.mjs';
import WorkspacePageBoundary from '../components/WorkspacePageBoundary';
import useNavigationOrder from '../hooks/useNavigationOrder';
import {applyNavigationOrder} from '../utils/navigationOrder.mjs';
import useWorkspaceLiveUpdates from '../hooks/useWorkspaceLiveUpdates';
import {keyboardAction} from '../utils/keyboardPolicy.mjs';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import usePendingApprovals from '../hooks/usePendingApprovals';
import { PageNamingProvider } from '../context/PageNamingContext';
import { applyPageMenuNames, resolvePageNaming } from '../utils/pageNaming.mjs';
import { ManagementPeriodProvider } from '../context/ManagementPeriodContext';
import { MenuBlueprintContext, NavigationMenuContext } from '../context/MenuBlueprintContext';
import {companyMenuBlueprint,filterVisibleCompanyMenu} from '../utils/companyMenuContract.mjs';
import { organizeSystemMenu } from '../utils/systemMenuLayout.mjs';
import WorkspaceDialogScope from '../components/WorkspaceDialogScope';
import TabStateIndicators from '../components/TabStateIndicators';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate, useOutlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useAppActions, useAppState } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import {
  AppBar,
  Toolbar,
  Menu,
  MenuItem,
  Tooltip,
  Button,
  Box,
  Drawer,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Divider,
  IconButton,
  Collapse,
  Tabs,
  Tab,
  Stack,
  Typography,
  useMediaQuery,
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import OrganizationIcon from '@mui/icons-material/AccountTree';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import BusinessIcon from '@mui/icons-material/Business';
import GroupIcon from '@mui/icons-material/Group';
import TuneIcon from '@mui/icons-material/Tune';
import LogoutIcon from '@mui/icons-material/Logout';
import HandshakeOutlinedIcon from '@mui/icons-material/HandshakeOutlined';
import FactoryOutlinedIcon from '@mui/icons-material/FactoryOutlined';
import PeopleIcon from '@mui/icons-material/People';
import AccountCircleIcon from '@mui/icons-material/AccountCircle';
import StyleIcon from '@mui/icons-material/Style';
import HistoryIcon from '@mui/icons-material/History';
import CloseIcon from '@mui/icons-material/Close';
import DnsIcon from '@mui/icons-material/Dns';
import ContentCut from '@mui/icons-material/ContentCut';
import LocalShippingIcon from '@mui/icons-material/LocalShipping';
import ListAltIcon from '@mui/icons-material/ListAlt';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import ScheduleIcon from '@mui/icons-material/Schedule';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import CalculateIcon from '@mui/icons-material/Calculate';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import DashboardIcon from '@mui/icons-material/Dashboard';
import AssessmentIcon from '@mui/icons-material/Assessment';
import DomainOutlinedIcon from '@mui/icons-material/DomainOutlined';
import CategoryOutlinedIcon from '@mui/icons-material/CategoryOutlined';
import AccountTreeOutlinedIcon from '@mui/icons-material/AccountTreeOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import SettingsOutlinedIcon from '@mui/icons-material/SettingsOutlined';
import { buildQueryString, cancelAllTrackedRequests, requestJSON } from '../utils/apiClient';
import { subscribeOrderDeleted } from '../utils/orderSyncEvents';
import { canAccessPath, resolveFirstAccessiblePath } from '../utils/accessControl';
import { getUiMessage } from '../constants/uiMessages';
import LanguageSwitcher from '../components/LanguageSwitcher';
import NotificationIndicator from '../components/NotificationIndicator';
import useNetworkLoading from '../hooks/useNetworkLoading';
import { RequestScopeBoundary } from '../context/RequestScopeContext';
import {
  WORKSPACE_DATA_TOPICS,
  hasWorkspaceDataTopic,
  subscribeWorkspaceDataChanged,
} from '../utils/workspaceDataEvents';

const DRAWER_WIDTH = 240;
const SYSTEM_MENU_ICONS = {
  ADMIN: <DomainOutlinedIcon />,
  ATTRIBUTE: <CategoryOutlinedIcon />,
  PROCESS_MASTER: <AccountTreeOutlinedIcon />,
  MISC: <ReceiptLongOutlinedIcon />,
  SYSTEM: <SettingsOutlinedIcon />,
};
const TAB_BAR_HEIGHT = 41;
const EMPTY_WORKSPACE_PATH = '/workspace';
const EMPTY_WORKSPACE_HINT = {
  ko: '메뉴를 이용하세요.',
  en: 'Use the menu to continue.',
  vi: 'Hay su dung menu.',
};
const ORG_MEMBERSHIPS_UPDATED_EVENT = 'baro:org-memberships-updated';
const MENU_GROUP_KEYS = {
  MY_WORK: 'MY_WORK',
  ORDER: 'ORDER',
  PARTNERS: 'PARTNERS',
  RECORDS: 'RECORDS',
  INVENTORY: 'INVENTORY',
  LOGISTICS: 'LOGISTICS',
  ACCOUNTING: 'ACCOUNTING',
  ACCOUNTS: 'ACCOUNTS',
  OPERATIONS: 'OPERATIONS',
  ADMIN: 'ADMIN',
  MISC: 'MISC',
  ATTRIBUTE: 'ATTRIBUTE',
  PROCESS_MASTER: 'PROCESS_MASTER',
  SYSTEM: 'SYSTEM',
  SETTINGS: 'SETTINGS',
};

const toPathname = (path) => {
  const raw = typeof path === 'string' ? path.trim() : '';
  if (!raw) return '/';
  const withoutHash = raw.split('#')[0];
  const pathname = withoutHash.split('?')[0];
  const normalizedPathname = pathname.replace(/\/+$/, '');
  return normalizedPathname || '/';
};
const isKeepAliveCandidatePath = (path) => {
  const pathname = toPathname(path);
  if (!pathname || pathname === '/') return false;
  if (pathname === '/login') return false;
  if (pathname.startsWith('/auth')) return false;
  if (pathname === EMPTY_WORKSPACE_PATH) return false;
  return true;
};

const resolveLocalizedLabel = (bundle, languageCode) =>
  bundle?.[languageCode] || bundle?.ko || '';
const hasNestedMenuChildren = (item) => Array.isArray(item?.children) && item.children.length > 0;
const matchesMenuPath = (itemPath, currentPath) => {
  const normalizedItemPath = toPathname(itemPath);
  const normalizedCurrentPath = sidebarPath(toPathname(currentPath));
  if(normalizedItemPath==='/business-partner' && ['/customer','/outsourcing-partner','/material-supplier','/logistics-partner'].some(path=>normalizedCurrentPath===path||normalizedCurrentPath.startsWith(`${path}/`)))return true;
  if (!normalizedItemPath || normalizedItemPath === '/') {
    return normalizedCurrentPath === normalizedItemPath;
  }
  return (
    normalizedCurrentPath === normalizedItemPath ||
    normalizedCurrentPath.startsWith(`${normalizedItemPath}/`)
  );
};
const flattenNestedMenuItems = (items = []) =>
  (Array.isArray(items) ? items : []).flatMap((item) => {
    if (hasNestedMenuChildren(item)) {
      const nestedItems = flattenNestedMenuItems(item.children);
      return item?.path ? [item, ...nestedItems] : nestedItems;
    }
    return item?.path ? [item] : [];
  });
const matchesView = (item,path)=>matchesMenuPath(item?.path,path)||item?.viewPaths?.some(route=>matchesMenuPath(route,path))||false;
const hasSelectedNestedMenuItem = (item, currentPath) => {
  if (matchesView(item, currentPath)) return true;
  if (!hasNestedMenuChildren(item)) return false;
  return item.children.some((child) => hasSelectedNestedMenuItem(child, currentPath));
};
const hasActiveMenuNotification = (item) => {
  if (Boolean(item?.notificationActive)) return true;
  if (!hasNestedMenuChildren(item)) return false;
  return item.children.some(hasActiveMenuNotification);
};

const resolveNameFromEmail = (email) => {
  const normalized = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!normalized || !normalized.includes('@')) return '';
  return normalized.split('@')[0];
};

const buildTabLoadingCounts = (scopes = []) => {
  const next = new Map();
  (scopes || []).forEach((entry) => {
    if (entry?.groupId !== 'workspace') return;
    const rootScopeId = String(entry?.scopeId || '').split('::')[0];
    const tabId = toPathname(rootScopeId);
    if (!tabId || tabId === '/') return;
    const activeRequestCount = Number(entry?.activeRequestCount) || 0;
    if (activeRequestCount <= 0) return;
    next.set(tabId, (next.get(tabId) || 0) + activeRequestCount);
  });
  return next;
};

const WorkspaceTabsBar = React.memo(function WorkspaceTabsBar({
  currentPath,
  pendingTabPath,
  tabsForRender,
  onTabChange,
  onCloseTab,
  onCloseAllTabs,
  resolveRenderedTabLabel,
}) {
  const networkLoading = useNetworkLoading();
  const { languageCode } = useLanguage();
  const closeAllLabel = languageCode === 'ko' ? '모든 탭 닫기' : languageCode === 'vi' ? 'Đóng tất cả các tab' : 'Close all tabs';
  const closeLabel=languageCode==='ko'?'탭 닫기':languageCode==='vi'?'Đóng tab':'Close tab';
  const tabsRoot=React.useRef(null),pendingKeyboardClose=React.useRef(null);
  React.useLayoutEffect(()=>{
    const pending=pendingKeyboardClose.current;
    if(!pending||tabsForRender.some(tab=>tab.id===pending.id))return;
    pendingKeyboardClose.current=null;
    const active=document.activeElement;
    if(active?.closest('[data-page-confirmation]')){
      // The confirmation fades out after the tab has closed. Restore focus
      // after its own focus trap releases, without overriding a user's move.
      setTimeout(()=>{
        const current=document.activeElement;
        if(current!==document.body&&current!==pending.origin&&current?.isConnected)return;
        const targets=[...tabsRoot.current?.querySelectorAll('[data-workspace-tab]')||[]];
        (targets.find(node=>node.dataset.workspaceTab===pending.next)||targets[0])?.focus();
      },250);
      return;
    }
    if(active!==document.body&&active!==pending.origin&&active?.isConnected)return;
    const targets=[...tabsRoot.current?.querySelectorAll('[data-workspace-tab]')||[]];
    (targets.find(node=>node.dataset.workspaceTab===pending.next)||targets[0])?.focus();
  },[tabsForRender]);
  const tabLoadingCounts = useMemo(
    () => buildTabLoadingCounts(networkLoading.scopes),
    [networkLoading.scopes]
  );
  const activeTabValue = tabsForRender.some((tab) => tab.id === currentPath)
    ? currentPath
    : false;

  if (tabsForRender.length === 0) {
    return (
      <Box
        sx={{
          borderBottom: 1,
          borderColor: 'divider',
          bgcolor: 'background.default',
          minHeight: `${TAB_BAR_HEIGHT}px`,
          height: `${TAB_BAR_HEIGHT}px`,
        }}
      />
    );
  }

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', borderBottom: 1, borderColor: 'divider', bgcolor: 'background.default' }}>
      <Tabs
        ref={tabsRoot}
        value={activeTabValue}
        onChange={onTabChange}
        variant="scrollable"
        scrollButtons="auto"
        aria-label="open pages tabs"
        sx={{
          flex: 1,
          minWidth: 0,
          minHeight: 'var(--ui-tab-height, 40px)',
          '& .MuiTabs-indicator': {
            height: '2px',
          },
        }}
      >
        {tabsForRender.map((tab) => {
          const isTabLoading =
            (tabLoadingCounts.get(tab.id) || 0) > 0 || pendingTabPath === tab.id;

          return (
            <Tab
              key={tab.id}
              value={tab.id}
              data-workspace-tab={tab.id}
              onKeyDown={async event=>{if(event.target===event.currentTarget&&!tab.isOptimistic&&keyboardAction(event,'workspace-tab')==='close-tab'){
                event.preventDefault();event.stopPropagation();
                const index=tabsForRender.findIndex(row=>row.id===tab.id);
                pendingKeyboardClose.current={id:tab.id,next:(tabsForRender[index+1]||tabsForRender[index-1])?.id,origin:event.currentTarget};
                if(await onCloseTab(event,tab.id)===false)pendingKeyboardClose.current=null;
              }}}
              component="div"
              sx={{
                minHeight: 'var(--ui-tab-height, 40px)',
                textTransform: 'none',
                borderRight: 1,
                borderColor: 'divider',
                opacity: 1,
                '&.Mui-selected': {
                  bgcolor: 'white',
                  fontWeight: 'bold',
                },
                '&:not(.Mui-selected)': {
                  bgcolor: 'background.default',
                },
                '& .MuiTab-wrapper': {
                  flexDirection: 'row',
                },
                p: '0 12px',
                minWidth: 'unset',
              }}
              label={
                <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap:1, fontSize: 'var(--ui-body-font-size)',lineHeight:'20px',whiteSpace:'nowrap',minWidth:0,maxWidth:'100%' }}>
                  <Box component="span" data-tab-title title={String(resolveRenderedTabLabel(tab)||'')} sx={{lineHeight:'20px',minWidth:0,overflow:'hidden',textOverflow:'ellipsis'}}>{resolveRenderedTabLabel(tab)}</Box>
                  <TabStateIndicators editing={tab.isEditing} refreshed={tab.hasExternalChanges} loading={isTabLoading} languageCode={languageCode}/>
                  {!tab.isOptimistic && (
                    <IconButton
                      component="span"
                      aria-label={`${closeLabel}: ${resolveRenderedTabLabel(tab)}`}
                      tabIndex={-1}
                      title={`${closeLabel} (Delete)`}
                      size="small"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      onClick={(e) => onCloseTab(e, tab.id)}
                      sx={{
                        width:20,
                        height:20,
                        flexShrink:0,
                        p: '2px',
                        '&:hover': {
                          bgcolor: 'rgba(0, 0, 0, 0.08)',
                        },
                      }}
                    >
                      <CloseIcon sx={{ fontSize: '1rem' }} />
                    </IconButton>
                  )}
                </Box>
              }
            />
          );
        })}
      </Tabs>
      <Tooltip title={closeAllLabel}>
        <IconButton aria-label={closeAllLabel} onClick={onCloseAllTabs} size="small" sx={{ flexShrink: 0, mx: 1 }}>
          <CloseIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    </Box>
  );
});

const MainLayout = () => {
  const compactNavigation = useMediaQuery(theme => theme.breakpoints.down('md'));
  const navigate = useNavigate();
  const location = useLocation();
  const routeOutlet = useOutlet();
  const currentPath = location.pathname || '/';
  const currentRoutePath = `${location.pathname || '/'}${location.search || ''}${location.hash || ''}`;
  const {
    signOut,
    devBypass,
    devProfile,
    accessProfile,
    activeOrgId,
    isAuthenticated,
    user,
    session,
    activeProfile,
  } = useAuth();
  const {
    sidebarOpen,
    openTabs,
  } = useAppState();
  const {
    toggleSidebar,
    setSidebarOpen,
    openTab,
    closeTab,
    resetWorkspace,
    setNavigateToPath,
    confirmDiscardUnsavedChanges,
  } = useAppActions();
  const { languageCode, setLanguageCode } = useLanguage();

  const [mountedTabOutlets, setMountedTabOutlets] = useState(() => {
    if (!isKeepAliveCandidatePath(currentPath) || !routeOutlet) return new Map();
    return new Map([[currentPath, routeOutlet]]);
  });

  const [adminOpen, setAdminOpen] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);
  const [recordsOpen, setRecordsOpen] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [logisticsOpen, setLogisticsOpen] = useState(false);
  const [accountingOpen, setAccountingOpen] = useState(false);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [operationsOpen, setOperationsOpen] = useState(false);
  const [miscOpen, setMiscOpen] = useState(false);
  const [attributeOpen, setAttributeOpen] = useState(false);
  const [processMasterOpen, setProcessMasterOpen] = useState(false);
  const [systemOpen, setSystemOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [myWorkOpen,setMyWorkOpen]=useState(false);
  const [userMenuAnchor,setUserMenuAnchor]=useState(null);
  useEffect(()=>{setUserMenuAnchor(null);},[activeOrgId]);
  const [pendingEmployeeCount, setPendingEmployeeCount] = useState(0);
  const [pendingOnboardingCount, setPendingOnboardingCount] = useState(0);
  const [missingSalesPriceCustomerCount, setMissingSalesPriceCustomerCount] = useState(0);
  const [pendingTabPath, setPendingTabPath] = useState('');
  const [headerHeight, setHeaderHeight] = useState(64);
  const appBarRef = useRef(null);
  const workspaceScrollRef = useRef(null);
  const workspaceScrollByPathRef = useRef(new Map());
  const previousWorkspacePathRef = useRef(currentPath);
  const skipAutoOpenPathRef = useRef(null);
  const isLoggingOutRef = useRef(false);
  const pendingNavigationPathRef = useRef(null);
  const pendingTabOpenRef = useRef(null);
  const pendingCloseTabRef = useRef(null);
  const pendingManualTabCloseRef = useRef(null);
  const currentPathRef = useRef(currentPath);
  const recentTabHistoryRef = useRef([]);
  const headerOffset = `${Math.max(56, Math.round(headerHeight || 64))}px`;

  const setExpandedMenuGroup = React.useCallback((menuGroupKey) => {
    setMyWorkOpen(menuGroupKey===MENU_GROUP_KEYS.MY_WORK);
    setOrderOpen(menuGroupKey === MENU_GROUP_KEYS.ORDER);
    setRecordsOpen(menuGroupKey === MENU_GROUP_KEYS.RECORDS);
    setInventoryOpen(menuGroupKey === MENU_GROUP_KEYS.INVENTORY);
    setLogisticsOpen(menuGroupKey === MENU_GROUP_KEYS.LOGISTICS);
    setAccountingOpen(menuGroupKey === MENU_GROUP_KEYS.ACCOUNTING);
    setAccountsOpen(menuGroupKey === MENU_GROUP_KEYS.ACCOUNTS);
    setOperationsOpen(menuGroupKey === MENU_GROUP_KEYS.OPERATIONS);
    setAdminOpen(menuGroupKey === MENU_GROUP_KEYS.ADMIN);
    setMiscOpen(menuGroupKey === MENU_GROUP_KEYS.MISC);
    setAttributeOpen(menuGroupKey === MENU_GROUP_KEYS.ATTRIBUTE);
    setProcessMasterOpen(menuGroupKey === MENU_GROUP_KEYS.PROCESS_MASTER);
    setSystemOpen(menuGroupKey === MENU_GROUP_KEYS.SYSTEM);
    setSettingsOpen(menuGroupKey === MENU_GROUP_KEYS.SETTINGS);
  }, []);

  useEffect(() => {
    currentPathRef.current = currentPath;
  }, [currentPath]);

  React.useLayoutEffect(() => {
    const scrollElement = workspaceScrollRef.current;
    if (!scrollElement) return;
    const previousPath = previousWorkspacePathRef.current;
    if (previousPath && previousPath !== currentPath) {
      workspaceScrollByPathRef.current.set(previousPath, scrollElement.scrollTop);
    }
    const savedScrollTop = workspaceScrollByPathRef.current.get(currentPath);
    scrollElement.scrollTop = Number.isFinite(savedScrollTop) ? savedScrollTop : 0;
    previousWorkspacePathRef.current = currentPath;
  }, [currentPath]);


  useEffect(() => {
    const element = appBarRef.current;
    if (!element) return undefined;

    const updateHeight = () => {
      const nextHeight = element.getBoundingClientRect().height;
      if (!Number.isFinite(nextHeight) || nextHeight <= 0) return;
      setHeaderHeight((prev) => (Math.abs(prev - nextHeight) < 1 ? prev : nextHeight));
    };

    updateHeight();

    let resizeObserver;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        updateHeight();
      });
      resizeObserver.observe(element);
    }

    window.addEventListener('resize', updateHeight);

    return () => {
      window.removeEventListener('resize', updateHeight);
      resizeObserver?.disconnect();
    };
  }, []);

  const schedulePendingNavigationCleanup = React.useCallback((sourcePath, nextPathname) => {
    window.setTimeout(() => {
      if (pendingNavigationPathRef.current !== nextPathname) return;
      const browserPath = toPathname(window.location.pathname || '/');
      if (browserPath !== sourcePath) return;
      if (pendingCloseTabRef.current) return;
      pendingNavigationPathRef.current = null;
      if (pendingTabOpenRef.current?.pathname === nextPathname) {
        pendingTabOpenRef.current = null;
      }
      setPendingTabPath((previous) =>
        previous === nextPathname ? '' : previous
      );
      pendingCloseTabRef.current = null;
    }, 0);
  }, []);
  const authState = useMemo(
    () => ({
      isAuthenticated,
      devBypass,
      devProfile,
      accessProfile,
    }),
    [accessProfile, devBypass, devProfile, isAuthenticated]
  );
  const hasPathAccess = React.useCallback(
    (path) => canAccessPath(path, authState),
    [authState]
  );
  const resolveAccessiblePath = React.useCallback(
    (options) => resolveFirstAccessiblePath(authState, options),
    [authState]
  );
  useWorkspaceLiveUpdates(activeProfile?.entryType==='SYSTEM'?'SYSTEM':activeProfile?.entryType==='ORG'?activeOrgId:null,session?.access_token);
  const pendingApprovalCount=usePendingApprovals(activeOrgId,authState);
  const canViewEmployeeMenu = hasPathAccess('/employee');
  const canViewCustomerMenu = activeProfile?.orgType==='MANUFACTURER' && hasPathAccess('/labor-quotation');
  const canViewSystemOnboardingMenu = hasPathAccess('/system-onboarding');
  const isSystemProfile = activeProfile?.entryType === 'SYSTEM';
  const isSystemAdminProfile =
    isSystemProfile && activeProfile?.systemRole === 'SYSTEM_ADMIN';
  const activeOrgName = useMemo(() => {
    const orgName =
      typeof activeProfile?.orgName === 'string' ? activeProfile.orgName.trim() : '';
    if (orgName) return orgName;
    if (activeProfile?.entryType === 'SYSTEM') return 'SYSTEM';
    return '';
  }, [activeProfile?.entryType, activeProfile?.orgName]);
  const activeUserName = useMemo(() => {
    const nameFromProfile =
      typeof activeProfile?.employeeName === 'string'
        ? activeProfile.employeeName.trim()
        : '';
    if (nameFromProfile) return nameFromProfile;

    const metadataCandidates = [
      user?.user_metadata?.name,
      user?.user_metadata?.full_name,
      user?.user_metadata?.nickname,
    ];
    const metadataName = metadataCandidates.find(
      (candidate) => typeof candidate === 'string' && candidate.trim()
    );
    if (typeof metadataName === 'string' && metadataName.trim()) {
      return metadataName.trim();
    }

    const fallbackEmail = activeProfile?.email || user?.email || '';
    return resolveNameFromEmail(fallbackEmail);
  }, [activeProfile?.email, activeProfile?.employeeName, user?.email, user?.user_metadata]);
  const activeUserSummary = useMemo(() => activeUserName || '', [activeUserName]);

  const fetchPendingEmployeeCount = React.useCallback(async () => {
    if (!canViewEmployeeMenu) {
      setPendingEmployeeCount(0);
      return;
    }
    try {
      const data = await requestJSON(
        `/org-memberships${buildQueryString({
          status: 'PENDING', countOnly: 1,
          orgId: activeOrgId,
        })}`,
        { skipGlobalLoading: true }
      );
      setPendingEmployeeCount(data.total);
    } catch (_error) {
      setPendingEmployeeCount(0);
    }
  }, [activeOrgId, canViewEmployeeMenu]);

  const fetchPendingOnboardingCount = React.useCallback(async () => {
    if (!canViewSystemOnboardingMenu) {
      setPendingOnboardingCount(0);
      return;
    }
    try {
      const data = await requestJSON('/system/onboarding-requests?countOnly=1', {
        skipGlobalLoading: true,
      });
      setPendingOnboardingCount(data.total);
    } catch (_error) {
      // ignore fetch errors for badge
    }
  }, [canViewSystemOnboardingMenu]);

  const baseMenuBlueprint = useMemo(() => {
    return applyPageMenuNames([
      {
        label: getUiMessage('menu.dashboard', 'Dashboard', languageCode),
        icon: <DashboardIcon />,
        path: '/dashboard',
        notificationActive: pendingApprovalCount>0,
      },
      {
        label:getUiMessage('menu.myWork','myWork',languageCode),
        icon:<AccountCircleIcon/>,isParent:true,menuGroupKey:MENU_GROUP_KEYS.MY_WORK,isOpen:myWorkOpen,
        children:[{label:getUiMessage('menu.reviewInbox','Review inbox',languageCode),icon:<ReceiptLongOutlinedIcon/>,path:'/review-inbox'},{label:getUiMessage('menu.approvalInbox','approvalInbox',languageCode),icon:<ReceiptLongOutlinedIcon/>,path:'/approval-inbox',notificationActive:pendingApprovalCount>0},{label:getUiMessage('menu.workTime','Leave requests',languageCode),icon:<CalendarMonthIcon/>,path:'/work-time'}],
      },
      {
        label: getUiMessage('menu.operations', '\uC6B4\uC601 \uAD00\uB9AC', languageCode),
        icon: <TrendingUpIcon />,
        isParent: true,
        menuGroupKey: MENU_GROUP_KEYS.OPERATIONS,
        isOpen: operationsOpen,
        children: [

          {
            label: getUiMessage('menu.revenueAnalysis', '\uC218\uC775 \uBD84\uC11D', languageCode),
            icon: <TrendingUpIcon />,
            path: '/revenue-analysis',
          },
        ],
      },
      {
        label: getUiMessage('menu.sales', '\uC601\uC5C5 \uAD00\uB9AC', languageCode),
        icon: <HandshakeOutlinedIcon />,
        isParent: true,
        menuGroupKey: MENU_GROUP_KEYS.ORDER,
        isOpen: orderOpen,
        children: [
          {label:getUiMessage('menu.shipmentManagement','Shipment Management',languageCode),icon:<LocalShippingIcon/>,path:'/shipment-management'},
          {label:getUiMessage('menu.orderShipmentHistory','Shipment History',languageCode),icon:<LocalShippingIcon/>,path:'/shipment-history'},
          {
            label: getUiMessage('menu.style', '\uC2A4\uD0C0\uC77C', languageCode),
            icon: <StyleIcon />,
            path: '/style',
          },
          {
            label: getUiMessage('menu.order', '\uC8FC\uBB38', languageCode),
            icon: <ListAltIcon />,
            path: '/order',
          },
          {
            label: getUiMessage('menu.customerProductionReport', '현황판', languageCode),
            icon: <AssessmentIcon />,
            path: '/customer-production-report',
          },
        ],
      },
      {
        label: getUiMessage('menu.production', 'Production', languageCode),
        icon: <FactoryOutlinedIcon />,
        isParent: true,
        menuGroupKey: MENU_GROUP_KEYS.RECORDS,
        isOpen: recordsOpen,
        children: [
          {
            label: getUiMessage('menu.assignment', '\uBC30\uC815', languageCode),
            icon: <ContentCut />,
            path: '/assignment',
          },
          {
            label: getUiMessage('menu.workHistory', '\uC791\uC5C5 \uAE30\uB85D', languageCode),
            icon: <HistoryIcon />,
            path: '/work-history',
          },
          {
            label: getUiMessage('menu.attendance', '\uCD9C\uD1F4\uADFC', languageCode),
            icon: <ScheduleIcon />,
            path: '/attendance',
          },
        ],
      },
      {
        label: getUiMessage('menu.inventory', '\uC7AC\uACE0 \uAD00\uB9AC', languageCode),
        icon: <Inventory2Icon />,
        isParent: true,
        menuGroupKey: MENU_GROUP_KEYS.INVENTORY,
        isOpen: inventoryOpen,
        children: [
          {
            label: getUiMessage('menu.inventoryStock', '자재 현황', languageCode),
            icon: <Inventory2Icon />,
            path: '/inventory/stock',
          },
          {
            label: getUiMessage('menu.inventoryHistory', '입출고', languageCode),
            icon: <LocalShippingIcon />,
            path: '/inventory/movements',
          },
          {
            label: getUiMessage('menu.materials', '자재 마스터', languageCode),
            icon: <ListAltIcon />,
            path: '/inventory/materials',
          },
          {
            label: getUiMessage('menu.materialSettings', '자재 기준정보', languageCode),
            icon: <TuneIcon />,
            path: '/inventory/settings',
          },
        ],
      },
      {
        label: getUiMessage('menu.accounting', '\uD68C\uACC4 \uAD00\uB9AC', languageCode),
        icon: <AccountBalanceWalletIcon />,
        isParent: true,
        menuGroupKey: MENU_GROUP_KEYS.ACCOUNTING,
        isOpen: accountingOpen,
        children: [
          {
            label: getUiMessage('menu.invoice', 'Invoices', languageCode),
            icon: <ListAltIcon />,
            path: '/invoices',
          },

          {
            label: getUiMessage('menu.outsourcingRecord', '\uBE44\uC6A9 \uC2E0\uCCAD', languageCode),
            icon: <HistoryIcon />,
            path: '/outsourcing-record',
          },
          {
            label: getUiMessage('menu.payroll', '\uAE09\uC5EC \uACC4\uC0B0', languageCode),
            icon: <CalculateIcon />,
            path: '/payroll',
          },
        ],
      },
      {label:getUiMessage('menu.logistics','Logistics',languageCode),icon:<LocalShippingIcon/>,isParent:true,menuGroupKey:MENU_GROUP_KEYS.LOGISTICS,isOpen:logisticsOpen,children:[{label:getUiMessage('menu.transportList','Transport',languageCode),icon:<LocalShippingIcon/>,path:'/shipping'}]},
      {label:getUiMessage('menu.accountManagement','Account management',languageCode),icon:<AccountBalanceWalletIcon/>,isParent:true,menuGroupKey:MENU_GROUP_KEYS.ACCOUNTS,isOpen:accountsOpen,children:[{label:getUiMessage('menu.accountOverview','Account overview',languageCode),icon:<AccountBalanceWalletIcon/>,path:'/account-overview'},{label:getUiMessage('menu.bankLedger','Transactions',languageCode),icon:<AccountBalanceWalletIcon/>,path:'/bank-ledger'}]},
      {
        label: getUiMessage('menu.organization', '\uC870\uC9C1 \uAD00\uB9AC', languageCode),
        icon: <OrganizationIcon />,
        isParent: true,
        menuGroupKey: MENU_GROUP_KEYS.ADMIN,
        isOpen: adminOpen,
        children: [
          {
            label: getUiMessage('menu.employee', '\uC9C1\uC6D0', languageCode),
            icon: <GroupIcon />,
            path: '/employee',
            notificationActive: pendingEmployeeCount > 0,
          },
          {
            label: getUiMessage('menu.holiday', '\uD734\uC77C', languageCode),
            icon: <CalendarMonthIcon />,
            path: '/holiday',
          },
          {label:getUiMessage('menu.leaveManagement','leaveManagement',languageCode),icon:<CalendarMonthIcon/>,path:'/leave-management'},
          ...(isSystemAdminProfile
            ? [
                {
                  label: getUiMessage(
                    'menu.subscription',
                    '\uAD6C\uB3C5 \uAD00\uB9AC',
                    languageCode
                  ),
                  icon: <TuneIcon />,
                  path: '/system-setting',
                },
                {label:getUiMessage('menu.systemEntities','All companies',languageCode),icon:<BusinessIcon/>,path:'/system-setting/entities'},
              ]
            : []),
          {
            label: getUiMessage('menu.business', '\uC0AC\uC5C5\uCCB4', languageCode),
            icon: <BusinessIcon />,
            path: '/business',
            mergedEntry:true,accessChildren:[{path:'/business'},{path:'/employee-system'},{path:'/salary-system'}],
          },
          {label:getUiMessage('menu.laborQuotation','Labor quotation',languageCode),icon:<ReceiptLongOutlinedIcon/>,path:'/labor-quotation',notificationActive:missingSalesPriceCustomerCount>0},
          {label:getUiMessage('menu.freightQuotation','Freight quotation',languageCode),icon:<ReceiptLongOutlinedIcon/>,path:'/freight-quotations'},
          {label:getUiMessage('menu.partners','Partners',languageCode),icon:<PeopleIcon/>,path:'/business-partner',accessChildren:[
            {label:getUiMessage('menu.customer','Customer',languageCode),path:'/customer'},
            {label:getUiMessage('menu.outsourcingPartner','Outsourcing Partner',languageCode),path:'/outsourcing-partner'},
            {label:getUiMessage('menu.materialSupplier','Material Supplier',languageCode),path:'/material-supplier'},
            {label:getUiMessage('menu.logisticsPartner','Logistics provider',languageCode),path:'/logistics-partner'},
          ]},
        ],
      },
      {
        label: getUiMessage('menu.managementSettings', '설정', languageCode),
        icon: <TuneIcon />,
        isParent: true,
        menuGroupKey: MENU_GROUP_KEYS.SETTINGS,
        isOpen: settingsOpen,
        children: [
          { label: getUiMessage('menu.appSettings', '앱 설정', languageCode), icon: <TuneIcon />, path: '/app-settings' },
          { label: getUiMessage('menu.approvalSettings', '결재선 설정', languageCode), icon: <TuneIcon />, path: '/approval-settings' },
        ],
      },
      {
        label: getUiMessage('menu.misc', '\uAE30\uD0C0 \uAD00\uB9AC', languageCode),
        icon: <MoreHorizIcon />,
        isParent: true,
        menuGroupKey: MENU_GROUP_KEYS.MISC,
        isOpen: miscOpen,
        children: [],
      },
      ...(isSystemProfile
        ? [
            {
              label: getUiMessage('menu.attribute', '\uC18D\uC131 \uAD00\uB9AC', languageCode),
              icon: <DnsIcon />,
              isParent: true,
              menuGroupKey: MENU_GROUP_KEYS.ATTRIBUTE,
              isOpen: attributeOpen,
              children: [
                {
                  label: getUiMessage(
                    'menu.attributeColors',
                    '\uC0C9\uC0C1 \uAD00\uB9AC',
                    languageCode
                  ),
                  icon: <DnsIcon />,
                  path: '/attribute/colors',
                },
                {
                  label: getUiMessage(
                    'menu.attributeCategories',
                    '\uCE74\uD14C\uACE0\uB9AC \uAD00\uB9AC',
                    languageCode
                  ),
                  icon: <DnsIcon />,
                  path: '/attribute/categories',
                },
              ],
            },
          ]
        : []),
      ...(isSystemProfile
        ? [
            {
              label: getUiMessage('menu.processMaster', '\uACF5\uC815 \uB9C8\uC2A4\uD130', languageCode),
              icon: <DnsIcon />,
              isParent: true,
              menuGroupKey: MENU_GROUP_KEYS.PROCESS_MASTER,
              isOpen: processMasterOpen,
              children: [
                {
                  label: getUiMessage('menu.processTargets', '\uB300\uC0C1 \uAD00\uB9AC', languageCode),
                  icon: <DnsIcon />,
                  path: '/attribute/processes/targets',
                },
                {
                  label: getUiMessage('menu.processActions', '\uB3D9\uC791 \uAD00\uB9AC', languageCode),
                  icon: <DnsIcon />,
                  path: '/attribute/processes/actions',
                },
                {
                  label: getUiMessage('menu.processSpecs', '\uADDC\uACA9 \uAD00\uB9AC', languageCode),
                  icon: <DnsIcon />,
                  path: '/attribute/processes/specs',
                },
              ],
            },
          ]
        : []),
      {
        label: getUiMessage('menu.system', '\uC2DC\uC2A4\uD15C \uC124\uC815', languageCode),
        icon: <TuneIcon />,
        isParent: true,
        menuGroupKey: MENU_GROUP_KEYS.SYSTEM,
        isOpen: systemOpen,
        children: [
          {
            label: getUiMessage('menu.staticOptions', '\uC815\uC801 \uC0AC\uC804', languageCode),
            icon: <DnsIcon />,
            path: '/system-setting/static-options',
          },
          {
            label: getUiMessage('menu.accessPolicy', 'Access Policy', languageCode),
            icon: <TuneIcon />,
            path: '/system-setting/access-policy',
          },

          { label: languageCode === 'ko' ? '로컬 AI 연결' : languageCode === 'vi' ? 'Kết nối AI nội bộ' : 'Local AI connection', icon: <TuneIcon />, path: '/system-setting/local-ai' },
          { label:getUiMessage('menu.aiQueue','AI job queue',languageCode), icon:<ListAltIcon />, path:'/system-setting/local-ai/queue' },
          { label: languageCode === 'ko' ? '앱 기본 설정' : languageCode === 'vi' ? 'Mặc định ứng dụng' : 'App defaults', icon: <TuneIcon />, path: '/system-setting/app-defaults' },
          { label: languageCode === 'ko' ? '결재선 기본 설정' : languageCode === 'vi' ? 'Phê duyệt mặc định' : 'Approval defaults', icon: <TuneIcon />, path: '/system-setting/approval-defaults' },
          { label: getUiMessage('menu.transactionMasters', 'Accounting codes', languageCode), icon: <DnsIcon />, path: '/system-setting/transaction-codes' },
          { label: getUiMessage('menu.expenseUnits', 'Units', languageCode), icon: <DnsIcon />, path: '/system-setting/expense-units' },
          { label: getUiMessage('menu.shippingPorts', 'Ports', languageCode), icon: <LocalShippingOutlinedIcon />, path: '/system-setting/shipping-ports' },
          { label: getUiMessage('menu.textAcronyms', 'Acronym Dictionary', languageCode), icon: <DnsIcon />, path: '/system-setting/text-acronyms' },
          { label: getUiMessage('menu.partnerIndustries', 'Partner industries', languageCode), icon: <DnsIcon />, path: '/system-setting/partner-industries' },
          {
            label: getUiMessage('menu.onboardingApproval', '\uAC00\uC785 \uC2B9\uC778', languageCode),
            icon: <GroupIcon />,
            path: '/system-onboarding',
            notificationActive: pendingOnboardingCount > 0,
          },
        ],
      },
    ], languageCode, key => getUiMessage(key, key, languageCode));
  }, [
    accountingOpen,
    activeProfile?.entryType,
    activeProfile?.orgRole,
    accountsOpen,
    adminOpen,
    attributeOpen,
    inventoryOpen,
    logisticsOpen,
    languageCode,
    miscOpen,
    operationsOpen,
    orderOpen,
    pendingEmployeeCount,
    pendingApprovalCount,
    pendingOnboardingCount,
    missingSalesPriceCustomerCount,
    processMasterOpen,
    recordsOpen,
    isSystemAdminProfile,
    isSystemProfile,
    systemOpen,
    settingsOpen,
    myWorkOpen,
  ]);

  const navigationOrder = useNavigationOrder(isAuthenticated, `${activeProfile?.entryType}:${activeOrgId}:${user?.id}`, activeProfile?.entryType==='SYSTEM');
  const menuStructureBlueprint = useMemo(
    () => applyNavigationOrder(companyMenuBlueprint(baseMenuBlueprint, key => getUiMessage(key, key, languageCode), activeProfile?.orgType), navigationOrder.loaded?.order),
    [baseMenuBlueprint, languageCode, activeProfile?.orgType, navigationOrder.loaded]
  );

  const accessPolicyMenuBlueprint = useMemo(
    () =>
      baseMenuBlueprint
        .filter(
          (item) =>
            ![
              MENU_GROUP_KEYS.ATTRIBUTE,
              MENU_GROUP_KEYS.PROCESS_MASTER,
              MENU_GROUP_KEYS.SYSTEM,
            ].includes(item?.menuGroupKey)
        )
        .map((item) => {
          if (!item.isParent || !Array.isArray(item.children)) return item;

          return {
            ...item,
            children: item.children.filter(
              (child) => !['/system-setting', '/system-setting/access-policy'].includes(child.path)
            ),
          };
        }),
    [baseMenuBlueprint]
  );

  const menuItems = useMemo(() => {
    const navigationBlueprint = isSystemProfile ? organizeSystemMenu(baseMenuBlueprint, languageCode, SYSTEM_MENU_ICONS) : menuStructureBlueprint;
    return filterVisibleCompanyMenu(navigationBlueprint,hasPathAccess);
  }, [hasPathAccess, baseMenuBlueprint, menuStructureBlueprint, isSystemProfile, languageCode]);

  const sidebarItems = useMemo(()=>isSystemProfile?menuItems:compactCompanyMenu(menuItems,key=>getUiMessage(key,key,languageCode)),[isSystemProfile,menuItems,languageCode]);
  const flattenedMenuItems = useMemo(
    () => flattenNestedMenuItems(menuItems),
    [menuItems]
  );
  const resolveTabLabel = React.useCallback(
    (path) => resolvePageNaming(path, languageCode, key => getUiMessage(key, key, languageCode))?.title
      || flattenedMenuItems.find(item => item.path === toPathname(path))?.label || path,
    [languageCode, flattenedMenuItems]
  );
  const resolveRenderedTabLabel = React.useCallback(
    tab => resolveTabLabel(tab?.path || tab?.id || '') || tab?.label || '',
    [resolveTabLabel]
  );
  const tabsForRender = useMemo(() => {
    if (
      pendingNavigationPathRef.current &&
      pendingNavigationPathRef.current !== currentPath
    ) {
      return openTabs;
    }
    if (openTabs.some((tab) => tab.id === currentPath)) return openTabs;
    if (currentPath === EMPTY_WORKSPACE_PATH) {
      return openTabs;
    }
    if (skipAutoOpenPathRef.current === currentPath) {
      return openTabs;
    }
    if (
      currentPath === '/' ||
      currentPath === '/login' ||
      currentPath.startsWith('/auth')
    ) {
      return openTabs;
    }

    return [
      ...openTabs,
      {
        id: currentPath,
        label: resolveTabLabel(currentPath),
        path: currentRoutePath,
        isOptimistic: true,
      },
    ];
  }, [currentPath, currentRoutePath, openTabs, resolveTabLabel]);
  useEffect(() => {
    setMissingSalesPriceCustomerCount(0);
    if (!canViewCustomerMenu || !activeOrgId) return;
    const controller = new AbortController();
    const topics = [WORKSPACE_DATA_TOPICS.SALES_PRICES, WORKSPACE_DATA_TOPICS.ORDERS,
      WORKSPACE_DATA_TOPICS.STYLES, WORKSPACE_DATA_TOPICS.CUSTOMERS];
    let running = false, pending = false, timer;
    // A burst of related changes only needs one fresh count. Changes during
    // a read require a trailing fetch, not another concurrent snapshot.
    const schedule = () => {
      pending = true;
      if (!running && !timer) timer = setTimeout(refresh, 100);
    };
    const refresh = async () => {
      timer = null;
      pending = false;
      running = true;
      try {
        const data = await requestJSON('/customers' + buildQueryString({
          orgId: activeOrgId, quotation: '1', countOnly: 1,
        }), {forceRefresh:true, skipGlobalLoading:true, signal:controller.signal});
        if (!controller.signal.aborted && !pending) setMissingSalesPriceCustomerCount(data.total);
      } catch {
        // Keep the last confirmed count on temporary network failures.
      } finally {
        running = false;
        if (!controller.signal.aborted && pending) schedule();
      }
    };
    const unsubscribe = subscribeWorkspaceDataChanged(detail => {
      if (Number(detail?.orgId) > 0 && Number(detail.orgId) !== Number(activeOrgId)) return;
      if (topics.some(topic => hasWorkspaceDataTopic(detail, topic))) schedule();
    });
    schedule();
    return () => { unsubscribe(); clearTimeout(timer); controller.abort(); };
  }, [activeOrgId, canViewCustomerMenu]);
  useEffect(() => {
    if (!canViewEmployeeMenu) {
      setPendingEmployeeCount(0);
      return () => {};
    }
    fetchPendingEmployeeCount();
    return subscribeWorkspaceDataChanged(event=>{if(Number(event.orgId)===Number(activeOrgId)&&event.topics?.includes('employees'))void fetchPendingEmployeeCount();});
  }, [activeOrgId,canViewEmployeeMenu, fetchPendingEmployeeCount]);
  useEffect(() => {
    if (!canViewEmployeeMenu) return () => {};
    const activeOrgIdNumber = Number(activeOrgId);

    const handleMembershipUpdated = (event) => {
      const detail = event?.detail && typeof event.detail === 'object' ? event.detail : null;
      const changedOrgId = Number(detail?.orgId);
      if (
        Number.isFinite(changedOrgId) &&
        Number.isFinite(activeOrgIdNumber) &&
        changedOrgId > 0 &&
        activeOrgIdNumber > 0 &&
        changedOrgId !== activeOrgIdNumber
      ) {
        return;
      }

      const pendingCount = Number(detail?.pendingCount);
      if (canViewEmployeeMenu) {
        if (Number.isFinite(pendingCount) && pendingCount >= 0) {
          setPendingEmployeeCount(pendingCount);
        } else {
          fetchPendingEmployeeCount();
        }
      }
    };

    window.addEventListener(ORG_MEMBERSHIPS_UPDATED_EVENT, handleMembershipUpdated);
    return () => window.removeEventListener(ORG_MEMBERSHIPS_UPDATED_EVENT, handleMembershipUpdated);
  }, [
    activeOrgId,
    canViewEmployeeMenu,
    fetchPendingEmployeeCount,
  ]);
  useEffect(() => {
    if (!canViewSystemOnboardingMenu) {
      setPendingOnboardingCount(0);
      return () => {};
    }
    fetchPendingOnboardingCount();


  }, [canViewSystemOnboardingMenu, fetchPendingOnboardingCount]);

  // The core navigation logic, wrapped in useCallback for stability.
  const handleNavigation = React.useCallback(
    async (path, options) => {
      const requestedPath =
        typeof path === 'string' && path.trim() ? path : resolveAccessiblePath();
      const requestedPathname = toPathname(requestedPath);
      const nextPath = requestedPathname === '/' ? resolveAccessiblePath() : requestedPath;
      const nextPathname = toPathname(nextPath);
      const isEmptyWorkspaceNavigation = nextPathname === EMPTY_WORKSPACE_PATH;

      if (!hasPathAccess(nextPathname)) {
        setPendingTabPath('');
        const fallbackPath = resolveAccessiblePath();
        if (currentPath !== fallbackPath) {
          navigate(fallbackPath, { replace: true });
        }
        return;
      }

      // A brand-new tab is placed right after the tab the user is on right
      // now, not appended past whatever other tabs already happen to be
      // open. openTab() only uses this when the tab doesn't already exist
      // and no single-detail-tab replacePrefix slot applies.
      const openOptions = { insertAfterId: currentPath };
      const closeTabId =
        typeof options?.closeTabId === 'string' && options.closeTabId.trim()
          ? toPathname(options.closeTabId)
          : null;
      const skipUnsavedChangesCheck = options?.skipUnsavedChangesCheck === true;
      const isSamePathNavigation = nextPathname === currentPath;
      if (nextPathname.startsWith('/outsourcing-record/')) {
        openOptions.replacePrefix = '/outsourcing-record/';
      }
      if (isEmptyWorkspaceNavigation) {
        pendingTabOpenRef.current = null;
        if (closeTabId && !skipUnsavedChangesCheck) {
          const confirmed = await confirmDiscardUnsavedChanges({ path: closeTabId });
          if (!confirmed) return;
        }
        skipAutoOpenPathRef.current = EMPTY_WORKSPACE_PATH;
        if (nextPath && currentRoutePath !== nextPath) {
          setPendingTabPath('');
          pendingCloseTabRef.current = closeTabId;
          pendingNavigationPathRef.current = nextPathname;
          navigate(nextPath);
          schedulePendingNavigationCleanup(currentPathRef.current, nextPathname);
        } else if (closeTabId && currentPath !== closeTabId) {
          setPendingTabPath('');
          pendingCloseTabRef.current = null;
          closeTab(closeTabId);
        }
        return;
      }
      if (!isSamePathNavigation) {
        // For style detail pages, ensure only one is open at a time.
        if (nextPathname.startsWith('/style/') && nextPathname !== '/style') {
          openOptions.replacePrefix = '/style/';
        }
        // For order detail pages, ensure only one is open at a time.
        if (nextPathname.startsWith('/order/') && nextPathname !== '/order' && !isOrderShipmentWorkspacePath(nextPathname)) {
          openOptions.replacePrefix = '/order/';
        }
        // For work history detail pages, ensure only one detail tab is open.
        if (nextPathname.startsWith('/work-history/') && nextPathname !== '/work-history') {
          openOptions.replacePrefix = '/work-history/';
        }
        // For outsourcing record detail pages, ensure only one detail tab is open.
        if (nextPathname.startsWith('/outsourcing-record/') && nextPathname !== '/outsourcing-record') {
          openOptions.replacePrefix = '/outsourcing-record/';
        }
        // For attendance detail pages, ensure only one detail tab is open.
        if (nextPathname.startsWith('/attendance/') && nextPathname !== '/attendance') {
          openOptions.replacePrefix = '/attendance/';
        }
        // For customer detail pages, keep a single detail workspace open.
        if (nextPathname.startsWith('/customer/') && nextPathname !== '/customer') {
          openOptions.replacePrefix = '/customer/';
        }
        // For payroll detail pages, ensure only one detail tab is open.
        if (nextPathname.startsWith('/payroll/') && nextPathname !== '/payroll') {
          openOptions.replacePrefix = '/payroll/';
        }
      }

      // Moving to another preserved tab (or opening an additional tab) must
      // not discard the current form, so it must not be blocked by an unsaved
      // changes prompt. Confirm only paths that this navigation will actually
      // remove: an explicitly closed tab or the current detail tab replaced by
      // the single-detail-tab policy.
      if (!skipUnsavedChangesCheck) {
        const destructivePaths = new Set();
        if (closeTabId) destructivePaths.add(closeTabId);
        if (/^\/order\/[^/]+\/shipments$/.test(nextPathname)) {
          const previousPath = currentPath === nextPathname ? currentRoutePath : openTabs.find(tab => tab.id === nextPathname)?.path;
          const selectedShipment = path => new URLSearchParams(String(path || '').split('?')[1] || '').get('shipmentId') || '';
          if (previousPath && selectedShipment(previousPath) !== selectedShipment(nextPath)) destructivePaths.add(nextPathname);
        }
        if (nextPathname === '/work-history/new') {
          const previousPath = currentPath === nextPathname
            ? currentRoutePath : openTabs.find(tab => tab.id === nextPathname)?.path;
          const workRecordKind = path => new URLSearchParams(String(path || '').split('?')[1] || '').get('recordKind') === 'OUTSOURCING' ? 'OUTSOURCING' : 'EMPLOYEE';
          if (previousPath && workRecordKind(previousPath) !== workRecordKind(nextPath)) {
            destructivePaths.add(nextPathname);
          }
        }
        if (['/outsourcing-record/','/order/'].includes(openOptions.replacePrefix)) {
          openTabs.forEach(tab => {
            if (tab.id !== nextPathname && matchesTabReplacement(tab.id,openOptions.replacePrefix)) destructivePaths.add(tab.id);
          });
        }
        if (
          !isSamePathNavigation &&
          openOptions.replacePrefix &&
          matchesTabReplacement(currentPath,openOptions.replacePrefix)
        ) {
          destructivePaths.add(currentPath);
        }
        for (const destructivePath of destructivePaths) {
          const confirmed = await confirmDiscardUnsavedChanges({ path: destructivePath });
          if (!confirmed) return;
        }
      }

      const label = resolveTabLabel(nextPath);
      const nextTab = { id: nextPathname, label, path: nextPath };

      if (nextPath && currentRoutePath !== nextPath) {
        setPendingTabPath(nextPathname);
        // Do not expose a tab until React Router has actually committed the
        // destination. Lazy chunk failures can abort navigation while the
        // browser is still on /workspace; opening optimistically would leave
        // a tab whose content can never be selected.
        pendingTabOpenRef.current = {
          pathname: nextPathname,
          tab: nextTab,
          openOptions,
        };
        pendingCloseTabRef.current = closeTabId;
        pendingNavigationPathRef.current = nextPathname;
        navigate(nextPath);
        schedulePendingNavigationCleanup(currentPathRef.current, nextPathname);
      } else {
        pendingTabOpenRef.current = null;
        openTab(nextTab, openOptions);
        if (closeTabId && currentPath !== closeTabId) {
          setPendingTabPath('');
          pendingCloseTabRef.current = null;
          closeTab(closeTabId);
        }
      }
    },
    [
      closeTab,
      currentPath,
      currentRoutePath,
      confirmDiscardUnsavedChanges,
      hasPathAccess,
      navigate,
      openTab,
      openTabs,
      resolveAccessiblePath,
      resolveTabLabel,
      schedulePendingNavigationCleanup,
    ]
  );

  useEffect(() => {
    if (pendingNavigationPathRef.current) {
      if (pendingNavigationPathRef.current !== currentPath) {
        return;
      }
      pendingNavigationPathRef.current = null;
      const pendingTabOpen = pendingTabOpenRef.current;
      if (pendingTabOpen?.pathname === currentPath) {
        pendingTabOpenRef.current = null;
        openTab(pendingTabOpen.tab, pendingTabOpen.openOptions);
      }
      const pendingCloseTabId = pendingCloseTabRef.current;
      if (pendingCloseTabId && pendingCloseTabId !== currentPath) {
        pendingCloseTabRef.current = null;
        closeTab(pendingCloseTabId);
      }
    }

    const pendingManualClose = pendingManualTabCloseRef.current;
    if (pendingManualClose) {
      if (currentPath === pendingManualClose.targetPath) {
        pendingManualTabCloseRef.current = null;
        if (openTabs.some((tab) => tab.id === pendingManualClose.tabId)) {
          closeTab(pendingManualClose.tabId);
        }
      } else if (currentPath !== pendingManualClose.sourcePath) {
        pendingManualTabCloseRef.current = null;
      }
    }

    if (skipAutoOpenPathRef.current && currentPath !== skipAutoOpenPathRef.current) {
      skipAutoOpenPathRef.current = null;
    }

    if (isLoggingOutRef.current) return;
    if (
      currentPath === '/' ||
      currentPath === '/login' ||
      currentPath.startsWith('/auth') ||
      currentPath === EMPTY_WORKSPACE_PATH
    ) {
      return;
    }
    if (skipAutoOpenPathRef.current === currentPath) return;
    if (openTabs.some((tab) => tab.id === currentPath)) return;

    const label = resolveTabLabel(currentPath);
    openTab({ id: currentPath, label, path: currentRoutePath });
  }, [closeTab, currentPath, currentRoutePath, openTab, openTabs, resolveTabLabel]);

  useEffect(() => {
    if (!pendingTabPath) return () => {};
    if (currentPath !== pendingTabPath) return () => {};

    const timerId = window.setTimeout(() => {
      setPendingTabPath((prev) => (prev === currentPath ? '' : prev));
    }, 250);

    return () => window.clearTimeout(timerId);
  }, [currentPath, pendingTabPath]);

  useEffect(() => {
    if (!openTabs.some((tab) => toPathname(tab?.id || tab?.path || '') === EMPTY_WORKSPACE_PATH)) {
      return;
    }
    closeTab(EMPTY_WORKSPACE_PATH);
  }, [closeTab, openTabs]);

  useEffect(() => {
    openTabs.forEach((tab) => {
      const nextLabel = resolveRenderedTabLabel(tab);
      if (!nextLabel) return;
      if (tab.label === nextLabel) return;
      openTab({
        ...tab,
        label: nextLabel,
        path: tab.path || tab.id,
      }, { updateOnly: true });
    });
  }, [openTab, openTabs, resolveRenderedTabLabel]);

  useEffect(() => {
    if (
      currentPath === '/' ||
      currentPath === '/login' ||
      currentPath.startsWith('/auth')
    ) {
      return;
    }
    recentTabHistoryRef.current = [
      currentPath,
      ...recentTabHistoryRef.current.filter((tabId) => tabId !== currentPath),
    ];
  }, [currentPath]);

  useEffect(() => {
    if (!isKeepAliveCandidatePath(currentPath)) return;
    if (!routeOutlet) return;
    setMountedTabOutlets((prev) => {
      // A route outlet is a new React element on every navigation, even when the
      // pathname points back to an already-open workspace tab. Replacing the
      // cached element here remounts the whole page and silently resets local
      // form/query state. Keep the first instance until the tab is actually
      // closed; the cleanup effect below removes closed tab instances.
      if (prev.has(currentPath)) return prev;
      const next = new Map(prev);
      next.set(currentPath, routeOutlet);
      return next;
    });
  }, [currentPath, routeOutlet]);

  useEffect(() => {
    const keepAlivePaths = new Set(
      openTabs
        .map((tab) => toPathname(tab?.id || tab?.path || ''))
        .filter((path) => isKeepAliveCandidatePath(path))
    );
    if (isKeepAliveCandidatePath(currentPath)) {
      keepAlivePaths.add(currentPath);
    }
    setMountedTabOutlets((prev) => {
      let changed = false;
      const next = new Map(prev);
      prev.forEach((_value, path) => {
        if (keepAlivePaths.has(path)) return;
        next.delete(path);
        changed = true;
      });
      return changed ? next : prev;
    });
  }, [currentPath, openTabs]);

  useEffect(() => {
    const openTabIds = new Set(openTabs.map((tab) => tab.id));
    recentTabHistoryRef.current = recentTabHistoryRef.current.filter(
      (tabId) => tabId === currentPath || openTabIds.has(tabId)
    );
    workspaceScrollByPathRef.current.forEach((_scrollTop, tabId) => {
      if (tabId === currentPath || openTabIds.has(tabId)) return;
      workspaceScrollByPathRef.current.delete(tabId);
    });
  }, [currentPath, openTabs]);

  useEffect(() => {
    const blockedTabIds = openTabs
      .filter((tab) => !hasPathAccess(tab?.id))
      .map((tab) => tab.id);
    if (blockedTabIds.length === 0) return;

    blockedTabIds.forEach((tabId) => closeTab(tabId));
    if (blockedTabIds.includes(currentPath)) {
      navigate(resolveAccessiblePath(), { replace: true });
    }
  }, [closeTab, currentPath, hasPathAccess, navigate, openTabs, resolveAccessiblePath]);

  // Provide the navigation handler to the rest of the app via context.
  useEffect(() => {
    setNavigateToPath(handleNavigation);
  }, [handleNavigation, setNavigateToPath]);

  useEffect(() => {
    const normalizedActiveOrgId = Number(activeOrgId);
    return subscribeOrderDeleted((detail) => {
      const deletedOrderId = String(detail?.orderId || '').trim();
      if (!deletedOrderId) return;

      const eventOrgId = Number(detail?.orgId);
      if (
        Number.isFinite(eventOrgId) &&
        eventOrgId > 0 &&
        Number.isFinite(normalizedActiveOrgId) &&
        normalizedActiveOrgId > 0 &&
        eventOrgId !== normalizedActiveOrgId
      ) {
        return;
      }

      const deletedTabPath = `/order/${deletedOrderId}`;
      const hasDeletedTabOpen = openTabs.some(
        (tab) => toPathname(tab?.id || tab?.path || '') === deletedTabPath
      );

      if (currentPath === deletedTabPath) {
        handleNavigation('/order', {
          label: resolveTabLabel('/order'),
          closeTabId: deletedTabPath,
          skipUnsavedChangesCheck: true,
        });
        return;
      }

      if (hasDeletedTabOpen) {
        closeTab(deletedTabPath);
      }
    });
  }, [activeOrgId, closeTab, currentPath, handleNavigation, openTabs, resolveTabLabel]);

  const handleLogout = async () => {
    isLoggingOutRef.current = true;
    setPendingTabPath('');
    skipAutoOpenPathRef.current = '/login';
    pendingNavigationPathRef.current = null;
    pendingTabOpenRef.current = null;
    pendingCloseTabRef.current = null;
    pendingManualTabCloseRef.current = null;
    recentTabHistoryRef.current = [];
    workspaceScrollByPathRef.current.clear();
    setMountedTabOutlets(new Map());
    cancelAllTrackedRequests('logout');
    resetWorkspace();

    try {
      await signOut();
    } finally {
      resetWorkspace();
      navigate('/login', { replace: true });
    }
  };
  const handleLanguageButtonClick = React.useCallback((nextLanguageCode) => {
    setLanguageCode(nextLanguageCode);
  }, [setLanguageCode]);

  const handleMenuItemClick = (path) => {
    handleNavigation(path); // Use the centralized handler
    if (window.innerWidth < 900) { // md breakpoint
      setSidebarOpen(false);
    }
  };

  const handleTabChange = React.useCallback((event, newValue) => {
    // User clicks a tab: make URL the only source of truth.
    const selectedTab = tabsForRender.find((tab) => tab.id === newValue);
    // Pass the existing label so tabs with custom labels (e.g. style detail) are not reset.
    handleNavigation(selectedTab?.path || newValue, {
      label: selectedTab ? resolveRenderedTabLabel(selectedTab) : selectedTab?.label,
    });
  }, [handleNavigation, resolveRenderedTabLabel, tabsForRender]);

  const handleCloseTab = React.useCallback(async (e, tabIdToClose) => {
    e.preventDefault();
    e.stopPropagation();

    const closingTab = openTabs.find((tab) => tab.id === tabIdToClose);
    if (!closingTab) return false;
    const confirmed = await confirmDiscardUnsavedChanges({ path: tabIdToClose });
    if (!confirmed) return false;
    pendingManualTabCloseRef.current = null;

    const remainingTabs = openTabs.filter((tab) => tab.id !== tabIdToClose);
    recentTabHistoryRef.current = recentTabHistoryRef.current.filter(
      (tabId) => tabId !== tabIdToClose
    );

    // If we are closing the currently active tab, route using recent tab history.
    if (currentPath === tabIdToClose) {
      // Keep reads for preserved/background pages and cache fills alive when closing a tab.
      // Logout still cancels all authenticated requests.
      if (remainingTabs.length === 0) {
        skipAutoOpenPathRef.current = EMPTY_WORKSPACE_PATH;
        pendingCloseTabRef.current = tabIdToClose;
        pendingNavigationPathRef.current = EMPTY_WORKSPACE_PATH;
        pendingManualTabCloseRef.current = {
          tabId: tabIdToClose,
          targetPath: EMPTY_WORKSPACE_PATH,
          sourcePath: currentPath,
        };
        if (currentPath === EMPTY_WORKSPACE_PATH) {
          pendingNavigationPathRef.current = null;
          pendingCloseTabRef.current = null;
          pendingManualTabCloseRef.current = null;
          closeTab(tabIdToClose);
          return;
        }
        navigate(EMPTY_WORKSPACE_PATH, { replace: true });
        schedulePendingNavigationCleanup(currentPathRef.current, EMPTY_WORKSPACE_PATH);
        return;
      }
      const remainingTabById = new Map(remainingTabs.map((tab) => [tab.id, tab]));
      const recentFallbackId = recentTabHistoryRef.current.find((tabId) =>
        remainingTabById.has(tabId)
      );
      const fallbackTab = recentFallbackId
        ? remainingTabById.get(recentFallbackId)
        : remainingTabs[remainingTabs.length - 1] || null;
      const fallbackPath =
        fallbackTab?.path ||
        fallbackTab?.id ||
        resolveAccessiblePath({ excludePaths: [tabIdToClose] });
      const fallbackPathname = toPathname(fallbackPath);
      if (fallbackPathname === currentPath) {
        pendingCloseTabRef.current = null;
        pendingNavigationPathRef.current = null;
        pendingManualTabCloseRef.current = null;
        closeTab(tabIdToClose);
        return;
      }
      pendingCloseTabRef.current = tabIdToClose;
      pendingNavigationPathRef.current = fallbackPathname;
      pendingManualTabCloseRef.current = {
        tabId: tabIdToClose,
        targetPath: fallbackPathname,
        sourcePath: currentPath,
      };
      navigate(fallbackPath);
      schedulePendingNavigationCleanup(currentPathRef.current, fallbackPathname);

      return;
    }

    // After (potentially) setting the new active tab, remove the closed tab from the list.
    closeTab(tabIdToClose);
  }, [
    closeTab,
    confirmDiscardUnsavedChanges,
    currentPath,
    navigate,
    openTabs,
    resolveAccessiblePath,
    schedulePendingNavigationCleanup,
  ]);

  const handleCloseAllTabs = React.useCallback(async () => {
    if (!await confirmDiscardUnsavedChanges()) return;
    const sourcePath = currentPathRef.current;
    const activeTab = openTabs.find(tab => tab.id === sourcePath);
    skipAutoOpenPathRef.current = EMPTY_WORKSPACE_PATH;
    pendingCloseTabRef.current = activeTab?.id || null;
    pendingManualTabCloseRef.current = activeTab ? { tabId: activeTab.id, targetPath: EMPTY_WORKSPACE_PATH, sourcePath } : null;
    pendingNavigationPathRef.current = EMPTY_WORKSPACE_PATH;
    recentTabHistoryRef.current = [];
    openTabs.filter(tab => tab.id !== activeTab?.id).forEach(tab => closeTab(tab.id));
    navigate(EMPTY_WORKSPACE_PATH, { replace: true });
    schedulePendingNavigationCleanup(currentPathRef.current, EMPTY_WORKSPACE_PATH);
  }, [confirmDiscardUnsavedChanges, openTabs, closeTab, navigate, schedulePendingNavigationCleanup]);

  const isCurrentPathKeepAlive = isKeepAliveCandidatePath(currentPath);
  const shouldRenderLiveOutlet =
    !isCurrentPathKeepAlive || !mountedTabOutlets.has(currentPath);
  // /workspace deliberately has no routed page component. It is the neutral
  // workspace home even when other tabs remain open, so key the home screen
  // only from the URL. Requiring zero tabs left a completely blank body when
  // the header logo navigated home while keeping tabs available.
  const isEmptyWorkspaceScreen = currentPath === EMPTY_WORKSPACE_PATH;
  const emptyWorkspaceHint = resolveLocalizedLabel(
    EMPTY_WORKSPACE_HINT,
    languageCode
  );
  const getMenuItemSx = React.useCallback(
    ({ selected = false, nestedLevel = 0, disabled = false } = {}) => {
      const baseSx = {
        mx: 1.25, my: 0.35, width: 'auto', borderRadius: 'var(--ui-control-radius, 8px)', minHeight: 'var(--ui-navigation-height, 42px)',
        cursor: disabled ? 'default' : 'pointer', color: 'text.secondary',
        '& .MuiListItemText-primary': { fontSize: 'var(--ui-body-font-size)', fontWeight: selected ? 650 : 500 },
        '& .MuiSvgIcon-root': { fontSize: 20 },
        ...(nestedLevel > 0 ? { pl: 2 + nestedLevel * 1.5 } : {}),
      };

      if (disabled) {
        return {
          ...baseSx,
          backgroundColor: 'rgba(0, 0, 0, 0.03)',
          color: 'text.disabled',
          '& .MuiListItemIcon-root': {
            color: 'text.disabled',
          },
          '&.Mui-disabled': {
            opacity: 1,
            cursor: 'not-allowed',
          },
          '&:hover': {
            backgroundColor: 'rgba(0, 0, 0, 0.03)',
          },
        };
      }

      if (selected) {
        return {
          ...baseSx,
          backgroundColor: 'rgba(25, 118, 210, 0.08)',
          color: 'primary.main',
          '& .MuiListItemIcon-root': {
            color: 'primary.main',
          },
          '&:hover': {
            backgroundColor: 'rgba(25, 118, 210, 0.12)',
          },
        };
      }

      return {
        ...baseSx,
        '&:hover': {
          backgroundColor: 'rgba(0, 0, 0, 0.04)',
        },
      };
    },
    []
  );
  const renderNestedMenuItems = React.useCallback(
    (items = [], nestedLevel = 1) =>
      (Array.isArray(items) ? items : []).map((item, index) => {
        const left = theme => theme.spacing(2 + nestedLevel * 1.5);
        const branch = hierarchyBranch({
          left,
          width: 18,
          continued: index < items.length - 1,
        });
        if (hasNestedMenuChildren(item)) {
          const isGroupSelected = hasSelectedNestedMenuItem(item, currentPath);
          const hasNotification = hasActiveMenuNotification(item);
          return (
            <React.Fragment key={item.path || `${item.label}-${nestedLevel}`}>
              <Box
                sx={{
                  ...branch,
                  pl: theme => `calc(${left(theme)} + 26px)`,
                  pr: 2,
                  pt: 1.25,
                  pb: 0.5,
                }}
              >
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    color: isGroupSelected ? 'primary.main' : 'text.secondary',
                  }}
                >
                  <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
                    {item.label}
                    {hasNotification && <NotificationIndicator label={['/dashboard','/approval-inbox'].includes(item.path)?`${languageCode==='ko'?'\uBBF8\uCC98\uB9AC \uACB0\uC7AC':languageCode==='vi'?'Ch\u1EDD duy\u1EC7t':'Pending approvals'}: ${pendingApprovalCount}`:undefined}/>}
                  </Box>
                </Typography>
              </Box>
              <List component="div" disablePadding sx={index < items.length - 1 ? {
                '&::before': { content: '""', position: 'absolute', top: 0, bottom: 0, left, borderLeft: 1, borderColor: 'divider', pointerEvents: 'none' },
              } : undefined}>
                {renderNestedMenuItems(item.children, nestedLevel + 1)}
              </List>
            </React.Fragment>
          );
        }

        const isItemSelected = matchesView(item, currentPath)||(item.mergedEntry&&item.accessChildren.some(child=>matchesMenuPath(child.path,currentPath)));
        const isItemDisabled = Boolean(item.disabled);

        return (
          <Box key={item.path} sx={{display:'flow-root',...branch}}>
            <ListItemButton
              disabled={isItemDisabled}
              onClick={() => {
                if (isItemDisabled) return;
                handleMenuItemClick(item.path);
              }}
              aria-current={isItemSelected?'page':undefined}
              selected={isItemSelected}
              sx={getMenuItemSx({
                selected: isItemSelected,
                nestedLevel,
                disabled: isItemDisabled,
              })}
            >
              <ListItemIcon sx={{ minWidth: '40px' }} />
              <ListItemText
                primary={(
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <span>{item.label}</span>
                    {item.notificationActive && <NotificationIndicator label={['/dashboard','/approval-inbox'].includes(item.path)?`${languageCode==='ko'?'\uBBF8\uCC98\uB9AC \uACB0\uC7AC':languageCode==='vi'?'Ch\u1EDD duy\u1EC7t':'Pending approvals'}: ${pendingApprovalCount}`:undefined}/>}
                  </Box>
                )}
              />
            </ListItemButton>
          </Box>
        );
      }),
    [currentPath, getMenuItemSx, handleMenuItemClick, activeOrgId, activeProfile?.orgRole, languageCode, pendingApprovalCount]
  );

  const sidebarContent = (
    <Box sx={{ width: DRAWER_WIDTH, height: '100%', display: 'flex', flexDirection: 'column' }}>
      <List sx={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', pt: { xs: 1, md: 0 } }}>
        {sidebarItems.map((menu) => {
          const isMenuSelected = !menu.isParent && matchesView(menu, currentPath);
          const isMenuDisabled = Boolean(menu.disabled);
          const hasNotification = hasActiveMenuNotification(menu);

          return (
            <Box component="li" key={menu.menuGroupKey || menu.path} sx={{ listStyle: 'none', flexShrink: 0, mt: !isSystemProfile && sidebarItems.at(-1)?.menuGroupKey === MENU_GROUP_KEYS.SETTINGS && menu.menuGroupKey === MENU_GROUP_KEYS.SETTINGS ? 'auto' : 0 }}>
            <ListItemButton
              component="div"
              disabled={isMenuDisabled}
              onClick={() => {
                if (isMenuDisabled) return;
                if (menu.isParent) {
                  if (menu.isOpen) {
                    setExpandedMenuGroup(null);
                  } else {
                    setExpandedMenuGroup(menu.menuGroupKey || null);
                  }
                  return;
                }
                handleMenuItemClick(menu.path);
              }}
              aria-expanded={menu.isParent?Boolean(menu.isOpen):undefined}
              aria-current={isMenuSelected?'page':undefined}
              selected={isMenuSelected}
              sx={getMenuItemSx({ selected: isMenuSelected, disabled: isMenuDisabled })}
            >
              <ListItemIcon sx={{ minWidth: '40px' }}>{menu.icon}</ListItemIcon>
              <ListItemText
                primary={(
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <span>{menu.label}</span>
                    {hasNotification && <NotificationIndicator label={['/dashboard','/approval-inbox'].includes(menu.path)?`${languageCode==='ko'?'\uBBF8\uCC98\uB9AC \uACB0\uC7AC':languageCode==='vi'?'Ch\u1EDD duy\u1EC7t':'Pending approvals'}: ${pendingApprovalCount}`:undefined}/>}
                  </Box>
                )}
              />
              {menu.isParent && (menu.isOpen ? <ExpandLessIcon /> : <ExpandMoreIcon />)}
            </ListItemButton>
            {menu.isParent && (
              <Collapse in={menu.isOpen} timeout={120}>
                <List component="div" disablePadding>
                  {renderNestedMenuItems(menu.children, 1)}
                </List>
              </Collapse>
            )}
            </Box>
          );
        })}
      </List>

      <Divider />
      <List>
        <ListItemButton onClick={handleLogout} sx={{ '&:hover': { backgroundColor: 'rgba(211, 47, 47, 0.08)' } }}>
          <ListItemIcon sx={{ color: '#d32f2f' }}>
            <LogoutIcon />
          </ListItemIcon>
          <ListItemText
            primary={getUiMessage('menu.logout', 'Logout', languageCode)}
            sx={{ color: '#d32f2f' }}
          />
        </ListItemButton>
      </List>
    </Box>
  );

  return (
    <MenuBlueprintContext.Provider value={accessPolicyMenuBlueprint}><NavigationMenuContext.Provider value={menuItems}><ManagementPeriodProvider><Box sx={{ display: 'flex', height: '100vh', overflow: 'hidden', bgcolor: 'background.default' }}>
      {/* Header */}
      <AppBar ref={appBarRef} position="fixed" sx={{ zIndex: 1201, bgcolor: 'white', color: 'text.primary' }}>
        <Toolbar
          sx={{
            position: 'relative',
            minHeight: { xs: '56px', sm: '64px' },
            height: { xs: '56px', sm: '64px' },
            px: { xs: 1, sm: 2 },
          }}
        >
          <IconButton
            color="inherit"
            aria-label="toggle menu"
            edge="start"
            onClick={toggleSidebar}
            sx={{ mr: 2, display: { md: 'none' } }}
          >
            <MenuIcon />
          </IconButton>
          <Box sx={{ flexGrow: 1 }}>
            <Button
              color="primary"
              onClick={() => handleNavigation(EMPTY_WORKSPACE_PATH)}
              sx={{
                fontSize: { xs: '1.1rem', sm: '1.25rem' },
                fontWeight: 'bold',
                textTransform: 'none',
                minWidth: 0,
                maxWidth: { xs: 170, sm: 260, md: 360 },
                px: 0.5,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                lineHeight: 1.2,
              }}
            >
              {activeOrgName || 'BARO'}
            </Button>
          </Box>


          <Button
            color="inherit"
            disabled={!hasPathAccess('/personal-settings')}
            onClick={event=>setUserMenuAnchor(event.currentTarget)} aria-haspopup="menu" aria-expanded={Boolean(userMenuAnchor)}
            startIcon={<AccountCircleIcon fontSize="small" />}
            sx={{
              mr: 1,
              minWidth: 0,
              px: 1,
              color: 'text.secondary',
              textTransform: 'none',
              maxWidth: { xs: 160, sm: 240, md: 320 },
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              '& .MuiButton-startIcon': {
                mr: 0.5,
                color: 'text.secondary',
              },
            }}
          >
            {activeUserSummary}
          </Button>

          <Menu anchorEl={userMenuAnchor} open={Boolean(userMenuAnchor)} onClose={()=>setUserMenuAnchor(null)}>
            <MenuItem disabled={!hasPathAccess('/personal-settings')} onClick={()=>{setUserMenuAnchor(null);handleNavigation('/personal-settings',{label:getUiMessage('menu.personalSettings','Personal settings',languageCode)});}}>{getUiMessage('menu.personalSettings','Personal settings',languageCode)}</MenuItem>
            <Divider/><MenuItem onClick={()=>{setUserMenuAnchor(null);handleLogout();}}>{getUiMessage('menu.logout','Logout',languageCode)}</MenuItem>
          </Menu>
          <LanguageSwitcher
            languageCode={languageCode}
            onChange={handleLanguageButtonClick}
          />

        </Toolbar>
      </AppBar>

      {/* Sidebar */}
      <Drawer
        variant="permanent"
        sx={{
          display: { xs: 'none', md: 'block' },
          '& .MuiDrawer-paper': {
            width: DRAWER_WIDTH,
            boxSizing: 'border-box',
            top: headerOffset,
            height: `calc(100% - ${headerOffset})`,
            borderRight: '1px solid #e7ecf2',
            overflowX: 'hidden',
          },
        }}
      >
        {sidebarContent}
      </Drawer>
      <Drawer
        variant="temporary"
        open={sidebarOpen && compactNavigation}
        onClose={() => setSidebarOpen(false)}
        sx={{
          display: { xs: 'block', md: 'none' },
          '& .MuiDrawer-paper': {
            width: DRAWER_WIDTH,
            boxSizing: 'border-box',
            top: headerOffset,
            height: `calc(100% - ${headerOffset})`,
          },
        }}
      >
        {sidebarContent}
      </Drawer>

      {/* Main Content */}
      <Box
        component="main"
        sx={{
          flexGrow: 1,
          minWidth: 0,
          pl: { md: `${DRAWER_WIDTH}px` },
          pt: headerOffset,
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          height: '100%',
          boxSizing: 'border-box',
        }}
      >
        <WorkspaceTabsBar
          currentPath={currentPath}
          pendingTabPath={pendingTabPath}
          tabsForRender={tabsForRender}
          onTabChange={handleTabChange}
          onCloseTab={handleCloseTab}
          onCloseAllTabs={handleCloseAllTabs}
          resolveRenderedTabLabel={resolveRenderedTabLabel}
        />

        <Box
          ref={workspaceScrollRef}
          data-workspace-viewport
          sx={{
            flexGrow: 1,
            minWidth: 0,
            minHeight: 0,
            overflowY: 'auto',
            overflowX: 'hidden',
            bgcolor: 'background.default',
            position: 'relative',
          }}
        >
          {isEmptyWorkspaceScreen ? (
            <Box
              sx={{
                minHeight: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                px: 2,
              }}
            >
              <Stack spacing={1.5} alignItems="center">
                <Typography
                  sx={{
                    fontSize: { xs: '2.4rem', md: '3.4rem' },
                    fontWeight: 800,
                    letterSpacing: '0.2em',
                    lineHeight: 1,
                    color: 'rgba(15, 23, 42, 0.82)',
                    textTransform: 'uppercase',
                  }}
                >
                  LINEOS
                </Typography>
                <Typography
                  variant="body1"
                  sx={{
                    color: 'text.secondary',
                    fontWeight: 500,
                  }}
                >
                  {emptyWorkspaceHint}
                </Typography>
              </Stack>
            </Box>
          ) : (
            <>
              {Array.from(mountedTabOutlets.entries()).map(([path, element]) => (
                <RequestScopeBoundary
                  key={path}
                  scopeId={path}
                  active={currentPath === path}
                >
                  <Box
                    sx={{
                      display: currentPath === path ? 'flex' : 'none',
                      flexDirection: 'column',
                      minHeight: '100%',
                      minWidth: 0,
                    }}
                  >
                    <PageNamingProvider onSwitch={handleNavigation} path={currentPath === path ? currentRoutePath : openTabs.find(tab => tab.id === path)?.path || path}><WorkspaceDialogScope viewportRef={workspaceScrollRef} active={currentPath === path}><WorkspacePageBoundary>{element}</WorkspacePageBoundary></WorkspaceDialogScope></PageNamingProvider>
                  </Box>
                </RequestScopeBoundary>
              ))}
              {shouldRenderLiveOutlet && isCurrentPathKeepAlive ? (
                <RequestScopeBoundary scopeId={currentPath} active>
                  <PageNamingProvider onSwitch={handleNavigation} path={currentRoutePath}><WorkspaceDialogScope viewportRef={workspaceScrollRef} active><WorkspacePageBoundary>{routeOutlet}</WorkspacePageBoundary></WorkspaceDialogScope></PageNamingProvider>
                </RequestScopeBoundary>
              ) : null}
              {shouldRenderLiveOutlet && !isCurrentPathKeepAlive ? <PageNamingProvider onSwitch={handleNavigation} path={currentRoutePath}><WorkspacePageBoundary key={currentPath}>{routeOutlet}</WorkspacePageBoundary></PageNamingProvider> : null}
            </>
          )}
        </Box>
      </Box>
    </Box></ManagementPeriodProvider></NavigationMenuContext.Provider></MenuBlueprintContext.Provider>
  );
};

export default MainLayout;
