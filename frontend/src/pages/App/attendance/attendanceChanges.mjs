const buildAttendanceEntryRows = (entriesByWorker) => {
  const rows = Object.entries(entriesByWorker || {}).reduce((acc, [workerId, value]) => {
    const parsedWorkerId = Number(workerId);
    if (!Number.isFinite(parsedWorkerId) || parsedWorkerId <= 0) return acc;
    const clockIn = String(value?.clockIn || '').trim();
    const clockOut = String(value?.clockOut || '').trim();
    const note = String(value?.note || '').trim();
    const confirmed = !clockIn && !clockOut && value.confirmedAbsent === true;
    if (!clockIn && !clockOut && !note && !confirmed) return acc;
    acc.push({
      workerId: Math.round(parsedWorkerId),
      ...(confirmed ? { confirmedAbsent: value.confirmedAbsent } : {}),
      clockIn: clockIn || null,
      clockOut: clockOut || null,
      note: note || null,
    });
    return acc;
  }, []);
  return rows.sort((a, b) => a.workerId - b.workerId);
};

export const buildAttendanceEntriesSignature = (entriesByWorker) =>
  JSON.stringify(buildAttendanceEntryRows(entriesByWorker));

export function attendanceChanges(entriesByWorker, savedEntriesSignature) {
  const current = buildAttendanceEntryRows(entriesByWorker);
  const baseline = JSON.parse(savedEntriesSignature);
  const original = new Map(baseline.map(row => [row.workerId, JSON.stringify(row)]));
  const remaining = new Set(current.map(row => row.workerId));
  const clearWorkerIds = baseline.filter(row => !remaining.has(row.workerId)).map(row => row.workerId);
  const entries = current.filter(row => original.get(row.workerId) !== JSON.stringify(row));
  return { entries, clearWorkerIds };
}

export function attendanceByWorker(rows) {
  if (!Array.isArray(rows)) throw new Error('INVALID_ATTENDANCE_RESPONSE');
  const result = {};
  for (const row of rows) {
    const id = Number(row?.workerId);
    if (!Number.isSafeInteger(id) || id <= 0 || result[id]) throw new Error('INVALID_ATTENDANCE_RESPONSE');
    result[id] = {
      clockIn: String(row.clockIn || ''),
      clockOut: String(row.clockOut || ''),
      note: String(row.note || ''),
      confirmedAbsent: !row.clockIn && !row.clockOut && row.workedSeconds === 0,
    };
  }
  return result;
}
