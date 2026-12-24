import type { Server } from 'node:http';

// Prevent overlapping ticks and let shutdown wait for the current job.
export function startWorker(task: () => Promise<void>, interval: number) {
  let current: Promise<void> | undefined;
  const tick = () => {
    if (!current) current = task().finally(() => { current = undefined; });
  };
  const timer = setInterval(tick, interval);
  timer.unref();
  tick();
  return async () => {
    clearInterval(timer);
    await current;
  };
}

export function installShutdown(server: Server, drain: () => Promise<unknown>, disconnect: () => Promise<void>) {
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    // Railway allows 30 seconds. Leave time for final logs before SIGKILL.
    setTimeout(() => {
      console.warn('API shutdown deadline reached');
      process.exit(1);
    }, 25000).unref();
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    const results = await Promise.allSettled([closed, drain()]);
    await disconnect();
    if (results.some(result => result.status === 'rejected')) throw Error('Incomplete shutdown');
    console.info('API drained and database disconnected');
    process.exitCode = 0;
  };
  const signal = () => void stop().catch(() => {
    console.error('API shutdown failed');
    process.exitCode = 1;
  });
  process.on('SIGTERM', signal);
  process.on('SIGINT', signal);
}
