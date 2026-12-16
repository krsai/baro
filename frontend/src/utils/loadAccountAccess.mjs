// Retry only reads and transient failures. Each attempt owns its timeout so a
// timed-out first request cannot poison the recovery request.
export async function loadAccountAccess(read, { signal, timeoutMs = 10000 } = {}) {
  for (let attempt = 0; ; attempt += 1) {
    const controller = new AbortController();
    const abort = () => controller.abort(signal.reason);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    const timer = setTimeout(() => controller.abort(new Error('Account access request timed out')), timeoutMs);
    try {
      if (controller.signal.aborted) throw controller.signal.reason;
      return await read(controller.signal);
    } catch (error) {
      const status = Number(error?.status);
      if (signal?.aborted || attempt >= 1 || (status && status !== 408 && status !== 429 && status < 500)) throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }
}
