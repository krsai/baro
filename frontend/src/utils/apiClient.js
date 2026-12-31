import {unusedDeletionText} from '../constants/deletionPolicy';
import {getCurrentLanguageCode} from './appLanguage';
import {referenceSettingsTopics} from './referenceSettingsEvents.mjs';
import {normalizeHumanPayload,isSourceTextPayload} from './humanTextCase.mjs';
import {loadTextAcronyms} from './textAcronymLoader.mjs';
import { supabase } from '../lib/supabaseClient';
import { emitWorkspaceDataChanged, WORKSPACE_DATA_TOPICS } from './workspaceDataEvents';

export const API_BASE =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000';

const requestContext = {
  accessToken: '',
  userEmail: '',
  orgId: null,
};
// Token renewal keeps the workspace. Company/user changes and logout end it,
// including A -> B -> A while a request is still preparing or refreshing auth.
let requestContextRevision = 0;
const workspaceClientId=typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():'';
export const clearGetResponseCache = () => {
  getResponseCache.clear();
  nextCacheSweep = 0;
  inFlightGetRequests.clear();
  getCacheWriteOwners.clear();
};
export const fetchWorkspaceEvents = async (orgId, signal, accessToken) => {
  const revision = requestContextRevision;
  const checkContext = () => {
    if (revision !== requestContextRevision || signal?.aborted) {
      throw new DOMException('Workspace changed', 'AbortError');
    }
  };
  const url = orgId === 'SYSTEM' ? API_BASE + '/system-setting-events'
    : API_BASE + '/workspace-events?orgId=' + encodeURIComponent(orgId);
  const connect = token => fetch(url, {
    headers: { Authorization: 'Bearer ' + token, 'x-org-id': String(orgId), 'x-workspace-client': workspaceClientId },
    signal, cache: 'no-store',
  });
  let token = accessToken || requestContext.accessToken || await resolveSupabaseSessionAccessToken();
  checkContext();
  if (!token) throw createHttpError('WORKSPACE_CONTEXT_REQUIRED', 403);
  if (expiresSoon(token)) {
    token = await prepareAccessToken(token);
    checkContext();
  }
  const response = await connect(token);
  if (response.status !== 401) return response;
  checkContext();
  const refreshed = await renewAccessToken(token);
  checkContext();
  if (!refreshed || refreshed === token) return response;
  return connect(refreshed);
};
const DEFAULT_REQUEST_SCOPE_GROUP = 'workspace';
const DEFAULT_GET_CACHE_TTL_MS = 45_000;
// Bound retained snapshots independently of requests that are still running.
const MAX_CACHED_READS = 128;
const getResponseCache = new Map();
let nextCacheSweep = 0;
const inFlightGetRequests = new Map();
const getCacheWriteOwners = new Map();
const activeRequestScopeByGroup = new Map();
const activeRequestScopeEntriesByGroup = new Map();
const requestScopeSchedulerByGroup = new Map();
let requestScopeTaskSequence = 0;
let activeRequestScopeEntrySequence = 0;

// mutation 경로가 어떤 GET 캐시 prefix를 무효화하는지 정의
// 매핑되지 않은 경로는 fallback으로 전체 캐시 삭제
const CACHE_INVALIDATION_MAP = {
  '/invoices/drafts': ['/invoices/drafts'],
  '/assignment-board-state': ['/assignment-board', '/assignment-cards', '/factory-month-capacity'],
  '/assignment-plans': ['/assignment-plans', '/assignment-board', '/assignment-plan-progress', '/factory-month-capacity'],
  '/assignment-cards': ['/assignment-cards', '/assignment-board'],
  '/factory-workers': ['/factory-workers'],
  '/customers': ['/customers'],
  '/orders': ['/orders', '/order-parties', '/assignment-cards'],
  '/styles': ['/styles', '/assignment-cards'],
  '/work-logs': ['/work-logs', '/factory-month-capacity', '/assignment-plan-progress', '/styles', '/payroll/readiness', '/at-sync/status'],
  '/attendance-entries': ['/attendance-entries', '/annual-leave', '/work-time/', '/payroll/readiness', '/at-sync/status'],
  '/work-orders': ['/work-orders', '/assignment-cards'],
};

