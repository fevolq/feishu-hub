import { setImmediate } from "node:timers/promises";
import {
  diffDepartments,
  type DepartmentHistory,
  type DepartmentSnapshot
} from "@/modules/organization/domain/department-changes";
import { historyBounds, recentHistoryRange, type HistoryRange } from "@/modules/organization/domain/department-history-range";
import { getDb } from "@/shared/server/db/connection";
import type { FeishuRawOrganizationSnapshot } from "../feishu/raw-snapshot";

type SnapshotRow = { id: number; capturedAt: string; departmentCount: number };

function readSnapshot(json: string, expected: number): DepartmentSnapshot | null {
  try {
    const raw: FeishuRawOrganizationSnapshot = JSON.parse(json);
    if (raw.schemaVersion !== 1 || !raw.departmentRequests.length) return null;

    const departments: DepartmentSnapshot = new Map();
    for (const request of raw.departmentRequests) {
      if (!request.pages.length) return null;
      for (const { response } of request.pages) {
        if (response.code !== 0 || !response.data) return null;
        const { items } = response.data as { items?: Record<string, unknown>[] };
        for (const item of items ?? []) {
          const { open_department_id: id, name, leader_user_id: leader } = item;
          if (typeof id !== "string" || !id || typeof name !== "string") return null;
          if (!departments.has(id)) {
            departments.set(id, {
              name,
              parentId: request.parentOpenDepartmentId,
              leaderId: typeof leader === "string" ? leader : "",
              leaderName: null
            });
          }
        }
      }
    }
    if (departments.size !== expected) return null;

    const names = new Map<string, string>();
    const membership = new Map<string, string | null>();
    const covered = new Set<string>();
    for (const request of raw.userRequests ?? []) {
      const id = request.openDepartmentId;
      let complete = request.pages.length > 0;
      for (const { response } of request.pages) {
        const data = response.data as { items?: { open_id?: string; name?: string }[] } | undefined;
        if (response.code !== 0 || !data) complete = false;
        for (const user of data?.items ?? []) {
          if (!user.open_id || typeof user.open_id !== "string") {
            complete = false;
            continue;
          }
          if (typeof user.name === "string") names.set(user.open_id, user.name);
          // A member listed in multiple departments cannot establish a unique transfer.
          const previous = membership.get(user.open_id);
          membership.set(user.open_id, previous === undefined || previous === id ? id : null);
        }
      }
      if (complete && departments.has(id)) covered.add(id);
    }
    if (covered.size === departments.size) {
      for (const [user, id] of membership) {
        const department = id && departments.get(id);
        if (department) (department.memberIds ??= new Set()).add(user);
      }
    }
    for (const department of departments.values()) {
      department.leaderName = names.get(department.leaderId) ?? null;
    }
    return departments;
  } catch {
    // A corrupt historical payload must not look like an empty organization.
    return null;
  }
}

export async function getDepartmentHistory(
  companyId: number, range: HistoryRange = recentHistoryRange(), signal?: AbortSignal
): Promise<DepartmentHistory> {
  const db = getDb();
  const { from, until } = historyBounds(range);
  const snapshots = `
    SELECT s.id, s.captured_at AS capturedAt, r.departments_count AS departmentCount
    FROM sync_raw_snapshots s
    JOIN sync_runs r ON s.sync_run_id = r.id AND s.company_id = r.company_id
    WHERE s.company_id = ? AND r.status = 'success'
  `;
  const rows = db.prepare(`${snapshots}
      AND s.captured_at >= ? AND s.captured_at < ?
    ORDER BY s.captured_at, s.id
  `).all(companyId, from, until) as SnapshotRow[];
  const earlier = db.prepare(`${snapshots}
      AND (s.captured_at, s.id) < (?, ?)
    ORDER BY s.captured_at DESC, s.id DESC LIMIT 1
  `);
  const payload = db.prepare("SELECT payload_json FROM sync_raw_snapshots WHERE id = ? AND company_id = ?").pluck();
  function load(row: SnapshotRow) {
    signal?.throwIfAborted();
    const json = payload.get(row.id, companyId);
    return typeof json === "string" ? readSnapshot(json, row.departmentCount) : null;
  }

  // The last valid snapshot before the window is only a baseline, never a result.
  let prior = earlier.get(companyId, from, 0) as SnapshotRow | undefined;
  let previous: DepartmentSnapshot | null = null;
  let consecutive = true;
  while (prior && rows.length) {
    previous = load(prior);
    if (previous) break;
    consecutive = false;
    await setImmediate();
    prior = earlier.get(companyId, prior.capturedAt, prior.id) as SnapshotRow | undefined;
  }
  const history: DepartmentHistory = {
    firstAt: null, lastAt: null, snapshotCount: 0, hasEarlier: !!prior, skipped: 0, batches: []
  };
  // Snapshots contain all employee responses. Load one at a time and yield between batches.
  for (const [index, row] of rows.entries()) {
    if (index && index % 10 === 0) await setImmediate();
    const current = load(row);
    if (!current) {
      history.skipped++;
      consecutive = false;
      continue;
    }
    history.firstAt ??= row.capturedAt;
    history.lastAt = row.capturedAt;
    history.snapshotCount++;
    if (previous) {
      const changes = diffDepartments(previous, current, consecutive);
      if (changes.length) {
        history.batches.push({
          capturedAt: row.capturedAt, beforeCount: previous.size, afterCount: current.size, changes
        });
      }
    }
    previous = current;
    consecutive = true;
  }
  history.batches.reverse();
  return history;
}
