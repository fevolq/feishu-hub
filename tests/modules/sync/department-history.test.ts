import fs from "node:fs";
import Database from "better-sqlite3";
import { NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDepartmentHistory } from "@/modules/sync/server/repositories/department-history";
import { GET } from "@/app/api/companies/[id]/department-changes/route";
import { requireApiAuth } from "@/modules/auth/server/guards";

let db: Database.Database;
let payloadReads: number;
vi.mock("@/shared/server/db/connection", () => ({ getDb: () => db }));
vi.mock("@/modules/auth/server/guards", () => ({ requireApiAuth: vi.fn(async () => null) }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-01T10:00:00Z"));
  payloadReads = 0;
  db = new Database(":memory:", { verbose: sql => {
    if (/SELECT payload_json FROM sync_raw_snapshots/.test(String(sql))) payloadReads++;
  } });
  db.exec(fs.readFileSync("src/shared/server/db/schema.sql", "utf8"));
  db.exec("INSERT INTO companies (name, app_id, app_secret) VALUES ('A','1','x'), ('B','2','y')");
});

afterEach(() => {
  vi.useRealTimers();
  db.close();
});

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
  addAt("2026-01-01T" + hour + ":00:00Z", json, company, status, count);
}

function addAt(time: string, json: string, company = 1, status = "success", count = 1) {
  const run = db.prepare(`INSERT INTO sync_runs
    (company_id, trigger_type, status, started_at, departments_count) VALUES (?, 'manual', ?, ?, ?)`)
    .run(company, status, time, count);
  db.prepare(`INSERT INTO sync_raw_snapshots
    (company_id, sync_run_id, payload_json, captured_at) VALUES (?, ?, ?, ?)`)
    .run(company, run.lastInsertRowid, json, time);
}

const request = (id: string, query = "") => GET(new Request("http://localhost/?" + query), { params: Promise.resolve({ id }) });

function roster(groups: Record<string, string[]>) {
  const pages = (items: unknown[]) => [{ response: { code: 0, data: { items } } }];
  return JSON.stringify({
    schemaVersion: 1,
    departmentRequests: [{
      parentOpenDepartmentId: null,
      pages: pages(Object.keys(groups).map(id => ({ name: id, open_department_id: id })))
    }],
    userRequests: Object.entries(groups).map(([openDepartmentId, users]) => ({
      openDepartmentId, pages: pages(users.map(id => ({ open_id: "private-" + id })))
    }))
  });
}

describe("department history", () => {
  it("requires a session and a valid company", async () => {
    vi.mocked(requireApiAuth).mockResolvedValueOnce(NextResponse.json({ error: "未登录" }, { status: 401 }));
    expect((await request("1")).status).toBe(401);
    expect((await request("bad")).status).toBe(400);
    expect((await request("3")).status).toBe(404);
  });

  it("bounds the default query to the last 90 Beijing calendar days, including today", async () => {
    vi.setSystemTime(new Date("2026-03-30T16:00:00Z"));
    addAt("2024-06-01T00:00:00.000Z", snapshot("Ancient", "A"));
    addAt("2025-12-31T15:59:59.999Z", snapshot("Before", "A"));
    addAt("2025-12-31T16:00:00.000Z", snapshot("Start", "A"));
    addAt("2026-03-31T15:59:59.999Z", snapshot("End", "A"));
    addAt("2026-03-31T16:00:00.000Z", snapshot("Tomorrow", "A"));
    const result = await (await request("1")).json();
    expect(payloadReads).toBe(3);
    expect(result).toMatchObject({
      snapshotCount: 2, hasEarlier: true, skipped: 0,
      firstAt: "2025-12-31T16:00:00.000Z", lastAt: "2026-03-31T15:59:59.999Z",
      batches: [
        { changes: [{ before: { path: "Start" }, after: { path: "End" } }] },
        { changes: [{ before: { path: "Before" }, after: { path: "Start" } }] }
      ]
    });
  });

  it("compares the first result with the closest valid baseline and ignores other companies and failed runs", async () => {
    add("10", snapshot("Old", "A"));
    add("11", snapshot("Baseline", "A"));
    add("12", snapshot("Other", "A"), 2);
    add("13", snapshot("Failed", "A"), 1, "failed");
    add("14", "{");
    add("16", snapshot("Changed", "A"));
    const result = await (await request("1", "start=2026-01-02&end=2026-01-02")).json();
    expect(payloadReads).toBe(3);
    expect(result).toMatchObject({
      snapshotCount: 1, skipped: 0, hasEarlier: true,
      batches: [{ changes: [{ before: { path: "Baseline" }, after: { path: "Changed" } }] }]
    });
    const empty = await getDepartmentHistory(1, ["2026-01-03", "2026-01-03"]);
    expect(empty).toMatchObject({ hasEarlier: true, snapshotCount: 0, batches: [] });
    expect(payloadReads).toBe(3);
  });

  it("rejects incomplete, invalid, reversed and oversized intervals before loading payloads", async () => {
    add("01", snapshot("Ops", "A"));
    for (const params of [
      "start=2026-01-01", "end=2026-03-31", "start=&end=",
      "start=2026-02-29&end=2026-03-01", "start=2026-01-02&end=2026-01-01",
      "start=2026-01-01&end=2026-04-01"
    ]) {
      expect((await request("1", params)).status).toBe(400);
    }
    expect(payloadReads).toBe(0);
  });

  it("uses the first valid snapshot as baseline, including for an empty history", async () => {
    expect(await getDepartmentHistory(1)).toMatchObject({ snapshotCount: 0, batches: [] });
    add("01", snapshot("Ops", "Alex"));
    expect(await getDepartmentHistory(1)).toMatchObject({ snapshotCount: 1, batches: [] });
  });

  it("annotates likely mergers and splits with aggregate flows without creating extra records", async () => {
    const divided = roster({ A: ["1", "2", "3"], B: ["4", "5"] });
    const combined = roster({ C: ["1", "2", "3", "4", "5"] });
    add("01", divided, 1, "success", 2);
    add("02", combined);
    add("03", divided, 1, "success", 2);
    const history = await getDepartmentHistory(1);
    const [split, merge] = history.batches;
    const related = [{ path: "A", count: 3 }, { path: "B", count: 2 }];
    expect(merge.changes).toHaveLength(3);
    expect(split.changes).toHaveLength(3);
    expect(merge.changes[2]).toMatchObject({ kinds: ["added", "merged"], related });
    expect(split.changes[0]).toMatchObject({ kinds: ["removed", "split"], related });
    expect(JSON.stringify(history)).not.toMatch(/private-|memberIds/);
  });

  it("skips inference across gaps or ambiguous and isolated member movements", async () => {
    const divided = roster({ A: ["1", "2"], B: ["3", "4"] });
    const combined = roster({ C: ["1", "2", "3", "4"] });
    add("01", divided, 1, "success", 2);
    add("02", "{");
    add("03", combined);
    add("04", roster({ D: ["1", "2"], E: ["2", "3", "4"] }), 1, "success", 2);
    add("05", combined);
    add("06", roster({ F: ["1", "2", "3"], G: ["4"] }), 1, "success", 2);
    const history = await getDepartmentHistory(1);
    expect(history.batches).toHaveLength(4);
    expect(history.batches.flatMap(b => b.changes).every(c => !c.related)).toBe(true);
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