const invalidateCacheByPath = (mutationPath) => {
  const normalizedPath = String(mutationPath || '').split('?')[0];
  const prefixesToInvalidate = Object.entries(CACHE_INVALIDATION_MAP)
    .filter(([key]) => normalizedPath.startsWith(key))
    .flatMap(([, prefixes]) => prefixes);

  if (prefixesToInvalidate.length === 0) {
    clearGetResponseCache();
    return;
  }

  // Invalidate pending snapshots too, retaining unrelated request sharing.
  for (const entries of [getResponseCache, inFlightGetRequests, getCacheWriteOwners]) {
    for (const key of entries.keys()) {
      if (prefixesToInvalidate.some((prefix) => key.includes(prefix))) {
        entries.delete(key);
      }
    }
  }
};

const networkLoadingListeners = new Set();
const activeNetworkRequests = new Map();
const trackedRequestAbortControllers = new Map();
let networkRequestSequence = 0;
let networkLoadingStartedAt = null;
const DEFAULT_REQUEST_TIMEOUT_MS = 45_000;

const normalizeRequestScopeValue = (value) =>
  typeof value === 'string' ? value.trim() : '';

const normalizeRequestScopeGroup = (value) =>
  normalizeRequestScopeValue(value) || DEFAULT_REQUEST_SCOPE_GROUP;

const getRequestScopeSchedulerState = (groupId = DEFAULT_REQUEST_SCOPE_GROUP) => {
  const normalizedGroupId = normalizeRequestScopeGroup(groupId);
  let state = requestScopeSchedulerByGroup.get(normalizedGroupId);
  if (!state) {
    state = {
      groupId: normalizedGroupId,
      pending: [],
      running: new Map(),
    };
    requestScopeSchedulerByGroup.set(normalizedGroupId, state);
  }
  return state;
};

const getActiveRequestScope = (groupId = DEFAULT_REQUEST_SCOPE_GROUP) =>
  normalizeRequestScopeValue(activeRequestScopeByGroup.get(normalizeRequestScopeGroup(groupId)));

const recomputeActiveRequestScope = (groupId = DEFAULT_REQUEST_SCOPE_GROUP) => {
  const normalizedGroupId = normalizeRequestScopeGroup(groupId);
  const entries = activeRequestScopeEntriesByGroup.get(normalizedGroupId);
  if (!entries || entries.size === 0) {
    activeRequestScopeByGroup.delete(normalizedGroupId);
    return;
  }

  let winner = null;
  entries.forEach((entry) => {
    if (
      !winner ||
      entry.priority > winner.priority ||
      (entry.priority === winner.priority && entry.sequence > winner.sequence)
    ) {
      winner = entry;
    }
  });

  if (winner?.scopeId) {
    activeRequestScopeByGroup.set(normalizedGroupId, winner.scopeId);
    return;
  }
  activeRequestScopeByGroup.delete(normalizedGroupId);
};

const cleanupRequestScopeSchedulerState = (groupId = DEFAULT_REQUEST_SCOPE_GROUP) => {
  const normalizedGroupId = normalizeRequestScopeGroup(groupId);
  const state = requestScopeSchedulerByGroup.get(normalizedGroupId);
  if (!state) return;
  if (state.pending.length > 0) return;
  if (state.running.size > 0) return;
  if (activeRequestScopeByGroup.has(normalizedGroupId)) return;
  requestScopeSchedulerByGroup.delete(normalizedGroupId);
};

const pumpRequestScopeScheduler = (groupId = DEFAULT_REQUEST_SCOPE_GROUP) => {
  const normalizedGroupId = normalizeRequestScopeGroup(groupId);
  const state = requestScopeSchedulerByGroup.get(normalizedGroupId);
  if (!state) return;
  const tasksToStart = state.pending.splice(0);
  tasksToStart.forEach((task) => {
    state.running.set(task.id, task);

    const controller = new AbortController();
    task.controller = controller;

    Promise.resolve()
      .then(() => task.run(controller.signal))
      .then((result) => {
        task.resolve(result);
      })
      .catch((error) => {
        task.reject(error);
      })
      .finally(() => {
        if (state.running.get(task.id) === task) {
          state.running.delete(task.id);
        }
        task.controller = null;
        pumpRequestScopeScheduler(normalizedGroupId);
        cleanupRequestScopeSchedulerState(normalizedGroupId);
      });
  });
};

