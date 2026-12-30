export type AtTrainingOverlapState = {
  ownerBucketKeysByWorkerDate: Map<string, Set<string>>;
  ambiguousWorkerDateKeys: Set<string>;
  ambiguousBucketKeys: Set<string>;
};

export const createAtTrainingOverlapState = (): AtTrainingOverlapState => ({
  ownerBucketKeysByWorkerDate: new Map(),
  ambiguousWorkerDateKeys: new Set(),
  ambiguousBucketKeys: new Set(),
});

const WORKER_DATE_KEY_SEPARATOR = "::";

export const toAtTrainingWorkerDateKey = (workDate: string, workerId: number, factoryId?: number | null) =>
  [workDate, workerId, ...(factoryId == null ? [] : [factoryId])].join(WORKER_DATE_KEY_SEPARATOR);

export const parseAtTrainingWorkerDateKey = (workerDateKey: string) => {
  const parts = workerDateKey.split(WORKER_DATE_KEY_SEPARATOR);
  const workDate = parts[0] ?? '';
  const workerId = Number(parts[1]);
  if (parts.length > 3 || !/^\d{4}-\d{2}-\d{2}$/.test(workDate) || !Number.isSafeInteger(workerId) || workerId <= 0) return null;
  if (parts.length === 2) return { workDate, workerId };
  const factoryId = Number(parts[2]);
  return Number.isSafeInteger(factoryId) && factoryId > 0 ? { workDate, workerId, factoryId } : null;
};

export const registerAtTrainingWorkerDayClaim = ({
  state,
  workerDateKey,
  bucketKey,
}: {
  state: AtTrainingOverlapState;
  workerDateKey: string;
  bucketKey: string;
}) => {
  const owners = state.ownerBucketKeysByWorkerDate.get(workerDateKey) ?? new Set<string>();
  owners.add(bucketKey);
  state.ownerBucketKeysByWorkerDate.set(workerDateKey, owners);
  if (owners.size <= 1) return;

  state.ambiguousWorkerDateKeys.add(workerDateKey);
  owners.forEach((ownerBucketKey) => state.ambiguousBucketKeys.add(ownerBucketKey));
};
