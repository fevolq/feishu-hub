import { setImmediate } from "node:timers/promises";
import {
  diffDepartments,
  type DepartmentHistory,
  type DepartmentSnapshot
} from "@/modules/organization/domain/department-changes";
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
    for (const request of raw.userRequests ?? []) {
      for (const { response } of request.pages) {
        const data = response.data as { items?: { open_id?: string; name?: string }[] } | undefined;
        for (const user of data?.items ?? []) {
          if (user.open_id && typeof user.name === "string") names.set(user.open_id, user.name);
        }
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

export async function getDepartmentHistory(companyId: number): Promise<DepartmentHistory> {
  const db = getDb();
  const rows = db.prepare(`
    SELECT s.id, s.captured_at AS capturedAt, r.departments_count AS departmentCount
    FROM sync_raw_snapshots s
    JOIN sync_runs r ON s.sync_run_id = r.id AND s.company_id = r.company_id
    WHERE s.company_id = ? AND r.status = 'success'
    ORDER BY s.captured_at, s.id
  `).all(companyId) as SnapshotRow[];
  const payload = db.prepare("SELECT payload_json FROM sync_raw_snapshots WHERE id = ? AND company_id = ?").pluck();
  const history: DepartmentHistory = {
    firstAt: null, lastAt: null, snapshotCount: 0, skipped: 0, batches: []
  };
  let previous: DepartmentSnapshot | null = null;
  // Snapshots contain all employee responses. Load one at a time and yield between batches.
  for (const [index, row] of rows.entries()) {
    if (index && index % 10 === 0) await setImmediate();
    const json = payload.get(row.id, companyId);
    const current = typeof json === "string" ? readSnapshot(json, row.departmentCount) : null;
    if (!current) {
      history.skipped++;
      continue;
    }
    history.firstAt ??= row.capturedAt;
    history.lastAt = row.capturedAt;
    history.snapshotCount++;
    if (previous) {
      const changes = diffDepartments(previous, current);
      if (changes.length) {
        history.batches.push({
          capturedAt: row.capturedAt, beforeCount: previous.size, afterCount: current.size, changes
        });
      }
    }
    previous = current;
  }
  history.batches.reverse();
  return history;
}