const scheduleScopedRequest = ({
  groupId = DEFAULT_REQUEST_SCOPE_GROUP,
  scopeId,
  run,
}) => {
  const normalizedGroupId = normalizeRequestScopeGroup(groupId);
  const normalizedScopeId = normalizeRequestScopeValue(scopeId);
  if (!normalizedScopeId) {
    return run();
  }

  return new Promise((resolve, reject) => {
    const state = getRequestScopeSchedulerState(normalizedGroupId);
    state.pending.push({
      id: `${normalizedGroupId}:${normalizedScopeId}:${++requestScopeTaskSequence}`,
      groupId: normalizedGroupId,
      scopeId: normalizedScopeId,
      sequence: requestScopeTaskSequence,
      controller: null,
      run,
      resolve,
      reject,
    });
    pumpRequestScopeScheduler(normalizedGroupId);
  });
};

export const activateRequestScope = (
  groupId = DEFAULT_REQUEST_SCOPE_GROUP,
  token,
  scopeId = '',
  priority = 0,
) => {
  const normalizedGroupId = normalizeRequestScopeGroup(groupId);
  const normalizedToken = normalizeRequestScopeValue(token);
  if (!normalizedToken) return;
  const normalizedScopeId = normalizeRequestScopeValue(scopeId);
  let entries = activeRequestScopeEntriesByGroup.get(normalizedGroupId);
  if (!entries) {
    entries = new Map();
    activeRequestScopeEntriesByGroup.set(normalizedGroupId, entries);
  }

  if (!normalizedScopeId) {
    entries.delete(normalizedToken);
    if (entries.size === 0) {
      activeRequestScopeEntriesByGroup.delete(normalizedGroupId);
    }
  } else {
    entries.set(normalizedToken, {
      scopeId: normalizedScopeId,
      priority: Number.isFinite(Number(priority)) ? Number(priority) : 0,
      sequence: ++activeRequestScopeEntrySequence,
    });
  }

  recomputeActiveRequestScope(normalizedGroupId);
  pumpRequestScopeScheduler(normalizedGroupId);
  cleanupRequestScopeSchedulerState(normalizedGroupId);
};

export const deactivateRequestScope = (
  groupId = DEFAULT_REQUEST_SCOPE_GROUP,
  token,
) => {
  const normalizedGroupId = normalizeRequestScopeGroup(groupId);
  const normalizedToken = normalizeRequestScopeValue(token);
  if (!normalizedToken) return;
  const entries = activeRequestScopeEntriesByGroup.get(normalizedGroupId);
  if (!entries) return;
  entries.delete(normalizedToken);
  if (entries.size === 0) {
    activeRequestScopeEntriesByGroup.delete(normalizedGroupId);
  }
  recomputeActiveRequestScope(normalizedGroupId);
  pumpRequestScopeScheduler(normalizedGroupId);
  cleanupRequestScopeSchedulerState(normalizedGroupId);
};

export const setRequestContext = (next = {}) => {
  const normalizedAccessToken =
    typeof next.accessToken === 'string' ? next.accessToken.trim() : '';
  const normalizedEmail =
    typeof next.userEmail === 'string' ? next.userEmail.trim().toLowerCase() : '';
  const parsedOrgId = Number(next.orgId);
  const normalizedOrgId = Number.isFinite(parsedOrgId) && parsedOrgId > 0 ? parsedOrgId : null;
  if (requestContext.userEmail !== normalizedEmail || requestContext.orgId !== normalizedOrgId || Boolean(requestContext.accessToken) !== Boolean(normalizedAccessToken)) {
    requestContextRevision++;
    lastRenewal = undefined;
  }
  if (
    requestContext.accessToken !== normalizedAccessToken ||
    requestContext.userEmail !== normalizedEmail ||
    requestContext.orgId !== normalizedOrgId
  ) {
    clearGetResponseCache();
  }
  requestContext.accessToken = normalizedAccessToken;
  requestContext.userEmail = normalizedEmail;
  requestContext.orgId = normalizedOrgId;
};

