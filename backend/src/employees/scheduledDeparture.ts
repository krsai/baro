import { randomUUID } from "node:crypto";
import { publishWorkspaceChange, workspaceTopics } from "../services/workspaceEvents";
import { runWithRequestActor } from "../requestActor";
import type { PrismaClient } from "@prisma/client";

// Employee dates use UTC midnight as the storage representation of a calendar day.
// The company business day changes at midnight in Vietnam (UTC+07 year-round).
const dayMs = 86_400_000;
const vietnamOffsetMs = 7 * 3_600_000;
export const employmentDayStart = (now = Date.now()) =>
  Math.floor((now + vietnamOffsetMs) / dayMs) * dayMs;

export function departureFields(leftAt: Date | null, status: string, now = Date.now()) {
  if (!leftAt || !["ACTIVE", "SUSPENDED"].includes(status)) return {departureScheduled: false};
  if (leftAt.getTime() < employmentDayStart(now)) return {status: "TERMINATED" as const, departureScheduled: false};
  return {departureScheduled: true};
}

export function scheduledDepartures(db: Pick<PrismaClient,"$transaction">, clock = Date.now) {
  let completedDay = -1;
  let running: Promise<void> | undefined;
  async function refresh(): Promise<void> {
    const day = employmentDayStart(clock());
    if (completedDay === day) return;
    if (running) { await running; return refresh(); }
    running = runWithRequestActor(null, async () => {
      await db.$transaction(async tx => {
        const changed = await tx.employee.updateManyAndReturn({
          where: {departureScheduled: true, status: {in: ["ACTIVE", "SUSPENDED"]}, leftAt: {lt: new Date(day)}},
          data: {status: "TERMINATED", departureScheduled: false},
          select: {orgId: true},
        });
        for (const orgId of new Set(changed.map(row => row.orgId))) {
          await publishWorkspaceChange(tx, {id: randomUUID(), orgId, topics: workspaceTopics("/employees")});
        }
      });
      completedDay = day;
    }).finally(() => { running = undefined; });
    await running;
  }
  return refresh;
}

export function scheduleDepartureRollover(refresh: () => Promise<void>) {
  let stopped = false;
  let timer: NodeJS.Timeout;
  let active: Promise<void> | undefined;
  function schedule(delay: number) {
    if (stopped) return;
    timer = setTimeout(async () => {
      try {
        active = refresh();
        await active;
        schedule(nextMidnightDelay());
      } catch (error) {
        console.error("Scheduled departure update failed", error);
        schedule(60_000);
      }
    }, delay).unref();
  }
  function nextMidnightDelay() {
    const now = Date.now();
    return employmentDayStart(now) + dayMs - vietnamOffsetMs - now;
  }
  schedule(nextMidnightDelay());
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await active?.catch(() => {});
  };
}
