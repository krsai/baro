// Public progress is separate from scheduler/load ratios.
export function displayProductionProgress(percent: unknown, completed: boolean): number | null {
  if (percent == null || !Number.isFinite(Number(percent))) return completed ? 100 : null;
  const raw = Math.max(completed ? 100 : 0, Number(percent));
  if (raw > 100) return Math.max(100.1, Math.round(raw * 10) / 10);
  const rounded = Math.round(raw);
  return !completed && rounded === 100 ? 99 : rounded;
}

export function productionProducedQuantity(row: any): number | null {
  const completed = row?.isCompleted === true;
  if (!row || (!completed && (
    (row.isProductionProgressUnknown ?? row.isProgressUnknown) ||
    (row.hasInvalidProductionProcessReferences ?? row.hasInvalidProcessReferences)
  ))) return null;
  const recorded = Math.max(0, Number(row.producedQuantity) || 0);
  const approved = Number(row.completionTargetQuantity);
  return completed && Number.isFinite(approved) && approved >= 0 ? Math.max(recorded, approved) : recorded;
}

export function assignmentProgressRatio(row: any): number | null {
  if (productionProducedQuantity(row) == null) return null;
  if (row.progressBasis === 'AT') {
    if (row.isCompleted === true) return 1;
    return row.atProgressRatio != null && Number.isFinite(Number(row.atProgressRatio))
      ? Math.max(0, Math.min(1, Number(row.atProgressRatio))) : null;
  }
  const quantity = Math.max(0, Number(row.plannedQuantity) || 0);
  const raw = row.operationalProgressRatio
    ?? (row.operationalProgressPercent != null ? Number(row.operationalProgressPercent) / 100 : null)
    ?? (row.displayProgressPercent != null ? Number(row.displayProgressPercent) / 100 : null)
    ?? (row.progressPercent != null ? Number(row.progressPercent) / 100 : null)
    ?? (quantity > 0 ? Number(row.producedQuantity || 0) / quantity : null);
  if (row.isCompleted === true) return Math.max(1, Number(raw) || 0);
  return raw != null && Number.isFinite(Number(raw)) ? Math.max(0, Number(raw)) : null;
}

export function summarizeStyleProduction(ordered: number, progress: any[], prior: any[] = [], expectedPlanCount = progress.length) {
  const priorQuantity = prior.filter(row => !row.canceledAt).reduce((sum, row) => sum + Math.max(0, Number(row.quantity) || 0), 0);
  let recorded = 0, inferredCompletion = 0, completedBaseline = 0;
  let work = 0, planned = 0;
  let known = progress.length === expectedPlanCount;
  let allComplete = progress.length > 0 && known;
  for (const row of progress) {
    const quantity = Math.max(0, Number(row.plannedQuantity) || 0);
    const actual = Math.max(0, Number(row.producedQuantity) || 0);
    recorded += actual;
    if (row.isCompleted === true) {
      const recognized = priorQuantity > 0
        ? Math.max(actual, Math.max(0, Number(row.completionTargetQuantity ?? quantity)))
        : productionProducedQuantity(row) ?? actual;
      inferredCompletion += Math.max(0, recognized - actual);
      completedBaseline += quantity;
    }
    const ratio = assignmentProgressRatio(row);
    if (row.plannedQuantity == null || !Number.isFinite(Number(row.plannedQuantity)) || Number(row.plannedQuantity) < 0) known = false;
    // Historical-only completion needs no invented observations. It cannot
    // certify unknown actuals, broken process FKs or missing plans.
    const historicalOnly = priorQuantity >= ordered && ordered > 0 && actual === 0 &&
      !(row.hasInvalidProductionProcessReferences ?? row.hasInvalidProcessReferences);
    if (ratio == null && !historicalOnly && !(row.progressBasis === 'AT' && productionProducedQuantity(row) != null)) known = false;
    work += row.isCompleted === true ? Math.max(quantity, (ratio ?? 1) * quantity)
      : Math.max(0, (ratio ?? 0) * quantity);
    planned += quantity;
    allComplete &&= row.isCompleted === true;
  }
  // Resolve overlap at style level: array order is not a garment FK.
  // Preserve actual records and offset only inferred completion credit.
  const produced = priorQuantity + recorded + Math.max(0, inferredCompletion - priorQuantity);
  work += Math.max(0, priorQuantity - completedBaseline);
  const isCompleted = ordered > 0 && (priorQuantity >= ordered || (allComplete && Math.max(planned, priorQuantity) >= ordered));
  const denominator = Math.max(ordered, planned);
  const usesAt = progress.some(row => row.progressBasis === 'AT');
  const atKnown = usesAt && known && progress.length > 0 && progress.every(row =>
    row.progressBasis === 'AT' && Number(row.plannedAtTotalSeconds) > 0 &&
    Number.isFinite(Number(row.plannedAtTotalSeconds)) &&
    row.completedAtTotalSeconds != null && Number.isFinite(Number(row.completedAtTotalSeconds)));
  const assignedAt = atKnown ? progress.reduce((sum, row) => sum + Number(row.plannedAtTotalSeconds), 0) : null;
  // Keep unassigned order quantities in the denominator. Prior completion adds
  // only the credit not already represented by a completed allocation.
  const atPerPiece = assignedAt != null && planned > 0 ? assignedAt / planned : null;
  const plannedAtTotalSeconds = atPerPiece == null ? null : atPerPiece * denominator;
  const completedAtTotalSeconds = atKnown && atPerPiece != null ? progress.reduce((sum, row) =>
    sum + (row.isCompleted === true ? Number(row.plannedAtTotalSeconds) : Number(row.completedAtTotalSeconds)), 0)
    + Math.max(0, priorQuantity - completedBaseline) * atPerPiece : null;
  const rawProgressPercent = usesAt
    ? plannedAtTotalSeconds != null && plannedAtTotalSeconds > 0 && completedAtTotalSeconds != null
      ? completedAtTotalSeconds / plannedAtTotalSeconds * 100 : null
    : known && denominator > 0 ? work / denominator * 100 : null;
  return { priorQuantity, producedQuantity: known ? produced : null,
    progressBasis: usesAt ? 'AT' : 'QUANTITY', plannedAtTotalSeconds, completedAtTotalSeconds,
    isAtProgressUnknown: usesAt && !atKnown,
    progressPercent: displayProductionProgress(rawProgressPercent, isCompleted),
    rawProgressPercent, isCompleted, isProgressUnknown: !known };
}