export const getRequestContext = () => ({
  accessToken: requestContext.accessToken,
  userEmail: requestContext.userEmail,
  orgId: requestContext.orgId,
});

const syncRequestContextFromSession = (session, expectedRevision) => {
  if (expectedRevision !== requestContextRevision) return '';
  const accessToken =
    typeof session?.access_token === 'string' ? session.access_token.trim() : '';
  const userEmail =
    typeof session?.user?.email === 'string' ? session.user.email.trim().toLowerCase() : '';
  if (requestContext.userEmail && userEmail && requestContext.userEmail !== userEmail) return '';
  if (accessToken) {
    requestContext.accessToken = accessToken;
  }
  if (userEmail) {
    requestContext.userEmail = userEmail;
  }
  return accessToken;
};

const resolveSupabaseSessionAccessToken = async ({ forceRefresh = false } = {}) => {
  if (!supabase?.auth) return '';
  const expectedRevision = requestContextRevision;
  try {
    if (forceRefresh && typeof supabase.auth.refreshSession === 'function') {
      const { data, error } = await supabase.auth.refreshSession();
      if (expectedRevision !== requestContextRevision) return '';
      if (!error) {
        const refreshedToken = syncRequestContextFromSession(data?.session ?? null, expectedRevision);
        if (refreshedToken) return refreshedToken;
      }
    }
    if (typeof supabase.auth.getSession === 'function') {
      const { data, error } = await supabase.auth.getSession();
      if (!error) {
        return syncRequestContextFromSession(data?.session ?? null, expectedRevision);
      }
    }
  } catch (_error) {
    // Ignore session read failures here and let the request fail normally.
  }
  return '';
};

let pendingRenewal;
// A token change reloads the access profile and reconnects live events.
// Bound that feedback loop even if the server rejects newly issued tokens.
let lastRenewal;
const RENEWAL_COOLDOWN_MS = 30_000;
const renewAccessToken = (rejectedToken) => {
  const revision = requestContextRevision;
  if (requestContext.accessToken && requestContext.accessToken !== rejectedToken) {
    return requestContext.accessToken;
  }
  if (pendingRenewal?.revision === revision) return pendingRenewal.promise;
  if (lastRenewal?.revision === revision && lastRenewal.token === rejectedToken &&
      performance.now() - lastRenewal.at < RENEWAL_COOLDOWN_MS) return '';
  const promise = resolveSupabaseSessionAccessToken({ forceRefresh: true }).then(token => {
    if (revision !== requestContextRevision) return '';
    const current = requestContext.accessToken || token;
    lastRenewal = { revision, token: current || rejectedToken, at: performance.now() };
    return current;
  }).finally(() => {
    if (pendingRenewal?.promise === promise) pendingRenewal = null;
  });
  pendingRenewal = { revision, promise };
  return promise;
};

// Expiry is a scheduling hint only. The API still authenticates every request.
const expiresSoon = (token, margin = 15000) => {
  const payload = token?.split('.')[1];
  if (!payload) return false;
  try {
    const { exp } = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    return Number.isFinite(exp) && exp * 1000 <= Date.now() + margin;
  } catch {
    return false;
  }
};

const prepareAccessToken = async token => {
  const candidate = await renewAccessToken(token) || token;
  if (expiresSoon(candidate, 0)) throw createHttpError('Session renewal unavailable', 503);
  return candidate;
};

const readResponsePayload = async (response) => {
  const raw = await response.text();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (_error) {
    return raw;
  }
};

const getNetworkLoadingScopesSnapshot = () => {
  const scopeCounts = new Map();
  activeNetworkRequests.forEach(({ groupId, scopeId }) => {
    const normalizedGroupId = normalizeRequestScopeGroup(groupId);
    const normalizedScopeId = normalizeRequestScopeValue(scopeId);
    if (!normalizedScopeId) return;
    const key = `${normalizedGroupId}::${normalizedScopeId}`;
    const current = scopeCounts.get(key);
    if (current) {
      current.activeRequestCount += 1;
      return;
    }
    scopeCounts.set(key, {
      groupId: normalizedGroupId,
      scopeId: normalizedScopeId,
      activeRequestCount: 1,
    });
  });
  return Array.from(scopeCounts.values());
};

