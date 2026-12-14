import {matchesTabReplacement} from '../utils/workspaceTabPolicy.mjs';
import {explainUserNotice} from '../utils/userNotice';
import {createNotificationQueue} from '../utils/notificationQueue.mjs';
import {NOTIFICATION_EVENT} from '../utils/appNotifications';
import NotificationToast from '../components/NotificationToast';
import PageDialogProvider,{usePageDialogs} from '../components/PageDialogProvider';
import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useRef,
  useMemo,
  useEffect,
} from 'react';

const AppStateContext = createContext(null);
const AppActionsContext = createContext(null);

// AppProvider component
export const AppProvider = ({ children }) => <PageDialogProvider><AppProviderState>{children}</AppProviderState></PageDialogProvider>;
const AppProviderState = ({ children }) => {
  const dialogs=usePageDialogs(),discardPending=useRef(false);
  const [isLoading, setIsLoading] = useState(false);
  const [notification, setNotification] = useState(null);
  const notifications=useRef(null);
  if(!notifications.current)notifications.current=createNotificationQueue(setNotification);
  useEffect(()=>()=>notifications.current.dispose(),[]);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // --- Tab State ---
  const [openTabs, setOpenTabs] = useState([]);
  const unsavedGuardsRef = useRef(new Map());
  const externalChangeSourcesRef = useRef(new Map());

  const setTabEditing = useCallback((tabId, editing) => {
    setOpenTabs((tabs) => {
      if (!tabs.some((tab) => tab.id === tabId && Boolean(tab.isEditing) !== Boolean(editing))) return tabs;
      return tabs.map((tab) => tab.id === tabId ? { ...tab, isEditing: Boolean(editing) } : tab);
    });
  }, []);

  const openTab = useCallback((tab, options) => {
    tab = { ...tab, isEditing: Array.from(unsavedGuardsRef.current.values()).some(guard => guard.isDirty && guard.path === tab.id) };
    setOpenTabs((prev) => {
      if (options?.updateOnly && !prev.some(item => item.id === tab.id)) return prev;
      let tabs = prev;
      let changed = false;
      const pattern = options?.updateOnly ? null : options?.replacePrefix ||
        (tab.id.startsWith('/outsourcing-record/') ? '/outsourcing-record/' : null);
      let replacementIndex = -1;

      // If a replacement pattern is given, first remove old tabs matching it.
      if (pattern) {
        const removedTabs = tabs.filter((t) => t.id !== tab.id && matchesTabReplacement(t.id,pattern));
        replacementIndex = tabs.findIndex((t) => t.id !== tab.id && matchesTabReplacement(t.id,pattern));
        removedTabs.forEach((removedTab) => {
          const removedPath = String(removedTab?.id || '').trim();
          if (!removedPath) return;
          Array.from(unsavedGuardsRef.current.keys()).forEach((guardKey) => {
            const guard = unsavedGuardsRef.current.get(guardKey);
            if (!guard || String(guard.path || '').trim() !== removedPath) return;
            unsavedGuardsRef.current.delete(guardKey);
          });
        });
        const filtered = tabs.filter((t) => t.id === tab.id || !matchesTabReplacement(t.id,pattern));
        if (filtered.length !== tabs.length) {
          changed = true;
          tabs = filtered;
        }
      }

      const existingIndex = tabs.findIndex((t) => t.id === tab.id);
      if (existingIndex >= 0) {
        const existingTab = tabs[existingIndex];
        const nextPath = tab.path ?? existingTab.path;
        const nextLabel = tab.label ?? existingTab.label;
        if (existingTab.path !== nextPath || existingTab.label !== nextLabel || Boolean(existingTab.isEditing) !== tab.isEditing) {
          changed = true;
          tabs = tabs.map((item, index) =>
            index === existingIndex
              ? {
                  ...item,
                  ...tab,
                  path: nextPath,
                  label: nextLabel,
                }
              : item
          );
        }
      } else {
        changed = true;
        // Route-driven opens also arrive here without navigation options. Keep
        // create/detail tabs next to their closest open list, regardless of
        // which unrelated tabs were opened later.
        const pathname = String(tab.id).split(/[?#]/)[0].replace(/\/$/, '');
        const parentTab = tabs.reduce((closest, candidate) => {
          const candidatePath = String(candidate.id).split(/[?#]/)[0].replace(/\/$/, '');
          if (!candidatePath || !pathname.startsWith(`${candidatePath}/`)) return closest;
          return !closest || candidatePath.length > closest.path.length
            ? { id: candidate.id, path: candidatePath }
            : closest;
        }, null);
        const insertAfterId = parentTab?.id || options?.insertAfterId;
        const insertAfterIndex = insertAfterId
          ? tabs.findIndex((item) => item.id === insertAfterId)
          : -1;
        if (insertAfterIndex >= 0) {
          tabs = [
            ...tabs.slice(0, insertAfterIndex + 1),
            tab,
            ...tabs.slice(insertAfterIndex + 1),
          ];
        } else if (replacementIndex >= 0) {
          tabs = [
            ...tabs.slice(0, replacementIndex),
            tab,
            ...tabs.slice(replacementIndex),
          ];
        } else {
          // No open parent or origin: append an independent tab.
          tabs = [...tabs, tab];
        }
      }

      return changed ? tabs : prev;
    });
  }, []);

  const markTabChanged = useCallback((tabId, source = 'default') => {
    const normalizedTabId = String(tabId || '').trim();
    if (!normalizedTabId) return;
    const sources = externalChangeSourcesRef.current.get(normalizedTabId) || new Set();
    sources.add(source);
    externalChangeSourcesRef.current.set(normalizedTabId, sources);
    setOpenTabs((prev) => {
      let changed = false;
      const next = prev.map((tab) => {
        if (tab.id !== normalizedTabId || tab.hasExternalChanges) return tab;
        changed = true;
        return { ...tab, hasExternalChanges: true };
      });
      return changed ? next : prev;
    });
  }, []);

  const clearTabChanged = useCallback((tabId, source = 'default') => {
    const normalizedTabId = String(tabId || '').trim();
    if (!normalizedTabId) return;
    const sources = externalChangeSourcesRef.current.get(normalizedTabId);
    if (!sources?.delete(source)) return;
    if (sources.size) return;
    externalChangeSourcesRef.current.delete(normalizedTabId);
    setOpenTabs((prev) => {
      let changed = false;
      const next = prev.map((tab) => {
        if (tab.id !== normalizedTabId || !tab.hasExternalChanges) return tab;
        changed = true;
        const { hasExternalChanges: _hasExternalChanges, ...rest } = tab;
        return rest;
      });
      return changed ? next : prev;
    });
  }, []);

  const closeTab = useCallback((tabId) => {
    const normalizedTabId = String(tabId || '').trim();
    if (normalizedTabId) {
      Array.from(unsavedGuardsRef.current.keys()).forEach((guardKey) => {
        const guard = unsavedGuardsRef.current.get(guardKey);
        if (!guard || String(guard.path || '').trim() !== normalizedTabId) return;
        unsavedGuardsRef.current.delete(guardKey);
      });
    }
    setOpenTabs((prevOpenTabs) => {
      const nextTabs = prevOpenTabs.filter((t) => t.id !== tabId);
      return nextTabs.length === prevOpenTabs.length ? prevOpenTabs : nextTabs;
    });
  }, []);

  const resetWorkspace = useCallback(() => {
    setOpenTabs([]);
    setSidebarOpen(false);
    notifications.current.dispose();setNotification(null);
    unsavedGuardsRef.current.clear();
  }, []);

  const syncEditingTabs = useCallback(() => {
    const dirtyPaths = new Set(Array.from(unsavedGuardsRef.current.values()).filter(g => g.isDirty).map(g => g.path));
    setOpenTabs(tabs => {
      if (tabs.every(tab => Boolean(tab.isEditing) === dirtyPaths.has(tab.id))) return tabs;
      return tabs.map(tab => ({ ...tab, isEditing: dirtyPaths.has(tab.id) }));
    });
  }, []);

  const setUnsavedChangesGuard = useCallback((guardKey, options = {}) => {
    const key = String(guardKey || '').trim();
    if (!key) return;
    const isDirty = Boolean(options?.isDirty);
    if (!isDirty) {
      unsavedGuardsRef.current.delete(key);
      syncEditingTabs();
      return;
    }
    unsavedGuardsRef.current.set(key, {
      isDirty: true,
      message:
        typeof options?.message === 'string' ? options.message.trim() : '',
      path: typeof options?.path === 'string' ? options.path.trim() : '',
    });
    syncEditingTabs();
  }, [syncEditingTabs]);

  const clearUnsavedChangesGuard = useCallback((guardKey) => {
    const key = String(guardKey || '').trim();
    if (!key) return;
    unsavedGuardsRef.current.delete(key);
    syncEditingTabs();
  }, [syncEditingTabs]);

  const hasUnsavedChanges = useCallback((options = {}) => {
    const targetPath = typeof options?.path === 'string' ? options.path.trim() : '';
    if (!targetPath) {
      return Array.from(unsavedGuardsRef.current.values()).some((guard) => guard?.isDirty);
    }
    return Array.from(unsavedGuardsRef.current.values()).some(
      (guard) => guard?.isDirty && String(guard?.path || '').trim() === targetPath
    );
  }, []);

  const confirmDiscardUnsavedChanges = useCallback(async (options = {}) => {
    const fallbackMessage =
      typeof options?.message === 'string' ? options.message.trim() : '';
    const targetPath = typeof options?.path === 'string' ? options.path.trim() : '';
    const dirtyGuards = Array.from(unsavedGuardsRef.current.values()).filter((guard) => {
      if (!guard?.isDirty) return false;
      if (!targetPath) return true;
      return String(guard?.path || '').trim() === targetPath;
    });
    if (dirtyGuards.length === 0) return true;
    if (discardPending.current) return false;
    const messageFromGuard = dirtyGuards
      .map((guard) => String(guard?.message || '').trim())
      .find(Boolean);
    const confirmMessage =
      fallbackMessage ||
      messageFromGuard ||
      '';
    discardPending.current=true;
    try{return await dialogs.confirm(confirmMessage,{purpose:'discard'});}finally{discardPending.current=false;}
  }, [dialogs]);

  const showNotification=useCallback((message,type='info',options)=>notifications.current.show(['error','warning'].includes(type)?explainUserNotice({},message):message,type,options),[]);
  const dismissNotification=useCallback(()=>notifications.current.dismiss(),[]);
  const removeNotification=useCallback(source=>notifications.current.remove(source),[]);
  useEffect(()=>{const receive=event=>showNotification(event.detail?.message,event.detail?.type);window.addEventListener(NOTIFICATION_EVENT,receive);return()=>window.removeEventListener(NOTIFICATION_EVENT,receive);},[showNotification]);

  // Toggle sidebar
  const toggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => !prev);
  }, []);

  const [factories, setFactories] = useState([]);

  const [roles, setRoles] = useState([]);

  // Keep navigation handler in a ref to avoid function identity churn across renders.
  const navigateToPathRef = useRef((..._args) => {
    console.warn('navigateToPath is not implemented');
  });
  const navigateToPath = useCallback((...args) => navigateToPathRef.current(...args), []);
  const setNavigateToPath = useCallback((nextHandler) => {
    navigateToPathRef.current =
      typeof nextHandler === 'function'
        ? nextHandler
        : () => console.warn('navigateToPath is not implemented');
  }, []);

  const stateValue = useMemo(
    () => ({
      isLoading,
      notification,
      sidebarOpen,
      openTabs,
      factories,
      roles,
    }),
    [
      factories,
      isLoading,
      notification,
      openTabs,
      roles,
      sidebarOpen,
    ]
  );

  const actionsValue = useMemo(
    () => ({
      setIsLoading,
      showNotification,
      dismissNotification,
      removeNotification,
      setSidebarOpen,
      toggleSidebar,
      openTab,
      closeTab,
      markTabChanged,
      setTabEditing,
      clearTabChanged,
      resetWorkspace,
      setFactories,
      setRoles,
      navigateToPath,
      setNavigateToPath,
      setUnsavedChangesGuard,
      clearUnsavedChangesGuard,
      hasUnsavedChanges,
      confirmDiscardUnsavedChanges,
    }),
    [
      clearUnsavedChangesGuard,
      clearTabChanged,
      closeTab,
      confirmDiscardUnsavedChanges,
      dismissNotification,
      hasUnsavedChanges,
      navigateToPath,
      markTabChanged,
      setTabEditing,
      openTab,
      resetWorkspace,
      setUnsavedChangesGuard,
      setNavigateToPath,
      showNotification,
      toggleSidebar,
    ]
  );

  return (
    <AppActionsContext.Provider value={actionsValue}>
      <AppStateContext.Provider value={stateValue}>
        {children}
        <NotificationToast notification={notification} onClose={dismissNotification}/>
      </AppStateContext.Provider>
    </AppActionsContext.Provider>
  );
};

export const useAppState = () => {
  const context = useContext(AppStateContext);
  if (!context) {
    throw new Error('useAppState must be used within an AppProvider');
  }
  return context;
};

export const useOptionalAppActions = () => useContext(AppActionsContext);

export const useAppActions = () => {
  const context = useContext(AppActionsContext);
  if (!context) {
    throw new Error('useAppActions must be used within an AppProvider');
  }
  return context;
};

// Reuse page editors in dashboard dialogs while keeping their navigation local.
export function AppActionsScope({navigateToPath,children}) {
 const parent=useAppActions();
 const value=useMemo(()=>({...parent,navigateToPath}),[parent,navigateToPath]);
 return <AppActionsContext.Provider value={value}>{children}</AppActionsContext.Provider>;
}
