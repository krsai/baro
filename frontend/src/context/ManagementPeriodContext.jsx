import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { buildQueryString, requestJSON } from '../utils/apiClient';
import { subscribeWorkspaceDataChanged } from '../utils/workspaceDataEvents';

const Context = createContext({ startDate: null, factories: [], loading: false });
export function useManagementPeriod(enabled = true) {
  const period = useContext(Context);
  const request = period.request;
  useEffect(() => {
    if (enabled) request?.(true);
  }, [enabled, request]);
  return period;
}
export function ManagementPeriodProvider({ children }) {
  const { activeOrgId, activeOrgType } = useAuth();
  const [requested, request] = useState(false);
  const [state,setState] = useState({ orgId: null, startDate: null, factories: [], loading: true });
  useEffect(() => {
    if (!requested) return;
    let alive = true;
    let revision = 0;
    const load = async () => {
      if (!activeOrgId || activeOrgType === 'BRAND') { if (alive) setState({ orgId: activeOrgId, startDate: null, factories: [], loading: false }); return; }
      const current = ++revision;
      try {
        const result = await requestJSON(`/management-period${buildQueryString({ orgId: activeOrgId })}`, { skipGlobalLoading: true, skipCache: true });
        if (alive && current === revision) setState({ ...result, orgId: activeOrgId, loading: false });
      } catch { if (alive && current === revision) setState({ orgId: activeOrgId, startDate: null, factories: [], loading: false, error: true }); }
    };
    load();

    const unsubscribe = subscribeWorkspaceDataChanged(detail => {
      if (Number(detail.orgId) === Number(activeOrgId) && detail.topics?.includes('production-allowance-settings')) load();
    });
    return () => { alive = false; unsubscribe(); };
  }, [activeOrgId, activeOrgType, requested]);
  const value = React.useMemo(() => ({ ...(state.orgId === activeOrgId ? state : { startDate: null, factories: [], loading: true }), request }), [state, activeOrgId]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
