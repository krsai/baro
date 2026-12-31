import { loadStyleAtPredictions, AT_V2_MODEL_VERSION } from '../style/processStorage';
import { sharedAtPerPieceSeconds } from '../services/atSharedPrior';
import { resolveNormalizedAssignmentCtSnapshot } from './assignmentProgressCore';

// Read live AT estimates by actual company/process FK. Never rewrite frozen
// assignment costing snapshots or use recorded CT/vendor prices as AT.
export const loadAssignmentAtPredictions = async (db: any, orgId: number, plans: any[]): Promise<Map<number, any>> => {
  const ids = [...new Set(plans.flatMap(plan => {
    const snapshot = resolveNormalizedAssignmentCtSnapshot(plan);
    return Array.isArray(snapshot?.processes) ? snapshot.processes.map((p: any) => Number(p.styleProcessId)).filter((id: number) => Number.isSafeInteger(id) && id > 0) : [];
  }))];
  if (!ids.length) return new Map<number, any>();
  const rows = await db.styleProcess.findMany({
    where: { orgId, id: { in: ids } },
    include: { _count: { select: { workRecords: true, outsourcedWorkRecords: true } }, atObservations: { where: { modelVersion: AT_V2_MODEL_VERSION, assignmentPlan: { atTrainingExcluded: false } } } },
  });
  const byStyle = new Map<number, any[]>();
  for (const row of rows) byStyle.set(row.styleId, [...(byStyle.get(row.styleId) || []), row]);
  const predictions = await loadStyleAtPredictions(byStyle, db, { includeValidation: false });
  return new Map<number, any>(rows.filter((row: any) => row.orgId === orgId).map((row: any) =>
    [row.id, { styleId: row.styleId, prediction: predictions.get(row.id) ?? null }]));
};

export function calculateAssignmentAtProgress({ processes, plannedQuantity, processTotalsByKey, predictions, styleId, stProcesses = [] }: {
  processes: any[]; plannedQuantity: number | null; processTotalsByKey: Map<string, number>;
  predictions: Map<number, any>; styleId: number; stProcesses?: any[];
}) {
  const unknown = { plannedAtTotalSeconds: null, completedAtTotalSeconds: null, atProgressRatio: null, isAtProgressUnknown: true };
  if (!processes.length || !(Number(plannedQuantity) > 0)) return unknown;
  let planned = 0, completed = 0;
  const seen = new Set<number>();
  for (const process of processes) {
    const id = Number(process.styleProcessId);
    if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) return unknown;
    seen.add(id);
    const target = Number(process.applicableQuantity ?? plannedQuantity);
    if (!Number.isFinite(target) || target < 0) return unknown;
    if (target === 0) continue;
    const source = predictions.get(id);
    if (source?.styleId !== styleId) return unknown;
    let at = sharedAtPerPieceSeconds(source.prediction, target);
    if (source.prediction?.version === 'outsourced-st-v1') {
      const matches = stProcesses.filter(row => Number(row.styleProcessId) === id);
      if (matches.length !== 1) return unknown;
      at = Number(matches[0].stSeconds);
    }
    if (at == null || !Number.isFinite(at) || at <= 0) return unknown;
    const raw = Number(processTotalsByKey.get(`style-process:${id}`) ?? 0);
    if (!Number.isFinite(raw) || raw < 0) return unknown;
    planned += target * at;
    completed += Math.min(target, raw) * at;
  }
  if (!(planned > 0) || !Number.isFinite(planned + completed)) return unknown;
  return { plannedAtTotalSeconds: planned, completedAtTotalSeconds: completed,
    atProgressRatio: completed / planned, isAtProgressUnknown: false };
}