const getNetworkLoadingSnapshot = () => ({
  isLoading: activeNetworkRequests.size > 0,
  activeRequestCount: activeNetworkRequests.size,
  startedAt: networkLoadingStartedAt,
  scopes: getNetworkLoadingScopesSnapshot(),
  updatedAt: Date.now(),
});

const emitNetworkLoadingChange = () => {
  const snapshot = getNetworkLoadingSnapshot();
  networkLoadingListeners.forEach((listener) => {
    try {
      listener(snapshot);
    } catch (_error) {
      // ignore listener errors so request lifecycle is not interrupted
    }
  });
};

const beginTrackedRequest = ({ groupId = '', scopeId = '' } = {}) => {
  const nextId = ++networkRequestSequence;
  activeNetworkRequests.set(nextId, {
    groupId: normalizeRequestScopeGroup(groupId),
    scopeId: normalizeRequestScopeValue(scopeId),
  });
  if (activeNetworkRequests.size === 1) {
    networkLoadingStartedAt = Date.now();
  }
  emitNetworkLoadingChange();
  return nextId;
};

const endTrackedRequest = (requestId) => {
  trackedRequestAbortControllers.delete(requestId);
  if (!activeNetworkRequests.has(requestId)) return;
  activeNetworkRequests.delete(requestId);
  if (activeNetworkRequests.size === 0) {
    networkLoadingStartedAt = null;
  }
  emitNetworkLoadingChange();
};

export const cancelAllTrackedRequests = (reason = 'cancelled') => {
  activeRequestScopeEntriesByGroup.clear();
  requestScopeSchedulerByGroup.forEach((state) => {
    state.pending.splice(0).forEach((task) => {
      task.reject(
        createHttpError('request cancelled', 499, {
          reason,
        })
      );
    });
    state.running.forEach((task) => {
      try {
        if (!task.controller?.signal?.aborted) {
          task.controller.abort(reason);
        }
      } catch (_error) {
        // ignore abort failures
      }
    });
  });
  activeRequestScopeByGroup.clear();
  trackedRequestAbortControllers.forEach((controller) => {
    try {
      if (!controller?.signal?.aborted) {
        controller.abort(reason);
      }
    } catch (_error) {
      // ignore abort failures
    }
  });
  trackedRequestAbortControllers.clear();
  if (activeNetworkRequests.size > 0) {
    activeNetworkRequests.clear();
    networkLoadingStartedAt = null;
    emitNetworkLoadingChange();
  }
};

export const subscribeNetworkLoading = (listener) => {
  if (typeof listener !== 'function') return () => {};
  networkLoadingListeners.add(listener);
  listener(getNetworkLoadingSnapshot());
  return () => {
    networkLoadingListeners.delete(listener);
  };
};

export const buildQueryString = (params = {}) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === null || value === undefined || value === '') return;
    query.set(key, String(value));
  });
  const encoded = query.toString();
  return encoded ? `?${encoded}` : '';
};

export const createHttpError = (message, status, details = null) => {
  const error = new Error(message);
  error.status = status;
  error.details = details;
  return error;
};

const cloneResponseData = (data) => {
  if (data === null || data === undefined) return data;
  if (typeof structuredClone === 'function') return structuredClone(data);
  return JSON.parse(JSON.stringify(data));
};

const normalizeHeadersKey = (headersInit = {}) => {
  const headers = new Headers(headersInit || {});
  const entries = [];
  headers.forEach((value, key) => {
    entries.push(`${key.toLowerCase()}:${value}`);
  });
  entries.sort();
  return entries.join('|');
};

const purgeExpiredGetCache = (now) => {
  if (now < nextCacheSweep) return;
  nextCacheSweep = now + 5000;
  for (const [key, entry] of getResponseCache.entries()) {
    if (!entry || entry.expiresAt <= now) {
      getResponseCache.delete(key);
    }
  }
};

