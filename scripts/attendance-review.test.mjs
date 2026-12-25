import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { attendanceReview } = createRequire(import.meta.url)('../backend/dist/employees/attendanceReview');

test('monthly review respects management, holidays, requests and unfinished days', async () => {
  const list = rows => ({ findMany: async () => rows });
  const punch = (day, clockIn, clockOut) => ({
    workerId: 1, workDate: '2026-11-' + day, clockIn, clockOut, workedSeconds: clockIn ? 12345 : 0,
  });
  const db = {
    employee: list([{ id: 1 }, { id: 2, alwaysFullAttendance: true }]),
    attendanceEntry: list([punch('02','08:31','17:00'), punch('03','13:00','17:00'),
      punch('04'), punch('05'), punch('06'), punch('09','08:00','12:00'), punch('10')]),
    organizationHoliday: list([{holidayDate:'2026-11-05'}]),
    employeePayTypePolicy: list([]),
    systemSetting: { findUnique: async () => null },
    workTimeDay: list([{workDate:'2026-11-06', request:{employeeId:1,kind:'ANNUAL',status:'APPROVED'}}]),
    $queryRawUnsafe: async () => [],
  };
  const review = await attendanceReview(db,1,1,'2026-11-10','2026-11-01','2026-11-10');
  assert.deepEqual(review, {1: {lateCount:1,absenceCount:1,automaticLeaveDays:1}});
});
