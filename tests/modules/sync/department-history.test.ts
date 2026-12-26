import fs from "node:fs";
import Database from "better-sqlite3";
import { NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDepartmentHistory } from "@/modules/sync/server/repositories/department-history";
import { GET } from "@/app/api/companies/[id]/department-changes/route";
import { requireApiAuth } from "@/modules/auth/server/guards";

let db: Database.Database;
vi.mock("@/shared/server/db/connection", () => ({ getDb: () => db }));
vi.mock("@/modules/auth/server/guards", () => ({ requireApiAuth: vi.fn(async () => null) }));

beforeEach(() => {
  db = new Database(":memory:");
  db.exec(fs.readFileSync("src/shared/server/db/schema.sql", "utf8"));
  db.exec("INSERT INTO companies (name, app_id, app_secret) VALUES ('A','1','x'), ('B','2','y')");
});

afterEach(() => db.close());

function snapshot(name: string, leader: string) {
  return JSON.stringify({
    schemaVersion: 1,
    departmentRequests: [
      { parentOpenDepartmentId: null, pages: [
        { response: { code: 0, data: { items: [] } } },
        { response: { code: 0, data: { items: [
          { open_department_id: "dept", name, leader_user_id: "id-" + leader }
        ] } } }
      ] },
      { parentOpenDepartmentId: "dept", pages: [{ response: { code: 0, data: {} } }] }
    ],
    userRequests: [{ pages: [{ response: { code: 0, data: { items: [
      { open_id: "id-" + leader, name: leader, mobile: "private" }
    ] } } }] }]
  });
}

function add(hour: string, json: string, company = 1, status = "success", count = 1) {
  const time = "2026-01-01T" + hour + ":00:00Z";
  const run = db.prepare(`INSERT INTO sync_runs
    (company_id, trigger_type, status, started_at, departments_count) VALUES (?, 'manual', ?, ?, ?)`)
    .run(company, status, time, count);
  db.prepare(`INSERT INTO sync_raw_snapshots
    (company_id, sync_run_id, payload_json, captured_at) VALUES (?, ?, ?, ?)`)
    .run(company, run.lastInsertRowid, json, time);
}

const request = (id: string) => GET(new Request("http://localhost/"), { params: Promise.resolve({ id }) });

describe("department history", () => {
  it("requires a session and a valid company", async () => {
    vi.mocked(requireApiAuth).mockResolvedValueOnce(NextResponse.json({ error: "未登录" }, { status: 401 }));
    expect((await request("1")).status).toBe(401);
    expect((await request("bad")).status).toBe(400);
    expect((await request("3")).status).toBe(404);
  });

  it("uses the first valid snapshot as baseline, including for an empty history", async () => {
    expect(await getDepartmentHistory(1)).toMatchObject({ snapshotCount: 0, batches: [] });
    add("01", snapshot("Ops", "Alex"));
    expect(await getDepartmentHistory(1)).toMatchObject({ snapshotCount: 1, batches: [] });
  });

  it("compares successful snapshots by capture time, skips corrupt data and limits the response", async () => {
    add("09", snapshot("Support", "Kai"));
    add("01", snapshot("Ops", "Alex"));
    add("02", snapshot("Other company", "Other"), 2);
    add("03", snapshot("Failed", "Other"), 1, "failed");
    add("04", "{");
    add("05", snapshot("Incomplete", "Other"), 1, "success", 2);
    add("06", snapshot("Service", "Kai"));
    add("07", snapshot("Service", "Kai"));
    const result = await (await request("1")).json();
    expect(result).toMatchObject({
      snapshotCount: 4, skipped: 2,
      firstAt: "2026-01-01T01:00:00Z", lastAt: "2026-01-01T09:00:00Z",
      batches: [
        { capturedAt: "2026-01-01T09:00:00Z", changes: [{ kinds: ["renamed"] }] },
        { capturedAt: "2026-01-01T06:00:00Z", changes: [{
          kinds: ["renamed", "leader"],
          before: { path: "Ops", leader: "Alex" }, after: { path: "Service", leader: "Kai" }
        }] }
      ]
    });
    expect(JSON.stringify(result)).not.toMatch(/private|id-Alex|Other|Failed/);
  });
});