// A component owns its subscription, not another component's network read.
function subscribeToRead(read, signal) {
  read.consumers++;
  if (!signal) return read.promise;
  return new Promise((resolve, reject) => {
    const cancel = () => {
      if (--read.consumers === 0) {
        if (inFlightGetRequests.get(read.key) === read) inFlightGetRequests.delete(read.key);
        read.controller.abort(signal.reason);
      }
      reject(createHttpError('request cancelled', 499, {reason: signal.reason ?? null}));
    };
    read.promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel));
    if (signal.aborted) cancel();
    else signal.addEventListener('abort', cancel, {once: true});
  });
}

export const requestJSON = async (path, options = {}) => {
  if (options?.signal?.aborted) {
    throw createHttpError('request cancelled', 499, {reason: options.signal.reason ?? null});
  }
  const startingContext = {...requestContext};
  const startingRevision = requestContextRevision;
  const requireStartingContext = () => {
    if (startingRevision !== requestContextRevision || startingContext.userEmail && requestContext.userEmail && startingContext.userEmail !== requestContext.userEmail) {
      throw createHttpError('request cancelled', 499, {reason: 'workspace_context_changed'});
    }
  };
  const {
    skipGlobalLoading = false,
    skipCache = false,
    forceRefresh = false,
    cacheTtlMs = DEFAULT_GET_CACHE_TTL_MS,
    requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    requestScheduler = null,
    ...requestOptions
  } = options || {};
  const method = String(requestOptions.method || 'GET')
    .trim()
    .toUpperCase();
  if (['POST', 'PUT', 'PATCH'].includes(method) && typeof requestOptions.body === 'string' && !isSourceTextPayload(path)) {
    try { await loadTextAcronyms(API_BASE); } finally { requireStartingContext(); }
    try {
      requestOptions.body = JSON.stringify(normalizeHumanPayload(JSON.parse(requestOptions.body), {path}));
    } catch { /* Preserve malformed/non-JSON bodies for the existing request handler. */ }
  }
  const shouldUseCache = method === 'GET' && !skipCache;
  const normalizedCacheTtl = Number(cacheTtlMs);
  const effectiveCacheTtl =
    Number.isFinite(normalizedCacheTtl) && normalizedCacheTtl > 0
      ? normalizedCacheTtl
      : DEFAULT_GET_CACHE_TTL_MS;
  const schedulerGroupId = normalizeRequestScopeGroup(
    requestScheduler?.groupId ?? DEFAULT_REQUEST_SCOPE_GROUP
  );
  const schedulerScopeId = normalizeRequestScopeValue(
    requestScheduler?.scopeId ?? getActiveRequestScope(schedulerGroupId)
  );
  const shouldScheduleByScope = method === 'GET' && Boolean(schedulerScopeId);
  const cacheKey = shouldUseCache
    ? [
        method,
        String(path || '').trim(),
        `auth:${requestContext.accessToken ? '1' : '0'}`,
        `org:${requestContext.orgId || ''}`,
        `user:${requestContext.userEmail || ''}`,
        `headers:${normalizeHeadersKey(requestOptions.headers)}`,
      ].join('::')
    : '';
  const inFlightKey = `${cacheKey}::${JSON.stringify([schedulerGroupId, schedulerScopeId, requestTimeoutMs, skipGlobalLoading])}`;
  const callerSignal = requestOptions.signal;

  if (shouldUseCache) {
    const now = Date.now();
    purgeExpiredGetCache(now);
    if (!forceRefresh) {
      const cached = getResponseCache.get(cacheKey);
      if (cached && cached.expiresAt > now) {
        getResponseCache.delete(cacheKey);
        getResponseCache.set(cacheKey, cached);
        return cloneResponseData(cached.data);
      }
      const inFlight = inFlightGetRequests.get(inFlightKey);
      if (inFlight) {
        const shared = await subscribeToRead(inFlight, callerSignal);
        requireStartingContext();
        return cloneResponseData(shared);
      }
    }
  }

  const execute = async (schedulerSignal = null) => {
    const trackedRequestId = skipGlobalLoading
      ? null
      : beginTrackedRequest({
          groupId: schedulerGroupId,
          scopeId: schedulerScopeId,
        });
    const timeoutMsRaw = Number(requestTimeoutMs);
    const timeoutMs =
      Number.isFinite(timeoutMsRaw) && timeoutMsRaw > 0
        ? Math.trunc(timeoutMsRaw)
        : DEFAULT_REQUEST_TIMEOUT_MS;
    const mergedAbortController = new AbortController();
    let timeoutId = null;
    let onExternalAbort = null;
    let onSchedulerAbort = null;

    if (requestOptions.signal) {
      if (requestOptions.signal.aborted) {
        mergedAbortController.abort(requestOptions.signal.reason);
      } else {
        onExternalAbort = () => {
          mergedAbortController.abort(requestOptions.signal.reason);
        };
        requestOptions.signal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    if (schedulerSignal) {
      if (schedulerSignal.aborted) {
        mergedAbortController.abort(schedulerSignal.reason);
      } else {
        onSchedulerAbort = () => {
          mergedAbortController.abort(schedulerSignal.reason);
        };
        schedulerSignal.addEventListener('abort', onSchedulerAbort, { once: true });
      }
    }

    if (timeoutMs > 0) {
      timeoutId = setTimeout(() => {
        if (!mergedAbortController.signal.aborted) {
          mergedAbortController.abort('request_timeout');
        }
      }, timeoutMs);
    }

    if (trackedRequestId !== null) {
      trackedRequestAbortControllers.set(trackedRequestId, mergedAbortController);
    }

    // When the caller provides an AbortSignal (e.g. from a component's useEffect cleanup),
    // immediately clear the tracked request so the loading overlay disappears on navigation.
    if (trackedRequestId !== null) {
      mergedAbortController.signal.addEventListener(
        'abort',
        () => endTrackedRequest(trackedRequestId),
        { once: true },
      );
    }

    try {
      if (mergedAbortController.signal.aborted) throw mergedAbortController.signal.reason;
      requireStartingContext();
      const headers = new Headers(requestOptions.headers || {});
      if(workspaceClientId)headers.set('x-workspace-client',workspaceClientId);
      if (requestOptions.body && !headers.has('content-type')) {
        headers.set('Content-Type', 'application/json');
      }
      const hasExplicitAuthorization = headers.has('authorization');
      let initialAccessToken =
        requestContext.accessToken || (!hasExplicitAuthorization
          ? await resolveSupabaseSessionAccessToken()
          : '');
      requireStartingContext();
      if (!hasExplicitAuthorization && expiresSoon(initialAccessToken)) {
        try { initialAccessToken = await prepareAccessToken(initialAccessToken); }
        finally { requireStartingContext(); }
      }
      if (initialAccessToken && !hasExplicitAuthorization) {
        headers.set('Authorization', `Bearer ${initialAccessToken}`);
      }
      if (requestContext.orgId && !headers.has('x-org-id')) {
        headers.set('x-org-id', String(requestContext.orgId));
      }

      const executeFetch = async (nextHeaders) => {
        requireStartingContext();
        const response = await fetch(`${API_BASE}${path}`, {
          ...requestOptions,
          signal: mergedAbortController.signal,
          headers: nextHeaders,
        });
        const data = await readResponsePayload(response);
        // A read can finish after switching companies or signing back in.
        if (method === 'GET') requireStartingContext();
        return { response, data };
      };

      let { response, data } = await executeFetch(headers);
      if (
        response.status === 401 &&
        !hasExplicitAuthorization &&
        !mergedAbortController.signal.aborted
      ) {
        requireStartingContext();
        const refreshedAccessToken = await renewAccessToken(initialAccessToken);
        requireStartingContext();
        if (refreshedAccessToken && refreshedAccessToken !== initialAccessToken) {
          headers.set('Authorization', `Bearer ${refreshedAccessToken}`);
          ({ response, data } = await executeFetch(headers));
        }
      }

      if (!response.ok) {
        const message =
          typeof data?.error === 'string'
            ? data.error
            : `Request failed (${response.status})`;
        const failure=createHttpError(message==='RECORD_DELETE_IN_USE'?(unusedDeletionText[getCurrentLanguageCode()]||unusedDeletionText.en).blocked:message,response.status,data);
        failure.code=typeof data?.error==='string'?data.error:null;
        throw failure;
      }

      if (method !== 'GET') {
        const mutationOrgId = new URL(path, 'http://baro.local').searchParams.get('orgId') || headers.get('x-org-id') || startingContext.orgId;
        // Mutating requests invalidate related cached GET responses.
        invalidateCacheByPath(path);
        const referenceTopics=referenceSettingsTopics(path);
        if(referenceTopics.length&&data?.ok!==false&&!data?.error)emitWorkspaceDataChanged({topics:referenceTopics,source:'reference-settings'});
        if (/^\/(freight|shipping-requests)(\/|\?|$)/.test(path) && !/\/(charges|documents\/share)(\?|$)/.test(path)) {
          emitWorkspaceDataChanged({ topics: [WORKSPACE_DATA_TOPICS.SHIPPING], orgId: mutationOrgId, source: 'shipping' });
        }
        if (/^\/factories(?:\/[^/?]+(?:\/(?:production-allowance-version-boundaries|status))?)?(?:\?|$)/.test(path) && data?.ok!==false && !data?.error) {
          emitWorkspaceDataChanged({topics:['employees','attendance','assignment-board','payroll-sources','production-allowance-settings'],orgId:mutationOrgId,source:'factory-settings'});
        }
        if (/^\/(attendance-entries|work-logs)(\/|\?|$)/.test(path) && data?.ok!==false && !data?.error && data?.requiresQuantityReview!==true) {
          emitWorkspaceDataChanged({ topics: [WORKSPACE_DATA_TOPICS.PAYROLL_SOURCES, ...(/^\/attendance-entries/.test(path) ? ['attendance'] : [WORKSPACE_DATA_TOPICS.ASSIGNMENT_BOARD])], orgId: mutationOrgId, source: 'payroll-source' });
        }
      }


      return data;
    } catch (error) {
      // Native fetch rejects with signal.reason, which may be a string or a
      // custom Error rather than an AbortError (navigation and timeout use it).
      if (mergedAbortController.signal.aborted || error?.name === 'AbortError') {
        throw createHttpError('request cancelled', 499, {
          reason: mergedAbortController.signal.reason ?? null,
        });
      }
      throw error;
    } finally {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
      if (requestOptions.signal && onExternalAbort) {
        requestOptions.signal.removeEventListener('abort', onExternalAbort);
      }
      if (schedulerSignal && onSchedulerAbort) {
        schedulerSignal.removeEventListener('abort', onSchedulerAbort);
      }
      if (trackedRequestId !== null) {
        endTrackedRequest(trackedRequestId);
      }
    }
  };

  if (!shouldUseCache) {
    return shouldScheduleByScope
      ? scheduleScopedRequest({
          groupId: schedulerGroupId,
          scopeId: schedulerScopeId,
          run: execute,
        })
      : execute();
  }

  const cacheWriteOwner = Symbol('get-cache-write');
  getCacheWriteOwners.set(cacheKey, cacheWriteOwner);
  const read = {key: inFlightKey, controller: new AbortController(), consumers: 0};
  requestOptions.signal = read.controller.signal;
  const networkPromise = shouldScheduleByScope
    ? scheduleScopedRequest({
        groupId: schedulerGroupId,
        scopeId: schedulerScopeId,
        run: execute,
      })
    : execute();
  read.promise = networkPromise.then(data => {
    requireStartingContext();
    if (!read.controller.signal.aborted && getCacheWriteOwners.get(cacheKey) === cacheWriteOwner) {
      getResponseCache.delete(cacheKey);
      if (getResponseCache.size >= MAX_CACHED_READS) {
        getResponseCache.delete(getResponseCache.keys().next().value);
      }
      getResponseCache.set(cacheKey, {
        data,
        expiresAt: Date.now() + effectiveCacheTtl,
      });
    }
    return data;
  }).finally(() => {
    if (getCacheWriteOwners.get(cacheKey) === cacheWriteOwner) {
      getCacheWriteOwners.delete(cacheKey);
    }
    if (inFlightGetRequests.get(inFlightKey) === read) {
      inFlightGetRequests.delete(inFlightKey);
    }
  });
  inFlightGetRequests.set(inFlightKey, read);
  const result = await subscribeToRead(read, callerSignal);
  requireStartingContext();
  return cloneResponseData(result);
};
